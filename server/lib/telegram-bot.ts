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

async function callBot<T>(method: string, params: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN; // config-ok: deploy secret
  if (!token) throw new TelegramApiError("TELEGRAM_BOT_TOKEN is not set.");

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

export async function sendBroadcastText(chatId: string, text: string) {
  return callBot<{ message_id: number }>("sendMessage", {
    chat_id: chatId,
    text,
  });
}

export async function sendBroadcastPhoto(
  chatId: string,
  photoUrl: string,
  caption: string,
) {
  return callBot<{ message_id: number }>("sendPhoto", {
    chat_id: chatId,
    photo: photoUrl,
    caption,
  });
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
