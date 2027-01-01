import { defineEventHandler, getQuery, setHeader } from "h3";
import { z } from "zod";

import { getHomeBillboardImage } from "../../lib/home-billboard.js";
import { json } from "../../lib/mesobe.js";
import { TelegramApiError } from "../../lib/telegram-bot.js";

const idSchema = z.string().uuid();
const imageTypes = new Set(["image/jpeg", "image/png"]);

export default defineEventHandler(async (event) => {
  const id = idSchema.safeParse(getQuery(event).id);
  if (!id.success) return json({ error: "Billboard image not found." }, 404);

  try {
    const image = await getHomeBillboardImage(id.data);
    if (!image || !imageTypes.has(image.mimeType)) {
      return json({ error: "Billboard image not found." }, 404);
    }
    setHeader(event, "content-type", image.mimeType);
    setHeader(event, "cache-control", "public, max-age=86400, immutable");
    setHeader(event, "x-content-type-options", "nosniff");
    return new Response(Buffer.from(image.data));
  } catch (error) {
    if (error instanceof TelegramApiError && error.status === 503) {
      return json({ error: error.message }, 503);
    }
    console.error(
      "[home-billboard] image fetch failed",
      error instanceof TelegramApiError
        ? `Telegram status ${error.status ?? "unknown"}`
        : "Unexpected error",
    );
    return json({ error: "Billboard image could not be loaded." }, 503);
  }
});
