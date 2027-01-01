import { and, eq, gt, sql } from "drizzle-orm";

import { MESOBE_PER_AD } from "../../shared/economics.js";
import { ONCLICKA_SPOT_ID } from "../../shared/onclicka.js";
import { getDb, schema } from "../db.js";
import { isAdProviderEnabled } from "./ad-provider-settings.js";
import { json } from "./mesobe.js";
import { creditReferrerCommission } from "./referrals.js";

const SESSION_MS = 10 * 60 * 1000;
const WINDOW_MS = 12 * 60 * 60 * 1000;
const COOLDOWN_MS = 5 * 60 * 1000;
const DAILY_CAP = 25;

const { adViews, mesobeWallets, rewardEvents } = schema;

export async function startOnclickaSession(
  telegramId: string,
  cancelSessionId?: string,
) {
  if (!(await isAdProviderEnabled("onclicka"))) {
    return json({ error: "Mesob Ad4 is currently disabled." }, 503);
  }
  if (!process.env.ONCLICKA_POSTBACK_SECRET?.trim()) {
    return json(
      { error: "Mesob Ad4 reward confirmation is not configured." },
      503,
    );
  }

  const db = getDb();
  if (cancelSessionId) {
    await db
      .update(adViews)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(adViews.id, cancelSessionId),
          eq(adViews.telegramId, telegramId),
          eq(adViews.adType, "onclicka"),
          eq(adViews.status, "pending"),
        ),
      );
    return json({ ok: true });
  }

  const now = Date.now();
  const [pending] = await db
    .select({ id: adViews.id, expiresAt: adViews.expiresAt })
    .from(adViews)
    .where(
      and(
        eq(adViews.telegramId, telegramId),
        eq(adViews.adType, "onclicka"),
        eq(adViews.status, "pending"),
      ),
    );
  if (pending && pending.expiresAt > now) {
    return json({ sessionId: pending.id });
  }
  if (pending) {
    await db
      .update(adViews)
      .set({ status: "cancelled" })
      .where(eq(adViews.id, pending.id));
  }

  const credited = await db
    .select({ creditedAt: adViews.creditedAt })
    .from(adViews)
    .where(
      and(
        eq(adViews.telegramId, telegramId),
        eq(adViews.adType, "onclicka"),
        eq(adViews.status, "credited"),
        gt(adViews.creditedAt, now - WINDOW_MS),
      ),
    )
    .orderBy(adViews.creditedAt);
  if (credited.length >= DAILY_CAP) {
    return json({ error: "You reached the 12h limit for Mesob Ad4." }, 429);
  }
  const lastCreditedAt = credited[credited.length - 1]?.creditedAt ?? 0;
  if (now - lastCreditedAt < COOLDOWN_MS) {
    return json(
      { error: "Please wait before watching another Mesob Ad4 ad." },
      429,
    );
  }

  const sessionId = crypto.randomUUID();
  await db.insert(adViews).values({
    id: sessionId,
    telegramId,
    adType: "onclicka",
    status: "pending",
    reward: MESOBE_PER_AD,
    createdAt: now,
    expiresAt: now + SESSION_MS,
  });
  return json({ sessionId });
}

export async function creditOnclickaReward(telegramId: string, spotId: number) {
  if (spotId !== ONCLICKA_SPOT_ID) {
    return { credited: false, reason: "invalid_spot" };
  }
  if (!(await isAdProviderEnabled("onclicka"))) {
    return { credited: false, reason: "provider_disabled" };
  }

  const now = Date.now();
  const db = getDb();
  return db.transaction(async (tx) => {
    const recent = await tx
      .select({ id: adViews.id })
      .from(adViews)
      .where(
        and(
          eq(adViews.telegramId, telegramId),
          eq(adViews.adType, "onclicka"),
          eq(adViews.status, "credited"),
          gt(adViews.creditedAt, now - COOLDOWN_MS),
        ),
      )
      .limit(1);
    if (recent.length > 0) return { credited: false, reason: "cooldown" };

    const [view] = await tx
      .update(adViews)
      .set({ status: "credited", creditedAt: now })
      .where(
        and(
          eq(adViews.telegramId, telegramId),
          eq(adViews.adType, "onclicka"),
          eq(adViews.status, "pending"),
          gt(adViews.expiresAt, now),
        ),
      )
      .returning({ id: adViews.id, reward: adViews.reward });
    if (!view) return { credited: false, reason: "no_pending_session" };

    const eventKey = `onclicka:${view.id}`;
    const [event] = await tx
      .insert(rewardEvents)
      .values({
        id: crypto.randomUUID(),
        eventKey,
        telegramId,
        adType: "onclicka",
        source: "onclicka",
        amount: view.reward,
        createdAt: now,
      })
      .onConflictDoNothing({ target: rewardEvents.eventKey })
      .returning({ eventKey: rewardEvents.eventKey });
    if (!event) return { credited: false, reason: "duplicate" };

    await tx
      .insert(mesobeWallets)
      .values({ telegramId, balance: view.reward })
      .onConflictDoUpdate({
        target: mesobeWallets.telegramId,
        set: { balance: sql`${mesobeWallets.balance} + ${view.reward}` },
      });
    await creditReferrerCommission(tx, telegramId, view.reward, eventKey);
    return { credited: true, amount: view.reward };
  });
}
