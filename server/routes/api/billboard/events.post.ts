import { defineEventHandler } from "h3";
import { z } from "zod";

import { requireVerifiedUser } from "../../../lib/access.js";
import { trackHomeBillboardEvent } from "../../../lib/home-billboard.js";
import { json } from "../../../lib/mesobe.js";

const body = z.object({
  slideId: z.string().min(1).max(80),
  eventType: z.enum(["impression", "click"]),
  viewId: z.string().uuid(),
});

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;
  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid billboard event." }, 400);
  return json({
    tracked: await trackHomeBillboardEvent({
      ...parsed.data,
      telegramId: user,
    }),
  });
});
