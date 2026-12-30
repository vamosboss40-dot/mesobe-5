import { defineEventHandler } from "h3";

import { requireAdmin } from "../../../lib/wallet.js";

export default defineEventHandler((event) => {
  const admin = requireAdmin(event.req);
  return { isAdmin: !(admin instanceof Response) };
});
