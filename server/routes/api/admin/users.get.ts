import { defineEventHandler, getQuery } from "h3";
import { z } from "zod";

import { listAdminUsers } from "../../../lib/admin-users.js";
import { json } from "../../../lib/mesobe.js";
import { requireAdmin } from "../../../lib/wallet.js";

const pageSchema = z.coerce.number().int().min(1).max(1_000_000);
const searchSchema = z.string().trim().max(80).catch("");

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const query = getQuery(event);
  const page = pageSchema.safeParse(query.page ?? "1");
  const search = searchSchema.parse(query.search ?? "");
  if (!page.success) {
    return json({ error: "Invalid page number." }, 400);
  }
  return json(await listAdminUsers(page.data, search));
});
