import { defineEventHandler } from "h3";
import { z } from "zod";

import { json } from "../../../../lib/mesobe.js";
import { createExternalCampaign, respond } from "../../../../lib/social.js";
import { requireAdmin } from "../../../../lib/wallet.js";

const body = z.object({
  kind: z.enum(["tiktok", "instagram"]),
  title: z.string().trim().min(2).max(120),
  taskUrl: z.string().trim().url().max(500),
  targetJoins: z.number().int().min(1).max(10000),
});

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success)
    return json({ error: "Check the task title, link, and target." }, 400);

  return respond(async () => ({
    campaign: await createExternalCampaign(admin, parsed.data),
  }));
});
