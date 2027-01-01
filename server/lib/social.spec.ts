import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  db: null as unknown,
  statuses: new Map<string, string>(),
  sendTelegramMessage: vi.fn(),
}));

vi.mock("../db.js", async () => {
  const schema = await import("../../drizzle/schema.js");
  return { schema, getDb: () => hoisted.db };
});

vi.mock("./telegram-bot.js", async () => {
  class TelegramApiError extends Error {}
  return {
    TelegramApiError,
    getBotId: async () => 999,
    getChat: async () => ({
      id: -1001,
      type: "channel",
      title: "Test channel",
      username: "testchan",
    }),
    getChatMemberStatus: async (chatId: string, userId: string) =>
      hoisted.statuses.get(`${chatId}:${userId}`) ?? "left",
    sendTelegramMessage: hoisted.sendTelegramMessage,
  };
});

const { setSocialTaskReward, getSocialTaskRewardSettings } =
  await import("./social-task-reward-settings.js");
const {
  claimJoinReward,
  claimRefund,
  createCampaign,
  fundCampaign,
  changeCampaignStatus,
  reportCampaign,
  verifyJoinTask,
  createExternalCampaign,
  normalizePlatformUsername,
  submitSocialTaskProof,
  listSocialTaskSubmissions,
  reviewSocialTaskSubmission,
} = await import("./social.js");
const { schema } = await import("../db.js");
const {
  mesobeWallets,
  rewardEvents,
  socialCampaigns,
  socialTaskClaims,
  socialTaskProofUploads,
  socialTaskSubmissions,
} = schema;

const OWNER = "111";
const MEMBER_A = "222";
const MEMBER_B = "333";

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

async function balanceOf(telegramId: string) {
  const [wallet] = await db()
    .select()
    .from(mesobeWallets)
    .where(eq(mesobeWallets.telegramId, telegramId));
  return wallet?.balance;
}

describe("social campaign escrow", () => {
  beforeAll(async () => {
    const client = new PGlite();
    const instance = drizzle(client, { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
    hoisted.sendTelegramMessage.mockResolvedValue({ message_id: 1 });
    await instance
      .insert(mesobeWallets)
      .values({ telegramId: OWNER, balance: 1000 });
    hoisted.statuses.set("-1001:999", "administrator");
    hoisted.statuses.set("-1001:111", "creator");
    hoisted.statuses.set("-1001:222", "member");
    hoisted.statuses.set("-1001:333", "administrator");
  });

  it("builds TikTok and Instagram profile URLs from usernames", () => {
    expect(normalizePlatformUsername("@mesobe.user", "tiktok")).toBe(
      "https://www.tiktok.com/@mesobe.user",
    );
    expect(normalizePlatformUsername("mesobe_user", "instagram")).toBe(
      "https://www.instagram.com/mesobe_user/",
    );
    expect(() => normalizePlatformUsername("bad/name", "instagram")).toThrow(
      "Enter a valid instagram username.",
    );
  });

  it("creates a draft, funds escrow with fee, and activates it", async () => {
    const campaign = await createCampaign(OWNER, {
      chat: "https://t.me/testchan",
      targetJoins: 2,
    });
    expect(campaign.status).toBe("draft");

    const funded = await fundCampaign(OWNER, campaign.id);
    expect(funded).toMatchObject({
      status: "active",
      escrowTotal: 54,
      escrowRemaining: 54,
      feeAmount: 5,
    });
    expect(await balanceOf(OWNER)).toBe(941);

    await expect(fundCampaign(OWNER, campaign.id)).rejects.toThrow(
      "already funded",
    );
  });

  it("credits only verified members and decrements escrow atomically", async () => {
    const [campaign] = await db()
      .select()
      .from(socialCampaigns)
      .where(eq(socialCampaigns.ownerTelegramId, OWNER));

    expect(await verifyJoinTask(MEMBER_A, campaign!.id)).toEqual({
      verified: true,
      selfReported: false,
    });
    hoisted.statuses.set("-1001:444", "left");
    expect(await verifyJoinTask("444", campaign!.id)).toEqual({
      verified: false,
      reason: "not_member",
    });

    expect(await claimJoinReward(MEMBER_B, campaign!.id)).toEqual({
      credited: true,
      reward: 27,
    });
    expect(await claimJoinReward(MEMBER_B, campaign!.id)).toEqual({
      credited: false,
      reason: "already_claimed",
    });
    expect(await claimJoinReward("444", campaign!.id)).toEqual({
      credited: false,
      reason: "not_member",
    });
    const [after] = await db()
      .select()
      .from(socialCampaigns)
      .where(eq(socialCampaigns.id, campaign!.id));
    expect(after).toMatchObject({ escrowRemaining: 27, completedCount: 1 });
    expect(await balanceOf(MEMBER_B)).toBe(27);
  });

  it("completes at target and refunds leftover escrow exactly once", async () => {
    const [campaign] = await db()
      .select()
      .from(socialCampaigns)
      .where(eq(socialCampaigns.ownerTelegramId, OWNER));
    hoisted.statuses.set("-1001:555", "member");
    expect(await claimJoinReward("555", campaign!.id)).toMatchObject({
      credited: true,
    });

    const [done] = await db()
      .select()
      .from(socialCampaigns)
      .where(eq(socialCampaigns.id, campaign!.id));
    expect(done).toMatchObject({ status: "completed", escrowRemaining: 0 });
    await expect(claimRefund(OWNER, campaign!.id)).rejects.toThrow(
      "Nothing to refund",
    );

    const second = await createCampaign(OWNER, {
      chat: "@testchan",
      targetJoins: 3,
    });
    await fundCampaign(OWNER, second.id);
    expect(await claimJoinReward(MEMBER_A, second.id)).toMatchObject({
      credited: true,
    });
    await changeCampaignStatus(OWNER, second.id, "cancel");

    expect(await claimRefund(OWNER, second.id)).toEqual({ refunded: 54 });
    await expect(claimRefund(OWNER, second.id)).rejects.toThrow(
      "Nothing to refund",
    );
    expect(await balanceOf(OWNER)).toBe(941 - 89 + 54);
  });

  it("writes one ledger row per funding, claim, and refund", async () => {
    const claims = await db()
      .select()
      .from(socialTaskClaims)
      .where(eq(socialTaskClaims.telegramId, MEMBER_A));
    expect(claims).toHaveLength(1);

    const rows = await db()
      .select()
      .from(rewardEvents)
      .where(eq(rewardEvents.telegramId, OWNER));
    const keys = rows.map((row) => row.eventKey).sort();
    expect(keys.filter((key) => key.startsWith("campaign-"))).toHaveLength(
      keys.length,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("requires admin proof review before external-task MESOBE is credited", async () => {
    const campaign = await createExternalCampaign(OWNER, {
      kind: "tiktok",
      title: "Follow our account",
      taskUrl: "https://www.tiktok.com/@mesobe",
      targetJoins: 2,
    });
    expect(campaign).toMatchObject({
      kind: "tiktok",
      status: "active",
      taskUrl: "https://www.tiktok.com/@mesobe",
      escrowRemaining: 54,
    });

    const makeUpload = async (id: string) => {
      await db()
        .insert(socialTaskProofUploads)
        .values({
          id,
          telegramId: MEMBER_A,
          telegramFileId: `file-${id}`,
          telegramChatId: "-100123",
          telegramMessageId: 42,
          mimeType: "image/png",
          uploadedAt: Date.now(),
          createdAt: Date.now(),
        });
      return id;
    };

    await submitSocialTaskProof(MEMBER_A, campaign.id, {
      profileUsername: "member",
      proofUploadId: await makeUpload("proof-reject-1"),
    });
    const [pending] = await db()
      .select()
      .from(socialTaskSubmissions)
      .where(eq(socialTaskSubmissions.campaignId, campaign.id));
    const [reviewItem] = await listSocialTaskSubmissions("pending");
    expect(reviewItem).toMatchObject({
      id: pending!.id,
      campaignId: campaign.id,
      telegramId: MEMBER_A,
      title: "Follow our account",
      kind: "tiktok",
      taskUrl: "https://www.tiktok.com/@mesobe",
      taskOwnerTelegramId: OWNER,
      taskStatus: "active",
      targetJoins: 2,
      reward: 27,
    });
    await reviewSocialTaskSubmission(
      "admin-1",
      pending!.id,
      "reject",
      "Need clearer proof.",
    );
    const [rejected] = await db()
      .select()
      .from(socialTaskSubmissions)
      .where(eq(socialTaskSubmissions.id, pending!.id));
    expect(rejected).toMatchObject({
      status: "rejected",
      profileUrl: "https://www.tiktok.com/@member",
      reviewNote: "Need clearer proof.",
      telegramFileId: "file-proof-reject-1",
      telegramChatId: "-100123",
      telegramMessageId: 42,
      mimeType: "image/png",
    });
    expect(await balanceOf(MEMBER_A)).toBe(27);

    await submitSocialTaskProof(MEMBER_A, campaign.id, {
      profileUsername: "member",
      proofUploadId: await makeUpload("proof-approve-2"),
    });
    const [retry] = await db()
      .select()
      .from(socialTaskSubmissions)
      .where(eq(socialTaskSubmissions.campaignId, campaign.id));
    const result = await reviewSocialTaskSubmission(
      "admin-1",
      retry!.id,
      "approve",
      null,
    );
    expect(result).toEqual({ status: "approved", reward: 27 });
    expect(hoisted.sendTelegramMessage).toHaveBeenLastCalledWith(
      MEMBER_A,
      expect.stringContaining("27 MESOBE has been added to your wallet."),
    );
    expect(await balanceOf(MEMBER_A)).toBe(54);
    const [after] = await db()
      .select()
      .from(socialCampaigns)
      .where(eq(socialCampaigns.id, campaign.id));
    expect(after).toMatchObject({ completedCount: 1, escrowRemaining: 27 });
  });

  it("keeps an approved task and reward when Telegram notification fails", async () => {
    const campaign = await createExternalCampaign(OWNER, {
      kind: "instagram",
      title: "Follow our Instagram",
      taskUrl: "https://www.instagram.com/mesobe/",
      targetJoins: 1,
    });
    await db().insert(socialTaskProofUploads).values({
      id: "proof-notification-failure",
      telegramId: "777",
      telegramFileId: "file-notification-failure",
      telegramChatId: "-100123",
      telegramMessageId: 43,
      mimeType: "image/png",
      uploadedAt: Date.now(),
      createdAt: Date.now(),
    });
    await submitSocialTaskProof("777", campaign.id, {
      profileUsername: "member_777",
      proofUploadId: "proof-notification-failure",
    });
    const [pending] = await db()
      .select()
      .from(socialTaskSubmissions)
      .where(eq(socialTaskSubmissions.campaignId, campaign.id));

    hoisted.sendTelegramMessage.mockRejectedValueOnce(
      new Error("bot blocked by user"),
    );
    expect(
      await reviewSocialTaskSubmission("admin-1", pending!.id, "approve", null),
    ).toEqual({ status: "approved", reward: 27 });
    expect(await balanceOf("777")).toBe(27);
  });

  it("uses separately configured rewards for new channel and bot tasks", async () => {
    await setSocialTaskReward("channel", 31, "admin-1");
    await setSocialTaskReward("bot", 43, "admin-1");

    const channel = await createCampaign(OWNER, {
      kind: "channel",
      chat: "@testchan",
      targetJoins: 1,
    });
    const bot = await createCampaign(OWNER, {
      kind: "bot",
      chat: "@mesobebot",
      targetJoins: 1,
    });

    expect(channel.rewardPerJoin).toBe(31);
    expect(bot.rewardPerJoin).toBe(43);
    expect(await getSocialTaskRewardSettings()).toEqual({
      channel: 31,
      bot: 43,
    });

    await setSocialTaskReward("channel", 27, "admin-1");
    await setSocialTaskReward("bot", 27, "admin-1");
  });

  it("flags a campaign after repeated reports from different users", async () => {
    const campaign = await createCampaign(OWNER, {
      chat: "@testchan",
      targetJoins: 1,
    });
    await fundCampaign(OWNER, campaign.id);
    await reportCampaign("601", campaign.id, "spam");
    await reportCampaign("602", campaign.id, "scam");
    await reportCampaign("603", campaign.id, "other");
    await expect(reportCampaign("601", campaign.id, "spam")).rejects.toThrow(
      "already reported",
    );

    const [flagged] = await db()
      .select()
      .from(socialCampaigns)
      .where(and(eq(socialCampaigns.id, campaign.id)));
    expect(flagged).toMatchObject({ status: "flagged", reportCount: 3 });
  });
});
