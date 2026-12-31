import {
  IconBrandInstagram,
  IconBrandTiktok,
  IconCoin,
} from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { AdminConfirmDialog } from "@/components/admin/AdminConfirmDialog";
import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import { adminProofImage, walletApi } from "@/lib/wallet";

import { CHANNEL_JOIN_REWARD_MESOBE } from "../../shared/economics";

const REWARD_PER_TASK = CHANNEL_JOIN_REWARD_MESOBE;
const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
type Platform = "tiktok" | "instagram";
type ReviewStatus = (typeof REVIEW_STATUSES)[number];

interface Campaign {
  id: string;
  kind: Platform;
  chatTitle: string;
  taskUrl: string | null;
  targetJoins: number;
  completedCount: number;
  escrowRemaining: number;
  status: string;
  ownerTelegramId: string;
  rewardPerJoin: number;
  escrowTotal: number;
  createdAt: number;
}

interface Submission {
  id: string;
  campaignId: string;
  telegramId: string;
  profileUrl: string;
  status: ReviewStatus;
  createdAt: number;
  reviewNote: string | null;
  title: string;
  kind: Platform;
  reward: number;
  taskUrl: string | null;
  taskOwnerTelegramId: string;
  taskCreatedAt: number;
  taskStatus: string;
  targetJoins: number;
  completedCount: number;
  reviewedAt: number | null;
  reviewedBy: string | null;
}

export function meta() {
  return [
    { title: "Social tasks · Mesobe Earn" },
    {
      name: "description",
      content: "Create external social tasks and review proof",
    },
  ];
}

export default function AdminSocialTasksRoute() {
  const access = useAdminAccess();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<Platform>("tiktok");
  const [title, setTitle] = useState("");
  const [taskUrl, setTaskUrl] = useState("");
  const [targetJoins, setTargetJoins] = useState(20);
  const [status, setStatus] = useState<ReviewStatus>("pending");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [reviewPending, setReviewPending] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const [reviewing, setReviewing] = useState<{
    submission: Submission;
    action: "approve" | "reject";
  } | null>(null);

  const tasks = useQuery({
    queryKey: ["admin-social-tasks"],
    queryFn: () =>
      walletApi<{ feePercent: number; campaigns: Campaign[] }>(
        "admin/social-tasks",
      ),
    enabled: access.data?.isAdmin === true,
    retry: false,
  });
  const submissions = useQuery({
    queryKey: ["admin-social-task-submissions", status],
    queryFn: () =>
      walletApi<{ submissions: Submission[] }>(
        `admin/social-task-submissions?status=${status}`,
      ),
    enabled: access.data?.isAdmin === true,
    retry: false,
  });

  const escrow = REWARD_PER_TASK * targetJoins;
  const feePercent = tasks.data?.feePercent ?? 0;
  const fee = Math.floor((escrow * feePercent) / 100);
  const debit = escrow + fee;

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setCreating(true);
    try {
      await walletApi("admin/social-tasks", {
        body: { kind, title, taskUrl, targetJoins },
      });
      setTitle("");
      setTaskUrl("");
      setMessage(
        "Task created and funded. Approved completions credit MESOBE to users.",
      );
      await queryClient.invalidateQueries({ queryKey: ["admin-social-tasks"] });
      await queryClient.invalidateQueries({
        queryKey: ["admin-overview-stats"],
      });
      await queryClient.invalidateQueries({ queryKey: ["mesobe-status"] });
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not create task.",
      );
    } finally {
      setCreating(false);
    }
  };

  const review = async () => {
    if (!reviewing) return;
    const current = reviewing;
    const note = rejectNote.trim();
    if (current.action === "reject" && !note) return;
    setReviewPending(true);
    try {
      await walletApi(
        `admin/social-task-submissions/${current.submission.id}/review`,
        {
          body: {
            action: current.action,
            note: current.action === "reject" ? note : null,
          },
        },
      );
      setMessage(
        current.action === "approve"
          ? `${current.submission.reward} MESOBE credited to the user's wallet.`
          : "Task proof rejected.",
      );
      setReviewing(null);
      setRejectNote("");
      await queryClient.invalidateQueries({
        queryKey: ["admin-social-task-submissions"],
      });
      await queryClient.invalidateQueries({ queryKey: ["admin-social-tasks"] });
      await queryClient.invalidateQueries({
        queryKey: ["admin-overview-stats"],
      });
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not review proof.",
      );
    } finally {
      setReviewPending(false);
    }
  };

  return (
    <AdminShell title="Social task management" requirePageAccess={false}>
      <div className="admin-social-task-layout">
        <form
          className="admin-create-card"
          onSubmit={(event) => void create(event)}
        >
          <div className="admin-section-heading">
            <span>Create a task</span>
            <span className="admin-create-mark">
              <IconCoin size={17} />
            </span>
          </div>
          <div
            className="admin-social-platforms"
            role="group"
            aria-label="Social platform"
          >
            <button
              type="button"
              className={kind === "tiktok" ? "active" : ""}
              aria-pressed={kind === "tiktok"}
              onClick={() => setKind("tiktok")}
            >
              <IconBrandTiktok size={18} /> TikTok
            </button>
            <button
              type="button"
              className={kind === "instagram" ? "active" : ""}
              aria-pressed={kind === "instagram"}
              onClick={() => setKind("instagram")}
            >
              <IconBrandInstagram size={18} /> Instagram
            </button>
          </div>
          <label className="admin-field">
            Task name
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              required
              placeholder="Follow our page"
            />
          </label>
          <label className="admin-field">
            {kind === "tiktok" ? "TikTok task link" : "Instagram task link"}
            <input
              type="url"
              value={taskUrl}
              onChange={(event) => setTaskUrl(event.target.value)}
              required
              placeholder={
                kind === "tiktok"
                  ? "https://www.tiktok.com/@..."
                  : "https://www.instagram.com/..."
              }
            />
          </label>
          <label className="admin-field">
            Number of completions
            <input
              type="number"
              min={1}
              max={10000}
              value={targetJoins}
              onChange={(event) => setTargetJoins(Number(event.target.value))}
              required
            />
          </label>
          <div className="admin-social-funding" aria-live="polite">
            <span>
              Reward per approved task <strong>{REWARD_PER_TASK} MESOBE</strong>
            </span>
            <span>
              Escrow and fee <strong>{debit.toLocaleString()} MESOBE</strong>
            </span>
          </div>
          <button
            className="admin-button admin-button-primary admin-create-submit"
            type="submit"
            disabled={creating}
          >
            {creating ? "Creating…" : "Create and fund task"}
          </button>
        </form>

        <section className="admin-code-list-section">
          <div className="admin-code-list-heading">
            <div className="admin-section-heading">Published tasks</div>
          </div>
          {tasks.isPending && <div className="admin-skeleton" role="status" />}
          {tasks.isError && (
            <div className="admin-notice admin-notice-error" role="alert">
              Could not load social tasks.{" "}
              <button
                className="admin-button admin-button-secondary"
                onClick={() => void tasks.refetch()}
              >
                Retry
              </button>
            </div>
          )}
          {tasks.data?.campaigns.length === 0 && (
            <div className="admin-empty">
              <strong>No TikTok or Instagram tasks</strong>
              <span>Create one to make it available to users.</span>
            </div>
          )}
          <div className="admin-list">
            {tasks.data?.campaigns.map((campaign) => (
              <article className="admin-record" key={campaign.id}>
                <div className="admin-record-top">
                  <div>
                    <span className="admin-record-eyebrow">
                      {campaign.kind} · {campaign.status}
                    </span>
                    <h2>{campaign.chatTitle}</h2>
                    <div className="admin-record-meta">
                      <span>
                        Task ID <strong>{campaign.id}</strong>
                      </span>
                      <span>
                        Created by <strong>{campaign.ownerTelegramId}</strong>
                      </span>
                      <time
                        dateTime={new Date(campaign.createdAt).toISOString()}
                      >
                        {new Date(campaign.createdAt).toLocaleString()}
                      </time>
                    </div>
                  </div>
                  <span className="admin-status active">
                    {campaign.completedCount}/{campaign.targetJoins}
                  </span>
                </div>
                <div className="admin-record-meta">
                  <span>
                    Reward per completion{" "}
                    <strong>{campaign.rewardPerJoin} MESOBE</strong>
                  </span>
                  <span>
                    Progress{" "}
                    <strong>
                      {campaign.completedCount}/{campaign.targetJoins}
                    </strong>
                  </span>
                  <span>
                    Escrow{" "}
                    <strong>
                      {campaign.escrowTotal} total · {campaign.escrowRemaining}{" "}
                      remaining MESOBE
                    </strong>
                  </span>
                </div>
                {campaign.taskUrl && (
                  <a
                    className="admin-proof-link"
                    href={campaign.taskUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open task link
                  </a>
                )}
              </article>
            ))}
          </div>
        </section>
      </div>

      {message && (
        <p className="admin-feedback" role="status">
          {message}
        </p>
      )}
      <section className="admin-social-review">
        <div className="admin-toolbar">
          <div
            className="admin-tabs"
            role="group"
            aria-label="Filter task proofs"
          >
            {REVIEW_STATUSES.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={status === item}
                className={status === item ? "active" : ""}
                onClick={() => setStatus(item)}
              >
                {item === "pending"
                  ? "Needs review"
                  : item.charAt(0).toUpperCase() + item.slice(1)}
              </button>
            ))}
          </div>
        </div>
        {submissions.isPending && (
          <div className="admin-list" role="status">
            <div className="admin-skeleton" />
            <div className="admin-skeleton" />
          </div>
        )}
        {submissions.isError && (
          <div className="admin-notice admin-notice-error" role="alert">
            Could not load task proofs.{" "}
            <button
              className="admin-button admin-button-secondary"
              onClick={() => void submissions.refetch()}
            >
              Retry
            </button>
          </div>
        )}
        {submissions.data?.submissions.length === 0 && (
          <div className="admin-empty">
            <strong>No {status} task proofs</strong>
            <span>New proof submissions will appear here.</span>
          </div>
        )}
        <div className="admin-list">
          {submissions.data?.submissions.map((submission) => (
            <article className="admin-record" key={submission.id}>
              <div className="admin-record-top">
                <div>
                  <span className="admin-record-eyebrow">
                    {submission.kind} · {submission.title}
                  </span>
                  <h2>+{submission.reward} MESOBE</h2>
                  <div className="admin-record-meta">
                    <span>
                      Task ID <strong>{submission.campaignId}</strong>
                    </span>
                    <span>
                      Submission ID <strong>{submission.id}</strong>
                    </span>
                  </div>
                </div>
                <span className={`admin-status ${submission.status}`}>
                  {submission.status}
                </span>
              </div>
              <div className="admin-record-meta">
                <span>
                  Submitter <strong>{submission.telegramId}</strong>
                </span>
                <span>
                  Task owner <strong>{submission.taskOwnerTelegramId}</strong>
                </span>
                <time
                  dateTime={new Date(submission.taskCreatedAt).toISOString()}
                >
                  Task created{" "}
                  {new Date(submission.taskCreatedAt).toLocaleString()}
                </time>
                <span>
                  Task status <strong>{submission.taskStatus}</strong>
                </span>
                <span>
                  Progress{" "}
                  <strong>
                    {submission.completedCount}/{submission.targetJoins}
                  </strong>
                </span>
                <time dateTime={new Date(submission.createdAt).toISOString()}>
                  Submitted {new Date(submission.createdAt).toLocaleString()}
                </time>
                {submission.reviewedAt && (
                  <time
                    dateTime={new Date(submission.reviewedAt).toISOString()}
                  >
                    Reviewed {new Date(submission.reviewedAt).toLocaleString()}{" "}
                    by {submission.reviewedBy}
                  </time>
                )}
              </div>
              <a
                className="admin-proof-link"
                href={submission.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open submitted profile
              </a>
              {submission.status === "pending" && (
                <ProofImage id={submission.id} />
              )}
              {submission.taskUrl && (
                <a
                  className="admin-proof-link"
                  href={submission.taskUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open original task
                </a>
              )}
              {submission.reviewNote && (
                <p className="admin-note">
                  Review note: {submission.reviewNote}
                </p>
              )}
              {submission.status === "pending" && (
                <div className="admin-record-actions">
                  <button
                    className="admin-button admin-button-primary"
                    onClick={() => {
                      setRejectNote("");
                      setReviewing({ submission, action: "approve" });
                    }}
                  >
                    Approve and credit
                  </button>
                  <button
                    className="admin-button admin-button-danger"
                    onClick={() => {
                      setRejectNote("");
                      setReviewing({ submission, action: "reject" });
                    }}
                  >
                    Reject proof
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
      <AdminConfirmDialog
        open={reviewing !== null}
        title={
          reviewing?.action === "approve"
            ? "Approve task proof?"
            : "Reject task proof?"
        }
        description={
          reviewing?.action === "approve"
            ? `Credit ${reviewing.submission.reward} MESOBE to Telegram user ${reviewing.submission.telegramId}. Their later withdrawal remains in the normal payout queue.`
            : `Reject proof from Telegram user ${reviewing?.submission.telegramId ?? ""}? They can submit updated proof again.`
        }
        confirmLabel={
          reviewing?.action === "approve"
            ? "Approve and credit"
            : "Confirm rejection"
        }
        pending={reviewPending}
        confirmDisabled={reviewing?.action === "reject" && !rejectNote.trim()}
        onOpenChange={(open) => {
          if (!open) {
            setReviewing(null);
            setRejectNote("");
          }
        }}
        children={
          reviewing?.action === "reject" ? (
            <label className="admin-field admin-rejection-note">
              Reason for rejection
              <input
                value={rejectNote}
                onChange={(event) => setRejectNote(event.target.value)}
                maxLength={500}
                required
                placeholder="Explain what needs to be corrected"
              />
            </label>
          ) : null
        }
        onConfirm={() => void review()}
      />
    </AdminShell>
  );
}

function ProofImage({ id }: { id: string }) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let url = "";
    let active = true;
    void adminProofImage(id)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch((cause) => {
        if (active) {
          setError(
            cause instanceof Error ? cause.message : "Screenshot unavailable.",
          );
        }
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  if (error)
    return (
      <p className="admin-note" role="alert">
        {error}
      </p>
    );
  return src ? (
    <img
      className="admin-social-proof-image"
      src={src}
      alt="Submitted task proof"
    />
  ) : (
    <div className="admin-proof-loading" role="status">
      Loading proof…
    </div>
  );
}
