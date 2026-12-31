import { defineEventHandler } from "h3";
import { z } from "zod";

import { requireVerifiedUser } from "../../../lib/access.js";
import { json } from "../../../lib/mesobe.js";
import { startOnclickaSession } from "../../../lib/onclicka.js";
import { recordRequestIp } from "../../../lib/referrals.js";

const bodySchema = z.union([
  z.object({ cancelSessionId: z.string().uuid() }),
  z.object({}),
]);

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;
  await recordRequestIp(user, event);

  const parsed = bodySchema.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request." }, 400);
  return startOnclickaSession(
    user,
    "cancelSessionId" in parsed.data ? parsed.data.cancelSessionId : undefined,
  );
});
