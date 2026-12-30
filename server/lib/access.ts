import { eq } from "drizzle-orm";

import { getDb, schema } from "../db.js";
import { json, requireTelegramUser } from "./mesobe.js";
import { JOIN_ROLES } from "./social.js";
import { getChatMemberStatus } from "./telegram-bot.js";
import { WalletError } from "./wallet.js";

const { accessGates } = schema;

export function requiredChannels() {
  return (process.env.REQUIRED_CHANNELS ?? "") // config-ok: deploy setting
    .split(",")
    .map((item) => item.trim().replace(/^https?:\/\/t\.me\//, "").replace(/^@/, ""))
    .filter(Boolean)
    .map((username) => ({
      username,
      chatId: `@${username}`,
      url: `https://t.me/${username}`,
    }));
}

async function ensureGate(telegramId: string) {
  const db = getDb();
  await db
    .insert(accessGates)
    .values({ telegramId, createdAt: Date.now() })
    .onConflictDoNothing();
  const [gate] = await db
    .select()
    .from(accessGates)
    .where(eq(accessGates.telegramId, telegramId));
  return gate!;
}

export async function getAccessStatus(telegramId: string) {
  const channels = requiredChannels();
  if (channels.length === 0) {
    return { required: false, verified: true, channels: [] };
  }
  const { verified } = await verifyAccess(telegramId);
  return {
    required: true,
    verified,
    channels: channels.map(({ username, url }) => ({ username, url })),
  };
}

export async function verifyAccess(telegramId: string) {
  const channels = requiredChannels();
  if (channels.length === 0) return { verified: true, missing: [] as string[] };
  await ensureGate(telegramId);

  const missing: string[] = [];
  for (const channel of channels) {
    let status: string;
    try {
      status = await getChatMemberStatus(channel.chatId, telegramId);
    } catch {
      throw new WalletError(
        "Could not check the channels right now. Try again in a moment.",
        502,
      );
    }
    if (!JOIN_ROLES.includes(status)) missing.push(channel.username);
  }
  if (missing.length > 0) {
    await getDb()
      .update(accessGates)
      .set({ verifiedAt: null })
      .where(eq(accessGates.telegramId, telegramId));
    return { verified: false, missing };
  }

  await getDb()
    .update(accessGates)
    .set({ verifiedAt: Date.now() })
    .where(eq(accessGates.telegramId, telegramId));
  return { verified: true, missing: [] as string[] };
}

export async function requireVerifiedUser(request: {
  headers: Headers;
}): Promise<string | Response> {
  const user = requireTelegramUser(request);
  if (user instanceof Response) return user;
  if (requiredChannels().length === 0) return user;
  const gate = await ensureGate(user);
  if (gate.verifiedAt === null) {
    return json(
      { error: "Join the required channels first.", code: "join_required" },
      403,
    );
  }
  return user;
}
