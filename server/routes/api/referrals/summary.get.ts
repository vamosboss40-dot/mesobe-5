import { defineEventHandler } from "h3";

import { json} from "../../../lib/mesobe.js";
import { requireVerifiedUser } from "../../../lib/access.js";
import {
  getReferralOverview,
  recordRequestIp,
} from "../../../lib/referrals.js";

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;
  await recordRequestIp(user, event);

  return json(await getReferralOverview(user));
});
