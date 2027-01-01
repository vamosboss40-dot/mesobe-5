import { and, desc, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";

import { CHANNEL_JOIN_REWARD_MESOBE } from "../../shared/economics.js";
import { getDb, schema } from "../db.js";
import { json } from "./mesobe.js";
import { takeRateLimit } from "./rate-limit.js";
import { creditReferrerCommission } from "./referrals.js";
import { getSocialTaskRewardSettings } from "./social-task-reward-settings.js";
import {
  getBotId,
  getChat,
  getChatMemberStatus,
  sendTelegramMessage,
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
  socialTaskProofUploads,
  socialTaskSubmissions,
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
  const rewards = await getSocialTaskRewardSettings();
  const reward = input.kind === "bot" ? rewards.bot : rewards.channel;
  const escrow = reward * input.targetJoins;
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
        rewardPerJoin: reward,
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
      rewardPerJoin: reward,
      targetJoins: input.targetJoins,
      feePercent: platformFeePercent(),
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return campaign!;
}

export function normalizePlatformUsername(
  input: string,
  kind: "tiktok" | "instagram",
) {
  const username = input.trim().replace(/^@/, "");
  const valid =
    kind === "tiktok"
      ? /^[A-Za-z0-9._]{2,24}$/.test(username) && !username.endsWith(".")
      : /^[A-Za-z0-9._]{1,30}$/.test(username) &&
        !username.startsWith(".") &&
        !username.endsWith(".") &&
        !username.includes("..");
  if (!valid) throw new SocialError(`Enter a valid ${kind} username.`, 400);
  return kind === "tiktok"
    ? `https://www.tiktok.com/@${username}`
    : `https://www.instagram.com/${username}/`;
}

export function normalizePlatformUrl(
  input: string,
  kind: "tiktok" | "instagram",
) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new SocialError("Enter a valid profile or post URL.", 400);
  }
  const domains = kind === "tiktok" ? ["tiktok.com"] : ["instagram.com"];
  if (
    url.protocol !== "https:" ||
    !domains.some(
      (domain) =>
        url.hostname === domain || url.hostname.endsWith(`.${domain}`),
    ) ||
    url.username ||
    url.password
  ) {
    throw new SocialError(`Enter a valid ${kind} HTTPS link.`, 400);
  }
  return url.toString();
}

export async function createExternalCampaign(
  owner: string,
  input: {
    kind: "tiktok" | "instagram";
    title: string;
    taskUrl: string;
    targetJoins: number;
  },
) {
  const taskUrl = normalizePlatformUrl(input.taskUrl, input.kind);
  const escrow = CHANNEL_JOIN_REWARD_MESOBE * input.targetJoins;
  const fee = Math.floor((escrow * platformFeePercent()) / 100);
  const debit = escrow + fee;
  const now = Date.now();
  return getDb().transaction(async (tx) => {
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

    const [campaign] = await tx
      .insert(socialCampaigns)
      .values({
        id: crypto.randomUUID(),
        ownerTelegramId: owner,
        kind: input.kind,
        chatId: null,
        chatTitle: input.title.trim(),
        chatUsername: null,
        taskUrl,
        rewardPerJoin: CHANNEL_JOIN_REWARD_MESOBE,
        targetJoins: input.targetJoins,
        feePercent: platformFeePercent(),
        feeAmount: fee,
        escrowTotal: escrow,
        escrowRemaining: escrow,
        status: "active",
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    await tx.insert(campaignDeposits).values({
      id: crypto.randomUUID(),
      campaignId: campaign!.id,
      telegramId: owner,
      amount: debit,
      feeAmount: fee,
      createdAt: now,
    });
    await writeLedger(tx, {
      eventKey: `campaign-fund:${campaign!.id}`,
      telegramId: owner,
      adType: "campaign",
      source: "escrow",
      amount: -debit,
    });
    return campaign!;
  });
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
  taskUrl: socialCampaigns.taskUrl,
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
  const submissions = await db
    .select({
      campaignId: socialTaskSubmissions.campaignId,
      status: socialTaskSubmissions.status,
    })
    .from(socialTaskSubmissions)
    .where(
      and(
        eq(socialTaskSubmissions.telegramId, telegramId),
        inArray(
          socialTaskSubmissions.campaignId,
          campaigns.map((campaign) => campaign.id),
        ),
      ),
    );
  const claimed = new Set(claims.map((claim) => claim.campaignId));
  const submissionStatus = new Map(
    submissions.map((submission) => [submission.campaignId, submission.status]),
  );
  return campaigns.map((campaign) => ({
    ...campaign,
    claimed: claimed.has(campaign.id),
    submissionStatus: submissionStatus.get(campaign.id) ?? null,
  }));
}

export async function listOwnedCampaigns(owner: string) {
  const campaigns = await getDb()
    .select()
    .from(socialCampaigns)
    .where(eq(socialCampaigns.ownerTelegramId, owner))
    .orderBy(desc(socialCampaigns.createdAt))
    .limit(50);
  return {
    feePercent: platformFeePercent(),
    rewards: await getSocialTaskRewardSettings(),
    campaigns,
  };
}

export async function listExternalCampaigns() {
  return getDb()
    .select()
    .from(socialCampaigns)
    .where(inArray(socialCampaigns.kind, ["tiktok", "instagram"]))
    .orderBy(desc(socialCampaigns.createdAt))
    .limit(100);
}

export async function submitSocialTaskProof(
  telegramId: string,
  id: string,
  input: { profileUsername: string; proofUploadId: string },
) {
  await assertNotBlocked(telegramId);
  const db = getDb();
  const [campaign] = await db
    .select()
    .from(socialCampaigns)
    .where(eq(socialCampaigns.id, id));
  if (
    !campaign ||
    campaign.status !== "active" ||
    (campaign.kind !== "tiktok" && campaign.kind !== "instagram")
  ) {
    throw new SocialError("This task is not available.", 409);
  }
  if (campaign.ownerTelegramId === telegramId) {
    throw new SocialError("You cannot complete your own task.", 400);
  }
  if (campaign.escrowRemaining < campaign.rewardPerJoin) {
    throw new SocialError("This task has no reward left.", 409);
  }
  const profileUrl = normalizePlatformUsername(
    input.profileUsername,
    campaign.kind,
  );
  return db.transaction(async (tx) => {
    const [upload] = await tx
      .select()
      .from(socialTaskProofUploads)
      .where(
        and(
          eq(socialTaskProofUploads.id, input.proofUploadId),
          eq(socialTaskProofUploads.telegramId, telegramId),
          isNull(socialTaskProofUploads.usedAt),
        ),
      );
    if (!upload)
      throw new SocialError("Upload the task screenshot again.", 400);
    if (
      !upload.telegramFileId ||
      !upload.telegramChatId ||
      !upload.telegramMessageId ||
      !upload.mimeType ||
      !upload.uploadedAt
    ) {
      throw new SocialError("Upload the task screenshot again.", 400);
    }

    const [existing] = await tx
      .select({
        id: socialTaskSubmissions.id,
        status: socialTaskSubmissions.status,
      })
      .from(socialTaskSubmissions)
      .where(
        and(
          eq(socialTaskSubmissions.campaignId, id),
          eq(socialTaskSubmissions.telegramId, telegramId),
        ),
      );
    if (existing?.status === "pending" || existing?.status === "approved") {
      throw new SocialError("You already submitted proof for this task.", 409);
    }
    const now = Date.now();
    const [usedUpload] = await tx
      .update(socialTaskProofUploads)
      .set({ usedAt: now })
      .where(
        and(
          eq(socialTaskProofUploads.id, upload.id),
          isNull(socialTaskProofUploads.usedAt),
        ),
      )
      .returning({ id: socialTaskProofUploads.id });
    if (!usedUpload)
      throw new SocialError("Upload the task screenshot again.", 409);

    if (existing) {
      await tx
        .update(socialTaskSubmissions)
        .set({
          profileUrl,
          screenshotHandle: null,
          telegramFileId: upload.telegramFileId,
          telegramChatId: upload.telegramChatId,
          telegramMessageId: upload.telegramMessageId,
          mimeType: upload.mimeType,
          uploadedAt: upload.uploadedAt,
          status: "pending",
          createdAt: now,
          reviewedAt: null,
          reviewedBy: null,
          reviewNote: null,
        })
        .where(eq(socialTaskSubmissions.id, existing.id));
    } else {
      await tx.insert(socialTaskSubmissions).values({
        id: crypto.randomUUID(),
        campaignId: id,
        telegramId,
        profileUrl,
        screenshotHandle: null,
        telegramFileId: upload.telegramFileId,
        telegramChatId: upload.telegramChatId,
        telegramMessageId: upload.telegramMessageId,
        mimeType: upload.mimeType,
        uploadedAt: upload.uploadedAt,
        status: "pending",
        createdAt: now,
      });
    }
    return { submitted: true };
  });
}

export async function listSocialTaskSubmissions(
  status: "pending" | "approved" | "rejected",
) {
  return getDb()
    .select({
      id: socialTaskSubmissions.id,
      campaignId: socialTaskSubmissions.campaignId,
      telegramId: socialTaskSubmissions.telegramId,
      profileUrl: socialTaskSubmissions.profileUrl,
      status: socialTaskSubmissions.status,
      createdAt: socialTaskSubmissions.createdAt,
      reviewNote: socialTaskSubmissions.reviewNote,
      reviewedAt: socialTaskSubmissions.reviewedAt,
      reviewedBy: socialTaskSubmissions.reviewedBy,
      title: socialCampaigns.chatTitle,
      kind: socialCampaigns.kind,
      taskUrl: socialCampaigns.taskUrl,
      taskOwnerTelegramId: socialCampaigns.ownerTelegramId,
      taskCreatedAt: socialCampaigns.createdAt,
      taskStatus: socialCampaigns.status,
      targetJoins: socialCampaigns.targetJoins,
      completedCount: socialCampaigns.completedCount,
      reward: socialCampaigns.rewardPerJoin,
    })
    .from(socialTaskSubmissions)
    .innerJoin(
      socialCampaigns,
      eq(socialTaskSubmissions.campaignId, socialCampaigns.id),
    )
    .where(eq(socialTaskSubmissions.status, status))
    .orderBy(desc(socialTaskSubmissions.createdAt))
    .limit(50);
}

export async function getSocialTaskSubmission(id: string) {
  const [submission] = await getDb()
    .select({
      screenshotHandle: socialTaskSubmissions.screenshotHandle,
      telegramFileId: socialTaskSubmissions.telegramFileId,
      telegramChatId: socialTaskSubmissions.telegramChatId,
      telegramMessageId: socialTaskSubmissions.telegramMessageId,
      mimeType: socialTaskSubmissions.mimeType,
    })
    .from(socialTaskSubmissions)
    .where(eq(socialTaskSubmissions.id, id));
  return submission;
}

export async function reviewSocialTaskSubmission(
  admin: string,
  id: string,
  action: "approve" | "reject",
  note: string | null,
) {
  const result = await getDb().transaction(async (tx) => {
    const [submission] = await tx
      .select()
      .from(socialTaskSubmissions)
      .where(eq(socialTaskSubmissions.id, id));
    if (!submission) throw new SocialError("Submission not found.", 404);
    if (submission.status !== "pending") {
      throw new SocialError("This submission was already reviewed.", 409);
    }
    if (action === "reject") {
      const [rejected] = await tx
        .update(socialTaskSubmissions)
        .set({
          status: "rejected",
          reviewedAt: Date.now(),
          reviewedBy: admin,
          reviewNote: note,
        })
        .where(
          and(
            eq(socialTaskSubmissions.id, id),
            eq(socialTaskSubmissions.status, "pending"),
          ),
        )
        .returning({ id: socialTaskSubmissions.id });
      if (!rejected)
        throw new SocialError("This submission was already reviewed.", 409);
      return { status: "rejected" as const };
    }

    const [campaign] = await tx
      .select()
      .from(socialCampaigns)
      .where(eq(socialCampaigns.id, submission.campaignId));
    if (!campaign || campaign.status !== "active") {
      throw new SocialError("The task is no longer active.", 409);
    }
    const reward = campaign.rewardPerJoin;
    const [updated] = await tx
      .update(socialCampaigns)
      .set({
        escrowRemaining: sql`${socialCampaigns.escrowRemaining} - ${reward}`,
        completedCount: sql`${socialCampaigns.completedCount} + 1`,
        updatedAt: Date.now(),
      })
      .where(
        and(
          eq(socialCampaigns.id, campaign.id),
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
    if (!updated) throw new SocialError("This task has no reward left.", 409);

    const [approved] = await tx
      .update(socialTaskSubmissions)
      .set({
        status: "approved",
        reviewedAt: Date.now(),
        reviewedBy: admin,
        reviewNote: note,
      })
      .where(
        and(
          eq(socialTaskSubmissions.id, id),
          eq(socialTaskSubmissions.status, "pending"),
        ),
      )
      .returning({ id: socialTaskSubmissions.id });
    if (!approved)
      throw new SocialError("This submission was already reviewed.", 409);

    const claimId = crypto.randomUUID();
    await tx.insert(socialTaskClaims).values({
      id: claimId,
      campaignId: campaign.id,
      telegramId: submission.telegramId,
      amount: reward,
      createdAt: Date.now(),
    });
    if (
      updated.escrowRemaining < reward ||
      updated.completedCount >= updated.targetJoins
    ) {
      await tx
        .update(socialCampaigns)
        .set({ status: "completed", updatedAt: Date.now() })
        .where(eq(socialCampaigns.id, campaign.id));
    }
    await ensureWallet(tx, submission.telegramId);
    await tx
      .update(mesobeWallets)
      .set({ balance: sql`${mesobeWallets.balance} + ${reward}` })
      .where(eq(mesobeWallets.telegramId, submission.telegramId));
    await writeLedger(tx, {
      eventKey: `social:${claimId}`,
      telegramId: submission.telegramId,
      adType: "social",
      source: campaign.kind,
      amount: reward,
    });
    await creditReferrerCommission(
      tx,
      submission.telegramId,
      reward,
      `social:${claimId}`,
    );
    return {
      status: "approved" as const,
      reward,
      telegramId: submission.telegramId,
      taskTitle: campaign.chatTitle,
    };
  });

  if (result.status !== "approved") return result;
  try {
    await sendTelegramMessage(
      result.telegramId,
      `✅ Your task “${result.taskTitle}” was approved. ${result.reward} MESOBE has been added to your wallet.`,
    );
  } catch (error) {
    console.warn("[social] approval notification failed", {
      status: error instanceof TelegramApiError ? error.status : undefined,
    });
  }
  return { status: result.status, reward: result.reward };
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
  if (campaign.kind === "tiktok" || campaign.kind === "instagram") {
    throw new SocialError(
      "Submit proof for this task and wait for admin review.",
      409,
    );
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
  if (campaign.kind === "tiktok" || campaign.kind === "instagram") {
    throw new SocialError(
      "Submit proof for this task and wait for admin review.",
      409,
    );
  }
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
