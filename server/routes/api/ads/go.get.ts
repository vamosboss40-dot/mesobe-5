import { defineEventHandler, getQuery, sendRedirect, setHeader } from "h3";
import { z } from "zod";

import {
  ADS_REWARD_BLOCK_ID,
  markAdsRewardClicked,
  json,
} from "../../../lib/mesobe.js";

const querySchema = z.object({
  session: z.string().uuid(),
  userId: z.string().regex(/^\d{1,20}$/),
});
const DESTINATION = "https://t.me/MesobeEarn12_bot";

export default defineEventHandler(async (event) => {
  const parsed = querySchema.safeParse(getQuery(event));
  if (!parsed.success) {
    console.warn("[adsgram] click redirect rejected: reason=invalid_query");
    return json({ error: "Invalid Ads reward click link." }, 400);
  }

  const result = await markAdsRewardClicked(
    parsed.data.userId,
    parsed.data.session,
  );
  if (result.reason === "expired") {
    console.warn(
      `[adsgram] click redirect rejected: blockId=${ADS_REWARD_BLOCK_ID} reason=expired`,
    );
    return json({ error: "Ads reward session expired." }, 410);
  }
  if (
    !result.credited &&
    result.reason !== "callback_pending" &&
    result.reason !== "cooldown"
  ) {
    console.warn(
      `[adsgram] click redirect rejected: blockId=${ADS_REWARD_BLOCK_ID} reason=${result.reason}`,
    );
    return json({ error: "Ads reward click could not be verified." }, 403);
  }

  setHeader(event, "cache-control", "no-store");
  return sendRedirect(event, DESTINATION, 302);
});
