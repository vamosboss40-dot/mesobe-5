import { defineEventHandler } from "h3";

import { requireVerifiedUser } from "../../../lib/access.js";
import { getSocialTaskRewardSettings } from "../../../lib/social-task-reward-settings.js";
import { respond } from "../../../lib/social.js";

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;
  return respond(getSocialTaskRewardSettings);
});
