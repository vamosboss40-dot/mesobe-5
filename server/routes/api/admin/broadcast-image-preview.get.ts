import { defineEventHandler, getQuery, setHeader } from "h3";
import { z } from "zod";

import { json } from "../../../lib/mesobe.js";
import { TelegramApiError } from "../../../lib/telegram-bot.js";
import { getTelegramBroadcastImage } from "../../../lib/telegram-broadcasts.js";
import { requireAdmin } from "../../../lib/wallet.js";

const idSchema = z.string().uuid();
const imageTypes = new Set(["image/jpeg", "image/png"]);

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  const id = idSchema.safeParse(getQuery(event).id);
  if (!id.success) return json({ error: "Broadcast image not found." }, 404);

  try {
    const image = await getTelegramBroadcastImage(id.data);
    if (!image) return json({ error: "Broadcast image not found." }, 404);
    if (!image.mimeType || !imageTypes.has(image.mimeType)) {
      return json({ error: "Broadcast image type is not supported." }, 415);
    }
    setHeader(event, "content-type", image.mimeType);
    setHeader(event, "cache-control", "private, no-store");
    setHeader(event, "x-content-type-options", "nosniff");
    return new Response(Buffer.from(image.data));
  } catch (error) {
    if (error instanceof TelegramApiError && error.status === 503) {
      return json({ error: error.message }, 503);
    }
    console.error(
      "[telegram-broadcast] image preview failed",
      error instanceof TelegramApiError
        ? `Telegram status ${error.status ?? "unknown"}`
        : "Unexpected error",
    );
    return json({ error: "Broadcast image could not be loaded." }, 503);
  }
});
