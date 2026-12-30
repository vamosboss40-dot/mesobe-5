import { uploadFile } from "@agent-native/core/file-upload";
import {
  defineEventHandler,
  getHeader,
  readMultipartFormData,
  setResponseStatus,
} from "h3";

import { json } from "../../../lib/mesobe.js";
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
    const result = await uploadFile({
      data: image.data,
      filename: `telegram-broadcast-${crypto.randomUUID()}.${isPng ? "png" : "jpg"}`,
      mimeType: isPng ? "image/png" : "image/jpeg",
    });
    if (!result)
      return json(
        {
          error:
            "Image storage is not configured. Configure file uploads and try again.",
        },
        503,
      );
    setResponseStatus(event, 201);
    return { url: result.url };
  } catch (error) {
    console.error("[telegram-broadcast] image upload failed", error);
    return json(
      { error: "Image upload failed. Check file storage settings and retry." },
      503,
    );
  }
});
