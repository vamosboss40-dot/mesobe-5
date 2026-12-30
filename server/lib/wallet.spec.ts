import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../db.js", async () => {
  const schema = await import("../../drizzle/schema.js");
  return { schema, getDb: () => hoisted.db };
});

vi.mock("./telegram-bot.js", async () => {
  class TelegramApiError extends Error {}
  return {
    TelegramApiError,
    getBotId: async () => 999,
    getChat: async () => ({ id: -1001, type: "channel", title: "Chan" }),
    getChatMemberStatus: async () => "administrator",
  };
});

const { schema } = await import("../db.js");
const { createCampaign } = await import("./social.js");
const { takeRateLimit } = await import("./rate-limit.js");
const {
  approveDeposit,
  getBalances,
  completeWithdrawal,
  createRedeemCode,
  redeemCode,
  rejectDeposit,
  rejectWithdrawal,
  requestDeposit,
  requestWithdrawal,
  respondWallet,
  swapBalance,
  WalletError,
} = await import("./wallet.js");
const { mesobeWallets, rewardEvents } = schema;

const USER = "900";
const ADMIN = "1";

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

async function fundWallet(
  telegramId: string,
  values: Partial<typeof mesobeWallets.$inferInsert>,
) {
  await db()
    .insert(mesobeWallets)
    .values({ telegramId, ...values })
    .onConflictDoUpdate({ target: mesobeWallets.telegramId, set: values });
}

describe("wallet deposits, swaps, rate limit, and campaign gate", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
  });

  it("limits a key within its window and reports Retry-After", async () => {
    for (let i = 0; i < 3; i++) {
      expect(await takeRateLimit("test:limit", 3, 60_000)).toEqual({
        allowed: true,
      });
    }
    const denied = await takeRateLimit("test:limit", 3, 60_000);
    expect(denied.allowed).toBe(false);
    if (!denied.allowed) {
      expect(denied.retryAfterSec).toBeGreaterThan(0);
      expect(denied.retryAfterSec).toBeLessThanOrEqual(60);
    }
  });

  it("approves a deposit once, credits ETB, and writes one ledger row", async () => {
    const deposit = await requestDeposit(USER, {
      currency: "ETB",
      amount: 250.5,
      proofRef: "TB-REF-1",
      proofUrl: null,
    });
    expect(deposit).toMatchObject({
      status: "pending",
      amountCents: 25050,
      method: "telebirr",
    });

    await approveDeposit(ADMIN, deposit.id);
    expect((await getBalances(USER)).ETB).toBe(25050);
    await expect(approveDeposit(ADMIN, deposit.id)).rejects.toThrow(
      "already approved",
    );
    expect((await getBalances(USER)).ETB).toBe(25050);

    const rows = await db()
      .select()
      .from(rewardEvents)
      .where(eq(rewardEvents.eventKey, `deposit:${deposit.id}`));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ currency: "ETB", amount: 25050 });
  });

  it("rejects a pending deposit with a note and never credits it", async () => {
    const deposit = await requestDeposit(USER, {
      currency: "USDT",
      amount: 5,
      proofRef: "0xabc123",
      proofUrl: "https://example.com/proof.png",
    });
    const rejected = await rejectDeposit(ADMIN, deposit.id, "Hash not found");
    expect(rejected).toMatchObject({
      status: "rejected",
      adminNote: "Hash not found",
    });
    await expect(approveDeposit(ADMIN, deposit.id)).rejects.toThrow(
      "already rejected",
    );
    expect((await getBalances(USER)).USDT).toBe(0);
  });

  it("returns 409 for a reused deposit reference", async () => {
    const response = await respondWallet(() =>
      requestDeposit(USER, {
        currency: "ETB",
        amount: 10,
        proofRef: "TB-REF-1",
        proofUrl: null,
      }),
    );
    expect(response.status).toBe(409);
  });

  it("swaps ETB to MESOBE at 40 MESOBE = 0.75 ETB and charges only the converted amount", async () => {
    await fundWallet(USER, { etbCents: 10000 });
    const swap = await swapBalance(USER, {
      from: "ETB",
      to: "MESOBE",
      amount: 100,
    });
    expect(swap).toMatchObject({ credit: 5333, debit: 10000 });
    expect(await getBalances(USER)).toMatchObject({ MESOBE: 5333, ETB: 0 });
  });

  it("converts USDT to ETB at 1 USDT = 200 ETB", async () => {
    await fundWallet(USER, { usdtCents: 50, etbCents: 0, balance: 0 });
    const swap = await swapBalance(USER, {
      from: "USDT",
      to: "ETB",
      amount: 0.5,
    });
    expect(swap).toMatchObject({ credit: 10000, debit: 50 });
    expect(await getBalances(USER)).toMatchObject({ USDT: 0, ETB: 10000 });
  });

  it("refuses a swap larger than the balance", async () => {
    await fundWallet(USER, { balance: 10 });
    await expect(
      swapBalance(USER, { from: "MESOBE", to: "ETB", amount: 11 }),
    ).rejects.toBeInstanceOf(WalletError);
    expect((await getBalances(USER)).MESOBE).toBe(10);
  });

  it("enforces withdrawal minimums and destination formats", async () => {
    await fundWallet(USER, { etbCents: 20000, usdtCents: 1000 });
    await expect(
      requestWithdrawal(USER, {
        currency: "ETB",
        amount: 99,
        destination: "0912345678",
      }),
    ).rejects.toThrow("Minimum withdrawal is 100.00 ETB.");
    await expect(
      requestWithdrawal(USER, {
        currency: "USDT",
        amount: 0.4,
        destination: "0x" + "a".repeat(40),
      }),
    ).rejects.toThrow("Minimum withdrawal is 0.50 USDT.");
    await expect(
      requestWithdrawal(USER, {
        currency: "ETB",
        amount: 100,
        destination: "12345",
      }),
    ).rejects.toThrow("valid Telebirr phone");
    await expect(
      requestWithdrawal(USER, {
        currency: "USDT",
        amount: 1,
        destination: "0x123",
      }),
    ).rejects.toThrow("valid USDT BEP20 address");
  });

  it("holds the balance on request and refunds it when rejected", async () => {
    await fundWallet(USER, { etbCents: 20000, usdtCents: 0 });
    const request = await requestWithdrawal(USER, {
      currency: "ETB",
      amount: 150,
      destination: "0912 345 678",
    });
    expect(request).toMatchObject({
      status: "pending",
      destination: "0912345678",
      amountCents: 15000,
    });
    expect((await getBalances(USER)).ETB).toBe(5000);

    await expect(
      requestWithdrawal(USER, {
        currency: "ETB",
        amount: 100,
        destination: "0912345678",
      }),
    ).rejects.toMatchObject({ status: 402 });

    const rejected = await rejectWithdrawal(ADMIN, request.id, "Wrong number");
    expect(rejected).toMatchObject({
      status: "rejected",
      adminNote: "Wrong number",
    });
    expect((await getBalances(USER)).ETB).toBe(20000);
    await expect(completeWithdrawal(ADMIN, request.id)).rejects.toThrow(
      "already rejected",
    );
  });

  it("marks a withdrawal paid without touching the balance again", async () => {
    await fundWallet(USER, { usdtCents: 100, etbCents: 0 });
    const request = await requestWithdrawal(USER, {
      currency: "USDT",
      amount: 1,
      destination: "0x" + "A".repeat(40),
    });
    expect((await getBalances(USER)).USDT).toBe(0);

    const completed = await completeWithdrawal(ADMIN, request.id);
    expect(completed).toMatchObject({ status: "completed" });
    expect((await getBalances(USER)).USDT).toBe(0);
    await expect(rejectWithdrawal(ADMIN, request.id, "Late")).rejects.toThrow(
      "already completed",
    );
    expect((await getBalances(USER)).USDT).toBe(0);
  });

  it("blocks campaign creation until the MESOBE balance covers escrow and fee", async () => {
    await fundWallet("901", { balance: 0 });
    await expect(
      createCampaign("901", { chat: "@gatechan", targetJoins: 2 }),
    ).rejects.toThrow("Top up");

    await fundWallet("901", { balance: 1000 });
    await expect(
      createCampaign("901", { chat: "@gatechan", targetJoins: 2 }),
    ).resolves.toMatchObject({ rewardPerJoin: 27 });
  });
});

describe("saved payout addresses", () => {
  it("saves valid addresses, normalizes Telebirr, and clears empty fields", async () => {
    const { getPayoutAddresses, savePayoutAddresses } =
      await import("./wallet.js");
    await expect(
      savePayoutAddresses("950", {
        telebirr: "09 12 34 56 78",
        usdtBep20: `0x${"a".repeat(40)}`,
      }),
    ).resolves.toEqual({
      telebirr: "0912345678",
      usdtBep20: `0x${"a".repeat(40)}`,
    });

    await expect(
      savePayoutAddresses("950", { usdtBep20: "" }),
    ).resolves.toEqual({
      telebirr: "0912345678",
      usdtBep20: null,
    });
    await expect(getPayoutAddresses("950")).resolves.toEqual({
      telebirr: "0912345678",
      usdtBep20: null,
    });
  });

  it("rejects invalid payout addresses", async () => {
    const { savePayoutAddresses } = await import("./wallet.js");
    await expect(
      savePayoutAddresses("951", { telebirr: "123" }),
    ).rejects.toBeInstanceOf(WalletError);
    await expect(
      savePayoutAddresses("951", { usdtBep20: "0x123" }),
    ).rejects.toBeInstanceOf(WalletError);
  });
});

describe("redeem codes", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
  });

  it("credits a code once per user and enforces the total use limit", async () => {
    await createRedeemCode({
      code: "meso-2026",
      amountMesobe: 50,
      maxRedemptions: 2,
    });
    await expect(
      createRedeemCode({
        code: "MESO-2026",
        amountMesobe: 50,
        maxRedemptions: 2,
      }),
    ).rejects.toThrow("already exists");
    await expect(
      createRedeemCode({ code: "a!", amountMesobe: 50, maxRedemptions: 2 }),
    ).rejects.toThrow("Use 4-32");

    await expect(redeemCode("901", " meso-2026 ")).resolves.toEqual({
      credited: 50,
    });
    await expect(redeemCode("901", "MESO-2026")).rejects.toThrow(
      "already redeemed",
    );
    await expect(redeemCode("902", "MESO-2026")).resolves.toEqual({
      credited: 50,
    });
    await expect(redeemCode("903", "MESO-2026")).rejects.toThrow("fully used");
    await expect(redeemCode("904", "NOPE-CODE")).rejects.toThrow("not found");

    expect((await getBalances("901")).MESOBE).toBe(50);
  });
});

describe("daily bonus", () => {
  it("requires an ad before crediting the bonus, without rewarding the ad", async () => {
    const {
      claimDailyBonus,
      completeDailyBonusAd,
      getDailyBonusStatus,
      DAILY_BONUS_MESOBE,
    } = await import("./wallet.js");
    await expect(getDailyBonusStatus("950")).resolves.toEqual({
      amount: DAILY_BONUS_MESOBE,
      claimedToday: false,
      adWatchedToday: false,
    });

    await expect(claimDailyBonus("950")).rejects.toThrow(
      "Watch the daily bonus ad first",
    );
    await expect(completeDailyBonusAd("950")).resolves.toEqual({
      adWatched: true,
    });
    await expect(getBalances("950")).resolves.toEqual({
      MESOBE: 0,
      ETB: 0,
      USDT: 0,
    });
    await expect(getDailyBonusStatus("950")).resolves.toMatchObject({
      adWatchedToday: true,
    });

    await expect(claimDailyBonus("950")).resolves.toEqual({
      credited: DAILY_BONUS_MESOBE,
    });
    await expect(claimDailyBonus("950")).rejects.toThrow(
      "already claimed today",
    );
    await expect(getDailyBonusStatus("950")).resolves.toMatchObject({
      claimedToday: true,
    });

    expect((await getBalances("950")).MESOBE).toBe(DAILY_BONUS_MESOBE);
    const ledger = await db()
      .select()
      .from(rewardEvents)
      .where(eq(rewardEvents.telegramId, "950"));
    expect(ledger.filter((row) => row.adType === "daily_bonus")).toHaveLength(
      1,
    );
  });
});
