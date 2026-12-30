import { defineEventHandler } from "h3";

import { json} from "../../../lib/mesobe.js";
import { requireVerifiedUser } from "../../../lib/access.js";
import {
  depositDestinations,
  getBalances,
  getPayoutAddresses,
  listOwnDeposits,
  listOwnWithdrawals,
  respondWallet,
} from "../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;

  return respondWallet(async () => ({
    destinations: depositDestinations(),
    balances: await getBalances(user),
    deposits: await listOwnDeposits(user),
    withdrawals: await listOwnWithdrawals(user),
    payoutAddresses: await getPayoutAddresses(user),
  }));
});
