import { defineEventHandler } from "h3";

import { verifyAccess } from "../../../lib/access.js";
import { requireTelegramUser } from "../../../lib/mesobe.js";
import { respondWallet } from "../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const user = requireTelegramUser(event.req);
  if (user instanceof Response) return user;
  return respondWallet(() => verifyAccess(user));
});
