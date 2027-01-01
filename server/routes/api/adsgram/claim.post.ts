import { defineEventHandler } from "h3";
import { z } from "zod";

import { requireVerifiedUser } from "../../../lib/access.js";
import {
  ADS_REWARD_CLICK_ERROR,
  claimAdsReward,
  creditPendingView,
  json,
} from "../../../lib/mesobe.js";

// Task and Interstitial send no server postback, so the app reports completion.
// Caps, cooldowns and session expiry are still enforced server-side.
export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) {
    console.warn(`[adsgram] claim rejected before crediting: ${user.status}`);
    return user;
  }

  const parsed = z
    .object({
      adType: z.enum(["reward", "int", "task"]),
      sessionId: z.string().uuid().optional(),
    })
    .safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) {
    console.warn("[adsgram] claim rejected: invalid body");
    return json({ error: "Invalid request." }, 400);
  }

  if (parsed.data.adType === "reward") {
    const result = parsed.data.sessionId
      ? await claimAdsReward(user, parsed.data.sessionId)
      : { credited: false, reason: "session_missing" };
    if (!result.credited) {
      console.warn(`[adsgram] reward claim rejected: reason=${result.reason}`);
    }
    return json({
      ...result,
      error:
        result.reason === "click_missing" ||
        result.reason === "expired" ||
        result.reason === "session_missing"
          ? ADS_REWARD_CLICK_ERROR
          : undefined,
    });
  }

  const credited = await creditPendingView(user, parsed.data.adType, "client");
  if (!credited) {
    console.warn(
      `[adsgram] claim not credited (${parsed.data.adType}): no open session, cap, or cooldown`,
    );
  }
  return json({ credited });
});
