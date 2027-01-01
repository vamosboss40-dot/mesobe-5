import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../db.js", async () => {
  const schema = await import("../../drizzle/schema.js");
  return {
    schema,
    getDb: () => hoisted.db,
  };
});

const {
  ADS_REWARD_BLOCK_ID,
  claimAdsReward,
  creditPendingView,
  getStatus,
  markAdsRewardClicked,
  startSession,
  verifyAdsRewardCallback,
} = await import("./mesobe.js");
const { getAdProviderSettings, setAdProviderEnabled } =
  await import("./ad-provider-settings.js");
const { schema } = await import("../db.js");
const { ETB_PER_MESOBE, MESOBE_PER_AD } =
  await import("../../shared/economics.js");
const { AD_USER_SHARE_ETB } = await import("./economics.js");

describe("creditPendingView", () => {
  beforeAll(async () => {
    process.env.ADSGRAM_REWARD_BLOCK_ID = "68801";
    process.env.ADSGRAM_INT_BLOCK_ID = "68805";
    process.env.ADSGRAM_GATE_BLOCK_ID = "int-68899";
    const client = new PGlite();
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = db;
  });

  it("credits a session once and writes exactly one ledger row", async () => {
    const telegramId = "424242";
    const started = await startSession(telegramId, "reward");
    const { sessionId } = (await started.json()) as { sessionId: string };

    expect(await markAdsRewardClicked(telegramId, sessionId)).toMatchObject({
      credited: false,
      reason: "callback_pending",
    });
    expect(
      await verifyAdsRewardCallback(telegramId, ADS_REWARD_BLOCK_ID),
    ).toMatchObject({ credited: true, reason: "credited" });
    expect(await claimAdsReward(telegramId, sessionId)).toMatchObject({
      credited: true,
      reason: "already_credited",
    });
    const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
    expect(await creditPendingView(telegramId, "reward", "adsgram")).toBe(
      false,
    );
    later.mockRestore();

    const db = hoisted.db as ReturnType<typeof drizzle>;
    const [wallet] = await db
      .select()
      .from(schema.mesobeWallets)
      .where(eq(schema.mesobeWallets.telegramId, telegramId));
    expect(wallet?.balance).toBe(40);

    const ledger = await db
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.telegramId, telegramId));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({
      eventKey: sessionId,
      adType: "reward",
      source: "adsgram",
      amount: 40,
    });

    const status = await getStatus(telegramId);
    expect(status.balance).toBe(40);
    expect(status.totalWatched).toBe(1);
  });

  it("pays the same MESOBE amount for every ad type and exposes the ETB rate", async () => {
    const telegramId = "525252";
    const rewardSession = await startSession(telegramId, "reward");
    const { sessionId } = (await rewardSession.json()) as { sessionId: string };
    await verifyAdsRewardCallback(telegramId, ADS_REWARD_BLOCK_ID);
    expect(await markAdsRewardClicked(telegramId, sessionId)).toMatchObject({
      credited: true,
      reason: "credited",
    });
    await startSession(telegramId, "int");
    expect(await creditPendingView(telegramId, "int", "adsgram")).toBe(true);

    const db = hoisted.db as ReturnType<typeof drizzle>;
    const ledger = await db
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.telegramId, telegramId));
    expect(ledger.map((row) => row.amount)).toEqual([
      MESOBE_PER_AD,
      MESOBE_PER_AD,
    ]);

    const status = await getStatus(telegramId);
    expect(status.balance).toBe(MESOBE_PER_AD * 2);
    expect(status.offers.reward.reward).toBe(MESOBE_PER_AD);
    expect(status.offers.int.reward).toBe(MESOBE_PER_AD);
    expect(status.actionGateBlockId).toBe("int-68899");
    expect(status.offers.int.blockId).toBe("68805");
    expect(status.rate.etbPerMesobe).toBe(ETB_PER_MESOBE);
    expect(status.balance * status.rate.etbPerMesobe).toBeCloseTo(1.5, 10);
    expect(AD_USER_SHARE_ETB).toBeCloseTo(MESOBE_PER_AD * ETB_PER_MESOBE, 10);
  });

  it("rejects reward claims without a click and expires late clicks", async () => {
    const telegramId = "545454";
    const started = await startSession(telegramId, "reward");
    const { sessionId } = (await started.json()) as { sessionId: string };
    expect(await claimAdsReward(telegramId, sessionId)).toMatchObject({
      credited: false,
      reason: "click_missing",
    });

    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 10 * 60 * 1000);
    try {
      expect(await claimAdsReward(telegramId, sessionId)).toMatchObject({
        credited: false,
        reason: "expired",
      });
      expect(await markAdsRewardClicked(telegramId, sessionId)).toMatchObject({
        credited: false,
        reason: "expired",
      });
    } finally {
      clock.mockRestore();
    }
  });

  it("accepts the callback before the click but requires both for payout", async () => {
    const telegramId = "555555";
    const started = await startSession(telegramId, "reward");
    const { sessionId } = (await started.json()) as { sessionId: string };

    expect(
      await verifyAdsRewardCallback(telegramId, ADS_REWARD_BLOCK_ID),
    ).toMatchObject({ credited: false, reason: "click_missing" });
    expect(await markAdsRewardClicked(telegramId, sessionId)).toMatchObject({
      credited: true,
      reason: "credited",
    });

    const db = hoisted.db as ReturnType<typeof drizzle>;
    const [wallet] = await db
      .select()
      .from(schema.mesobeWallets)
      .where(eq(schema.mesobeWallets.telegramId, telegramId));
    expect(wallet?.balance).toBe(MESOBE_PER_AD);
  });

  it("rejects an Adsgram callback for a different block", async () => {
    const telegramId = "565656";
    const started = await startSession(telegramId, "reward");
    const { sessionId } = (await started.json()) as { sessionId: string };

    expect(await verifyAdsRewardCallback(telegramId, "68805")).toMatchObject({
      credited: false,
      reason: "block_mismatch",
    });
    expect(await markAdsRewardClicked(telegramId, sessionId)).toMatchObject({
      credited: false,
      reason: "callback_pending",
    });
  });

  it("enforces the reward replay cooldown after click and callback", async () => {
    const telegramId = "575757";
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      const first = await startSession(telegramId, "reward");
      const { sessionId: firstId } = (await first.json()) as {
        sessionId: string;
      };
      await markAdsRewardClicked(telegramId, firstId);
      expect(
        await verifyAdsRewardCallback(telegramId, ADS_REWARD_BLOCK_ID),
      ).toMatchObject({ credited: true });

      clock.mockReturnValue(now + 9_999);
      const second = await startSession(telegramId, "reward");
      const { sessionId: secondId } = (await second.json()) as {
        sessionId: string;
      };
      await markAdsRewardClicked(telegramId, secondId);
      expect(
        await verifyAdsRewardCallback(telegramId, ADS_REWARD_BLOCK_ID),
      ).toMatchObject({ credited: false, reason: "cooldown" });
      clock.mockReturnValue(now + 10_000);
      expect(await claimAdsReward(telegramId, secondId)).toMatchObject({
        credited: true,
        reason: "credited",
      });
    } finally {
      clock.mockRestore();
    }
  });

  it("allows another interstitial after 15 seconds", async () => {
    const telegramId = "535353";
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      await startSession(telegramId, "int");
      expect(await creditPendingView(telegramId, "int", "adsgram")).toBe(true);
      clock.mockReturnValue(now + 14_999);
      expect((await startSession(telegramId, "int")).status).toBe(429);
      clock.mockReturnValue(now + 15_000);
      expect((await startSession(telegramId, "int")).status).toBe(200);
    } finally {
      clock.mockRestore();
    }
  });

  it("does not expose a gate placement that collides with a reward block", async () => {
    const previousGateId = process.env.ADSGRAM_GATE_BLOCK_ID;
    process.env.ADSGRAM_GATE_BLOCK_ID = "int-68805";
    try {
      expect((await getStatus("818181")).actionGateBlockId).toBe("");
    } finally {
      if (previousGateId === undefined) {
        delete process.env.ADSGRAM_GATE_BLOCK_ID;
      } else {
        process.env.ADSGRAM_GATE_BLOCK_ID = previousGateId;
      }
    }
  });

  it("does not credit without a pending session", async () => {
    expect(await creditPendingView("999999", "int", "adsgram")).toBe(false);
  });

  it("toggles ad providers independently and blocks disabled Adsgram", async () => {
    const telegramId = "626262";
    await startSession(telegramId, "reward");
    await setAdProviderEnabled("adsgram", false, "admin");

    expect(await getAdProviderSettings()).toEqual({
      adsgram: false,
      monetag: false,
      onclicka: false,
      tads: true,
    });
    expect((await startSession("737373", "int")).status).toBe(503);
    expect(await creditPendingView(telegramId, "reward", "adsgram")).toBe(
      false,
    );

    await setAdProviderEnabled("adsgram", true, "admin");
    await setAdProviderEnabled("tads", false, "admin");
    expect(await getAdProviderSettings()).toEqual({
      adsgram: true,
      monetag: false,
      onclicka: false,
      tads: false,
    });
    await setAdProviderEnabled("tads", true, "admin");
  });
});
