import { defineEventHandler } from "h3";
import { z } from "zod";

import { requireVerifiedUser } from "../../../lib/access.js";
import { creditPendingView, json } from "../../../lib/mesobe.js";

// Task and interstitial send no server postback, so the app reports completion.
export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) {
    console.warn(`[adsgram] claim rejected before crediting: ${user.status}`);
    return user;
  }

  const parsed = z
    .object({
      adType: z.enum(["int", "task"]),
    })
    .safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) {
    console.warn("[adsgram] claim rejected: invalid body");
    return json({ error: "Invalid request." }, 400);
  }

  const credited = await creditPendingView(user, parsed.data.adType, "client");
  if (!credited) {
    console.warn(
      `[adsgram] claim not credited (${parsed.data.adType}): no open session, cap, or cooldown`,
    );
  }
  return json({ credited });
});
