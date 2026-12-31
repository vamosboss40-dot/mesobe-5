import { eq } from "drizzle-orm";

import { CHANNEL_JOIN_REWARD_MESOBE } from "../../shared/economics.js";
import { getDb, schema } from "../db.js";

export type SocialTaskRewardKind = "channel" | "bot";
export type SocialTaskRewardSettings = Record<SocialTaskRewardKind, number>;

const { socialTaskRewardSettings } = schema;

export async function getSocialTaskRewardSettings(): Promise<SocialTaskRewardSettings> {
  const rows = await getDb().select().from(socialTaskRewardSettings);
  const settings: SocialTaskRewardSettings = {
    channel: CHANNEL_JOIN_REWARD_MESOBE,
    bot: CHANNEL_JOIN_REWARD_MESOBE,
  };
  for (const row of rows) {
    if (row.kind === "channel" || row.kind === "bot") {
      settings[row.kind] = row.reward;
    }
  }
  return settings;
}

export async function setSocialTaskReward(
  kind: SocialTaskRewardKind,
  reward: number,
  adminId: string,
) {
  await getDb()
    .insert(socialTaskRewardSettings)
    .values({ kind, reward, updatedAt: Date.now(), updatedBy: adminId })
    .onConflictDoUpdate({
      target: socialTaskRewardSettings.kind,
      set: { reward, updatedAt: Date.now(), updatedBy: adminId },
    });
  return getSocialTaskRewardSettings();
}
