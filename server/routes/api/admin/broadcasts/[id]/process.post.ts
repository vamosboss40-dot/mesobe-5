import { defineEventHandler, getRouterParam } from "h3";
import { z } from "zod";

import { json } from "../../../../../lib/mesobe.js";
import { TelegramApiError } from "../../../../../lib/telegram-bot.js";
import { processTelegramBroadcastBatch } from "../../../../../lib/telegram-broadcasts.js";
import { requireAdmin } from "../../../../../lib/wallet.js";

const idSchema = z.string().uuid();

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const id = idSchema.safeParse(getRouterParam(event, "id"));
  if (!id.success) return json({ error: "Broadcast not found." }, 404);

  try {
    return json(await processTelegramBroadcastBatch(id.data));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("[telegram-broadcast] batch failed", detail);
    if (detail === "Broadcast not found.") {
      return json({ error: detail }, 404);
    }
    if (error instanceof TelegramApiError) {
      return json({ error: error.message }, 503);
    }
    return json(
      {
        error: "Broadcast processing failed. Check the server logs and retry.",
      },
      500,
    );
  }
});
