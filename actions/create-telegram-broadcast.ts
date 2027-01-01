import { defineAction, fail } from "@agent-native/core/action";
import { z } from "zod";

import { createTelegramBroadcast } from "../server/lib/telegram-broadcasts.js";
import { requireBroadcastAdmin } from "./_broadcast-auth.js";

const outputSchema = z.object({ id: z.string(), total: z.number().int() });

export default defineAction({
  title: "Create Telegram broadcast",
  description:
    "Create a Telegram bot broadcast for every currently registered, non-blocked bot user. Supports text up to 4096 characters or a photo caption up to 1024 characters with a privately stored Telegram image.",
  agentTool: false,
  schema: z.object({
    message: z
      .string()
      .trim()
      .max(4096)
      .describe(
        "Text message, or photo caption when an image upload is provided",
      ),
    imageUploadId: z
      .string()
      .uuid()
      .nullable()
      .describe(
        "Private Telegram image upload ID, or null for a text-only broadcast",
      ),
  }),
  outputSchema,
  run: async ({ message, imageUploadId }, ctx) => {
    const adminId = await requireBroadcastAdmin(ctx?.requestHeaders);
    if (message.length === 0 && !imageUploadId) {
      fail("Add message text or upload an image.", {
        errorCode: "broadcast_content_required",
      });
    }
    if (imageUploadId && message.length > 1024) {
      fail("Photo captions can be at most 1024 characters.", {
        errorCode: "broadcast_caption_too_long",
      });
    }
    try {
      return await createTelegramBroadcast(adminId, { message, imageUploadId });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      if (detail === "Broadcast image upload is missing or expired.") {
        fail(detail, {
          errorCode: "broadcast_image_upload_expired",
          statusCode: 409,
        });
      }
      if (
        /telegram_broadcast_image_uploads|telegram_file_id|image_mime_type/i.test(
          detail,
        )
      ) {
        fail(
          "Broadcast image storage is not ready. Apply database migration 0019 and try again.",
          { errorCode: "broadcast_storage_not_ready", statusCode: 503 },
        );
      }
      console.error("[telegram-broadcast] create failed", detail);
      fail("Could not create the broadcast. Try again or contact support.", {
        errorCode: "broadcast_create_failed",
        statusCode: 500,
      });
    }
  },
});
