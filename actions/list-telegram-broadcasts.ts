import { defineAction, fail } from "@agent-native/core/action";
import { z } from "zod";

import { listTelegramBroadcasts } from "../server/lib/telegram-broadcasts.js";
import { requireBroadcastAdmin } from "./_broadcast-auth.js";

const item = z.object({
  id: z.string(),
  message: z.string(),
  imageUrl: z.string().nullable(),
  hasImage: z.boolean(),
  createdBy: z.string(),
  createdAt: z.number(),
  completedAt: z.number().nullable(),
  total: z.number().int(),
  queued: z.number().int(),
  sending: z.number().int(),
  sent: z.number().int(),
  failed: z.number().int(),
  uncertain: z.number().int(),
  uncertainDeliveries: z.array(
    z.object({
      id: z.string(),
      broadcastId: z.string(),
      telegramId: z.string(),
      status: z.string(),
      lastError: z.string().nullable(),
    }),
  ),
});
const outputSchema = z.object({ broadcasts: z.array(item) });

export default defineAction({
  title: "List Telegram broadcasts",
  description:
    "List the 100 most recent Telegram bot broadcasts and their queued, sent, failed, and uncertain delivery counts.",
  agentTool: false,
  schema: z.object({}),
  outputSchema,
  http: { method: "GET" },
  run: async (_args, ctx) => {
    await requireBroadcastAdmin(ctx?.requestHeaders);
    try {
      return { broadcasts: await listTelegramBroadcasts() };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      if (
        /telegram_file_id|telegram_chat_id|telegram_message_id|image_mime_type/i.test(
          detail,
        )
      ) {
        fail(
          "Broadcast database setup is incomplete. Apply all statements in migration 0019, including the four ALTER TABLE statements.",
          { errorCode: "broadcast_schema_incomplete", statusCode: 503 },
        );
      }
      console.error("[telegram-broadcast] history query failed", detail);
      fail("Could not load broadcast history. Try again or contact support.", {
        errorCode: "broadcast_history_failed",
        statusCode: 500,
      });
    }
  },
});
