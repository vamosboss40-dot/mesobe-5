import { createHash, timingSafeEqual } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";

import { MESOBE_PER_AD } from "../../shared/economics.js";
import { getDb, schema } from "../db.js";
import { isAdProviderEnabled } from "./ad-provider-settings.js";
import { creditReferrerCommission } from "./referrals.js";

const PROJECT_ID = "10111";
const { mesobeWallets, rewardEvents } = schema;

export type GigaHubRewardClaim = {
  rewardId: string;
  userId: string;
  projectId: string;
  amount: number;
  hash: string;
};

function digest(value: string) {
  return createHash("sha1").update(value).digest("hex");
}

function matchesHash(provided: string, expected: string) {
  const received = Buffer.from(provided, "hex");
  const wanted = Buffer.from(expected, "hex");
  return received.length === wanted.length && timingSafeEqual(received, wanted);
}

export async function creditGigaHubReward(
  claim: GigaHubRewardClaim,
  authenticatedTelegramId: string,
) {
  const configuredSecret = process.env.GIGAHUB_REWARD_SECRET; // config-ok: deploy secret
  if (!configuredSecret?.trim()) {
    return { credited: false, reason: "secret_not_configured" };
  }
  const secret = configuredSecret.trim();
  if (claim.userId !== authenticatedTelegramId) {
    return { credited: false, reason: "user_mismatch" };
  }
  if (claim.projectId !== PROJECT_ID) {
    return { credited: false, reason: "project_mismatch" };
  }
  if (!Number.isFinite(claim.amount) || claim.amount <= 0) {
    return { credited: false, reason: "invalid_amount" };
  }

  const rewardId = claim.rewardId;
  const eventKey = `gigahub:${PROJECT_ID}:${rewardId}`;
  const expectedHash = digest(
    `${claim.userId}:${claim.projectId}:${rewardId}:${claim.amount}:${secret}`,
  );
  if (!matchesHash(claim.hash, expectedHash)) {
    return { credited: false, reason: "invalid_hash" };
  }
  if (!(await isAdProviderEnabled("gigahub"))) {
    return { credited: false, reason: "provider_disabled" };
  }

  const confirmationHash = digest(
    `${claim.userId}:${claim.projectId}:${rewardId}:${claim.amount}:confirm:${secret}`,
  );
  return getDb().transaction(async (tx) => {
    const [event] = await tx
      .insert(rewardEvents)
      .values({
        id: crypto.randomUUID(),
        eventKey,
        telegramId: authenticatedTelegramId,
        adType: "gigahub",
        source: "gigahub",
        amount: MESOBE_PER_AD,
        createdAt: Date.now(),
      })
      .onConflictDoNothing({ target: rewardEvents.eventKey })
      .returning({ eventKey: rewardEvents.eventKey });

    if (!event) {
      const [existing] = await tx
        .select({ telegramId: rewardEvents.telegramId })
        .from(rewardEvents)
        .where(
          and(
            eq(rewardEvents.eventKey, eventKey),
            eq(rewardEvents.source, "gigahub"),
          ),
        );
      if (existing?.telegramId !== authenticatedTelegramId) {
        return { credited: false, reason: "reward_id_conflict" };
      }
      return { credited: false, reason: "duplicate", confirmationHash };
    }

    await tx
      .insert(mesobeWallets)
      .values({ telegramId: authenticatedTelegramId, balance: MESOBE_PER_AD })
      .onConflictDoUpdate({
        target: mesobeWallets.telegramId,
        set: { balance: sql`${mesobeWallets.balance} + ${MESOBE_PER_AD}` },
      });
    await creditReferrerCommission(
      tx,
      authenticatedTelegramId,
      MESOBE_PER_AD,
      eventKey,
    );
    return { credited: true, amount: MESOBE_PER_AD, confirmationHash };
  });
}
