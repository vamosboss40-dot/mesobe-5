import { defineEventHandler } from "h3";

import {
  listExternalCampaigns,
  platformFeePercent,
} from "../../../../lib/social.js";
import { requireAdmin } from "../../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  return {
    feePercent: platformFeePercent(),
    campaigns: await listExternalCampaigns(),
  };
});
