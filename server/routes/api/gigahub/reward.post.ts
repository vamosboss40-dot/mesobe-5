import { defineEventHandler } from "h3";
import { z } from "zod";

import { requireVerifiedUser } from "../../../lib/access.js";
import { creditGigaHubReward } from "../../../lib/gigahub.js";
import { json } from "../../../lib/mesobe.js";

const providerId = z.union([
  z.string().min(1).max(80),
  z.number().int().nonnegative().safe(),
]);

const claimSchema = z.object({
  rewardId: providerId.transform(String),
  userId: z.string().regex(/^\d{1,20}$/),
  projectId: providerId.transform(String),
  amount: z.number().finite().positive(),
  hash: z.string().regex(/^[a-f\d]{40}$/i),
});

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;

  const parsed = claimSchema.safeParse(
    await event.req.json().catch(() => null),
  );
  if (!parsed.success) {
    console.warn("[gigahub] reward rejected: reason=invalid_payload");
    return json({ error: "Invalid GigaHub reward claim." }, 400);
  }

  const result = await creditGigaHubReward(parsed.data, user);
  if (!result.credited && result.reason !== "duplicate") {
    console.warn(`[gigahub] reward rejected: reason=${result.reason}`);
  }
  if (result.reason === "secret_not_configured") {
    return json(
      { error: "GigaHub reward verification is not configured." },
      503,
    );
  }
  if (result.reason === "invalid_hash" || result.reason === "user_mismatch") {
    return json({ error: "GigaHub reward verification failed." }, 403);
  }
  if (result.reason === "project_mismatch") {
    return json({ error: "Unknown GigaHub project." }, 400);
  }
  if (result.reason === "provider_disabled") {
    return json({ error: "Mesob Ad5 is currently disabled." }, 503);
  }
  if (result.reason === "reward_id_conflict") {
    return json(
      { error: "GigaHub reward was already used by another account." },
      409,
    );
  }
  return json({ ok: true, ...result });
});
