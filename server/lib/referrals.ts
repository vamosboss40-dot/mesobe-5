import { and, count, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { getRequestIP, type H3Event } from "h3";

import {
  REFERRAL_COMMISSION_PERCENT,
  REFERRAL_QUALIFY_ADS,
  REFERRAL_REWARD_MESOBE,
} from "../../shared/economics.js";
import { getDb, schema } from "../db.js";
import { getBotProfile } from "./telegram-bot.js";

const { adViews, clientIps, mesobeWallets, referrals, rewardEvents } = schema;

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export async function recordReferral(inviteeId: string, referrerId: string) {
  if (inviteeId === referrerId) return;
  await getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select({ telegramId: mesobeWallets.telegramId })
      .from(mesobeWallets)
      .where(eq(mesobeWallets.telegramId, inviteeId));
    if (existing) return;
    await tx
      .insert(referrals)
      .values({
        inviteeTelegramId: inviteeId,
        referrerTelegramId: referrerId,
        createdAt: Date.now(),
      })
      .onConflictDoNothing();
  });
}

export async function recordRequestIp(telegramId: string, event: H3Event) {
  const ip = getRequestIP(event, { xForwardedFor: true });
  if (!ip) return;
  const now = Date.now();
  await getDb()
    .insert(clientIps)
    .values({ telegramId, ip, lastSeenAt: now })
    .onConflictDoUpdate({
      target: [clientIps.telegramId, clientIps.ip],
      set: { lastSeenAt: now },
    });
}

export async function creditReferralIfQualified(
  tx: Tx,
  inviteeId: string,
  now: number,
) {
  const [referral] = await tx
    .select({ referrerTelegramId: referrals.referrerTelegramId })
    .from(referrals)
    .where(
      and(
        eq(referrals.inviteeTelegramId, inviteeId),
        isNull(referrals.qualifiedAt),
        isNull(referrals.blockedReason),
      ),
    );
  if (!referral) return;

  const [watchedRow] = await tx
    .select({ watched: count() })
    .from(adViews)
    .where(
      and(
        eq(adViews.telegramId, inviteeId),
        eq(adViews.status, "credited"),
        ne(adViews.adType, "spin"),
      ),
    );
  if ((watchedRow?.watched ?? 0) < REFERRAL_QUALIFY_ADS) return;

  const inviteeIps = tx
    .select({ ip: clientIps.ip })
    .from(clientIps)
    .where(eq(clientIps.telegramId, inviteeId));
  const [shared] = await tx
    .select({ shared: count() })
    .from(clientIps)
    .where(
      and(
        ne(clientIps.telegramId, inviteeId),
        inArray(clientIps.ip, inviteeIps),
        or(
          eq(clientIps.telegramId, referral.referrerTelegramId),
          inArray(
            clientIps.telegramId,
            tx
              .select({ id: referrals.inviteeTelegramId })
              .from(referrals)
              .where(ne(referrals.inviteeTelegramId, inviteeId)),
          ),
        ),
      ),
    );
  if ((shared?.shared ?? 0) > 0) {
    await tx
      .update(referrals)
      .set({ blockedReason: "shared_ip" })
      .where(eq(referrals.inviteeTelegramId, inviteeId));
    return;
  }

  const [claimed] = await tx
    .update(referrals)
    .set({ qualifiedAt: now })
    .where(
      and(
        eq(referrals.inviteeTelegramId, inviteeId),
        isNull(referrals.qualifiedAt),
        isNull(referrals.blockedReason),
      ),
    )
    .returning({ referrerTelegramId: referrals.referrerTelegramId });
  if (!claimed) return;

  await tx.insert(rewardEvents).values({
    id: crypto.randomUUID(),
    eventKey: `referral:${inviteeId}`,
    telegramId: claimed.referrerTelegramId,
    adType: "referral",
    source: "referral",
    amount: REFERRAL_REWARD_MESOBE,
    createdAt: now,
  });
  await tx
    .insert(mesobeWallets)
    .values({ telegramId: claimed.referrerTelegramId, balance: REFERRAL_REWARD_MESOBE })
    .onConflictDoUpdate({
      target: mesobeWallets.telegramId,
      set: { balance: sql`${mesobeWallets.balance} + ${REFERRAL_REWARD_MESOBE}` },
    });
}

export async function creditReferrerCommission(
  tx: Tx,
  inviteeId: string,
  amount: number,
  sourceKey: string,
) {
  const commission = Math.floor((amount * REFERRAL_COMMISSION_PERCENT) / 100);
  if (commission <= 0) return;

  const [referral] = await tx
    .select({ referrerTelegramId: referrals.referrerTelegramId })
    .from(referrals)
    .where(
      and(
        eq(referrals.inviteeTelegramId, inviteeId),
        isNotNull(referrals.qualifiedAt),
        isNull(referrals.blockedReason),
      ),
    );
  if (!referral) return;

  const now = Date.now();
  await tx.insert(rewardEvents).values({
    id: crypto.randomUUID(),
    eventKey: `commission:${sourceKey}`,
    telegramId: referral.referrerTelegramId,
    adType: "commission",
    source: "commission",
    amount: commission,
    createdAt: now,
  });
  await tx
    .insert(mesobeWallets)
    .values({ telegramId: referral.referrerTelegramId, balance: commission })
    .onConflictDoUpdate({
      target: mesobeWallets.telegramId,
      set: { balance: sql`${mesobeWallets.balance} + ${commission}` },
    });
}

export async function getReferralOverview(telegramId: string) {
  const profile = await getBotProfile();
  if (!profile.username) throw new Error("Bot has no username.");

  const [stats] = await getDb()
    .select({
      invited: count(),
      active: count(referrals.qualifiedAt),
    })
    .from(referrals)
    .where(
      and(
        eq(referrals.referrerTelegramId, telegramId),
        isNull(referrals.blockedReason),
      ),
    );
  const [earned] = await getDb()
    .select({
      total: sql<number>`coalesce(sum(${rewardEvents.amount}), 0)`,
    })
    .from(rewardEvents)
    .where(
      and(
        eq(rewardEvents.telegramId, telegramId),
        eq(rewardEvents.source, "referral"),
      ),
    );

  return {
    inviteLink: `https://t.me/${profile.username}?start=ref_${telegramId}`,
    rewardMesobe: REFERRAL_REWARD_MESOBE,
    qualifyAds: REFERRAL_QUALIFY_ADS,
    invited: Number(stats?.invited ?? 0),
    active: Number(stats?.active ?? 0),
    earnedMesobe: Number(earned?.total ?? 0),
  };
}
