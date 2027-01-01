import {
  defineEventHandler,
  getHeader,
  readMultipartFormData,
  setResponseStatus,
} from "h3";

import { getDb, schema } from "../../../db.js";
import { json } from "../../../lib/mesobe.js";
import {
  sendPrivateTelegramFile,
  TelegramApiError,
} from "../../../lib/telegram-bot.js";
import { requireAdmin } from "../../../lib/wallet.js";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;

  const contentLength = Number(getHeader(event, "content-length") ?? 0);
  if (contentLength > MAX_IMAGE_BYTES + 64 * 1024) {
    return json({ error: "Choose an image smaller than 10 MB." }, 413);
  }

  const parts = await readMultipartFormData(event);
  const image = parts?.find((part) => part.name === "image");
  if (!image?.data?.length)
    return json({ error: "Choose a JPEG or PNG image." }, 400);
  if (image.data.length > MAX_IMAGE_BYTES) {
    return json({ error: "Choose an image smaller than 10 MB." }, 413);
  }

  const isPng =
    image.data.length >= 8 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every(
      (byte, index) => image.data[index] === byte,
    );
  const isJpeg =
    image.data.length >= 3 &&
    image.data[0] === 255 &&
    image.data[1] === 216 &&
    image.data[2] === 255;
  if (
    (!isPng && !isJpeg) ||
    (isPng && image.type !== "image/png") ||
    (isJpeg && image.type !== "image/jpeg")
  ) {
    return json(
      { error: "Only valid JPEG and PNG images are supported." },
      415,
    );
  }

  try {
    const mimeType = isPng ? "image/png" : "image/jpeg";
    const file = await sendPrivateTelegramFile(
      image.data,
      mimeType,
      "Telegram broadcast image",
    );
    const uploadId = crypto.randomUUID();
    const uploadedAt = Date.now();
    await getDb().insert(schema.telegramBroadcastImageUploads).values({
      id: uploadId,
      createdBy: admin,
      telegramFileId: file.fileId,
      telegramChatId: file.chatId,
      telegramMessageId: file.messageId,
      mimeType,
      uploadedAt,
    });
    setResponseStatus(event, 201);
    return { imageUploadId: uploadId };
  } catch (error) {
    console.error(
      "[telegram-broadcast] image upload failed",
      error instanceof TelegramApiError
        ? `Telegram status ${error.status ?? "unknown"}`
        : "Unexpected error",
    );
    if (error instanceof TelegramApiError) {
      return json({ error: error.message }, error.status ?? 503);
    }
    return json(
      {
        error:
          "Broadcast image storage is unavailable. Confirm database migration 0019 is applied.",
      },
      503,
    );
  }
});
