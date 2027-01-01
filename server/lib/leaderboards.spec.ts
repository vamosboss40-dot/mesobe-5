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

const { getLeaderboards } = await import("./leaderboards.js");
const { schema } = await import("../db.js");
const { mesobeForEtb } = await import("../../shared/economics.js");

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

describe("15-day leaderboards", () => {
  let startAt = 0;

  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
    const [settings] = await instance
      .select()
      .from(schema.leaderboardSettings)
      .where(eq(schema.leaderboardSettings.id, "main"));
    startAt = settings!.cycleStartedAt;
  });

  it("ranks actions and newly qualified referrals, then pays each cycle once", async () => {
    const firstCycleTime = startAt + 1000;
    await db()
      .insert(schema.adViews)
      .values([
        {
          id: "activity-ad-1",
          telegramId: "activity-winner",
          adType: "reward",
          status: "credited",
          reward: 40,
          createdAt: firstCycleTime,
          expiresAt: firstCycleTime + 60000,
          creditedAt: firstCycleTime,
        },
        {
          id: "activity-ad-2",
          telegramId: "activity-second",
          adType: "reward",
          status: "credited",
          reward: 40,
          createdAt: firstCycleTime,
          expiresAt: firstCycleTime + 60000,
          creditedAt: firstCycleTime,
        },
        {
          id: "activity-ad-3",
          telegramId: "activity-winner",
          adType: "onclicka",
          status: "credited",
          reward: 40,
          createdAt: firstCycleTime,
          expiresAt: firstCycleTime + 60000,
          creditedAt: firstCycleTime + 20,
        },
      ]);
    await db()
      .insert(schema.socialTaskClaims)
      .values({
        id: "social-claim-1",
        campaignId: "campaign-1",
        telegramId: "activity-winner",
        amount: 100,
        createdAt: firstCycleTime + 10,
      });
    await db()
      .insert(schema.referrals)
      .values([
        {
          inviteeTelegramId: "invitee-1",
          referrerTelegramId: "referral-winner",
          createdAt: firstCycleTime,
          qualifiedAt: firstCycleTime,
          blockedReason: null,
        },
        {
          inviteeTelegramId: "invitee-2",
          referrerTelegramId: "referral-winner",
          createdAt: firstCycleTime,
          qualifiedAt: firstCycleTime + 10,
          blockedReason: null,
        },
        {
          inviteeTelegramId: "invitee-3",
          referrerTelegramId: "referral-other",
          createdAt: firstCycleTime,
          qualifiedAt: firstCycleTime + 20,
          blockedReason: "shared_ip",
        },
      ]);

    const current = await getLeaderboards(
      "activity-winner",
      firstCycleTime + 100,
    );
    expect(current.activity).toMatchObject({ yourRank: 1, yourScore: 3 });
    expect(current.referrals.entries[0]).toMatchObject({
      label: "Member •nner",
      score: 2,
      prizeEtb: 750,
      prizeMesobe: mesobeForEtb(750),
    });

    const cycleEnd = startAt + 15 * 24 * 60 * 60 * 1000;
    await getLeaderboards("activity-winner", cycleEnd + 1);
    const beforeRetry = await db()
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.adType, "leaderboard"));
    await getLeaderboards("activity-winner", cycleEnd + 2);
    const afterRetry = await db()
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.adType, "leaderboard"));

    expect(beforeRetry).toHaveLength(3);
    expect(afterRetry).toHaveLength(3);
    expect(
      beforeRetry.map((event) => event.amount).sort((a, b) => b - a),
    ).toEqual(
      [mesobeForEtb(750), mesobeForEtb(750), mesobeForEtb(500)].sort(
        (a, b) => b - a,
      ),
    );
    expect(
      await db()
        .select()
        .from(schema.mesobeWallets)
        .where(eq(schema.mesobeWallets.telegramId, "activity-winner")),
    ).toMatchObject([{ balance: mesobeForEtb(750) }]);
    expect(
      await db()
        .select()
        .from(schema.mesobeWallets)
        .where(eq(schema.mesobeWallets.telegramId, "activity-second")),
    ).toMatchObject([{ balance: mesobeForEtb(500) }]);
  });
});
