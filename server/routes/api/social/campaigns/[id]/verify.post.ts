import { defineEventHandler, getRouterParam } from "h3";
import { z } from "zod";

import { requireVerifiedUser } from "../../../../../lib/access.js";
import { json } from "../../../../../lib/mesobe.js";
import { respond, verifyJoinTask } from "../../../../../lib/social.js";

const id = z.string().uuid();

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;

  const campaignId = id.safeParse(getRouterParam(event, "id"));
  if (!campaignId.success) return json({ error: "Task not found." }, 404);

  return respond(() => verifyJoinTask(user, campaignId.data));
});
