import { defineEventHandler } from "h3";

import { getAdProviderSettings } from "../../../lib/ad-provider-settings.js";
import { json } from "../../../lib/mesobe.js";
import { requireAdmin } from "../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  return json(await getAdProviderSettings());
});
