import { defineEventHandler } from "h3";
import { z } from "zod";

import { json } from "../../../lib/mesobe.js";
import { setSocialTaskReward } from "../../../lib/social-task-reward-settings.js";
import { requireAdmin } from "../../../lib/wallet.js";

const body = z.object({
  kind: z.enum(["channel", "bot"]),
  reward: z.number().int().min(1).max(1_000_000),
});

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success)
    return json({ error: "Enter a reward from 1 to 1,000,000 MESOBE." }, 400);

  return json(
    await setSocialTaskReward(parsed.data.kind, parsed.data.reward, admin),
  );
});
