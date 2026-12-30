import { defineAction, fail } from "@agent-native/core/action";
import { z } from "zod";

import { processTelegramBroadcastBatch } from "../server/lib/telegram-broadcasts.js";
import { requireBroadcastAdmin } from "./_broadcast-auth.js";

const outputSchema = z.object({
  sent: z.number().int(),
  failed: z.number().int(),
  uncertain: z.number().int(),
  remaining: z.number().int(),
  retryAfterSec: z.number().int().nullable(),
});

export default defineAction({
  title: "Process Telegram broadcast batch",
  description:
    "Deliver the next bounded batch of queued messages for an admin-created Telegram broadcast, respecting Telegram retry delays and preserving uncertain sends for manual resolution.",
  agentTool: false,
  schema: z.object({
    id: z.string().uuid().describe("Broadcast id to resume sending"),
  }),
  outputSchema,
  run: async ({ id }, ctx) => {
    await requireBroadcastAdmin(ctx?.requestHeaders);
    try {
      return await processTelegramBroadcastBatch(id);
    } catch (error) {
      if (error instanceof Error && error.message === "Broadcast not found.") {
        fail("Broadcast not found.", {
          errorCode: "broadcast_not_found",
          statusCode: 404,
        });
      }
      throw error;
    }
  },
});
