import { appPath } from "@agent-native/core/client/api-path";

import { getTelegramInitData } from "@/lib/telegram";

export type CampaignStatus =
  | "draft"
  | "active"
  | "paused"
  | "completed"
  | "cancelled"
  | "flagged";

export interface SocialCampaign {
  id: string;
  kind: "channel" | "bot";
  chatTitle: string;
  chatUsername: string | null;
  rewardPerJoin: number;
  targetJoins: number;
  completedCount: number;
  claimed: boolean;
}

export interface OwnedCampaign {
  id: string;
  kind: "channel" | "bot";
  chatTitle: string;
  chatUsername: string | null;
  rewardPerJoin: number;
  targetJoins: number;
  completedCount: number;
  feePercent: number;
  feeAmount: number;
  escrowTotal: number;
  escrowRemaining: number;
  status: CampaignStatus;
  reportCount: number;
}

export async function socialApi<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(appPath(`/api/social/${path}`), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "x-telegram-init-data": getTelegramInitData(),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "Something went wrong. Try again.");
  }
  return data as T;
}

export function channelLink(campaign: { chatUsername: string | null }) {
  return campaign.chatUsername ? `https://t.me/${campaign.chatUsername}` : null;
}
