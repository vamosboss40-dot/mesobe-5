// App tables live here, defined with Drizzle's PostgreSQL builders. After
// editing, run `pnpm db:generate` and restart the dev server.

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const mesobeWallets = pgTable("melon_wallets", {
  telegramId: text("telegram_id").primaryKey(),
  balance: integer("balance").notNull().default(0),
  etbCents: integer("etb_cents").notNull().default(0),
  usdtCents: integer("usdt_cents").notNull().default(0),
  nextTaskAvailableAt: bigint("next_task_available_at", { mode: "number" })
    .notNull()
    .default(0),
});

export const rewardEvents = pgTable(
  "reward_events",
  {
    id: text("id").primaryKey(),
    eventKey: text("event_key").notNull().unique(),
    telegramId: text("telegram_id").notNull(),
    adType: text("ad_type").notNull(),
    source: text("source").notNull(),
    currency: text("currency").notNull().default("MESOBE"),
    amount: integer("amount").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [index("reward_events_user_idx").on(table.telegramId)],
);

export const adViews = pgTable(
  "ad_views",
  {
    id: text("id").primaryKey(),
    telegramId: text("telegram_id").notNull(),
    adType: text("ad_type").notNull(),
    status: text("status").notNull().default("pending"),
    reward: integer("reward").notNull(),
    blockId: text("block_id"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    clickedAt: bigint("clicked_at", { mode: "number" }),
    adsgramVerifiedAt: bigint("adsgram_verified_at", { mode: "number" }),
    creditedAt: bigint("credited_at", { mode: "number" }),
  },
  (table) => [
    index("ad_views_user_type_idx").on(
      table.telegramId,
      table.adType,
      table.creditedAt,
    ),
    uniqueIndex("ad_views_one_pending_idx")
      .on(table.telegramId, table.adType)
      .where(sql`status = 'pending'`),
  ],
);

export const referrals = pgTable(
  "referrals",
  {
    inviteeTelegramId: text("invitee_telegram_id").primaryKey(),
    referrerTelegramId: text("referrer_telegram_id").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    qualifiedAt: bigint("qualified_at", { mode: "number" }),
    blockedReason: text("blocked_reason"),
  },
  (table) => [index("referrals_referrer_idx").on(table.referrerTelegramId)],
);

export const leaderboardSettings = pgTable("leaderboard_settings", {
  id: text("id").primaryKey(),
  cycleStartedAt: bigint("cycle_started_at", { mode: "number" }).notNull(),
});

export const leaderboardSettlements = pgTable("leaderboard_settlements", {
  id: text("id").primaryKey(),
  settledAt: bigint("settled_at", { mode: "number" }).notNull(),
});

export const clientIps = pgTable(
  "client_ips",
  {
    telegramId: text("telegram_id").notNull(),
    ip: text("ip").notNull(),
    lastSeenAt: bigint("last_seen_at", { mode: "number" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.telegramId, table.ip] }),
    index("client_ips_ip_idx").on(table.ip),
  ],
);

export const socialCampaigns = pgTable(
  "social_campaigns",
  {
    id: text("id").primaryKey(),
    ownerTelegramId: text("owner_telegram_id").notNull(),
    kind: text("kind").notNull().default("channel"),
    chatId: text("chat_id"),
    chatTitle: text("chat_title").notNull(),
    chatUsername: text("chat_username"),
    taskUrl: text("task_url"),
    rewardPerJoin: integer("reward_per_join").notNull(),
    targetJoins: integer("target_joins").notNull(),
    completedCount: integer("completed_count").notNull().default(0),
    feePercent: integer("fee_percent").notNull(),
    feeAmount: integer("fee_amount").notNull().default(0),
    escrowTotal: integer("escrow_total").notNull().default(0),
    escrowRemaining: integer("escrow_remaining").notNull().default(0),
    status: text("status").notNull().default("draft"),
    reportCount: integer("report_count").notNull().default(0),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (table) => [
    index("social_campaigns_status_idx").on(table.status),
    index("social_campaigns_owner_idx").on(table.ownerTelegramId),
  ],
);

export const campaignDeposits = pgTable(
  "campaign_deposits",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id").notNull(),
    telegramId: text("telegram_id").notNull(),
    amount: integer("amount").notNull(),
    feeAmount: integer("fee_amount").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [
    uniqueIndex("campaign_deposits_campaign_idx").on(table.campaignId),
  ],
);

export const socialTaskClaims = pgTable(
  "social_task_claims",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id").notNull(),
    telegramId: text("telegram_id").notNull(),
    amount: integer("amount").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [
    uniqueIndex("social_task_claims_campaign_user_idx").on(
      table.campaignId,
      table.telegramId,
    ),
  ],
);

export const socialTaskProofUploads = pgTable("social_task_proof_uploads", {
  id: text("id").primaryKey(),
  telegramId: text("telegram_id").notNull(),
  screenshotHandle: text("screenshot_handle"),
  telegramFileId: text("telegram_file_id"),
  telegramChatId: text("telegram_chat_id"),
  telegramMessageId: integer("telegram_message_id"),
  mimeType: text("mime_type"),
  uploadedAt: bigint("uploaded_at", { mode: "number" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  usedAt: bigint("used_at", { mode: "number" }),
});

export const socialTaskSubmissions = pgTable(
  "social_task_submissions",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id").notNull(),
    telegramId: text("telegram_id").notNull(),
    profileUrl: text("profile_url").notNull(),
    screenshotHandle: text("screenshot_handle"),
    telegramFileId: text("telegram_file_id"),
    telegramChatId: text("telegram_chat_id"),
    telegramMessageId: integer("telegram_message_id"),
    mimeType: text("mime_type"),
    uploadedAt: bigint("uploaded_at", { mode: "number" }),
    status: text("status").notNull().default("pending"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    reviewedAt: bigint("reviewed_at", { mode: "number" }),
    reviewedBy: text("reviewed_by"),
    reviewNote: text("review_note"),
  },
  (table) => [
    uniqueIndex("social_task_submissions_campaign_user_idx").on(
      table.campaignId,
      table.telegramId,
    ),
    index("social_task_submissions_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
  ],
);

export const campaignRefunds = pgTable(
  "campaign_refunds",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id").notNull(),
    telegramId: text("telegram_id").notNull(),
    amount: integer("amount").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [
    uniqueIndex("campaign_refunds_campaign_idx").on(table.campaignId),
  ],
);

export const campaignReports = pgTable(
  "campaign_reports",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id").notNull(),
    reporterTelegramId: text("reporter_telegram_id").notNull(),
    reason: text("reason").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [
    uniqueIndex("campaign_reports_campaign_reporter_idx").on(
      table.campaignId,
      table.reporterTelegramId,
    ),
  ],
);

export const telegramBlocklist = pgTable("telegram_blocklist", {
  telegramId: text("telegram_id").primaryKey(),
  reason: text("reason").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const walletDepositRequests = pgTable(
  "wallet_deposit_requests",
  {
    id: text("id").primaryKey(),
    telegramId: text("telegram_id").notNull(),
    currency: text("currency").notNull(),
    method: text("method").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: text("status").notNull().default("pending"),
    proofRef: text("proof_ref").notNull(),
    proofUrl: text("proof_url"),
    adminNote: text("admin_note"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: bigint("reviewed_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [
    index("wallet_deposit_requests_status_idx").on(table.status),
    index("wallet_deposit_requests_user_idx").on(table.telegramId),
    uniqueIndex("wallet_deposit_requests_proof_idx").on(
      table.method,
      table.proofRef,
    ),
  ],
);

export const walletWithdrawalRequests = pgTable(
  "wallet_withdrawal_requests",
  {
    id: text("id").primaryKey(),
    telegramId: text("telegram_id").notNull(),
    currency: text("currency").notNull(),
    method: text("method").notNull(),
    amountCents: integer("amount_cents").notNull(),
    destination: text("destination").notNull(),
    status: text("status").notNull().default("pending"),
    adminNote: text("admin_note"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: bigint("reviewed_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [
    index("wallet_withdrawal_requests_status_idx").on(table.status),
    index("wallet_withdrawal_requests_user_idx").on(table.telegramId),
  ],
);

export const walletPayoutAddresses = pgTable("wallet_payout_addresses", {
  telegramId: text("telegram_id").primaryKey(),
  telebirrPhone: text("telebirr_phone"),
  usdtBep20Address: text("usdt_bep20_address"),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
});

export const redeemCodes = pgTable("redeem_codes", {
  code: text("code").primaryKey(),
  amountMesobe: integer("amount_mesobe").notNull(),
  maxRedemptions: integer("max_redemptions").notNull(),
  redeemedCount: integer("redeemed_count").notNull().default(0),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const redeemCodeClaims = pgTable(
  "redeem_code_claims",
  {
    code: text("code").notNull(),
    telegramId: text("telegram_id").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.code, table.telegramId] })],
);

export const dailyBonusClaims = pgTable(
  "daily_bonus_claims",
  {
    telegramId: text("telegram_id").notNull(),
    day: text("day").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.telegramId, table.day] })],
);

export const dailyBonusAdViews = pgTable(
  "daily_bonus_ad_views",
  {
    telegramId: text("telegram_id").notNull(),
    day: text("day").notNull(),
    completedAt: bigint("completed_at", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.telegramId, table.day] })],
);

export const spinDays = pgTable(
  "spin_days",
  {
    telegramId: text("telegram_id").notNull(),
    day: text("day").notNull(),
    spinsUsed: integer("spins_used").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.telegramId, table.day] })],
);

export const luckyBoxOpens = pgTable(
  "lucky_box_opens",
  {
    telegramId: text("telegram_id").notNull(),
    boxNumber: integer("box_number").notNull(),
    amount: integer("amount").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.telegramId, table.boxNumber] })],
);

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  key: text("key").primaryKey(),
  windowStart: bigint("window_start", { mode: "number" }).notNull(),
  count: integer("count").notNull(),
});

export const accessGates = pgTable("access_gates", {
  telegramId: text("telegram_id").primaryKey(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  verifiedAt: bigint("verified_at", { mode: "number" }),
});

export const telegramBotUsers = pgTable("telegram_bot_users", {
  telegramId: text("telegram_id").primaryKey(),
  startedAt: bigint("started_at", { mode: "number" }).notNull(),
  blockedAt: bigint("blocked_at", { mode: "number" }),
});

export const telegramBroadcasts = pgTable(
  "telegram_broadcasts",
  {
    id: text("id").primaryKey(),
    message: text("message").notNull(),
    imageUrl: text("image_url"),
    telegramFileId: text("telegram_file_id"),
    telegramChatId: text("telegram_chat_id"),
    telegramMessageId: integer("telegram_message_id"),
    imageMimeType: text("image_mime_type"),
    createdBy: text("created_by").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    completedAt: bigint("completed_at", { mode: "number" }),
  },
  (table) => [index("telegram_broadcasts_created_idx").on(table.createdAt)],
);

export const telegramBroadcastImageUploads = pgTable(
  "telegram_broadcast_image_uploads",
  {
    id: text("id").primaryKey(),
    createdBy: text("created_by").notNull(),
    telegramFileId: text("telegram_file_id").notNull(),
    telegramChatId: text("telegram_chat_id").notNull(),
    telegramMessageId: integer("telegram_message_id").notNull(),
    mimeType: text("mime_type").notNull(),
    uploadedAt: bigint("uploaded_at", { mode: "number" }).notNull(),
    usedAt: bigint("used_at", { mode: "number" }),
  },
);

export const telegramBroadcastDeliveries = pgTable(
  "telegram_broadcast_deliveries",
  {
    id: text("id").primaryKey(),
    broadcastId: text("broadcast_id")
      .notNull()
      .references(() => telegramBroadcasts.id, { onDelete: "cascade" }),
    telegramId: text("telegram_id")
      .notNull()
      .references(() => telegramBotUsers.telegramId, { onDelete: "cascade" }),
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    queuedAt: bigint("queued_at", { mode: "number" }).notNull(),
    sentAt: bigint("sent_at", { mode: "number" }),
  },
  (table) => [
    uniqueIndex("telegram_broadcast_delivery_target_idx").on(
      table.broadcastId,
      table.telegramId,
    ),
    index("telegram_broadcast_delivery_status_idx").on(
      table.broadcastId,
      table.status,
      table.queuedAt,
    ),
  ],
);

export const adProviderSettings = pgTable("ad_provider_settings", {
  provider: text("provider").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  updatedBy: text("updated_by").notNull(),
});

export const socialTaskRewardSettings = pgTable("social_task_reward_settings", {
  kind: text("kind").primaryKey(),
  reward: integer("reward").notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  updatedBy: text("updated_by").notNull(),
});

export const homeBillboardSlides = pgTable(
  "home_billboard_slides",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull(),
    badge: text("badge"),
    imageUrl: text("image_url").notNull(),
    aspectRatio: text("aspect_ratio").notNull().default("16/9"),
    ctaLabel: text("cta_label").notNull(),
    actionType: text("action_type").notNull(),
    actionValue: text("action_value").notNull(),
    provider: text("provider"),
    isActive: boolean("is_active").notNull().default(true),
    priority: integer("priority").notNull().default(0),
    startAt: bigint("start_at", { mode: "number" }),
    endAt: bigint("end_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (table) => [
    index("home_billboard_slides_order_idx").on(table.isActive, table.priority),
  ],
);

export const homeBillboardEvents = pgTable(
  "home_billboard_events",
  {
    id: text("id").primaryKey(),
    eventKey: text("event_key").notNull().unique(),
    slideId: text("slide_id").notNull(),
    eventType: text("event_type").notNull(),
    telegramId: text("telegram_id").notNull(),
    viewId: text("view_id").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [
    index("home_billboard_events_slide_type_idx").on(
      table.slideId,
      table.eventType,
    ),
  ],
);

export const homeBillboardImageUploads = pgTable(
  "home_billboard_image_uploads",
  {
    id: text("id").primaryKey(),
    createdBy: text("created_by").notNull(),
    telegramFileId: text("telegram_file_id").notNull(),
    mimeType: text("mime_type").notNull(),
    uploadedAt: bigint("uploaded_at", { mode: "number" }).notNull(),
  },
);
