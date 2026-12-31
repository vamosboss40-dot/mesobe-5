import {
  readPrivateBlob,
  type PrivateBlobHandle,
} from "@agent-native/core/private-blob";
import { defineEventHandler, getRouterParam, setHeader } from "h3";
import { z } from "zod";

import { getSocialTaskSubmission } from "../../../../../lib/social.js";
import { requireAdmin } from "../../../../../lib/wallet.js";

const id = z.string().uuid();

export default defineEventHandler(async (event) => {
  const admin = requireAdmin(event.req);
  if (admin instanceof Response) return admin;
  const submissionId = id.safeParse(getRouterParam(event, "id"));
  if (!submissionId.success) return new Response("Not found", { status: 404 });
  const submission = await getSocialTaskSubmission(submissionId.data);
  if (!submission) return new Response("Not found", { status: 404 });

  let handle: PrivateBlobHandle;
  try {
    handle = JSON.parse(submission.screenshotHandle) as PrivateBlobHandle;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (
    handle.opaque !== true ||
    handle.metadata?.purpose !== "social-task-proof"
  ) {
    return new Response("Not found", { status: 404 });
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
    return new Response("Screenshot unavailable", { status: 503 });
  }
});
