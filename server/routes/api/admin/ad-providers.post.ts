import { defineEventHandler } from "h3";
import { z } from "zod";

import { setAdProviderEnabled } from "../../../lib/ad-provider-settings.js";
import { json } from "../../../lib/mesobe.js";
import { requireAdmin } from "../../../lib/wallet.js";

const body = z.object({
  provider: z.enum(["adsgram", "monetag", "onclicka", "tads", "gigahub"]),
  enabled: z.boolean(),
});

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid provider setting." }, 400);
  if (parsed.data.provider === "onclicka" && parsed.data.enabled) {
    return json(
      {
        error:
          "OnClickA is unavailable until callback authentication is verified.",
      },
      503,
    );
  }

  return json(
    await setAdProviderEnabled(
      parsed.data.provider,
      parsed.data.enabled,
      admin,
    ),
  );
});
