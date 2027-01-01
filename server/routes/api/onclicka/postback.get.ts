import { defineEventHandler, getQuery } from "h3";
import { z } from "zod";

import { ONCLICKA_SPOT_ID } from "../../../../shared/onclicka.js";
import { json, safeEqual } from "../../../lib/mesobe.js";
import { creditOnclickaReward } from "../../../lib/onclicka.js";

const querySchema = z.object({
  USERID: z.string().regex(/^\d{1,20}$/),
  secret: z.string().min(1),
});

export default defineEventHandler(async (event) => {
  const expectedSecret = process.env.ONCLICKA_POSTBACK_SECRET?.trim();
  if (!expectedSecret) {
    return json({ error: "OnClickA postback is not configured." }, 503);
  }

  const parsed = querySchema.safeParse(getQuery(event));
  if (!parsed.success || !safeEqual(parsed.data.secret, expectedSecret)) {
    console.warn("[onclicka] rejected postback");
    return json({ error: "Invalid OnClickA postback." }, 403);
  }

  const result = await creditOnclickaReward(
    parsed.data.USERID,
    ONCLICKA_SPOT_ID,
  );
  console.info("[onclicka] verified callback", {
    telegramId: parsed.data.USERID,
    ...result,
  });
  return json({ ok: true, ...result });
});
