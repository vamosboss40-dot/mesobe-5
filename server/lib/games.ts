import { randomInt } from "node:crypto";

import { and, count, eq, isNotNull, isNull, sql } from "drizzle-orm";

import {
  BOX_MAX_MESOBE,
  BOX_MIN_MESOBE,
  BOX_REFERRALS_REQUIRED,
  GamesStatus,
  SPIN_DAILY_MAX,
  SPIN_REWARD_MESOBE,
  utcDayKey,
} from "../../shared/games.js";
import { getDb, schema } from "../db.js";
import { creditReferrerCommission } from "./referrals.js";
import { ensureWallet, WalletError, writeLedger } from "./wallet.js";

const { luckyBoxOpens, mesobeWallets, referrals, spinDays } = schema;

type Executor = Pick<ReturnType<typeof getDb>, "select">;

function spinsAvailable(spinsUsed: number) {
  return Math.max(0, SPIN_DAILY_MAX - spinsUsed);
}

async function qualifiedReferrals(telegramId: string, db: Executor = getDb()) {
  const [row] = await db
    .select({ total: count() })
    .from(referrals)
    .where(
      and(
        eq(referrals.referrerTelegramId, telegramId),
        isNotNull(referrals.qualifiedAt),
        isNull(referrals.blockedReason),
      ),
    );
  return row?.total ?? 0;
}

async function boxesOpened(telegramId: string, db: Executor = getDb()) {
  const [row] = await db
    .select({ total: count() })
    .from(luckyBoxOpens)
    .where(eq(luckyBoxOpens.telegramId, telegramId));
  return row?.total ?? 0;
}

export async function getGamesStatus(telegramId: string): Promise<GamesStatus> {
  const now = Date.now();
  const day = utcDayKey(now);
  const [spinDay] = await getDb()
    .select()
    .from(spinDays)
    .where(and(eq(spinDays.telegramId, telegramId), eq(spinDays.day, day)));
  const spinsUsed = spinDay?.spinsUsed ?? 0;

  const referralsQualified = await qualifiedReferrals(telegramId);
  const opened = await boxesOpened(telegramId);

  return {
    spin: {
      spinsAvailable: spinsAvailable(spinsUsed),
      spinsUsed,
      dailyMax: SPIN_DAILY_MAX,
      reward: SPIN_REWARD_MESOBE,
    },
    box: {
      available: Math.max(
        0,
        Math.floor(referralsQualified / BOX_REFERRALS_REQUIRED) - opened,
      ),
      opened,
      referralsQualified,
      referralsRequired: BOX_REFERRALS_REQUIRED,
      minMesobe: BOX_MIN_MESOBE,
      maxMesobe: BOX_MAX_MESOBE,
    },
  };
}

export async function spinWheel(telegramId: string) {
  const now = Date.now();
  const day = utcDayKey(now);
  return getDb().transaction(async (tx) => {
    await tx
      .insert(spinDays)
      .values({ telegramId, day, spinsUsed: 0 })
      .onConflictDoNothing();
    const [row] = await tx
      .select()
      .from(spinDays)
      .where(and(eq(spinDays.telegramId, telegramId), eq(spinDays.day, day)))
      .for("update");
    if (spinsAvailable(row!.spinsUsed) <= 0) {
      throw new WalletError("No spins available today.", 409);
    }

    const spinNumber = row!.spinsUsed + 1;
    await tx
      .update(spinDays)
      .set({ spinsUsed: spinNumber })
      .where(and(eq(spinDays.telegramId, telegramId), eq(spinDays.day, day)));
    await ensureWallet(tx, telegramId);
    await tx
      .update(mesobeWallets)
      .set({ balance: sql`${mesobeWallets.balance} + ${SPIN_REWARD_MESOBE}` })
      .where(eq(mesobeWallets.telegramId, telegramId));
    await writeLedger(tx, {
      eventKey: `spin:${telegramId}:${day}:${spinNumber}`,
      telegramId,
      adType: "spin",
      source: "spin_wheel",
      currency: "MESOBE",
      amount: SPIN_REWARD_MESOBE,
    });
    await creditReferrerCommission(
      tx,
      telegramId,
      SPIN_REWARD_MESOBE,
      `spin:${telegramId}:${day}:${spinNumber}`,
    );
    return { credited: SPIN_REWARD_MESOBE };
  });
}

export async function openLuckyBox(telegramId: string) {
  return getDb().transaction(async (tx) => {
    await ensureWallet(tx, telegramId);
    await tx
      .select({ telegramId: mesobeWallets.telegramId })
      .from(mesobeWallets)
      .where(eq(mesobeWallets.telegramId, telegramId))
      .for("update");

    const opened = await boxesOpened(telegramId, tx);
    const qualified = await qualifiedReferrals(telegramId, tx);
    if (opened >= Math.floor(qualified / BOX_REFERRALS_REQUIRED)) {
      throw new WalletError("No lucky box available yet.", 409);
    }

    const boxNumber = opened + 1;
    const amount = randomInt(BOX_MIN_MESOBE, BOX_MAX_MESOBE + 1);
    await tx.insert(luckyBoxOpens).values({
      telegramId,
      boxNumber,
      amount,
      createdAt: Date.now(),
    });
    await tx
      .update(mesobeWallets)
      .set({ balance: sql`${mesobeWallets.balance} + ${amount}` })
      .where(eq(mesobeWallets.telegramId, telegramId));
    await writeLedger(tx, {
      eventKey: `lucky:${telegramId}:${boxNumber}`,
      telegramId,
      adType: "lucky_box",
      source: "lucky_box",
      currency: "MESOBE",
      amount,
    });
    await creditReferrerCommission(
      tx,
      telegramId,
      amount,
      `lucky:${telegramId}:${boxNumber}`,
    );
    return { credited: amount };
  });
}
