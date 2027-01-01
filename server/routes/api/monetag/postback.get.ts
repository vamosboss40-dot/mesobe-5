import { defineEventHandler, getQuery } from "h3";
import { z } from "zod";

import { MONETAG_ZONE_ID } from "../../../../shared/monetag.js";
import { json, safeEqual } from "../../../lib/mesobe.js";
import { creditMonetagReward } from "../../../lib/monetag.js";

const querySchema = z.object({
  secret: z.string().min(1),
  ymid: z.string().uuid(),
  zone_id: z.literal(MONETAG_ZONE_ID),
  reward_event_type: z.enum(["valued", "non_valued"]),
});

export default defineEventHandler(async (event) => {
  const expectedSecret = process.env.MONETAG_POSTBACK_SECRET?.trim();
  if (!expectedSecret) {
    return json({ error: "Monetag postback is not configured." }, 503);
  }

  const parsed = querySchema.safeParse(getQuery(event));
  if (!parsed.success || !safeEqual(parsed.data.secret, expectedSecret)) {
    return json({ error: "Invalid Monetag postback." }, 403);
  }

  const result = await creditMonetagReward({
    sessionId: parsed.data.ymid,
    zoneId: parsed.data.zone_id,
    rewardEventType: parsed.data.reward_event_type,
  });
  return json({ ok: true, ...result });
});
