import { defineEventHandler, getQuery } from "h3";

import {
  listWithdrawalsByStatus,
  requireAdmin,
  respondWallet,
} from "../../../../lib/wallet.js";

const STATUSES = ["pending", "completed", "rejected"];

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const requested = String(getQuery(event).status ?? "pending");
  const status = STATUSES.includes(requested) ? requested : "pending";
  return respondWallet(async () => ({
    withdrawals: await listWithdrawalsByStatus(status),
  }));
});
