import { defineEventHandler } from "h3";
import { z } from "zod";

import {
  isSafeBillboardAction,
  isSafeBillboardImage,
} from "../../../../shared/billboard.js";
import type { BillboardSlide } from "../../../../shared/billboard.js";
import {
  homeBillboardImageExists,
  saveHomeBillboardSlide,
} from "../../../lib/home-billboard.js";
import { json } from "../../../lib/mesobe.js";
import { requireAdmin } from "../../../lib/wallet.js";

const slideSchema = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
    title: z.string().trim().min(1).max(100),
    subtitle: z.string().trim().min(1).max(240),
    badge: z.string().trim().max(48).nullable(),
    imageUrl: z.string().min(1).max(2048),
    aspectRatio: z.enum(["16/9", "21/9"]),
    ctaLabel: z.string().trim().min(1).max(40),
    actionType: z.enum([
      "route",
      "external_url",
      "ad_provider",
      "telegram_link",
    ]),
    actionValue: z.string().trim().min(1).max(2048),
    provider: z.enum(["adsgram", "onclicka", "custom"]).nullable(),
    isActive: z.boolean(),
    priority: z.number().int().min(0).max(100_000),
    startAt: z.number().int().positive().nullable(),
    endAt: z.number().int().positive().nullable(),
  })
  .superRefine((slide, context) => {
    if (!isSafeBillboardAction(slide as BillboardSlide)) {
      context.addIssue({
        code: "custom",
        message: "Choose a safe action value.",
      });
    }
    if (!isSafeBillboardImage(slide.imageUrl)) {
      context.addIssue({
        code: "custom",
        path: ["imageUrl"],
        message: "Choose an uploaded image or a safe HTTPS image URL.",
      });
    }
    if (
      slide.startAt !== null &&
      slide.endAt !== null &&
      slide.endAt <= slide.startAt
    ) {
      context.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "End time must be after start time.",
      });
    }
  });

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  const parsed = slideSchema.safeParse(
    await event.req.json().catch(() => null),
  );
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid slide." },
      400,
    );
  }
  if (parsed.data.imageUrl.startsWith("/api/billboard-image")) {
    const imageId = new URL(
      parsed.data.imageUrl,
      "https://mesobe.invalid",
    ).searchParams.get("id");
    if (!imageId || !(await homeBillboardImageExists(imageId))) {
      return json({ error: "Upload the billboard image before saving." }, 400);
    }
  }
  return json(await saveHomeBillboardSlide(parsed.data));
});
