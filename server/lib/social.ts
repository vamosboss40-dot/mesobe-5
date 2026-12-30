import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";

import { CHANNEL_JOIN_REWARD_MESOBE } from "../../shared/economics.js";
import { getDb, schema } from "../db.js";
import { json } from "./mesobe.js";
import { takeRateLimit } from "./rate-limit.js";
import { creditReferrerCommission } from "./referrals.js";
import {
  getBotId,
  getChat,
  getChatMemberStatus,
  TelegramApiError,
} from "./telegram-bot.js";

const {
  campaignDeposits,
  campaignRefunds,
  campaignReports,
  mesobeWallets,
  rewardEvents,
  socialCampaigns,
  socialTaskClaims,
  telegramBlocklist,
} = schema;

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const OWNER_ROLES = ["creator", "administrator"];
export const JOIN_ROLES = ["creator", "administrator", "member"];
const CHAT_TYPES = ["channel", "supergroup"];
const REPORT_FLAG_THRESHOLD = 3;
const VERIFY_LIMIT = 10;
const VERIFY_WINDOW_MS = 60 * 1000;

export class SocialError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterSec?: number,
  ) {
    super(message);
  }
}

class Skip extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

export function platformFeePercent() {
  const value = Number(process.env.SOCIAL_PLATFORM_FEE_PERCENT ?? 10); // config-ok: deploy setting
  return Number.isInteger(value) && value >= 0 && value <= 50 ? value : 10;
}

export async function respond(run: () => Promise<unknown>) {
  try {
    return json(await run());
  } catch (error) {
    if (error instanceof SocialError) {
      return json(
        { error: error.message },
        error.status,
        error.retryAfterSec
          ? { "retry-after": String(error.retryAfterSec) }
          : {},
      );
    }
    console.error("[social] unexpected error", error);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
}

async function assertNotBlocked(telegramId: string) {
  const [blocked] = await getDb()
    .select({ telegramId: telegramBlocklist.telegramId })
    .from(telegramBlocklist)
    .where(eq(telegramBlocklist.telegramId, telegramId));
  if (blocked) {
    throw new SocialError("This account cannot use channel tasks.", 403);
  }
}

async function ensureWallet(tx: Tx, telegramId: string) {
  await tx.insert(mesobeWallets).values({ telegramId }).onConflictDoNothing();
}

async function writeLedger(
  tx: Tx,
  entry: {
    eventKey: string;
    telegramId: string;
    adType: string;
    source: string;
    amount: number;
  },
) {
  await tx.insert(rewardEvents).values({
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    ...entry,
  });
}

export function normalizeChatRef(input: string) {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/^t\.me\//, "")
    .replace(/^@/, "");
  if (/^-?\d+$/.test(cleaned)) return cleaned;
  if (/^[A-Za-z][A-Za-z0-9_]{4,}$/.test(cleaned)) return `@${cleaned}`;
  throw new SocialError("Enter a channel @username or numeric chat ID.", 400);
}

async function statusOrNull(chatId: string, userId: string) {
  try {
    return await getChatMemberStatus(chatId, userId);
  } catch (error) {
    if (error instanceof TelegramApiError) return null;
    throw error;
  }
}

export function normalizeBotRef(input: string) {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/^t\.me\//, "")
    .replace(/^@/, "");
  if (/^[A-Za-z][A-Za-z0-9_]{3,}bot$/i.test(cleaned)) return cleaned;
  throw new SocialError("Enter a bot username that ends with 'bot'.", 400);
}

export async function createCampaign(
  owner: string,
  input: { kind?: "channel" | "bot"; chat: string; targetJoins: number },
) {
  await assertNotBlocked(owner);
  const escrow = CHANNEL_JOIN_REWARD_MESOBE * input.targetJoins;
  const needed = escrow + Math.floor((escrow * platformFeePercent()) / 100);
  const [wallet] = await getDb()
    .select({ balance: mesobeWallets.balance })
    .from(mesobeWallets)
    .where(eq(mesobeWallets.telegramId, owner));
  if ((wallet?.balance ?? 0) < needed) {
    throw new SocialError(
      `You need ${needed} MESOBE to create this task. Top up, then swap to MESOBE.`,
      402,
    );
  }
  if (input.kind === "bot") {
    const username = normalizeBotRef(input.chat);
    const [campaign] = await getDb()
      .insert(socialCampaigns)
      .values({
        id: crypto.randomUUID(),
        ownerTelegramId: owner,
        kind: "bot",
        chatId: null,
        chatTitle: `@${username}`,
        chatUsername: username,
        rewardPerJoin: CHANNEL_JOIN_REWARD_MESOBE,
        targetJoins: input.targetJoins,
        feePercent: platformFeePercent(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
      .returning();
    return campaign!;
  }

  const ref = normalizeChatRef(input.chat);

  const chat = await getChat(ref).catch(() => {
    throw new SocialError(
      "Could not find that channel. Add the bot as an admin of the channel first.",
      400,
    );
  });
  if (!CHAT_TYPES.includes(chat.type)) {
    throw new SocialError(
      "Only channels and groups can be used for tasks.",
      400,
    );
  }

  const chatId = String(chat.id);
  const botId = String(
    await getBotId().catch(() => {
      throw new SocialError(
        "Telegram is unavailable. Try again in a moment.",
        502,
      );
    }),
  );
  if ((await statusOrNull(chatId, botId)) !== "administrator") {
    throw new SocialError(
      "Make the bot an admin of the channel before creating a task.",
      400,
    );
  }
  if (!OWNER_ROLES.includes((await statusOrNull(chatId, owner)) ?? "")) {
    throw new SocialError(
      "Only an admin or creator of this channel can create a task for it.",
      403,
    );
  }

  const now = Date.now();
  const [campaign] = await getDb()
    .insert(socialCampaigns)
    .values({
      id: crypto.randomUUID(),
      ownerTelegramId: owner,
      chatId,
      chatTitle: chat.title ?? ref,
      chatUsername: chat.username ?? null,
      rewardPerJoin: CHANNEL_JOIN_REWARD_MESOBE,
      targetJoins: input.targetJoins,
      feePercent: platformFeePercent(),
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return campaign!;
}

export async function fundCampaign(owner: string, id: string) {
  await assertNotBlocked(owner);
  return getDb().transaction(async (tx) => {
    const [campaign] = await tx
      .select()
      .from(socialCampaigns)
      .where(
        and(
          eq(socialCampaigns.id, id),
          eq(socialCampaigns.ownerTelegramId, owner),
        ),
      );
    if (!campaign) throw new SocialError("Campaign not found.", 404);

    const escrow = campaign.rewardPerJoin * campaign.targetJoins;
    const fee = Math.floor((escrow * campaign.feePercent) / 100);
    const debit = escrow + fee;
    const now = Date.now();

    const [funded] = await tx
      .update(socialCampaigns)
      .set({
        status: "active",
        escrowTotal: escrow,
        escrowRemaining: escrow,
        feeAmount: fee,
        updatedAt: now,
      })
      .where(
        and(eq(socialCampaigns.id, id), eq(socialCampaigns.status, "draft")),
      )
      .returning();
    if (!funded) throw new SocialError("This campaign is already funded.", 409);

    await ensureWallet(tx, owner);
    const [wallet] = await tx
      .update(mesobeWallets)
      .set({ balance: sql`${mesobeWallets.balance} - ${debit}` })
      .where(
        and(
          eq(mesobeWallets.telegramId, owner),
          gte(mesobeWallets.balance, debit),
        ),
      )
      .returning({ balance: mesobeWallets.balance });
    if (!wallet) {
      throw new SocialError(
        `You need ${debit} MESOBE to fund this task. Top up, then swap to MESOBE.`,
        402,
      );
    }

    await tx.insert(campaignDeposits).values({
      id: crypto.randomUUID(),
      campaignId: id,
      telegramId: owner,
      amount: debit,
      feeAmount: fee,
      createdAt: now,
    });
    await writeLedger(tx, {
      eventKey: `campaign-fund:${id}`,
      telegramId: owner,
      adType: "campaign",
      source: "escrow",
      amount: -debit,
    });
    return funded;
  });
}

const TRANSITIONS = {
  pause: { from: ["active"], to: "paused" },
  resume: { from: ["paused"], to: "active" },
  cancel: { from: ["draft", "active", "paused"], to: "cancelled" },
} as const;

export async function changeCampaignStatus(
  owner: string,
  id: string,
  action: keyof typeof TRANSITIONS,
) {
  const transition = TRANSITIONS[action];
  const [campaign] = await getDb()
    .update(socialCampaigns)
    .set({ status: transition.to, updatedAt: Date.now() })
    .where(
      and(
        eq(socialCampaigns.id, id),
        eq(socialCampaigns.ownerTelegramId, owner),
        inArray(socialCampaigns.status, [...transition.from]),
      ),
    )
    .returning();
  if (!campaign) {
    throw new SocialError(
      "That action is not available for this campaign.",
      409,
    );
  }
  return campaign;
}

export async function claimRefund(owner: string, id: string) {
  return getDb().transaction(async (tx) => {
    const [campaign] = await tx
      .select()
      .from(socialCampaigns)
      .where(
        and(
          eq(socialCampaigns.id, id),
          eq(socialCampaigns.ownerTelegramId, owner),
        ),
      );
    if (!campaign) throw new SocialError("Campaign not found.", 404);
    if (!["completed", "cancelled"].includes(campaign.status)) {
      throw new SocialError(
        "Refunds open when the task completes or is cancelled.",
        409,
      );
    }

    const amount = campaign.escrowRemaining;
    if (amount <= 0) throw new SocialError("Nothing to refund.", 409);

    const [drained] = await tx
      .update(socialCampaigns)
      .set({ escrowRemaining: 0, updatedAt: Date.now() })
      .where(
        and(
          eq(socialCampaigns.id, id),
          eq(socialCampaigns.escrowRemaining, amount),
        ),
      )
      .returning({ id: socialCampaigns.id });
    if (!drained) throw new SocialError("Refund already claimed.", 409);

    const now = Date.now();
    await tx.insert(campaignRefunds).values({
      id: crypto.randomUUID(),
      campaignId: id,
      telegramId: owner,
      amount,
      createdAt: now,
    });
    await ensureWallet(tx, owner);
    await tx
      .update(mesobeWallets)
      .set({ balance: sql`${mesobeWallets.balance} + ${amount}` })
      .where(eq(mesobeWallets.telegramId, owner));
    await writeLedger(tx, {
      eventKey: `campaign-refund:${id}`,
      telegramId: owner,
      adType: "campaign",
      source: "escrow",
      amount,
    });
    return { refunded: amount };
  });
}

const PUBLIC_CAMPAIGN_FIELDS = {
  id: socialCampaigns.id,
  chatTitle: socialCampaigns.chatTitle,
  kind: socialCampaigns.kind,
  chatUsername: socialCampaigns.chatUsername,
  rewardPerJoin: socialCampaigns.rewardPerJoin,
  targetJoins: socialCampaigns.targetJoins,
  completedCount: socialCampaigns.completedCount,
};

export async function listActiveCampaigns(telegramId: string) {
  const db = getDb();
  const campaigns = await db
    .select(PUBLIC_CAMPAIGN_FIELDS)
    .from(socialCampaigns)
    .where(
      and(
        eq(socialCampaigns.status, "active"),
        ne(socialCampaigns.ownerTelegramId, telegramId),
      ),
    )
    .orderBy(desc(socialCampaigns.createdAt))
    .limit(50);
  if (campaigns.length === 0) return [];

  const claims = await db
    .select({ campaignId: socialTaskClaims.campaignId })
    .from(socialTaskClaims)
    .where(
      and(
        eq(socialTaskClaims.telegramId, telegramId),
        inArray(
          socialTaskClaims.campaignId,
          campaigns.map((campaign) => campaign.id),
        ),
      ),
    );
  const claimed = new Set(claims.map((claim) => claim.campaignId));
  return campaigns.map((campaign) => ({
    ...campaign,
    claimed: claimed.has(campaign.id),
  }));
}

export async function listOwnedCampaigns(owner: string) {
  const campaigns = await getDb()
    .select()
    .from(socialCampaigns)
    .where(eq(socialCampaigns.ownerTelegramId, owner))
    .orderBy(desc(socialCampaigns.createdAt))
    .limit(50);
  return { feePercent: platformFeePercent(), campaigns };
}

export async function claimJoinReward(telegramId: string, id: string) {
  await assertNotBlocked(telegramId);
  const slot = await takeRateLimit(
    `verify:${telegramId}`,
    VERIFY_LIMIT,
    VERIFY_WINDOW_MS,
  );
  if (!slot.allowed) {
    throw new SocialError(
      "Too many checks. Wait a minute and try again.",
      429,
      slot.retryAfterSec,
    );
  }

  const db = getDb();
  const [campaign] = await db
    .select()
    .from(socialCampaigns)
    .where(eq(socialCampaigns.id, id));
  if (!campaign || campaign.status !== "active") {
    throw new SocialError("This task is not available.", 409);
  }
  if (campaign.ownerTelegramId === telegramId) {
    throw new SocialError("You cannot complete your own task.", 400);
  }
  if (campaign.escrowRemaining < campaign.rewardPerJoin) {
    throw new SocialError("This task has no reward left.", 409);
  }

  const [existing] = await db
    .select({ id: socialTaskClaims.id })
    .from(socialTaskClaims)
    .where(
      and(
        eq(socialTaskClaims.campaignId, id),
        eq(socialTaskClaims.telegramId, telegramId),
      ),
    );
  if (existing) return { credited: false, reason: "already_claimed" };

  if (campaign.kind === "channel") {
    let memberStatus: string;
    try {
      memberStatus = await getChatMemberStatus(campaign.chatId!, telegramId);
    } catch {
      throw new SocialError(
        "Could not check the channel right now. Try again in a moment.",
        502,
      );
    }
    if (!JOIN_ROLES.includes(memberStatus)) {
      return { credited: false, reason: "not_member" };
    }
  }

  const reward = campaign.rewardPerJoin;
  const claimId = crypto.randomUUID();
  try {
    await db.transaction(async (tx) => {
      const [claim] = await tx
        .insert(socialTaskClaims)
        .values({
          id: claimId,
          campaignId: id,
          telegramId,
          amount: reward,
          createdAt: Date.now(),
        })
        .onConflictDoNothing()
        .returning({ id: socialTaskClaims.id });
      if (!claim) throw new Skip("already_claimed");

      const [updated] = await tx
        .update(socialCampaigns)
        .set({
          escrowRemaining: sql`${socialCampaigns.escrowRemaining} - ${reward}`,
          completedCount: sql`${socialCampaigns.completedCount} + 1`,
          updatedAt: Date.now(),
        })
        .where(
          and(
            eq(socialCampaigns.id, id),
            eq(socialCampaigns.status, "active"),
            gte(socialCampaigns.escrowRemaining, reward),
            sql`${socialCampaigns.completedCount} < ${socialCampaigns.targetJoins}`,
          ),
        )
        .returning({
          escrowRemaining: socialCampaigns.escrowRemaining,
          completedCount: socialCampaigns.completedCount,
          targetJoins: socialCampaigns.targetJoins,
        });
      if (!updated) throw new Skip("unavailable");

      if (
        updated.escrowRemaining < reward ||
        updated.completedCount >= updated.targetJoins
      ) {
        await tx
          .update(socialCampaigns)
          .set({ status: "completed", updatedAt: Date.now() })
          .where(eq(socialCampaigns.id, id));
      }

      await ensureWallet(tx, telegramId);
      await tx
        .update(mesobeWallets)
        .set({ balance: sql`${mesobeWallets.balance} + ${reward}` })
        .where(eq(mesobeWallets.telegramId, telegramId));
      await writeLedger(tx, {
        eventKey: `social:${claimId}`,
        telegramId,
        adType: "social",
        source: "telegram_join",
        amount: reward,
      });
      await creditReferrerCommission(
        tx,
        telegramId,
        reward,
        `social:${claimId}`,
      );
    });
  } catch (error) {
    if (error instanceof Skip) return { credited: false, reason: error.reason };
    throw error;
  }
  return { credited: true, reward };
}

export async function verifyJoinTask(telegramId: string, id: string) {
  await assertNotBlocked(telegramId);
  const slot = await takeRateLimit(
    `verify:${telegramId}`,
    VERIFY_LIMIT,
    VERIFY_WINDOW_MS,
  );
  if (!slot.allowed) {
    throw new SocialError(
      "Too many checks. Wait a minute and try again.",
      429,
      slot.retryAfterSec,
    );
  }

  const [campaign] = await getDb()
    .select()
    .from(socialCampaigns)
    .where(eq(socialCampaigns.id, id));
  if (!campaign || campaign.status !== "active") {
    throw new SocialError("This task is not available.", 409);
  }
  if (campaign.ownerTelegramId === telegramId) {
    throw new SocialError("You cannot complete your own task.", 400);
  }
  if (campaign.escrowRemaining < campaign.rewardPerJoin) {
    throw new SocialError("This task has no reward left.", 409);
  }

  const [existing] = await getDb()
    .select({ id: socialTaskClaims.id })
    .from(socialTaskClaims)
    .where(
      and(
        eq(socialTaskClaims.campaignId, id),
        eq(socialTaskClaims.telegramId, telegramId),
      ),
    );
  if (existing) return { verified: false, reason: "already_claimed" };
  if (campaign.kind === "bot") return { verified: true, selfReported: true };

  let memberStatus: string;
  try {
    memberStatus = await getChatMemberStatus(campaign.chatId!, telegramId);
  } catch {
    throw new SocialError(
      "Could not check the channel right now. Try again in a moment.",
      502,
    );
  }
  return JOIN_ROLES.includes(memberStatus)
    ? { verified: true, selfReported: false }
    : { verified: false, reason: "not_member" };
}

export async function reportCampaign(
  telegramId: string,
  id: string,
  reason: string,
) {
  return getDb().transaction(async (tx) => {
    const [campaign] = await tx
      .select({ id: socialCampaigns.id })
      .from(socialCampaigns)
      .where(eq(socialCampaigns.id, id));
    if (!campaign) throw new SocialError("Campaign not found.", 404);

    const [report] = await tx
      .insert(campaignReports)
      .values({
        id: crypto.randomUUID(),
        campaignId: id,
        reporterTelegramId: telegramId,
        reason,
        createdAt: Date.now(),
      })
      .onConflictDoNothing()
      .returning({ id: campaignReports.id });
    if (!report) {
      throw new SocialError("You already reported this task.", 409);
    }

    const [updated] = await tx
      .update(socialCampaigns)
      .set({ reportCount: sql`${socialCampaigns.reportCount} + 1` })
      .where(eq(socialCampaigns.id, id))
      .returning({ reportCount: socialCampaigns.reportCount });
    if (updated && updated.reportCount >= REPORT_FLAG_THRESHOLD) {
      await tx
        .update(socialCampaigns)
        .set({ status: "flagged", updatedAt: Date.now() })
        .where(
          and(
            eq(socialCampaigns.id, id),
            inArray(socialCampaigns.status, ["active", "paused"]),
          ),
        );
    }
    return { reported: true };
  });
}
