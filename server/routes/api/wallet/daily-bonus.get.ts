import { defineEventHandler } from "h3";

import { json} from "../../../lib/mesobe.js";
import { requireVerifiedUser } from "../../../lib/access.js";
import { getDailyBonusStatus, respondWallet } from "../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;

  return respondWallet(() => getDailyBonusStatus(user));
});
