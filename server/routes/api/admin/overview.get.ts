import { defineEventHandler } from "h3";

import { getAdminOverview } from "../../../lib/admin-overview.js";
import { requireAdmin } from "../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  return getAdminOverview();
});
