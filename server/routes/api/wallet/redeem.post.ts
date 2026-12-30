import { defineEventHandler } from "h3";
import { z } from "zod";

import { json} from "../../../lib/mesobe.js";
import { requireVerifiedUser } from "../../../lib/access.js";
import { redeemCode, respondWallet } from "../../../lib/wallet.js";

const body = z.object({ code: z.string().trim().min(1).max(64) });

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;

  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Enter a code to redeem." }, 400);

  return respondWallet(() => redeemCode(user, parsed.data.code));
});
