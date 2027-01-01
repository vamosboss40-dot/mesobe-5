import { readDeployCredentialEnv } from "@agent-native/core/server";

type BotResponse<T> = {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  parameters?: { retry_after?: number };
};

export class TelegramApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfterSec?: number,
  ) {
    super(message);
  }
}

function getBotToken() {
  const token = readDeployCredentialEnv("TELEGRAM_BOT_TOKEN");
  if (!token) {
    throw new TelegramApiError("TELEGRAM_BOT_TOKEN is not configured.", 503);
  }
  return token;
}

async function callBot<T>(method: string, params: Record<string, unknown>) {
  const token = getBotToken();

  const response = await fetch(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
    },
  );
  const data = (await response
    .json()
    .catch(() => null)) as BotResponse<T> | null;
  if (!response.ok || !data?.ok || data.result === undefined) {
    throw new TelegramApiError(
      `${method} failed: ${data?.description ?? response.status}`,
      data?.error_code ?? response.status,
      data?.parameters?.retry_after,
    );
  }
  return data.result;
}

export type TelegramChat = {
  id: number;
  title?: string;
  username?: string;
  type: string;
};

export function getChat(chatId: string) {
  return callBot<TelegramChat>("getChat", { chat_id: chatId });
}

export async function sendTelegramMessage(chatId: string, text: string) {
  return callBot<{ message_id: number }>("sendMessage", {
    chat_id: chatId,
    text,
  });
}

export async function sendBroadcastText(chatId: string, text: string) {
  return sendTelegramMessage(chatId, text);
}

export async function sendBroadcastPhoto(
  chatId: string,
  photo: string,
  caption: string,
) {
  return callBot<{ message_id: number }>("sendPhoto", {
    chat_id: chatId,
    photo,
    caption,
  });
}

export async function sendPrivateTelegramFile(
  data: Uint8Array,
  mimeType: string,
  caption: string,
) {
  const token = getBotToken();
  const chatId = readDeployCredentialEnv("TELEGRAM_PROOF_CHANNEL_ID")?.trim();
  if (!chatId) {
    throw new TelegramApiError(
      "TELEGRAM_PROOF_CHANNEL_ID is not configured.",
      503,
    );
  }
  const channel = await getChat(chatId);
  if (channel.type !== "channel" || channel.username) {
    throw new TelegramApiError(
      "Telegram image storage must be a private channel.",
      503,
    );
  }

  const asDocument = mimeType === "image/webp";
  const method = asDocument ? "sendDocument" : "sendPhoto";
  const fileField = asDocument ? "document" : "photo";
  const extension = asDocument
    ? "webp"
    : mimeType === "image/png"
      ? "png"
      : "jpg";
  const form = new FormData();
  form.set("chat_id", chatId);
  form.set("caption", caption);
  form.set(
    fileField,
    new Blob([Buffer.from(data)], { type: mimeType }),
    `private-upload.${extension}`,
  );
  const response = await fetch(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: "POST",
      body: form,
    },
  );
  const payload = (await response.json().catch(() => null)) as BotResponse<{
    message_id: number;
    chat: { id: number };
    photo?: {
      file_id: string;
      width: number;
      height: number;
      file_size?: number;
    }[];
    document?: { file_id: string };
  }> | null;
  if (!response.ok || !payload?.ok || !payload.result) {
    throw new TelegramApiError(
      `${method} failed: ${payload?.description ?? response.status}`,
      payload?.error_code ?? response.status,
      payload?.parameters?.retry_after,
    );
  }

  const photo = payload.result.photo?.reduce((best, item) => {
    const pixels = item.width * item.height;
    const bestPixels = best.width * best.height;
    return pixels > bestPixels ||
      (pixels === bestPixels && (item.file_size ?? 0) > (best.file_size ?? 0))
      ? item
      : best;
  });
  const fileId = asDocument ? payload.result.document?.file_id : photo?.file_id;
  if (!fileId)
    throw new TelegramApiError("Telegram returned no screenshot file.");
  return {
    fileId,
    chatId: String(payload.result.chat.id),
    messageId: payload.result.message_id,
  };
}

export function sendSocialProofFile(
  data: Uint8Array,
  mimeType: string,
  telegramId: string,
) {
  return sendPrivateTelegramFile(
    data,
    mimeType,
    `Social task proof from Telegram user ${telegramId}`,
  );
}

export async function downloadTelegramFile(fileId: string) {
  const token = getBotToken();
  const file = await callBot<{ file_path?: string }>("getFile", {
    file_id: fileId,
  });
  if (!file.file_path) {
    throw new TelegramApiError("Telegram did not return a screenshot path.");
  }

  const url = new URL(
    file.file_path,
    `https://api.telegram.org/file/bot${token}/`,
  );
  if (url.origin !== "https://api.telegram.org") {
    throw new TelegramApiError("Telegram returned an invalid screenshot path.");
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new TelegramApiError(
      "Telegram screenshot download failed.",
      response.status,
    );
  }
  return new Uint8Array(await response.arrayBuffer());
}

export async function getChatMemberStatus(chatId: string, userId: string) {
  const member = await callBot<{ status: string }>("getChatMember", {
    chat_id: chatId,
    user_id: Number(userId),
  });
  return member.status;
}

let botProfileCache: { id: number; username?: string } | null = null;

export async function getBotProfile() {
  if (botProfileCache === null) {
    botProfileCache = await callBot<{ id: number; username?: string }>(
      "getMe",
      {},
    );
  }
  return botProfileCache;
}

export async function getBotId() {
  return (await getBotProfile()).id;
}
