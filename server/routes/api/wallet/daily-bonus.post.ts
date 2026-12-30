import { defineEventHandler } from "h3";

import { requireVerifiedUser } from "../../../lib/access.js";
import { claimDailyBonus, respondWallet } from "../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;

  return respondWallet(() => claimDailyBonus(user));
});
