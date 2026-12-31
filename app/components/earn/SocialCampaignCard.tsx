import {
  IconBrandInstagram,
  IconBrandTelegram,
  IconBrandTiktok,
  IconCircleCheck,
  IconCoin,
  IconDotsVertical,
  IconRobot,
} from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import {
  channelLink,
  socialApi,
  uploadSocialTaskProof,
  type SocialCampaign,
} from "@/lib/social";

const REPORT_REASONS = [
  { value: "spam", label: "Spam" },
  { value: "scam", label: "Scam" },
  { value: "fake_channel", label: "Fake channel" },
  { value: "other", label: "Other" },
] as const;

const BOT_WAIT_SECONDS = 30;

const CLAIM_MESSAGES: Record<string, string> = {
  not_member: "Join the channel first, then verify your membership.",
  already_claimed: "You already got the reward for this channel.",
  unavailable: "This task just ran out of reward.",
};

interface Props {
  campaign: SocialCampaign;
  onMessage: (text: string) => void;
}

export function SocialCampaignCard({ campaign, onMessage }: Props) {
  const queryClient = useQueryClient();
  const [reason, setReason] =
    useState<(typeof REPORT_REASONS)[number]["value"]>("spam");
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [joined, setJoined] = useState(false);
  const [verified, setVerified] = useState(false);
  const [claimedLocally, setClaimedLocally] = useState(false);
  const [profileUsername, setProfileUsername] = useState("");
  const [proofImage, setProofImage] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submissionPending, setSubmissionPending] = useState(
    campaign.submissionStatus === "pending",
  );
  const externalTask =
    campaign.kind === "tiktok" || campaign.kind === "instagram";
  const link = channelLink(campaign);
  const claimed = campaign.claimed || claimedLocally;

  useEffect(() => {
    if (openedAt === null) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [openedAt]);

  const waitLeft =
    openedAt === null
      ? BOT_WAIT_SECONDS
      : Math.max(0, BOT_WAIT_SECONDS - Math.ceil((now - openedAt) / 1000));
  const botClaimBlocked = campaign.kind === "bot" && waitLeft > 0;

  const submitProof = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!proofImage) {
      onMessage("Choose a screenshot of the completed task.");
      return;
    }
    if (proofImage.size > 8 * 1024 * 1024) {
      onMessage("Choose a screenshot smaller than 8 MB.");
      return;
    }
    setSubmitting(true);
    try {
      const upload = await uploadSocialTaskProof(proofImage);
      await socialApi(`campaigns/${campaign.id}/submit`, {
        profileUsername,
        proofUploadId: upload.uploadId,
      });
      setSubmissionPending(true);
      onMessage("Proof submitted. MESOBE is added after admin approval.");
      refresh();
    } catch (error) {
      onMessage(
        error instanceof Error ? error.message : "Could not submit proof.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["social-campaigns"] });
    void queryClient.invalidateQueries({ queryKey: ["mesobe-status"] });
  };

  const verify = useMutation({
    mutationFn: () =>
      socialApi<{ verified: boolean; reason?: string }>(
        `campaigns/${campaign.id}/verify`,
        {},
      ),
    onSuccess: (result) => {
      setVerified(result.verified);
      if (!result.verified) {
        onMessage(
          CLAIM_MESSAGES[result.reason ?? ""] ??
            "Could not verify this task yet.",
        );
      }
    },
    onError: (error: Error) => onMessage(error.message),
  });

  const claim = useMutation({
    mutationFn: () =>
      socialApi<{ credited: boolean; reward?: number; reason?: string }>(
        `campaigns/${campaign.id}/claim`,
        {},
      ),
    onSuccess: (result) => {
      if (result.credited) {
        setClaimedLocally(true);
        setVerified(false);
        onMessage(`+${result.reward} MESOBE added after verifying your join.`);
      } else {
        setVerified(false);
        onMessage(
          CLAIM_MESSAGES[result.reason ?? ""] ??
            "Could not verify your join yet.",
        );
      }
      refresh();
    },
    onError: (error: Error) => onMessage(error.message),
  });

  const report = useMutation({
    mutationFn: () => socialApi(`campaigns/${campaign.id}/report`, { reason }),
    onSuccess: () => onMessage("Thanks. We will review this task."),
    onError: (error: Error) => onMessage(error.message),
  });

  return (
    <article
      className={`social-task-card${externalTask && joined ? " social-task-card-proof" : ""}`}
    >
      <span className="social-task-avatar" aria-hidden="true">
        {campaign.kind === "bot" ? (
          <IconRobot size={23} stroke={1.8} />
        ) : campaign.kind === "instagram" ? (
          <IconBrandInstagram size={23} stroke={1.8} />
        ) : campaign.kind === "tiktok" ? (
          <IconBrandTiktok size={23} stroke={1.8} />
        ) : (
          <IconBrandTelegram size={23} stroke={1.8} />
        )}
      </span>
      <div className="social-task-copy">
        <h4 title={campaign.chatTitle}>{campaign.chatTitle}</h4>
        <span className="social-task-id">Task ID: {campaign.id}</span>
        <div className="social-task-meta">
          <span className="social-task-reward">
            <IconCoin size={14} /> +{campaign.rewardPerJoin} MESOBE
          </span>
          {campaign.targetJoins > campaign.completedCount && (
            <span className="social-task-spots">
              {campaign.targetJoins - campaign.completedCount} left
            </span>
          )}
        </div>
      </div>
      {claimed ? (
        <button
          className="social-task-button social-task-done"
          type="button"
          disabled
        >
          <IconCircleCheck size={15} /> Done
        </button>
      ) : submissionPending ? (
        <span className="social-task-button social-task-review" role="status">
          In review
        </span>
      ) : externalTask && joined ? (
        <form
          className="social-proof-form"
          onSubmit={(event) => void submitProof(event)}
        >
          <label>
            Your {campaign.kind === "tiktok" ? "TikTok" : "Instagram"} username
            <input
              type="text"
              value={profileUsername}
              onChange={(event) => setProfileUsername(event.target.value)}
              placeholder="@yourname"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={campaign.kind === "tiktok" ? 25 : 31}
              required
            />
          </label>
          <label>
            Screenshot proof
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) =>
                setProofImage(event.target.files?.[0] ?? null)
              }
              required
            />
          </label>
          <button
            className="social-task-button social-task-claim"
            type="submit"
            disabled={submitting}
          >
            {submitting ? "Submitting…" : "Submit for review"}
          </button>
        </form>
      ) : (
        <div className="social-task-actions">
          {!joined && !verified && link ? (
            <a
              className="social-task-button social-task-join"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                setJoined(true);
                if (campaign.kind === "bot") {
                  setVerified(false);
                  setNow(Date.now());
                  setOpenedAt(Date.now());
                }
              }}
            >
              {campaign.kind === "bot" || externalTask ? "Open" : "Join"}
            </a>
          ) : verified ? (
            <button
              className="social-task-button social-task-claim"
              disabled={claim.isPending}
              onClick={() => claim.mutate()}
            >
              {claim.isPending ? "Claiming…" : "Claim"}
            </button>
          ) : (
            <button
              className="social-task-button social-task-verify"
              disabled={verify.isPending || botClaimBlocked}
              onClick={() => verify.mutate()}
            >
              {verify.isPending
                ? "Checking…"
                : campaign.kind === "bot" && openedAt === null
                  ? "Open first"
                  : botClaimBlocked
                    ? `Wait ${waitLeft}s`
                    : verify.isError
                      ? "Retry"
                      : "Verify"}
            </button>
          )}
        </div>
      )}
      <details className="social-task-report">
        <summary aria-label="Report task">
          <IconDotsVertical size={18} />
        </summary>
        <div className="social-task-report-menu">
          <label>
            Reason
            <select
              value={reason}
              onChange={(event) =>
                setReason(event.target.value as typeof reason)
              }
            >
              {REPORT_REASONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="social-task-button social-task-verify"
            onClick={() => report.mutate()}
            disabled={report.isPending}
          >
            {report.isPending ? "Sending…" : "Report"}
          </button>
        </div>
      </details>
    </article>
  );
}
