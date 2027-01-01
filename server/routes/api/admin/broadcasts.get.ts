import { defineEventHandler } from "h3";

import { json } from "../../../lib/mesobe.js";
import { listTelegramBroadcasts } from "../../../lib/telegram-broadcasts.js";
import { requireAdmin } from "../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  try {
    return json({ broadcasts: await listTelegramBroadcasts() });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("[telegram-broadcast] history query failed", detail);
    if (
      /telegram_broadcast_image_uploads|telegram_file_id|telegram_chat_id|telegram_message_id|image_mime_type/i.test(
        detail,
      )
    ) {
      return json(
        {
          error:
            "Broadcast database setup is incomplete. Apply all statements in migration 0019, including the four ALTER TABLE statements.",
        },
        503,
      );
    }
    return json(
      {
        error:
          "Could not load broadcast history. Check the database connection and retry.",
      },
      500,
    );
  }
});
