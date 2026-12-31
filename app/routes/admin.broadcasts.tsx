import { appPath } from "@agent-native/core/client/api-path";
import { useActionMutation } from "@agent-native/core/client/hooks";
import { IconBroadcast, IconPhoto, IconSend } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { AdminConfirmDialog } from "@/components/admin/AdminConfirmDialog";
import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import { getTelegramInitData } from "@/lib/telegram";
import { walletApi } from "@/lib/wallet";

interface Broadcast {
  id: string;
  message: string;
  imageUrl: string | null;
  hasImage: boolean;
  createdBy: string;
  createdAt: number;
  completedAt: number | null;
  total: number;
  queued: number;
  sending: number;
  sent: number;
  failed: number;
  uncertain: number;
  uncertainDeliveries: {
    id: string;
    broadcastId: string;
    telegramId: string;
    status: string;
    lastError: string | null;
  }[];
}

interface BroadcastList {
  broadcasts: Broadcast[];
}

async function uploadImage(file: File) {
  const form = new FormData();
  form.append("image", file);
  const response = await fetch(appPath("/api/admin/broadcast-image"), {
    method: "POST",
    headers: { "x-telegram-init-data": getTelegramInitData() },
    body: form,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Image upload failed. Try again.");
  return result as { imageUploadId: string };
}

export function meta() {
  return [
    { title: "Telegram broadcasts · Mesobe Earn" },
    { name: "description", content: "Send Telegram bot updates to app users" },
  ];
}

export default function AdminBroadcastsRoute() {
  const headers = () => ({ "x-telegram-init-data": getTelegramInitData() });
  const queryClient = useQueryClient();
  const access = useAdminAccess();
  const list = useQuery({
    queryKey: ["telegram-broadcasts"],
    queryFn: () => walletApi<BroadcastList>("admin/broadcasts"),
    enabled: access.data?.isAdmin === true,
    retry: false,
  });
  const create = useMutation({
    mutationFn: (input: { message: string; imageUploadId: string | null }) =>
      walletApi<{ id: string; total: number }>("admin/broadcasts", {
        body: input,
      }),
  });
  const processBatch = useMutation({
    mutationFn: (id: string) =>
      walletApi<{
        sent: number;
        failed: number;
        uncertain: number;
        remaining: number;
        retryAfterSec: number | null;
      }>(`admin/broadcasts/${id}/process`, { method: "POST" }),
  });
  const retryFailed = useActionMutation("retry-failed-telegram-deliveries", {
    headers,
  });
  const resolveDelivery = useActionMutation(
    "resolve-telegram-broadcast-delivery",
    { headers },
  );
  const [message, setMessage] = useState("");
  const [caption, setCaption] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPhase, setUploadPhase] = useState<"upload" | "create" | null>(
    null,
  );
  const [runningId, setRunningId] = useState<string | null>(null);
  const [stopRequested, setStopRequested] = useState(false);
  const [confirmRun, setConfirmRun] = useState<{
    id: string;
    total: number;
    intent: "start" | "retry";
  } | null>(null);
  const [confirmDelivery, setConfirmDelivery] = useState<{
    broadcastId: string;
    deliveryId: string;
    telegramId: string;
  } | null>(null);
  const cancelRef = useRef(false);

  const runBroadcast = async (id: string) => {
    cancelRef.current = false;
    setStopRequested(false);
    setRunningId(id);
    setMessage("Sending in small batches. Keep this page open to continue.");
    try {
      while (!cancelRef.current) {
        const result = await processBatch.mutateAsync(id);
        setMessage(
          `${result.sent} sent in this batch; ${result.remaining} queued.`,
        );
        if (result.retryAfterSec !== null) {
          const retryAfterSec = result.retryAfterSec;
          setMessage(
            `Telegram asked us to wait ${retryAfterSec} seconds. Sending will resume automatically.`,
          );
          await new Promise((resolve) =>
            window.setTimeout(resolve, retryAfterSec * 1000),
          );
          continue;
        }
        if (result.remaining === 0) break;
        if (result.sent + result.failed + result.uncertain === 0) {
          setMessage(
            "Another request is processing this broadcast. Refresh to see its progress.",
          );
          break;
        }
      }
      if (cancelRef.current)
        setMessage("Sending paused. You can resume this broadcast later.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Broadcast paused after an unexpected error.",
      );
    } finally {
      setRunningId(null);
      void list.refetch();
    }
  };

  const startConfirmed = async () => {
    const current = confirmRun;
    setConfirmRun(null);
    if (!current) return;
    if (current.intent === "retry") {
      try {
        const result = await retryFailed.mutateAsync({ id: current.id });
        if (result.queued === 0) {
          setMessage("There are no failed deliveries to retry.");
          return;
        }
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not queue failed deliveries.",
        );
        return;
      }
    }
    await runBroadcast(current.id);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    const text = caption.trim();
    if (!image && !text) {
      setMessage("Enter a message or attach an image.");
      return;
    }
    if (image && text.length > 1024) {
      setMessage("Image captions can be up to 1,024 characters.");
      return;
    }
    if (!image && text.length > 4096) {
      setMessage("Text messages can be up to 4,096 characters.");
      return;
    }
    if (image && image.size > 10 * 1024 * 1024) {
      setMessage("Choose an image smaller than 10 MB.");
      return;
    }
    setUploading(true);
    setUploadPhase(image ? "upload" : "create");
    let phase = image ? "Image upload" : "Broadcast creation";
    try {
      const uploaded = image ? await uploadImage(image) : null;
      phase = "Broadcast creation";
      setUploadPhase("create");
      const created = await create.mutateAsync({
        message: text,
        imageUploadId: uploaded?.imageUploadId ?? null,
      });
      setCaption("");
      setImage(null);
      setMessage(`Broadcast created for ${created.total} bot users.`);
      setConfirmRun({ id: created.id, total: created.total, intent: "start" });
      void list.refetch();
      void queryClient.invalidateQueries({ queryKey: ["telegram-broadcasts"] });
    } catch (error) {
      setMessage(
        `${phase}: ${error instanceof Error ? error.message : "Could not create the broadcast."}`,
      );
    } finally {
      setUploading(false);
      setUploadPhase(null);
    }
  };

  const resolve = async (
    broadcastId: string,
    deliveryId: string,
    resolution: "sent" | "retry",
  ) => {
    try {
      await resolveDelivery.mutateAsync({
        broadcastId,
        deliveryId,
        resolution,
      });
      setMessage(
        resolution === "sent"
          ? "Delivery marked as sent."
          : "Delivery queued again; it may be delivered twice.",
      );
      void list.refetch();
      void queryClient.invalidateQueries({ queryKey: ["telegram-broadcasts"] });
      if (resolution === "retry") await runBroadcast(broadcastId);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update delivery status.",
      );
    }
  };

  return (
    <AdminShell title="Telegram broadcasts">
      <div className="broadcast-layout">
        <form
          className="broadcast-composer"
          onSubmit={(event) => void submit(event)}
        >
          <div className="broadcast-section-title">
            <span className="broadcast-title-icon">
              <IconBroadcast size={19} />
            </span>
            <strong>New broadcast</strong>
          </div>
          <p className="broadcast-audience">
            Recipients are known bot users who have started the bot and have not
            blocked it. Existing wallet users are included.
          </p>
          <label className="broadcast-label">
            Message{" "}
            {image && <span>Image caption · up to 1,024 characters</span>}
          </label>
          <textarea
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            maxLength={image ? 1024 : 4096}
            rows={5}
            placeholder="Write a Mesobe update…"
            aria-label="Broadcast message or image caption"
          />
          <div className="broadcast-compose-footer">
            <label className="broadcast-image-picker">
              <IconPhoto size={17} />
              {image ? image.name : "Attach JPEG or PNG"}
              <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={(event) => {
                  setImage(event.target.files?.[0] ?? null);
                  event.currentTarget.value = "";
                }}
              />
            </label>
            {image && (
              <button
                className="broadcast-remove-image"
                type="button"
                onClick={() => setImage(null)}
              >
                Remove
              </button>
            )}
            <span className="broadcast-char-count">
              {caption.length} / {image ? 1024 : 4096}
            </span>
          </div>
          {image && (
            <div className="broadcast-image-file">
              <IconPhoto size={16} />
              <span>{image.name}</span>
              <small>{(image.size / 1024 / 1024).toFixed(1)} MB</small>
            </div>
          )}
          {message && (
            <p className="broadcast-feedback" role="status">
              {message}
            </p>
          )}
          <button
            className="admin-button admin-button-primary broadcast-create-button"
            type="submit"
            disabled={uploading || create.isPending || runningId !== null}
          >
            {uploading && uploadPhase === "upload" ? (
              "Uploading image…"
            ) : uploading && uploadPhase === "create" ? (
              "Creating broadcast…"
            ) : create.isPending ? (
              "Preparing broadcast…"
            ) : (
              <>
                <IconSend size={16} /> Create and review recipients
              </>
            )}
          </button>
        </form>

        <section className="broadcast-history">
          <div className="broadcast-history-heading">
            <strong>Recent broadcasts</strong>
            <button
              className="broadcast-refresh"
              type="button"
              onClick={() => void list.refetch()}
              disabled={list.isFetching}
            >
              Refresh
            </button>
          </div>
          {list.isPending && (
            <div
              className="admin-skeleton"
              role="status"
              aria-label="Loading broadcasts"
            />
          )}
          {list.isError && (
            <div className="admin-notice admin-notice-error" role="alert">
              <strong>Broadcast history unavailable</strong>
              <p>{list.error.message}</p>
              <button
                className="admin-button admin-button-secondary"
                onClick={() => void list.refetch()}
                disabled={list.isFetching}
              >
                Retry
              </button>
            </div>
          )}
          {list.data?.broadcasts.length === 0 && (
            <div className="admin-empty">
              <strong>No broadcasts yet</strong>
              <span>Create a text or image update to get started.</span>
            </div>
          )}
          <div className="broadcast-history-list">
            {list.data?.broadcasts.map((broadcast) => (
              <article className="broadcast-card" key={broadcast.id}>
                {broadcast.imageUrl ? (
                  <img
                    className="broadcast-card-image"
                    src={broadcast.imageUrl}
                    alt=""
                  />
                ) : broadcast.hasImage ? (
                  <BroadcastImagePreview id={broadcast.id} />
                ) : null}
                <p className="broadcast-card-message">
                  {broadcast.message || "Image broadcast"}
                </p>
                <div className="broadcast-card-meta">
                  <span>{new Date(broadcast.createdAt).toLocaleString()}</span>
                  <span>
                    {broadcast.sent} / {broadcast.total} sent
                  </span>
                </div>
                <div
                  className="broadcast-progress"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={broadcast.total}
                  aria-valuenow={broadcast.sent}
                  aria-label="Broadcast delivery progress"
                >
                  <span
                    style={{
                      width: `${broadcast.total === 0 ? 0 : (broadcast.sent / broadcast.total) * 100}%`,
                    }}
                  />
                </div>
                <div className="broadcast-counts">
                  <span className="queued">{broadcast.queued} queued</span>
                  <span className="failed">{broadcast.failed} failed</span>
                  <span className="uncertain">
                    {broadcast.uncertain} need review
                  </span>
                </div>
                {broadcast.uncertainDeliveries.length > 0 && (
                  <div className="broadcast-uncertain-list">
                    <strong>Delivery outcome could not be confirmed</strong>
                    <p>
                      Do not retry unless a possible duplicate is acceptable.
                    </p>
                    {broadcast.uncertainDeliveries.map((delivery) => (
                      <div
                        className="broadcast-uncertain-row"
                        key={delivery.id}
                      >
                        <span>Telegram user {delivery.telegramId}</span>
                        <button
                          type="button"
                          className="broadcast-small-button"
                          disabled={resolveDelivery.isPending}
                          onClick={() =>
                            void resolve(broadcast.id, delivery.id, "sent")
                          }
                        >
                          Mark sent
                        </button>
                        <button
                          type="button"
                          className="broadcast-small-button retry"
                          disabled={resolveDelivery.isPending}
                          onClick={() =>
                            setConfirmDelivery({
                              broadcastId: broadcast.id,
                              deliveryId: delivery.id,
                              telegramId: delivery.telegramId,
                            })
                          }
                        >
                          Retry (may duplicate)
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="broadcast-card-actions">
                  {broadcast.queued > 0 && (
                    <button
                      type="button"
                      className="admin-button admin-button-primary"
                      disabled={runningId !== null}
                      onClick={() =>
                        setConfirmRun({
                          id: broadcast.id,
                          total: broadcast.queued,
                          intent: "start",
                        })
                      }
                    >
                      {runningId === broadcast.id
                        ? "Sending…"
                        : runningId
                          ? "Another broadcast is running"
                          : "Continue sending"}
                    </button>
                  )}
                  {broadcast.failed > 0 && (
                    <button
                      type="button"
                      className="admin-button admin-button-secondary"
                      disabled={runningId !== null}
                      onClick={() =>
                        setConfirmRun({
                          id: broadcast.id,
                          total: broadcast.failed,
                          intent: "retry",
                        })
                      }
                    >
                      Retry {broadcast.failed} failed
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
      <AdminConfirmDialog
        open={confirmRun !== null}
        title={
          confirmRun?.intent === "retry"
            ? "Retry delivery?"
            : "Start broadcast?"
        }
        description={
          confirmRun?.intent === "retry"
            ? "This will resend this delivery and may send a duplicate if Telegram already received it."
            : `This sends the queued message to ${confirmRun?.total ?? 0} Telegram users. Delivery progress is saved so you can resume later.`
        }
        confirmLabel={
          confirmRun?.intent === "retry" ? "Retry delivery" : "Start sending"
        }
        pending={processBatch.isPending || retryFailed.isPending}
        onOpenChange={(open) => {
          if (!open) setConfirmRun(null);
        }}
        onConfirm={() => void startConfirmed()}
      />
      <AdminConfirmDialog
        open={confirmDelivery !== null}
        title="Retry uncertain delivery?"
        description={
          confirmDelivery
            ? `Telegram user ${confirmDelivery.telegramId} may already have received this message. Retrying could create a duplicate.`
            : "Retry this uncertain delivery?"
        }
        confirmLabel="Retry with duplicate risk"
        pending={resolveDelivery.isPending || processBatch.isPending}
        onOpenChange={(open) => {
          if (!open) setConfirmDelivery(null);
        }}
        onConfirm={() => {
          const current = confirmDelivery;
          setConfirmDelivery(null);
          if (current)
            void resolve(current.broadcastId, current.deliveryId, "retry");
        }}
      />
      {runningId && (
        <div className="broadcast-running-bar" role="status">
          <span>Broadcast sending</span>
          <strong>{message}</strong>
          <button
            type="button"
            onClick={() => {
              cancelRef.current = true;
              setStopRequested(true);
            }}
            disabled={stopRequested}
          >
            {stopRequested ? "Stopping after this batch…" : "Pause"}
          </button>
        </div>
      )}
    </AdminShell>
  );
}

function BroadcastImagePreview({ id }: { id: string }) {
  const [source, setSource] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    void fetch(
      appPath(
        `/api/admin/broadcast-image-preview?id=${encodeURIComponent(id)}`,
      ),
      { headers: { "x-telegram-init-data": getTelegramInitData() } },
    )
      .then(async (response) => {
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error ?? "Broadcast image unavailable.");
        }
        return response.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch((cause) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Broadcast image unavailable.",
          );
        }
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  if (error)
    return (
      <p className="broadcast-feedback" role="alert">
        {error}
      </p>
    );
  if (!source)
    return (
      <div className="admin-proof-loading" role="status">
        Loading image…
      </div>
    );
  return (
    <img
      className="broadcast-card-image"
      src={source}
      alt="Broadcast image preview"
    />
  );
}
