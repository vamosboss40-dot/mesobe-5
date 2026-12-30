import { defineEventHandler } from "h3";

import { requireVerifiedUser } from "../../../lib/access.js";
import { listOwnedCampaigns, respond } from "../../../lib/social.js";

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;
  return respond(() => listOwnedCampaigns(user));
});
