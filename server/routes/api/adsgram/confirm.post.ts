import { defineEventHandler } from "h3";
import { z } from "zod";

import { requireVerifiedUser } from "../../../lib/access.js";
import {
  adsgramConfig,
  creditPendingView,
  json,
} from "../../../lib/mesobe.js";

// Adsgram sends no reward callback for test ads, so this stands in for it.
export default defineEventHandler(async (event) => {
  if (!adsgramConfig().debug) return json({ error: "Not found." }, 404);
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) {
    console.warn(`[adsgram] confirm rejected before crediting: ${user.status}`);
    return user;
  }

  const parsed = z
    .object({ adType: z.enum(["reward", "int", "task", "spin"]) })
    .safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) {
    console.warn("[adsgram] confirm rejected: invalid body");
    return json({ error: "Invalid request." }, 400);
  }

  const credited = await creditPendingView(user, parsed.data.adType, "debug");
  if (!credited) {
    console.warn(`[adsgram] confirm not credited (${parsed.data.adType}): no open session, cap, or cooldown`);
  }
  return json({ credited });
});
