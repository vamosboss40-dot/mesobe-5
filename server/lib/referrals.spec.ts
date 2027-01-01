import { PGlite } from "@electric-sql/pglite";
import { eq, inArray } from "drizzle-orm";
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
  markAdsRewardClicked,
  startSession,
  verifyAdsRewardCallback,
} = await import("./mesobe.js");
const { recordReferral } = await import("./referrals.js");
const { schema } = await import("../db.js");
const {
  MESOBE_PER_AD,
  REFERRAL_COMMISSION_PERCENT,
  REFERRAL_QUALIFY_ADS,
  REFERRAL_REWARD_MESOBE,
} = await import("../../shared/economics.js");

const db = () => hoisted.db as ReturnType<typeof drizzle<typeof schema>>;

const REFERRER = "7000";
const INVITEE = "7001";

async function rewardAds(telegramId: string) {
  const response = await startSession(telegramId, "reward");
  const { sessionId } = (await response.json()) as { sessionId: string };
  await markAdsRewardClicked(telegramId, sessionId);
  return verifyAdsRewardCallback(telegramId, ADS_REWARD_BLOCK_ID);
}

async function balanceOf(telegramId: string) {
  const [wallet] = await db()
    .select()
    .from(schema.mesobeWallets)
    .where(eq(schema.mesobeWallets.telegramId, telegramId));
  return wallet?.balance ?? 0;
}

describe("referrals", () => {
  beforeAll(async () => {
    process.env.ADSGRAM_REWARD_BLOCK_ID = "68801";
    process.env.ADSGRAM_INT_BLOCK_ID = "68805";
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
    await instance
      .insert(schema.mesobeWallets)
      .values({ telegramId: "7003", balance: 0 });
  });

  it("records new invitees only, never self-referrals or returning users", async () => {
    await recordReferral(REFERRER, REFERRER);
    await recordReferral("7003", REFERRER);
    await recordReferral(INVITEE, REFERRER);

    const rows = await db().select().from(schema.referrals);
    expect(rows.map((row) => row.inviteeTelegramId)).toEqual([INVITEE]);
  });

  it("pays the referrer exactly once when the invitee reaches the qualifying ad count", async () => {
    const spy = vi.spyOn(Date, "now");
    let now = Date.now();
    try {
      for (let watched = 1; watched <= REFERRAL_QUALIFY_ADS + 1; watched++) {
        now += 60_000;
        spy.mockReturnValue(now);
        expect(await rewardAds(INVITEE)).toMatchObject({ credited: true });
        const expected =
          watched === REFERRAL_QUALIFY_ADS
            ? REFERRAL_REWARD_MESOBE
            : watched > REFERRAL_QUALIFY_ADS
              ? REFERRAL_REWARD_MESOBE +
                Math.floor((MESOBE_PER_AD * REFERRAL_COMMISSION_PERCENT) / 100)
              : 0;
        expect(await balanceOf(REFERRER)).toBe(expected);
      }
    } finally {
      spy.mockRestore();
    }

    const ledger = await db()
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.eventKey, `referral:${INVITEE}`));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({
      telegramId: REFERRER,
      amount: REFERRAL_REWARD_MESOBE,
      source: "referral",
    });

    const [referral] = await db()
      .select()
      .from(schema.referrals)
      .where(eq(schema.referrals.inviteeTelegramId, INVITEE));
    expect(referral?.qualifiedAt).not.toBeNull();
  });

  it("withholds the payout when the invitee shares an IP with the referrer", async () => {
    await db()
      .insert(schema.clientIps)
      .values([
        { telegramId: "7010", ip: "10.0.0.1", lastSeenAt: 1 },
        { telegramId: "7011", ip: "10.0.0.1", lastSeenAt: 1 },
      ]);
    await recordReferral("7011", "7010");

    const spy = vi.spyOn(Date, "now");
    let now = Date.now();
    try {
      for (let watched = 1; watched <= REFERRAL_QUALIFY_ADS; watched++) {
        now += 60_000;
        spy.mockReturnValue(now);
        await rewardAds("7011");
      }
    } finally {
      spy.mockRestore();
    }

    expect(await balanceOf("7010")).toBe(0);
    const [referral] = await db()
      .select()
      .from(schema.referrals)
      .where(eq(schema.referrals.inviteeTelegramId, "7011"));
    expect(referral).toMatchObject({
      blockedReason: "shared_ip",
      qualifiedAt: null,
    });
  });

  it("rejects every referral whose invitees share an IP with each other", async () => {
    await db()
      .insert(schema.clientIps)
      .values([
        { telegramId: "7021", ip: "10.0.0.2", lastSeenAt: 1 },
        { telegramId: "7022", ip: "10.0.0.2", lastSeenAt: 1 },
      ]);
    await recordReferral("7021", "7020");
    await recordReferral("7022", "7020");

    const spy = vi.spyOn(Date, "now");
    let now = Date.now();
    try {
      for (let watched = 1; watched <= REFERRAL_QUALIFY_ADS; watched++) {
        now += 60_000;
        spy.mockReturnValue(now);
        for (const invitee of ["7021", "7022"]) {
          await rewardAds(invitee);
        }
      }
    } finally {
      spy.mockRestore();
    }

    expect(await balanceOf("7020")).toBe(0);
    const rows = await db()
      .select()
      .from(schema.referrals)
      .where(inArray(schema.referrals.inviteeTelegramId, ["7021", "7022"]));
    expect(rows.map((row) => row.blockedReason)).toEqual([
      "shared_ip",
      "shared_ip",
    ]);
  });

  it("does not record a referral for an invitee who already has a referral", async () => {
    await recordReferral(INVITEE, "7004");
    const rows = await db()
      .select()
      .from(schema.referrals)
      .where(eq(schema.referrals.inviteeTelegramId, INVITEE));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.referrerTelegramId).toBe(REFERRER);
  });
});
