import { defineEventHandler, getRouterParam } from "h3";
import { z } from "zod";

import { json } from "../../../../../lib/mesobe.js";
import {
  approveDeposit,
  requireAdmin,
  respondWallet,
} from "../../../../../lib/wallet.js";

const id = z.string().uuid();

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const depositId = id.safeParse(getRouterParam(event, "id"));
  if (!depositId.success) return json({ error: "Deposit not found." }, 404);

  return respondWallet(async () => ({
    deposit: await approveDeposit(admin, depositId.data),
  }));
});
