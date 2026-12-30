import { defineEventHandler } from "h3";

import { getAccessStatus, requiredChannels } from "../../../lib/access.js";
import { json, requireTelegramUser } from "../../../lib/mesobe.js";
import { respondWallet, WalletError } from "../../../lib/wallet.js";

export default defineEventHandler(async (event) => {
  const channels = requiredChannels().map(({ username, url }) => ({
    username,
    url,
  }));
  if (channels.length === 0) {
    return json({ required: false, verified: true, channels });
  }

  const user = requireTelegramUser(event.req);
  if (user instanceof Response) {
    return json({
      required: true,
      verified: false,
      authRequired: true,
      channels,
    });
  }

  try {
    return json({ ...(await getAccessStatus(user)), authRequired: false });
  } catch (error) {
    if (!(error instanceof WalletError)) throw error;
    return json({
      required: true,
      verified: false,
      authRequired: false,
      error: error.message,
      channels,
    });
  }
});
