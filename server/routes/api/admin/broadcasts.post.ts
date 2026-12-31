import { defineEventHandler } from "h3";
import { z } from "zod";

import { json } from "../../../lib/mesobe.js";
import { createTelegramBroadcast } from "../../../lib/telegram-broadcasts.js";
import { requireAdmin } from "../../../lib/wallet.js";

const body = z.object({
  message: z.string().trim().max(4096),
  imageUploadId: z.string().uuid().nullable(),
});

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) {
    return json({ error: "Enter a valid message or attach an image." }, 400);
  }
  if (!parsed.data.message && !parsed.data.imageUploadId) {
    return json({ error: "Enter a message or attach an image." }, 400);
  }
  if (parsed.data.imageUploadId && parsed.data.message.length > 1024) {
    return json(
      { error: "Image captions can be up to 1,024 characters." },
      400,
    );
  }

  try {
    return json(
      await createTelegramBroadcast(admin, {
        message: parsed.data.message,
        imageUploadId: parsed.data.imageUploadId,
      }),
      201,
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("[telegram-broadcast] create failed", detail);
    if (detail === "Broadcast image upload is missing or expired.") {
      return json({ error: detail }, 409);
    }
    if (
      /telegram_broadcast_image_uploads|telegram_file_id|telegram_chat_id|telegram_message_id|image_mime_type/i.test(
        detail,
      )
    ) {
      return json(
        {
          error:
            "Broadcast image storage is not ready. Apply all statements in migration 0019, including the four ALTER TABLE statements.",
        },
        503,
      );
    }
    return json(
      {
        error:
          "Could not create the broadcast. Check the database connection and retry.",
      },
      500,
    );
  }
});
