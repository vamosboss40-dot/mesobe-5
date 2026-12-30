import { defineEventHandler, getQuery } from "h3";

import {
  listDepositsByStatus,
  requireAdmin,
  respondWallet,
} from "../../../../lib/wallet.js";

const STATUSES = ["pending", "approved", "rejected"];

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const requested = String(getQuery(event).status ?? "pending");
  const status = STATUSES.includes(requested) ? requested : "pending";
  return respondWallet(async () => ({
    deposits: await listDepositsByStatus(status),
  }));
});
