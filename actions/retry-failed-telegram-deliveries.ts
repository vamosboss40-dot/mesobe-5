import { defineAction } from "@agent-native/core/action";
import { z } from "zod";

import { retryFailedTelegramDeliveries } from "../server/lib/telegram-broadcasts.js";
import { requireBroadcastAdmin } from "./_broadcast-auth.js";

const outputSchema = z.object({ queued: z.number().int() });

export default defineAction({
  title: "Retry failed Telegram deliveries",
  description:
    "Queue only definitely failed Telegram deliveries from a broadcast for another attempt; interrupted or uncertain sends are never retried automatically.",
  agentTool: false,
  schema: z.object({ id: z.string().uuid() }),
  outputSchema,
  run: async ({ id }, ctx) => {
    await requireBroadcastAdmin(ctx?.requestHeaders);
    return { queued: await retryFailedTelegramDeliveries(id) };
  },
});
