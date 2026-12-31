import { putPrivateBlob } from "@agent-native/core/private-blob";
import {
  defineEventHandler,
  getHeader,
  readMultipartFormData,
} from "h3";

import { getDb, schema } from "../../../db.js";
import { json } from "../../../lib/mesobe.js";
import { requireVerifiedUser } from "../../../lib/access.js";
import { takeRateLimit } from "../../../lib/rate-limit.js";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;
  const slot = await takeRateLimit(`social-proof-upload:${user}`, 10, 60 * 60 * 1000);
  if (!slot.allowed) {
    return json(
      { error: "Too many screenshots. Try again later." },
      429,
      { "retry-after": String(slot.retryAfterSec) },
    );
  }

  const contentLength = Number(getHeader(event, "content-length") ?? 0);
  if (contentLength > MAX_IMAGE_BYTES + 64 * 1024) {
    return json({ error: "Choose a screenshot smaller than 8 MB." }, 413);
  }
  const parts = await readMultipartFormData(event);
  const image = parts?.find((part) => part.name === "image");
  if (!image?.data?.length) return json({ error: "Choose a screenshot." }, 400);
  if (image.data.length > MAX_IMAGE_BYTES) {
    return json({ error: "Choose a screenshot smaller than 8 MB." }, 413);
  }

  const isPng = image.data.length >= 8 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => image.data[index] === byte);
  const isJpeg = image.data.length >= 3 &&
    image.data[0] === 255 && image.data[1] === 216 && image.data[2] === 255;
  const isWebp = image.data.length >= 12 &&
    Buffer.from(image.data).toString("ascii", 0, 4) === "RIFF" &&
    Buffer.from(image.data).toString("ascii", 8, 12) === "WEBP";
  const mimeType = isPng ? "image/png" : isJpeg ? "image/jpeg" : isWebp ? "image/webp" : null;
  if (!mimeType || image.type !== mimeType) {
    return json({ error: "Only valid JPEG, PNG, or WebP screenshots are supported." }, 415);
  }

  try {
    const handle = await putPrivateBlob({
      data: image.data,
      filename: `social-task-proof-${crypto.randomUUID()}`,
      mimeType,
      metadata: { purpose: "social-task-proof", telegramId: user },
    });
    if (!handle) return json({ error: "Screenshot storage is not configured." }, 503);
    const uploadId = crypto.randomUUID();
    await getDb().insert(schema.socialTaskProofUploads).values({
      id: uploadId,
      telegramId: user,
      screenshotHandle: JSON.stringify(handle),
      createdAt: Date.now(),
    });
    return { uploadId };
  } catch (error) {
    console.error("[social-task-proof] upload failed", error);
    return json({ error: "Screenshot upload failed. Try again." }, 503);
  }
});
