import {
  readPrivateBlob,
  type PrivateBlobHandle,
} from "@agent-native/core/private-blob";
import { defineEventHandler, getRouterParam, setHeader } from "h3";
import { z } from "zod";

import { json } from "../../../../../lib/mesobe.js";
import { getSocialTaskSubmission } from "../../../../../lib/social.js";
import {
  downloadTelegramFile,
  TelegramApiError,
} from "../../../../../lib/telegram-bot.js";
import { requireAdmin } from "../../../../../lib/wallet.js";

const id = z.string().uuid();
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  const submissionId = id.safeParse(getRouterParam(event, "id"));
  if (!submissionId.success)
    return json({ error: "Submission not found." }, 404);
  const submission = await getSocialTaskSubmission(submissionId.data);
  if (!submission) return json({ error: "Submission not found." }, 404);

  if (submission.telegramFileId) {
    try {
      const image = await downloadTelegramFile(submission.telegramFileId);
      const mimeType = submission.mimeType;
      if (!mimeType || !ALLOWED_MIME_TYPES.has(mimeType)) {
        return json({ error: "Screenshot type is not supported." }, 415);
      }
      setHeader(event, "content-type", mimeType);
      setHeader(event, "cache-control", "private, no-store");
      setHeader(event, "x-content-type-options", "nosniff");
      return new Response(Buffer.from(image));
    } catch (error) {
      if (error instanceof TelegramApiError && error.status === 503) {
        return json({ error: error.message }, 503);
      }
      if (
        error instanceof TelegramApiError &&
        [400, 404, 410].includes(error.status ?? 0)
      ) {
        return json(
          {
            error:
              "This Telegram screenshot is unavailable. Ask the user to resubmit it.",
          },
          410,
        );
      }
      console.error(
        "[social-task-proof] Telegram image fetch failed",
        error instanceof TelegramApiError
          ? `Telegram status ${error.status ?? "unknown"}`
          : "Unexpected error",
      );
      return json(
        { error: "Screenshot could not be fetched from Telegram. Try again." },
        503,
      );
    }
  }

  if (submission.screenshotHandle) {
    let handle: PrivateBlobHandle;
    try {
      handle = JSON.parse(submission.screenshotHandle) as PrivateBlobHandle;
    } catch {
      return json({ error: "Screenshot is unavailable." }, 410);
    }
    if (
      handle.opaque !== true ||
      handle.metadata?.purpose !== "social-task-proof"
    ) {
      return json({ error: "Screenshot is unavailable." }, 410);
    }
    try {
      const image = await readPrivateBlob(handle);
      setHeader(
        event,
        "content-type",
        image.mimeType ?? "application/octet-stream",
      );
      setHeader(event, "cache-control", "private, no-store");
      setHeader(event, "x-content-type-options", "nosniff");
      return new Response(Buffer.from(image.data));
    } catch {
      return json({ error: "Legacy screenshot is unavailable." }, 410);
    }
  }

  return json({ error: "Screenshot reference is missing." }, 410);
});
