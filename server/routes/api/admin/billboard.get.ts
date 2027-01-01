import { defineEventHandler } from "h3";

import { listAdminBillboardSlides } from "../../../lib/home-billboard.js";
import { json } from "../../../lib/mesobe.js";
import { requireAdmin } from "../../../lib/wallet.js";

export default defineEventHandler((event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  return listAdminBillboardSlides().then(json);
});
