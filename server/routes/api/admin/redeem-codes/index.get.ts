import { defineEventHandler } from "h3";

import { listRedeemCodes, requireAdmin, respondWallet } from "../../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  return respondWallet(async () => ({ codes: await listRedeemCodes() }));
});
