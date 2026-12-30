import { defineEventHandler } from "h3";
import { z } from "zod";

import { json } from "../../../../lib/mesobe.js";
import { createRedeemCode, requireAdmin, respondWallet } from "../../../../lib/wallet.js";

const body = z.object({
  code: z.string().trim().min(1).max(64),
  amountMesobe: z.number().int().positive().max(1_000_000),
  maxRedemptions: z.number().int().positive().max(100_000),
});

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Check the code, amount and uses." }, 400);

  return respondWallet(async () => ({ code: await createRedeemCode(parsed.data) }));
});
