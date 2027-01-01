import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import { getTelegramInitData } from "@/lib/telegram";
import { walletApi } from "@/lib/wallet";

import type { BillboardSlide } from "../../shared/billboard";

type AdminSlide = BillboardSlide & { impressions: number; clicks: number };
type DraftSlide = Omit<BillboardSlide, "startAt" | "endAt"> & {
  startAt: number | null;
  endAt: number | null;
};

function dateInput(value: number | null) {
  if (value === null) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

async function uploadBillboardImage(file: File) {
  const form = new FormData();
  form.append("image", file);
  const response = await fetch("/api/admin/billboard-image", {
    method: "POST",
    headers: { "x-telegram-init-data": getTelegramInitData() },
    body: form,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Billboard image upload failed.");
  return result as { uploadId: string };
}

function slideDraft(
  id = `promo-${crypto.randomUUID().slice(0, 8)}`,
): DraftSlide {
  return {
    id,
    title: "",
    subtitle: "",
    badge: null,
    imageUrl: "",
    aspectRatio: "16/9",
    ctaLabel: "Learn more",
    actionType: "route",
    actionValue: "/earn",
    provider: null,
    isActive: false,
    priority: 100,
    startAt: null,
    endAt: null,
  };
}

export function meta() {
  return [
    { title: "Home billboards · Mesobe Earn" },
    { name: "description", content: "Manage Home promo slides" },
  ];
}

export default function AdminBillboardsRoute() {
  const queryClient = useQueryClient();
  const access = useAdminAccess();
  const queryKey = ["admin-home-billboards"];
  const [drafts, setDrafts] = useState<Record<string, DraftSlide>>({});
  const [imageFiles, setImageFiles] = useState<Record<string, File>>({});
  const [uploadingSlideId, setUploadingSlideId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [newSlide, setNewSlide] = useState<DraftSlide | null>(null);
  const slides = useQuery({
    queryKey,
    queryFn: () => walletApi<AdminSlide[]>("admin/billboard"),
    retry: false,
    enabled: access.data?.isAdmin === true,
  });
  const save = useMutation({
    mutationFn: (slide: BillboardSlide) =>
      walletApi<AdminSlide[]>("admin/billboard", { body: slide }),
    onSuccess: (next) => {
      queryClient.setQueryData(queryKey, next);
      setDrafts({});
      setImageFiles({});
      setUploadError(null);
      setNewSlide(null);
    },
  });

  function patch(
    id: string,
    current: DraftSlide,
    changes: Partial<DraftSlide>,
  ) {
    const next = { ...current, ...changes };
    if (newSlide?.id === id) setNewSlide(next);
    else setDrafts((previous) => ({ ...previous, [id]: next }));
  }

  async function submitSlide(slide: DraftSlide) {
    const image = imageFiles[slide.id];
    if (!image && !slide.imageUrl) {
      setUploadError("Choose a JPEG or PNG image for this slide.");
      return;
    }
    if (image && image.size > 10 * 1024 * 1024) {
      setUploadError("Choose an image smaller than 10 MB.");
      return;
    }

    setUploadError(null);
    let imageUrl = slide.imageUrl;
    if (image) {
      setUploadingSlideId(slide.id);
      try {
        const uploaded = await uploadBillboardImage(image);
        imageUrl = `/api/billboard-image?id=${uploaded.uploadId}`;
      } catch (error) {
        setUploadError(
          error instanceof Error
            ? error.message
            : "Billboard image upload failed.",
        );
        setUploadingSlideId(null);
        return;
      }
      setUploadingSlideId(null);
    }
    save.mutate({ ...slide, imageUrl });
  }

  function slideForm(slide: AdminSlide | DraftSlide, isNew = false) {
    const value = drafts[slide.id] ?? slide;
    return (
      <form
        className="admin-provider-card billboard-admin-card"
        key={slide.id}
        onSubmit={(event) => {
          event.preventDefault();
          void submitSlide(value);
        }}
      >
        <div className="admin-provider-card-head">
          <div>
            <h2>{value.title || (isNew ? "New promotion" : value.id)}</h2>
            {!isNew && "impressions" in slide && (
              <p>
                {slide.impressions.toLocaleString("en-US")} impressions ·{" "}
                {slide.clicks.toLocaleString("en-US")} clicks
              </p>
            )}
          </div>
          <span
            className={`admin-provider-status${value.isActive ? " is-enabled" : ""}`}
          >
            {value.isActive ? "Active" : "Inactive"}
          </span>
        </div>
        <div className="billboard-admin-fields">
          <label className="admin-reward-field">
            Slide ID
            <input
              value={value.id}
              disabled={!isNew}
              pattern="[a-zA-Z0-9_-]{1,80}"
              required
              onChange={(event) =>
                patch(slide.id, value, { id: event.target.value })
              }
            />
          </label>
          <label className="admin-reward-field">
            Title
            <input
              value={value.title}
              maxLength={100}
              required
              onChange={(event) =>
                patch(slide.id, value, { title: event.target.value })
              }
            />
          </label>
          <label className="admin-reward-field">
            Subtitle
            <input
              value={value.subtitle}
              maxLength={240}
              required
              onChange={(event) =>
                patch(slide.id, value, { subtitle: event.target.value })
              }
            />
          </label>
          <label className="admin-reward-field">
            Badge (optional)
            <input
              value={value.badge ?? ""}
              maxLength={48}
              onChange={(event) =>
                patch(slide.id, value, { badge: event.target.value || null })
              }
            />
          </label>
          <label className="admin-reward-field billboard-image-field">
            Banner image (JPEG or PNG, up to 10 MB)
            {value.imageUrl && (
              <img
                className="billboard-admin-image-preview"
                src={value.imageUrl}
                alt={`Current banner for ${value.title || value.id}`}
              />
            )}
            <input
              type="file"
              accept="image/jpeg,image/png"
              onChange={(event) => {
                const file = event.target.files?.[0];
                setImageFiles((previous) => {
                  const next = { ...previous };
                  if (file) next[slide.id] = file;
                  else delete next[slide.id];
                  return next;
                });
                setUploadError(null);
                event.currentTarget.value = "";
              }}
            />
            <span className="billboard-image-filename">
              {imageFiles[slide.id]?.name ??
                (value.imageUrl ? "Current image saved" : "Select an image")}
            </span>
          </label>
          <label className="admin-reward-field">
            Aspect ratio
            <select
              value={value.aspectRatio}
              onChange={(event) =>
                patch(slide.id, value, {
                  aspectRatio: event.target.value as DraftSlide["aspectRatio"],
                })
              }
            >
              <option value="16/9">16:9</option>
              <option value="21/9">21:9</option>
            </select>
          </label>
          <label className="admin-reward-field">
            Button label
            <input
              value={value.ctaLabel}
              maxLength={40}
              required
              onChange={(event) =>
                patch(slide.id, value, { ctaLabel: event.target.value })
              }
            />
          </label>
          <label className="admin-reward-field">
            Action
            <select
              value={value.actionType}
              onChange={(event) => {
                const actionType = event.target
                  .value as DraftSlide["actionType"];
                patch(slide.id, value, {
                  actionType,
                  provider:
                    actionType === "ad_provider"
                      ? (value.provider ?? "adsgram")
                      : value.provider,
                  actionValue: "",
                });
              }}
            >
              <option value="route">App route</option>
              <option value="external_url">HTTPS URL</option>
              <option value="telegram_link">Telegram link</option>
              <option value="ad_provider">Ad provider trigger</option>
            </select>
          </label>
          {value.actionType === "ad_provider" && (
            <label className="admin-reward-field">
              Provider
              <select
                value={value.provider ?? "adsgram"}
                onChange={(event) =>
                  patch(slide.id, value, {
                    provider: event.target.value as DraftSlide["provider"],
                    actionValue: "",
                  })
                }
              >
                <option value="adsgram">Adsgram</option>
                <option value="onclicka">OnClickA</option>
                <option value="custom">Custom HTTPS trigger</option>
              </select>
            </label>
          )}
          <label className="admin-reward-field">
            Action value
            <input
              value={value.actionValue}
              required
              placeholder={
                value.actionType === "route"
                  ? "/earn"
                  : value.actionType === "ad_provider" &&
                      value.provider === "adsgram"
                    ? "Adsgram block ID"
                    : value.actionType === "ad_provider" &&
                        value.provider === "onclicka"
                      ? "OnClickA Spot ID"
                      : "https://…"
              }
              onChange={(event) =>
                patch(slide.id, value, { actionValue: event.target.value })
              }
            />
          </label>
          <label className="admin-reward-field">
            Priority (lower first)
            <input
              type="number"
              min={0}
              max={100000}
              step={1}
              value={value.priority}
              onChange={(event) =>
                patch(slide.id, value, { priority: Number(event.target.value) })
              }
            />
          </label>
          <label className="admin-reward-field">
            Start time (optional)
            <input
              type="datetime-local"
              value={dateInput(value.startAt)}
              onChange={(event) =>
                patch(slide.id, value, {
                  startAt: event.target.value
                    ? new Date(event.target.value).getTime()
                    : null,
                })
              }
            />
          </label>
          <label className="admin-reward-field">
            End time (optional)
            <input
              type="datetime-local"
              value={dateInput(value.endAt)}
              onChange={(event) =>
                patch(slide.id, value, {
                  endAt: event.target.value
                    ? new Date(event.target.value).getTime()
                    : null,
                })
              }
            />
          </label>
        </div>
        <label className="billboard-admin-active">
          <input
            type="checkbox"
            checked={value.isActive}
            onChange={(event) =>
              patch(slide.id, value, { isActive: event.target.checked })
            }
          />
          Show this slide on Home when its dates are active
        </label>
        <button
          className="admin-button admin-button-primary"
          type="submit"
          disabled={save.isPending || uploadingSlideId === slide.id}
        >
          {uploadingSlideId === slide.id
            ? "Uploading image…"
            : save.isPending
              ? "Saving…"
              : isNew
                ? "Add slide"
                : "Save slide"}
        </button>
      </form>
    );
  }

  return (
    <AdminShell title="Home billboards">
      <section className="admin-provider-section">
        <p className="admin-provider-intro">
          Add and reorder Home promos, sponsor links, and ad triggers. Slides
          automatically disappear outside their active date range. External
          links must use HTTPS.
        </p>
        {slides.isPending && <div className="admin-skeleton" />}
        {slides.isError && (
          <div className="admin-notice admin-notice-error" role="alert">
            Could not load Home billboard slides: {slides.error.message}
          </div>
        )}
        {uploadError && (
          <div className="admin-notice admin-notice-error" role="alert">
            Could not upload image: {uploadError}
          </div>
        )}
        {save.isError && (
          <div className="admin-notice admin-notice-error" role="alert">
            Could not save slide: {save.error.message}
          </div>
        )}
        {slides.data?.map((slide) => slideForm(slide))}
        {newSlide && slideForm(newSlide, true)}
        {!newSlide && (
          <button
            className="admin-button admin-button-secondary"
            type="button"
            onClick={() => setNewSlide(slideDraft())}
          >
            Add Home slide
          </button>
        )}
      </section>
    </AdminShell>
  );
}
