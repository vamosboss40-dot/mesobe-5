import { defineEventHandler, getRouterParam } from "h3";
import { z } from "zod";

import { requireVerifiedUser } from "../../../../../lib/access.js";
import { json } from "../../../../../lib/mesobe.js";
import { respond, submitSocialTaskProof } from "../../../../../lib/social.js";

const id = z.string().uuid();
const body = z.object({
  profileUsername: z.string().trim().min(1).max(31),
  proofUploadId: z.string().uuid(),
});

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;

  const campaignId = id.safeParse(getRouterParam(event, "id"));
  if (!campaignId.success) return json({ error: "Task not found." }, 404);
  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success)
    return json({ error: "Add your username and screenshot." }, 400);

  return respond(() =>
    submitSocialTaskProof(user, campaignId.data, parsed.data),
  );
});
