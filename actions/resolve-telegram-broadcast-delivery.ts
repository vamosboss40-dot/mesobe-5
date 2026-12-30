import { defineAction, fail } from "@agent-native/core/action";
import { z } from "zod";

import { resolveUncertainTelegramDelivery } from "../server/lib/telegram-broadcasts.js";
import { requireBroadcastAdmin } from "./_broadcast-auth.js";

const outputSchema = z.object({ changed: z.boolean() });

export default defineAction({
  title: "Resolve uncertain Telegram delivery",
  description:
    "Mark an interrupted Telegram broadcast delivery as sent, or explicitly queue it again with possible duplicate delivery.",
  agentTool: false,
  schema: z.object({
    broadcastId: z.string().uuid(),
    deliveryId: z.string(),
    resolution: z
      .enum(["sent", "retry"])
      .describe("Mark as sent, or retry with duplicate risk"),
  }),
  outputSchema,
  run: async ({ broadcastId, deliveryId, resolution }, ctx) => {
    await requireBroadcastAdmin(ctx?.requestHeaders);
    const result = await resolveUncertainTelegramDelivery(
      broadcastId,
      deliveryId,
      resolution,
    );
    if (!result.changed)
      fail("This delivery is no longer awaiting review.", {
        errorCode: "delivery_not_uncertain",
        statusCode: 409,
      });
    return result;
  },
});
