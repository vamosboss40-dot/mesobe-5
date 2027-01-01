import { defineEventHandler, getQuery } from "h3";

import {
  ADS_REWARD_BLOCK_ID,
  AD_TYPES,
  adsgramConfig,
  creditPendingView,
  json,
  verifyAdsRewardCallback,
  safeEqual,
} from "../../../lib/mesobe.js";

export default defineEventHandler(async (event) => {
  const secret = process.env.ADSGRAM_REWARD_SECRET; // config-ok: deploy secret
  if (!secret) {
    console.warn(
      "[adsgram] reward callback rejected: reason=secret_not_configured",
    );
    return json({ error: "Reward URL is not set up." }, 503);
  }

  const query = getQuery(event);
  if (!safeEqual(String(query.secret ?? ""), secret)) {
    console.warn("[adsgram] reward callback rejected: reason=secret_mismatch");
    return json({ error: "Forbidden." }, 403);
  }

  const userId = String(query.userId ?? "");
  const requestedBlockId = String(query.blockId ?? "");
  const blockId = requestedBlockId.replace(/^task-/, "");
  const { blockIds } = adsgramConfig();
  // The amount always comes from the server rules, never from the URL.
  const adType = AD_TYPES.find(
    (type) => blockId && blockIds[type].replace(/^task-/, "") === blockId,
  );
  if (
    !/^\d{1,20}$/.test(userId) ||
    !adType ||
    (adType === "reward" && requestedBlockId !== ADS_REWARD_BLOCK_ID)
  ) {
    console.warn(
      "[adsgram] reward callback rejected: reason=invalid_user_or_block",
    );
    return json({ error: "Unknown user or block." }, 400);
  }

  const result =
    adType === "reward"
      ? await verifyAdsRewardCallback(userId, blockId)
      : {
          credited: await creditPendingView(userId, adType, "adsgram"),
          reason: "callback_processed",
        };
  if (!result.credited) {
    console.warn(
      `[adsgram] reward callback not credited: adType=${adType} reason=${result.reason}`,
    );
  }
  return json(result);
});
