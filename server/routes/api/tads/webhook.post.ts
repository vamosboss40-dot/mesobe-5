import { createHmac, timingSafeEqual } from "node:crypto";

import { defineEventHandler, getHeader } from "h3";
import { z } from "zod";

import { json } from "../../../lib/mesobe.js";
import { creditTadsReward } from "../../../lib/tads.js";

const payloadSchema = z.object({
  telegram_id: z.string().regex(/^\d+$/),
  widget_id: z.string(),
});

export default defineEventHandler(async (event) => {
  const secret = process.env.TADS_WEBHOOK_SECRET; // config-ok: deploy secret
  if (!secret?.trim()) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("TADS_WEBHOOK_SECRET is not configured; rejecting webhook.");
    }
    return json({ error: "TADS webhook is not configured." }, 503);
  }

  const header = getHeader(event, "x-tads-signature") ?? "";
  const match = /^t=(\d+),v1=([a-f\d]{64})$/i.exec(header);
  if (!match) return json({ error: "Invalid TADS signature." }, 401);

  const timestamp = match[1]!;
  const providedSignature = match[2]!;
  const timestampSeconds = Number(timestamp);
  if (
    !Number.isSafeInteger(timestampSeconds) ||
    Math.abs(Date.now() / 1000 - timestampSeconds) > 300
  ) {
    return json({ error: "Expired TADS signature." }, 401);
  }

  const rawBody = await event.req.text();
  const expectedSignature = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest();
  if (
    !timingSafeEqual(Buffer.from(providedSignature, "hex"), expectedSignature)
  ) {
    return json({ error: "Invalid TADS signature." }, 401);
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid TADS webhook body." }, 400);
  }
  const parsed = payloadSchema.safeParse(parsedBody);
  if (!parsed.success || !["14890", "14897"].includes(parsed.data.widget_id)) {
    return json({ error: "Invalid TADS reward payload." }, 400);
  }

  const result = await creditTadsReward(
    parsed.data.telegram_id,
    `tads:${parsed.data.widget_id}:${providedSignature.toLowerCase()}`,
    parsed.data.widget_id,
  );
  return json({ ok: true, ...result });
});
