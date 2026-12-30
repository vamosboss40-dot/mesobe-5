import { defineEventHandler, getRouterParam } from "h3";
import { z } from "zod";

import { json} from "../../../../../lib/mesobe.js";
import { requireVerifiedUser } from "../../../../../lib/access.js";
import { reportCampaign, respond } from "../../../../../lib/social.js";

const id = z.string().uuid();
const body = z.object({
  reason: z.enum(["spam", "scam", "fake_channel", "other"]),
});

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;

  const campaignId = id.safeParse(getRouterParam(event, "id"));
  if (!campaignId.success) return json({ error: "Task not found." }, 404);
  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Choose a report reason." }, 400);

  return respond(() =>
    reportCampaign(user, campaignId.data, parsed.data.reason),
  );
});
