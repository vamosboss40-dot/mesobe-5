import { defineEventHandler } from "h3";
import { z } from "zod";

import { requireVerifiedUser } from "../../../lib/access.js";
import {
  cancelSession,
  json,
  startSession,
} from "../../../lib/mesobe.js";
import { recordRequestIp } from "../../../lib/referrals.js";

const body = z.union([
  z.object({ adType: z.enum(["reward", "int", "task", "spin"]) }),
  z.object({ cancelSessionId: z.string().uuid() }),
]);

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;
  await recordRequestIp(user, event);

  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request." }, 400);

  if ("cancelSessionId" in parsed.data) {
    await cancelSession(user, parsed.data.cancelSessionId);
    return json({ ok: true });
  }
  return startSession(user, parsed.data.adType);
});
