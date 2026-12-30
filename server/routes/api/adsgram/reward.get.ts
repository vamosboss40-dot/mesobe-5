import { defineEventHandler, getQuery } from "h3";

import {
  AD_TYPES,
  adsgramConfig,
  creditPendingView,
  json,
  safeEqual,
} from "../../../lib/mesobe.js";

export default defineEventHandler(async (event) => {
  const secret = process.env.ADSGRAM_REWARD_SECRET; // config-ok: deploy secret
  if (!secret) return json({ error: "Reward URL is not set up." }, 503);

  const query = getQuery(event);
  if (!safeEqual(String(query.secret ?? ""), secret)) {
    return json({ error: "Forbidden." }, 403);
  }

  const userId = String(query.userId ?? "");
  const blockId = String(query.blockId ?? "").replace(/^task-/, "");
  const { blockIds } = adsgramConfig();
  // The amount always comes from the server rules, never from the URL.
  const adType = AD_TYPES.find(
    (type) => blockId && blockIds[type].replace(/^task-/, "") === blockId,
  );
  if (!/^\d{1,20}$/.test(userId) || !adType) {
    return json({ error: "Unknown user or block." }, 400);
  }

  return json({ credited: await creditPendingView(userId, adType, "adsgram") });
});
