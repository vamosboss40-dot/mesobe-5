import { and, eq, gt, sql } from "drizzle-orm";

import { MESOBE_PER_AD } from "../../shared/economics.js";
import { MONETAG_ZONE_ID } from "../../shared/monetag.js";
import { getDb, schema } from "../db.js";
import { isAdProviderEnabled } from "./ad-provider-settings.js";
import { json } from "./mesobe.js";
import { creditReferrerCommission } from "./referrals.js";

const { adViews, mesobeWallets, rewardEvents } = schema;
const WINDOW_MS = 12 * 60 * 60 * 1000;
const SESSION_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 15 * 1000;
const DAILY_CAP = 25;

export async function startMonetagSession(telegramId: string) {
  if (!(await isAdProviderEnabled("monetag"))) {
    return json({ error: "Mesob Ad2 is currently disabled." }, 503);
  }

  const now = Date.now();
  const [pending] = await getDb()
    .select({ id: adViews.id, expiresAt: adViews.expiresAt })
    .from(adViews)
    .where(
      and(
        eq(adViews.telegramId, telegramId),
        eq(adViews.adType, "monetag"),
        eq(adViews.status, "pending"),
      ),
    );
  if (pending && pending.expiresAt > now) {
    return json({ sessionId: pending.id });
  }
  if (pending) {
    await getDb()
      .update(adViews)
      .set({ status: "cancelled" })
      .where(eq(adViews.id, pending.id));
  }

  const credited = await getDb()
    .select({ creditedAt: adViews.creditedAt })
    .from(adViews)
    .where(
      and(
        eq(adViews.telegramId, telegramId),
        eq(adViews.adType, "monetag"),
        eq(adViews.status, "credited"),
        gt(adViews.creditedAt, now - WINDOW_MS),
      ),
    )
    .orderBy(adViews.creditedAt);
  if (credited.length >= DAILY_CAP) {
    return json({ error: "You reached the 12h limit for Mesob Ad2 ads." }, 429);
  }
  const lastCreditedAt = credited[credited.length - 1]?.creditedAt ?? 0;
  if (now - lastCreditedAt < COOLDOWN_MS) {
    return json(
      { error: "Please wait 15 seconds before the next Mesob Ad2 ad." },
      429,
    );
  }

  const sessionId = crypto.randomUUID();
  await getDb()
    .insert(adViews)
    .values({
      id: sessionId,
      telegramId,
      adType: "monetag",
      status: "pending",
      reward: MESOBE_PER_AD,
      createdAt: now,
      expiresAt: now + SESSION_MS,
    });
  return json({ sessionId });
}

export async function creditMonetagReward(input: {
  sessionId: string;
  zoneId: string;
  rewardEventType: string;
}) {
  if (input.zoneId !== MONETAG_ZONE_ID || input.rewardEventType !== "valued") {
    return { credited: false, reason: "not_valued" };
  }
  if (!(await isAdProviderEnabled("monetag"))) {
    return { credited: false, reason: "provider_disabled" };
  }

  const now = Date.now();
  return getDb().transaction(async (tx) => {
    const [view] = await tx
      .update(adViews)
      .set({ status: "credited", creditedAt: now })
      .where(
        and(
          eq(adViews.id, input.sessionId),
          eq(adViews.adType, "monetag"),
          eq(adViews.status, "pending"),
          gt(adViews.expiresAt, now),
        ),
      )
      .returning({ telegramId: adViews.telegramId, reward: adViews.reward });
    if (!view) return { credited: false, reason: "session_missing_or_used" };

    await tx.insert(rewardEvents).values({
      id: crypto.randomUUID(),
      eventKey: viewEventKey(input.sessionId),
      telegramId: view.telegramId,
      adType: "monetag",
      source: "monetag",
      amount: view.reward,
      createdAt: now,
    });
    await tx
      .insert(mesobeWallets)
      .values({ telegramId: view.telegramId, balance: view.reward })
      .onConflictDoUpdate({
        target: mesobeWallets.telegramId,
        set: { balance: sql`${mesobeWallets.balance} + ${view.reward}` },
      });
    await creditReferrerCommission(
      tx,
      view.telegramId,
      view.reward,
      input.sessionId,
    );
    return { credited: true, amount: view.reward };
  });
}

function viewEventKey(sessionId: string) {
  return `monetag:${sessionId}`;
}
