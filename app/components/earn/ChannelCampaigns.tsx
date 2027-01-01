import { IconBrandTelegram, IconCoin, IconRobot } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";

import {
  socialApi,
  type CampaignStatus,
  type OwnedCampaign,
} from "@/lib/social";
const STATUS_LABELS: Record<CampaignStatus, string> = {
  draft: "Not funded",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  cancelled: "Cancelled",
  flagged: "Flagged by reports",
};

export function ChannelCampaigns({
  onMessage,
}: {
  onMessage: (text: string) => void;
}) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<"channel" | "bot">("channel");
  const [chat, setChat] = useState("");
  const [targetJoins, setTargetJoins] = useState(100);

  const mine = useQuery({
    queryKey: ["social-mine"],
    queryFn: () =>
      socialApi<{
        feePercent: number;
        rewards: { channel: number; bot: number };
        campaigns: OwnedCampaign[];
      }>("mine"),
    retry: false,
  });
  const feePercent = mine.data?.feePercent ?? 0;
  const reward = mine.data?.rewards[kind];
  const escrow = (reward ?? 0) * targetJoins;
  const fee = Math.floor((escrow * feePercent) / 100);

  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) =>
      socialApi<unknown>(path, body ?? {}),
    onSuccess: (_result, variables) => {
      onMessage(successMessage(variables.path));
      void queryClient.invalidateQueries({ queryKey: ["social-mine"] });
      void queryClient.invalidateQueries({ queryKey: ["mesobe-status"] });
    },
    onError: (error: Error) => onMessage(error.message),
  });

  const create = useMutation({
    mutationFn: () =>
      socialApi<unknown>("campaigns", { kind, chat, targetJoins }),
    onSuccess: () => {
      onMessage("Task created. Fund the escrow to activate it.");
      setChat("");
      void queryClient.invalidateQueries({ queryKey: ["social-mine"] });
    },
    onError: (error: Error) => onMessage(error.message),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };

  return (
    <>
      <section className="task-list">
        <div className="task-list-heading">
          <h3>Create a task</h3>
        </div>
        <form onSubmit={submit} className="camp-create">
          <div className="camp-type" role="group" aria-label="Task type">
            <button
              type="button"
              aria-pressed={kind === "channel"}
              className={kind === "channel" ? "is-selected" : undefined}
              onClick={() => setKind("channel")}
            >
              <IconBrandTelegram size={20} />
              <span>Join a channel</span>
            </button>
            <button
              type="button"
              aria-pressed={kind === "bot"}
              className={kind === "bot" ? "is-selected" : undefined}
              onClick={() => setKind("bot")}
            >
              <IconRobot size={20} />
              <span>Start a bot</span>
            </button>
          </div>

          <p className="camp-hint">
            {kind === "channel"
              ? "Add the bot as an admin of your channel first. You must also be an admin or creator of it."
              : "Users open your bot and press Start. We cannot verify this, so it is self-reported."}
          </p>

          <label className="camp-field">
            <span>
              {kind === "channel"
                ? "Channel @username or chat ID"
                : "Bot @username"}
            </span>
            <input
              value={chat}
              onChange={(event) => setChat(event.target.value)}
              placeholder={kind === "channel" ? "@yourchannel" : "@yourbot"}
              required
            />
          </label>

          <label className="camp-field">
            <span>Target joins</span>
            <input
              type="number"
              min={1}
              max={10000}
              value={targetJoins}
              onChange={(event) => setTargetJoins(Number(event.target.value))}
              required
            />
          </label>

          <div className="camp-summary">
            <div className="camp-row">
              <span>Reward per {kind === "channel" ? "join" : "start"}</span>
              <b>{reward ?? "—"} MESOBE</b>
            </div>
            <div className="camp-row">
              <span>Escrow</span>
              <b>{escrow} MESOBE</b>
            </div>
            <div className="camp-row">
              <span>Platform fee ({feePercent}%)</span>
              <b>{fee} MESOBE</b>
            </div>
            <div className="camp-row camp-total">
              <span>Taken when you fund</span>
              <b>
                <IconCoin size={18} /> {escrow + fee} MESOBE
              </b>
            </div>
            <p className="camp-note">
              Need more MESOBE? <Link to="/profile">Top up and swap</Link>{" "}
              first.
            </p>
          </div>

          <button
            type="submit"
            className="camp-submit"
            disabled={
              create.isPending || mine.isPending || reward === undefined
            }
          >
            {create.isPending
              ? "Checking…"
              : kind === "channel"
                ? "Verify channel"
                : "Create bot task"}
          </button>
        </form>
      </section>

      <section className="task-list" aria-live="polite">
        <div className="task-list-heading">
          <h3>Your tasks</h3>
        </div>
        {mine.isError && (
          <div className="task-empty">
            Open this app from Telegram to manage tasks.
          </div>
        )}
        {mine.data?.campaigns.length === 0 && (
          <div className="task-empty">No tasks yet</div>
        )}
        {mine.data?.campaigns.map((campaign) => (
          <article
            className="task-card"
            key={campaign.id}
            style={{ flexDirection: "column", alignItems: "stretch" }}
          >
            <h4>{campaign.chatTitle}</h4>
            <p className="campaign-id">Task ID: {campaign.id}</p>
            <p>
              {STATUS_LABELS[campaign.status]} · {campaign.completedCount}/
              {campaign.targetJoins} joins · +{campaign.rewardPerJoin} each
            </p>
            <p>Escrow left: {campaign.escrowRemaining} MESOBE</p>
            <div>
              {campaign.status === "draft" && (
                <button
                  className="task-start"
                  onClick={() =>
                    act.mutate({ path: `campaigns/${campaign.id}/fund` })
                  }
                >
                  Fund escrow
                </button>
              )}
              {campaign.status === "active" && (
                <button
                  className="task-start"
                  onClick={() =>
                    act.mutate({
                      path: `campaigns/${campaign.id}/status`,
                      body: { action: "pause" },
                    })
                  }
                >
                  Pause
                </button>
              )}
              {campaign.status === "paused" && (
                <button
                  className="task-start"
                  onClick={() =>
                    act.mutate({
                      path: `campaigns/${campaign.id}/status`,
                      body: { action: "resume" },
                    })
                  }
                >
                  Resume
                </button>
              )}
              {["draft", "active", "paused"].includes(campaign.status) && (
                <button
                  className="task-start"
                  onClick={() =>
                    act.mutate({
                      path: `campaigns/${campaign.id}/status`,
                      body: { action: "cancel" },
                    })
                  }
                >
                  Cancel
                </button>
              )}
              {["completed", "cancelled"].includes(campaign.status) &&
                campaign.escrowRemaining > 0 && (
                  <button
                    className="task-start"
                    onClick={() =>
                      act.mutate({ path: `campaigns/${campaign.id}/refund` })
                    }
                  >
                    Claim refund {campaign.escrowRemaining}
                  </button>
                )}
            </div>
          </article>
        ))}
      </section>
    </>
  );
}

function successMessage(path: string) {
  if (path.endsWith("/fund")) return "Escrow funded. Your task is now active.";
  if (path.endsWith("/refund"))
    return "Unspent escrow returned to your wallet.";
  return "Task updated.";
}
