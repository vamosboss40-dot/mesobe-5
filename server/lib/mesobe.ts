import { createHmac, timingSafeEqual } from "node:crypto";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  sql,
} from "drizzle-orm";

import type { AdType, MesobeStatus } from "../../shared/adsgram.js";
import { ETB_PER_MESOBE, MESOBE_PER_AD } from "../../shared/economics.js";
import { SPIN_UNLOCK_DAILY_CAP, utcDayStart } from "../../shared/games.js";
import { getDb, schema } from "../db.js";
import {
  getAdProviderSettings,
  isAdProviderEnabled,
} from "./ad-provider-settings.js";
import {
  creditReferralIfQualified,
  creditReferrerCommission,
} from "./referrals.js";

const { mesobeWallets, adViews, rewardEvents } = schema;

const CAP_WINDOW_MS = 12 * 60 * 60 * 1000;
const TASK_COOLDOWN_MS = 2 * 60 * 1000;
const INTERSTITIAL_COOLDOWN_MS = 15 * 1000;
const REPLAY_GAP_MS = 10 * 1000;
const INIT_DATA_MAX_AGE_S = 24 * 60 * 60;
export const ADS_REWARD_BLOCK_ID = "68801";
export const ADS_REWARD_CLICK_ERROR =
  "ክሊክ አልተረጋገጠም — ሪዋርዱ አልተጨመረም። እባክዎ ማስታወቂያውን ክሊክ ያድርጉና ከዚያ Claim ይጫኑ።";

const RULES: Record<
  AdType,
  { cap: number | null; sessionMs: number; reward: number; cooldownMs: number }
> = {
  reward: {
    cap: 25,
    sessionMs: 10 * 60 * 1000,
    reward: MESOBE_PER_AD,
    cooldownMs: 0,
  },
  int: {
    cap: 25,
    sessionMs: 10 * 60 * 1000,
    reward: MESOBE_PER_AD,
    cooldownMs: INTERSTITIAL_COOLDOWN_MS,
  },
  task: {
    cap: 25,
    sessionMs: 60 * 60 * 1000,
    reward: MESOBE_PER_AD,
    cooldownMs: 0,
  },
  spin: { cap: null, sessionMs: 10 * 60 * 1000, reward: 0, cooldownMs: 0 },
};

export const AD_TYPES = Object.keys(RULES) as AdType[];

export function adsgramConfig() {
  const blockIds = {
    reward: process.env.ADSGRAM_REWARD_BLOCK_ID?.trim() ?? "", // config-ok: deploy setting
    int: process.env.ADSGRAM_INT_BLOCK_ID?.trim() ?? "", // config-ok: deploy setting
    task: process.env.ADSGRAM_TASK_BLOCK_ID?.trim() ?? "", // config-ok: deploy setting
    spin: process.env.ADSGRAM_SPIN_BLOCK_ID?.trim() ?? "", // config-ok: deploy setting
  };
  const configuredGateId = process.env.ADSGRAM_GATE_BLOCK_ID?.trim() ?? ""; // config-ok: non-rewarding placement
  const normalizeBlockId = (blockId: string) =>
    blockId.replace(/^(?:int-|task-)/, "");
  const actionGateBlockId = Object.values(blockIds).some(
    (blockId) =>
      normalizeBlockId(blockId) === normalizeBlockId(configuredGateId),
  )
    ? ""
    : configuredGateId;

  return {
    blockIds,
    actionGateBlockId,
    debug: process.env.ADSGRAM_DEBUG === "true", // config-ok: deploy setting
  };
}

export function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Telegram user id from signed Mini App initData, or an error Response. */
export function requireTelegramUser(request: {
  headers: Headers;
}): string | Response {
  const botToken = process.env.TELEGRAM_BOT_TOKEN; // config-ok: deploy secret
  if (!botToken) return json({ error: "Rewards are not set up yet." }, 503);

  const denied = json({ error: "Open this app from Telegram to earn." }, 401);
  const params = new URLSearchParams(
    request.headers.get("x-telegram-init-data") ?? "",
  );
  const hash = params.get("hash");
  if (!hash) return denied;
  params.delete("hash");

  const checkString = [...params]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("\n");
  const key = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", key).update(checkString).digest("hex");
  if (!safeEqual(hash, expected)) return denied;

  const age = Date.now() / 1000 - Number(params.get("auth_date"));
  if (!(age < INIT_DATA_MAX_AGE_S)) return denied;

  try {
    const id = JSON.parse(params.get("user") ?? "")?.id;
    return Number.isSafeInteger(id) ? String(id) : denied;
  } catch {
    return denied;
  }
}

async function getWallet(telegramId: string) {
  const db = getDb();
  await db.insert(mesobeWallets).values({ telegramId }).onConflictDoNothing();
  const [wallet] = await db
    .select()
    .from(mesobeWallets)
    .where(eq(mesobeWallets.telegramId, telegramId));
  return wallet!;
}

export async function spinUnlocksToday(telegramId: string, now: number) {
  const [row] = await getDb()
    .select({ total: count() })
    .from(adViews)
    .where(
      and(
        eq(adViews.telegramId, telegramId),
        eq(adViews.adType, "spin"),
        eq(adViews.status, "credited"),
        gte(adViews.creditedAt, utcDayStart(now)),
      ),
    );
  return row?.total ?? 0;
}

async function recentCredits(telegramId: string, adType: AdType, now: number) {
  return getDb()
    .select({ creditedAt: adViews.creditedAt })
    .from(adViews)
    .where(
      and(
        eq(adViews.telegramId, telegramId),
        eq(adViews.adType, adType),
        gt(adViews.creditedAt, now - CAP_WINDOW_MS),
      ),
    )
    .orderBy(asc(adViews.creditedAt));
}

export async function getStatus(
  telegramId: string,
  sessionId?: string,
): Promise<MesobeStatus> {
  const now = Date.now();
  const { blockIds, debug, actionGateBlockId } = adsgramConfig();
  const adProviders = await getAdProviderSettings();
  const wallet = await getWallet(telegramId);
  const [watched] = await getDb()
    .select({ total: count() })
    .from(adViews)
    .where(
      and(
        eq(adViews.telegramId, telegramId),
        eq(adViews.status, "credited"),
        ne(adViews.adType, "spin"),
      ),
    );

  const offers = {} as MesobeStatus["offers"];
  for (const adType of AD_TYPES) {
    const { cap, reward } = RULES[adType];
    const credits = await recentCredits(telegramId, adType, now);
    const full = cap !== null && credits.length >= cap;
    offers[adType] = {
      blockId: blockIds[adType],
      reward,
      cap,
      used: credits.length,
      resetsAt: full ? credits[0]!.creditedAt! + CAP_WINDOW_MS : null,
    };
  }

  let sessionStatus: string | null = null;
  if (sessionId) {
    const [view] = await getDb()
      .select({ status: adViews.status })
      .from(adViews)
      .where(
        and(eq(adViews.id, sessionId), eq(adViews.telegramId, telegramId)),
      );
    sessionStatus = view?.status ?? null;
  }

  return {
    telegramId,
    balance: wallet.balance,
    totalWatched: watched?.total ?? 0,
    debug,
    adProviders,
    serverNow: now,
    nextTaskAvailableAt: wallet.nextTaskAvailableAt,
    offers,
    actionGateBlockId,
    rate: { etbPerMesobe: ETB_PER_MESOBE },
    sessionStatus,
  };
}

export async function startSession(telegramId: string, adType: AdType) {
  const now = Date.now();
  const { cap, sessionMs, reward, cooldownMs } = RULES[adType];
  if (!(await isAdProviderEnabled("adsgram"))) {
    return json({ error: "Mesob Ad1 is currently disabled." }, 503);
  }
  const blockId = adsgramConfig().blockIds[adType];
  if (!blockId || (adType === "reward" && blockId !== ADS_REWARD_BLOCK_ID)) {
    return json({ error: "This ad is not set up yet." }, 503);
  }

  if (adType === "reward") {
    const [existing] = await getDb()
      .select({
        id: adViews.id,
        blockId: adViews.blockId,
        expiresAt: adViews.expiresAt,
      })
      .from(adViews)
      .where(
        and(
          eq(adViews.telegramId, telegramId),
          eq(adViews.adType, "reward"),
          inArray(adViews.status, ["pending", "clicked"]),
        ),
      );
    if (
      existing &&
      existing.blockId === ADS_REWARD_BLOCK_ID &&
      existing.expiresAt > now
    ) {
      return json({ sessionId: existing.id });
    }
    if (existing) {
      await getDb()
        .update(adViews)
        .set({ status: "expired" })
        .where(eq(adViews.id, existing.id));
    }
  }

  const wallet = await getWallet(telegramId);
  if (adType === "task" && wallet.nextTaskAvailableAt > now) {
    return json({ error: "Please wait for the 2-minute break to end." }, 429);
  }
  const credits = await recentCredits(telegramId, adType, now);
  if (cap !== null && credits.length >= cap) {
    return json({ error: "You reached the 12h limit for this ad." }, 429);
  }
  const last = credits[credits.length - 1]?.creditedAt ?? 0;
  if (now - last < cooldownMs) {
    return json({ error: "Please wait 15 seconds before the next ad." }, 429);
  }
  if (
    adType === "spin" &&
    (await spinUnlocksToday(telegramId, now)) >= SPIN_UNLOCK_DAILY_CAP
  ) {
    return json({ error: "You unlocked all spins for today." }, 429);
  }

  const sessionId = crypto.randomUUID();
  await getDb().transaction(async (tx) => {
    if (adType !== "reward") {
      await tx
        .update(adViews)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(adViews.telegramId, telegramId),
            eq(adViews.adType, adType),
            eq(adViews.status, "pending"),
          ),
        );
    }
    await tx.insert(adViews).values({
      id: sessionId,
      telegramId,
      adType,
      reward,
      blockId: adType === "reward" ? blockId : null,
      createdAt: now,
      expiresAt: now + sessionMs,
    });
  });
  return json({ sessionId });
}

export async function cancelSession(telegramId: string, sessionId: string) {
  await getDb()
    .update(adViews)
    .set({
      status: sql`case when ${adViews.adType} = 'reward' then 'expired' else 'cancelled' end`,
    })
    .where(
      and(
        eq(adViews.id, sessionId),
        eq(adViews.telegramId, telegramId),
        eq(adViews.status, "pending"),
      ),
    );
}

/** Credits the user's one open session of this type. Safe to call repeatedly. */
export async function markAdsRewardClicked(
  telegramId: string,
  sessionId: string,
) {
  const now = Date.now();
  const [session] = await getDb()
    .select()
    .from(adViews)
    .where(eq(adViews.id, sessionId));
  if (!session) return { credited: false, reason: "session_missing" };
  if (session.telegramId !== telegramId)
    return { credited: false, reason: "user_mismatch" };
  if (session.adType !== "reward" || session.blockId !== ADS_REWARD_BLOCK_ID) {
    return { credited: false, reason: "wrong_scope" };
  }
  if (session.status === "credited") {
    return { credited: true, reason: "already_credited" };
  }
  if (session.expiresAt <= now || session.status === "expired") {
    await getDb()
      .update(adViews)
      .set({ status: "expired" })
      .where(eq(adViews.id, sessionId));
    return { credited: false, reason: "expired" };
  }
  if (session.status !== "pending" && session.status !== "clicked") {
    return { credited: false, reason: "session_inactive" };
  }

  const [clicked] = await getDb()
    .update(adViews)
    .set({
      clickedAt: sql`coalesce(${adViews.clickedAt}, ${now})`,
      status: "clicked",
    })
    .where(
      and(
        eq(adViews.id, sessionId),
        eq(adViews.telegramId, telegramId),
        eq(adViews.adType, "reward"),
        eq(adViews.blockId, ADS_REWARD_BLOCK_ID),
        inArray(adViews.status, ["pending", "clicked"]),
        gt(adViews.expiresAt, now),
      ),
    )
    .returning({ clickedAt: adViews.clickedAt });
  if (!clicked) return { credited: false, reason: "expired" };
  return {
    ...(await finalizeAdsRewardSession(telegramId, sessionId)),
    clickedAt: clicked.clickedAt,
  };
}

export async function verifyAdsRewardCallback(
  telegramId: string,
  blockId: string,
) {
  if (
    blockId !== ADS_REWARD_BLOCK_ID ||
    adsgramConfig().blockIds.reward !== ADS_REWARD_BLOCK_ID
  ) {
    return { credited: false, reason: "block_mismatch" };
  }

  const now = Date.now();
  const [session] = await getDb()
    .select({ id: adViews.id, expiresAt: adViews.expiresAt })
    .from(adViews)
    .where(
      and(
        eq(adViews.telegramId, telegramId),
        eq(adViews.adType, "reward"),
        eq(adViews.blockId, ADS_REWARD_BLOCK_ID),
        inArray(adViews.status, ["pending", "clicked"]),
        gt(adViews.expiresAt, now),
      ),
    )
    .orderBy(desc(adViews.createdAt))
    .limit(1);
  if (!session) {
    const [expired] = await getDb()
      .update(adViews)
      .set({ status: "expired" })
      .where(
        and(
          eq(adViews.telegramId, telegramId),
          eq(adViews.adType, "reward"),
          eq(adViews.blockId, ADS_REWARD_BLOCK_ID),
          inArray(adViews.status, ["pending", "clicked"]),
          lte(adViews.expiresAt, now),
        ),
      )
      .returning({ id: adViews.id });
    return {
      credited: false,
      reason: expired ? "expired" : "session_missing",
    };
  }

  await getDb()
    .update(adViews)
    .set({
      adsgramVerifiedAt: sql`coalesce(${adViews.adsgramVerifiedAt}, ${now})`,
    })
    .where(
      and(
        eq(adViews.id, session.id),
        inArray(adViews.status, ["pending", "clicked"]),
        gt(adViews.expiresAt, now),
      ),
    );
  return finalizeAdsRewardSession(telegramId, session.id);
}

export async function claimAdsReward(telegramId: string, sessionId: string) {
  const [session] = await getDb()
    .select()
    .from(adViews)
    .where(eq(adViews.id, sessionId));
  if (!session) return { credited: false, reason: "session_missing" };
  if (session.telegramId !== telegramId)
    return { credited: false, reason: "user_mismatch" };
  if (session.adType !== "reward" || session.blockId !== ADS_REWARD_BLOCK_ID) {
    return { credited: false, reason: "wrong_scope" };
  }
  if (session.status === "credited") {
    return { credited: true, reason: "already_credited" };
  }
  if (session.expiresAt <= Date.now() || session.status === "expired") {
    await getDb()
      .update(adViews)
      .set({ status: "expired" })
      .where(eq(adViews.id, sessionId));
    return { credited: false, reason: "expired" };
  }
  if (session.clickedAt === null) {
    return { credited: false, reason: "click_missing" };
  }
  if (session.adsgramVerifiedAt === null) {
    return { credited: false, reason: "callback_pending" };
  }
  return finalizeAdsRewardSession(telegramId, sessionId);
}

async function finalizeAdsRewardSession(telegramId: string, sessionId: string) {
  const now = Date.now();
  const [session] = await getDb()
    .select()
    .from(adViews)
    .where(eq(adViews.id, sessionId));
  if (!session) return { credited: false, reason: "session_missing" };
  if (session.status === "credited") {
    return { credited: true, reason: "already_credited" };
  }
  if (session.expiresAt <= now || session.status === "expired") {
    await getDb()
      .update(adViews)
      .set({ status: "expired" })
      .where(eq(adViews.id, sessionId));
    return { credited: false, reason: "expired" };
  }
  if (session.clickedAt === null)
    return { credited: false, reason: "click_missing" };
  if (session.adsgramVerifiedAt === null)
    return { credited: false, reason: "callback_pending" };
  if (!(await isAdProviderEnabled("adsgram"))) {
    return { credited: false, reason: "provider_disabled" };
  }

  const credits = await recentCredits(telegramId, "reward", now);
  const last = credits[credits.length - 1]?.creditedAt ?? 0;
  if (now - last < REPLAY_GAP_MS)
    return { credited: false, reason: "cooldown" };
  if (credits.length >= RULES.reward.cap!)
    return { credited: false, reason: "cap_reached" };

  return getDb().transaction(async (tx) => {
    const [view] = await tx
      .update(adViews)
      .set({ status: "credited", creditedAt: now })
      .where(
        and(
          eq(adViews.id, sessionId),
          eq(adViews.telegramId, telegramId),
          eq(adViews.adType, "reward"),
          eq(adViews.blockId, ADS_REWARD_BLOCK_ID),
          eq(adViews.status, "clicked"),
          gt(adViews.expiresAt, now),
          isNotNull(adViews.clickedAt),
          isNotNull(adViews.adsgramVerifiedAt),
        ),
      )
      .returning({ id: adViews.id, reward: adViews.reward });
    if (!view) return { credited: false, reason: "session_already_used" };

    await tx.insert(rewardEvents).values({
      id: crypto.randomUUID(),
      eventKey: view.id,
      telegramId,
      adType: "reward",
      source: "adsgram",
      amount: view.reward,
      createdAt: now,
    });
    await tx
      .update(mesobeWallets)
      .set({ balance: sql`${mesobeWallets.balance} + ${view.reward}` })
      .where(eq(mesobeWallets.telegramId, telegramId));
    await creditReferrerCommission(tx, telegramId, view.reward, view.id);
    await creditReferralIfQualified(tx, telegramId, now);
    return { credited: true, reason: "credited" };
  });
}

export async function creditPendingView(
  telegramId: string,
  adType: AdType,
  source: "adsgram" | "debug" | "client",
) {
  if (adType === "reward") return false;
  const now = Date.now();
  const { cap, cooldownMs } = RULES[adType];
  if (!(await isAdProviderEnabled("adsgram"))) return false;
  const credits = await recentCredits(telegramId, adType, now);
  const last = credits[credits.length - 1]?.creditedAt ?? 0;
  if (now - last < REPLAY_GAP_MS) return false;
  if (now - last < cooldownMs) return false;
  if (cap !== null && credits.length >= cap) return false;
  if (
    adType === "spin" &&
    (await spinUnlocksToday(telegramId, now)) >= SPIN_UNLOCK_DAILY_CAP
  ) {
    return false;
  }

  return getDb().transaction(async (tx) => {
    const [view] = await tx
      .update(adViews)
      .set({ status: "credited", creditedAt: now })
      .where(
        and(
          eq(adViews.telegramId, telegramId),
          eq(adViews.adType, adType),
          eq(adViews.status, "pending"),
          gt(adViews.expiresAt, now),
        ),
      )
      .returning({ id: adViews.id, reward: adViews.reward });
    if (!view) return false;

    if (adType === "spin") return true;

    await tx.insert(rewardEvents).values({
      id: crypto.randomUUID(),
      eventKey: view.id,
      telegramId,
      adType,
      source,
      amount: view.reward,
      createdAt: now,
    });

    await tx
      .update(mesobeWallets)
      .set({
        balance: sql`${mesobeWallets.balance} + ${view.reward}`,
        ...(adType === "task"
          ? { nextTaskAvailableAt: now + TASK_COOLDOWN_MS }
          : {}),
      })
      .where(eq(mesobeWallets.telegramId, telegramId));
    await creditReferrerCommission(tx, telegramId, view.reward, view.id);
    await creditReferralIfQualified(tx, telegramId, now);
    return true;
  });
}
