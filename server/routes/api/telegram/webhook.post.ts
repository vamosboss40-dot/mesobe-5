import { defineEventHandler, getHeader, readBody } from "h3";

import { getDb, schema } from "../../../db.js";
import { json, safeEqual } from "../../../lib/mesobe.js";
import { recordReferral } from "../../../lib/referrals.js";

const { telegramBotUsers } = schema;

type TelegramUpdate = {
  message?: {
    chat: { id: number };
    from?: { id: number };
    text?: string;
  };
};

const REFERRAL_START = /^\/start(?:@\S+)?\s+ref_(\d+)$/;

const WELCOME_TEXT = [
  "🎉 እንኳን ወደ Mesobe Earn በሰላም መጡ!",
  "",
  "እዚህ በቀላሉ MESOBE ሳንቲም ያገኛሉ፦",
  "📺 ማስታወቂያ ማየት — ማስታወቂያ በመመልከት ሽልማት ያግኙ",
  "📢 ቻናል ይቀላቀሉ — የቴሌግራም ቻናሎችን ሲቀላቀሉ ሽልማት ያግኙ",
  "🎁 ዴይሊ ቦነስ — በየቀኑ ነጻ ቦነስ ይሰብስቡ",
  "🎡 ስፒን እና 🎁 ላኪ ቦክስ — እድልዎን ይሞክሩ",
  "👥 ጓደኛ ይጋብዙ — ከሚጋብዟቸው ሰዎች ገቢ 20% ኮሚሽን ያግኙ",
  "💱 መቀየር እና ማውጣት — ያገኙትን ወደ ETB ወይም USDT ይቀይሩ",
  "",
  "Welcome to Mesobe Earn! Earn MESOBE by watching ads, joining channels, claiming your daily bonus, spinning, and inviting friends (earn 20% of your invitees' earnings).",
  "",
  "👇 ለመጀመር ከታች ያለውን ቁልፍ ይጫኑ",
].join("\n");

// Telegram only accepts JPEG/PNG for photos, so request a JPEG rendition.
const WELCOME_PHOTO_URL =
  "https://cdn.builder.io/api/v1/image/assets%2F55c473771fe24e9f80b5e8c6ef532dd5%2F49988ee1691a43e1a04a1a7810325e02?format=jpeg&width=800";

async function sendWelcome(chatId: number, miniAppUrl: string) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN; // config-ok: deploy secret
  if (!botToken) {
    console.error(
      "[telegram] TELEGRAM_BOT_TOKEN is not set; cannot reply to /start",
    );
    return;
  }

  const response = await fetch(
    `https://api.telegram.org/bot${botToken}/sendPhoto`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        photo: WELCOME_PHOTO_URL,
        caption: WELCOME_TEXT,
        reply_markup: {
          inline_keyboard: [
            [{ text: "Open Mesobe Earn", web_app: { url: miniAppUrl } }],
          ],
        },
      }),
    },
  );
  if (!response.ok) {
    console.error(
      `[telegram] sendMessage failed: ${response.status} ${await response.text()}`,
    );
  }
}

export default defineEventHandler(async (event) => {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET; // config-ok: deploy secret
  if (!secret) return json({ error: "Webhook is not set up." }, 503);

  const header = getHeader(event, "x-telegram-bot-api-secret-token") ?? "";
  if (!safeEqual(header, secret)) return json({ error: "Forbidden." }, 403);

  const update = ((await readBody<TelegramUpdate>(event)) ??
    {}) as TelegramUpdate;
  const text = update.message?.text?.trim() ?? "";

  // Always answer 200 once authenticated so Telegram does not retry the update.
  if (update.message && /^\/start(@\S+)?(\s|$)/.test(text)) {
    const referrer = REFERRAL_START.exec(text)?.[1];
    const inviteeId = update.message.from?.id;
    if (inviteeId) {
      await getDb()
        .insert(telegramBotUsers)
        .values({ telegramId: String(inviteeId), startedAt: Date.now() })
        .onConflictDoUpdate({
          target: telegramBotUsers.telegramId,
          set: { blockedAt: null },
        })
        .catch((error) =>
          console.error("[telegram] record bot start failed:", error),
        );
    }
    if (referrer && inviteeId) {
      await recordReferral(String(inviteeId), referrer).catch((error) =>
        console.error("[telegram] recordReferral failed:", error),
      );
    }

    const miniAppUrl =
      process.env.TELEGRAM_MINI_APP_URL || process.env.RENDER_EXTERNAL_URL; // config-ok: deploy URL
    if (miniAppUrl) {
      await sendWelcome(update.message.chat.id, miniAppUrl).catch((error) =>
        console.error("[telegram] sendMessage request error:", error),
      );
    } else {
      console.error(
        "[telegram] No TELEGRAM_MINI_APP_URL or RENDER_EXTERNAL_URL; cannot reply to /start",
      );
    }
  }

  return json({ ok: true });
});
