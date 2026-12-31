import { defineEventHandler, getQuery } from "h3";

import { json } from "../../../../lib/mesobe.js";
import { listSocialTaskSubmissions, respond } from "../../../../lib/social.js";
import { requireAdmin } from "../../../../lib/wallet.js";

const STATUSES = ["pending", "approved", "rejected"] as const;

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  const requested = String(getQuery(event).status ?? "pending");
  if (!STATUSES.includes(requested as (typeof STATUSES)[number])) {
    return json({ error: "Invalid submission status." }, 400);
  }
  return respond(async () => ({
    submissions: (
      await listSocialTaskSubmissions(requested as (typeof STATUSES)[number])
    ).map(
      ({ screenshotHandle: _screenshotHandle, ...submission }) => submission,
    ),
  }));
});
