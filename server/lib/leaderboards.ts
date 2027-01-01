import { eq, sql } from "drizzle-orm";

import { mesobeForEtb } from "../../shared/economics.js";
import { getDb, schema } from "../db.js";

const CYCLE_MS = 15 * 24 * 60 * 60 * 1000;
const {
  adViews,
  leaderboardSettings,
  leaderboardSettlements,
  mesobeWallets,
  referrals,
  rewardEvents,
  socialTaskClaims,
} = schema;

type BoardId = "activity" | "referrals";
type RankingRow = {
  telegram_id: string;
  score: number | string;
  first_at: number | string;
};

function prizeEtb(rank: number) {
  if (rank === 1) return 750;
  if (rank === 2) return 500;
  if (rank === 3) return 300;
  if (rank <= 10) return 100;
  if (rank <= 20) return 50;
  return 0;
}

async function cycleStart() {
  const [settings] = await getDb()
    .select({ startedAt: leaderboardSettings.cycleStartedAt })
    .from(leaderboardSettings)
    .where(eq(leaderboardSettings.id, "main"));
  if (!settings) throw new Error("Leaderboard cycle has not been initialized.");
  return settings.startedAt;
}

async function getRanking(
  board: BoardId,
  startAt: number,
  endAt: number,
): Promise<RankingRow[]> {
  const db = getDb();
  const result =
    board === "activity"
      ? await db.execute(sql`
        select telegram_id, count(*)::int as score, min(event_at)::bigint as first_at
        from (
          select ${adViews.telegramId} as telegram_id, ${adViews.creditedAt} as event_at
          from ${adViews}
          where ${adViews.status} = 'credited'
            and ${adViews.adType} <> 'spin'
            and ${adViews.creditedAt} >= ${startAt}
            and ${adViews.creditedAt} < ${endAt}
          union all
          select ${socialTaskClaims.telegramId} as telegram_id, ${socialTaskClaims.createdAt} as event_at
          from ${socialTaskClaims}
          where ${socialTaskClaims.createdAt} >= ${startAt}
            and ${socialTaskClaims.createdAt} < ${endAt}
        ) as activity
        group by telegram_id
        order by score desc, first_at asc, telegram_id asc
      `)
      : await db.execute(sql`
        select ${referrals.referrerTelegramId} as telegram_id,
          count(*)::int as score,
          min(${referrals.qualifiedAt})::bigint as first_at
        from ${referrals}
        where ${referrals.qualifiedAt} >= ${startAt}
          and ${referrals.qualifiedAt} < ${endAt}
          and ${referrals.blockedReason} is null
        group by ${referrals.referrerTelegramId}
        order by score desc, first_at asc, telegram_id asc
      `);

  return (result as { rows: RankingRow[] }).rows;
}

async function settleBoard(board: BoardId, startAt: number, endAt: number) {
  const ranking = await getRanking(board, startAt, endAt);
  await getDb().transaction(async (tx) => {
    const [settlement] = await tx
      .insert(leaderboardSettlements)
      .values({ id: `${board}:${startAt}`, settledAt: Date.now() })
      .onConflictDoNothing()
      .returning({ id: leaderboardSettlements.id });
    if (!settlement) return;

    for (const [index, row] of ranking.slice(0, 20).entries()) {
      const amount = mesobeForEtb(prizeEtb(index + 1));
      const eventKey = `leaderboard:${board}:${startAt}:${row.telegram_id}`;
      await tx.insert(rewardEvents).values({
        id: crypto.randomUUID(),
        eventKey,
        telegramId: row.telegram_id,
        adType: "leaderboard",
        source: `leaderboard_${board}`,
        amount,
        createdAt: Date.now(),
      });
      await tx
        .insert(mesobeWallets)
        .values({ telegramId: row.telegram_id, balance: amount })
        .onConflictDoUpdate({
          target: mesobeWallets.telegramId,
          set: { balance: sql`${mesobeWallets.balance} + ${amount}` },
        });
    }
  });
}

async function settleCycle(startAt: number, endAt: number) {
  await settleBoard("activity", startAt, endAt);
  await settleBoard("referrals", startAt, endAt);
}

export async function settleExpiredLeaderboards(now = Date.now()) {
  const startedAt = await cycleStart();
  const completedCycles = Math.floor((now - startedAt) / CYCLE_MS);
  for (let index = 0; index < completedCycles; index++) {
    const startAt = startedAt + index * CYCLE_MS;
    await settleCycle(startAt, startAt + CYCLE_MS);
  }
}

export async function getLeaderboards(telegramId: string, now = Date.now()) {
  await settleExpiredLeaderboards(now);
  const startedAt = await cycleStart();
  const cycleIndex = Math.max(0, Math.floor((now - startedAt) / CYCLE_MS));
  const cycleStartAt = startedAt + cycleIndex * CYCLE_MS;
  const cycleEndsAt = cycleStartAt + CYCLE_MS;

  async function boardData(board: BoardId) {
    const ranking = await getRanking(board, cycleStartAt, cycleEndsAt);
    const ranked = ranking.map((row, index) => ({
      rank: index + 1,
      label: `Member •${row.telegram_id.slice(-4)}`,
      score: Number(row.score),
      prizeEtb: prizeEtb(index + 1),
      prizeMesobe: mesobeForEtb(prizeEtb(index + 1)),
      isYou: row.telegram_id === telegramId,
    }));
    const yours = ranking.findIndex((row) => row.telegram_id === telegramId);
    return {
      entries: ranked.slice(0, 20),
      yourRank: yours < 0 ? null : yours + 1,
      yourScore: yours < 0 ? 0 : Number(ranking[yours]?.score ?? 0),
    };
  }

  return {
    cycleStartAt,
    cycleEndsAt,
    serverNow: now,
    activity: await boardData("activity"),
    referrals: await boardData("referrals"),
  };
}
