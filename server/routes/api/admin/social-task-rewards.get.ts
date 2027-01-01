import { defineEventHandler } from "h3";

import { json } from "../../../lib/mesobe.js";
import { getSocialTaskRewardSettings } from "../../../lib/social-task-reward-settings.js";
import { requireAdmin } from "../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  return json(await getSocialTaskRewardSettings());
});
