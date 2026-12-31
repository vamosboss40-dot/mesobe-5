import { defineEventHandler, getRouterParam } from "h3";
import { z } from "zod";

import { json } from "../../../../../lib/mesobe.js";
import {
  respond,
  reviewSocialTaskSubmission,
} from "../../../../../lib/social.js";
import { requireAdmin } from "../../../../../lib/wallet.js";

const id = z.string().uuid();
const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    note: z.string().trim().max(500).nullish(),
  }),
  z.object({
    action: z.literal("reject"),
    note: z.string().trim().min(1, "Add a rejection reason.").max(500),
  }),
]);

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const submissionId = id.safeParse(getRouterParam(event, "id"));
  if (!submissionId.success)
    return json({ error: "Submission not found." }, 404);
  const parsed = body.safeParse(await event.req.json().catch(() => null));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Choose approve or reject." },
      400,
    );
  }

  return respond(() =>
    reviewSocialTaskSubmission(
      admin,
      submissionId.data,
      parsed.data.action,
      parsed.data.note?.trim() || null,
    ),
  );
});
