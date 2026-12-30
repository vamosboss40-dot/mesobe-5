import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { AdminConfirmDialog } from "@/components/admin/AdminConfirmDialog";
import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import {
  formatCents,
  walletApi,
  WITHDRAWAL_STATUS_LABELS,
  type WithdrawalRequest,
  type WithdrawalStatus,
} from "@/lib/wallet";

const TABS: WithdrawalStatus[] = ["pending", "completed", "rejected"];

export function meta() {
  return [
    { title: "Withdrawal review · Mesobe Earn" },
    { name: "description", content: "Review and pay out wallet withdrawals" },
  ];
}

export default function AdminWithdrawalsRoute() {
  const queryClient = useQueryClient();
  const access = useAdminAccess();
  const [status, setStatus] = useState<WithdrawalStatus>("pending");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [confirmWithdrawal, setConfirmWithdrawal] = useState<{
    withdrawal: WithdrawalRequest;
    action: "complete" | "reject";
    note?: string;
  } | null>(null);

  const list = useQuery({
    queryKey: ["admin-withdrawals", status],
    queryFn: () =>
      walletApi<{ withdrawals: WithdrawalRequest[] }>(
        `admin/withdrawals?status=${status}`,
      ),
    retry: false,
    enabled: access.data?.isAdmin === true,
  });

  const review = useMutation({
    mutationFn: ({
      id,
      action,
      note,
    }: {
      id: string;
      action: "complete" | "reject";
      note?: string;
    }) =>
      walletApi(`admin/withdrawals/${id}/${action}`, {
        body: action === "reject" ? { note } : {},
      }),
    onSuccess: (_result, variables) => {
      setMessage(
        variables.action === "complete"
          ? "Withdrawal marked as paid."
          : "Withdrawal rejected and refunded.",
      );
      setConfirmWithdrawal(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-withdrawals"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-overview-withdrawals"],
      });
    },
    onError: (error: Error) => setMessage(error.message),
  });

  const filtered = useMemo(() => {
    const records = list.data?.withdrawals ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return records;
    return records.filter((item) =>
      [item.telegramId, item.destination, item.method, item.currency].some(
        (value) => value.toLowerCase().includes(needle),
      ),
    );
  }, [list.data, search]);

  return (
    <AdminShell title="Withdrawal review">
      <div className="admin-toolbar">
        <div
          className="admin-tabs"
          role="group"
          aria-label="Filter withdrawals by status"
        >
          {TABS.map((tab) => (
            <button
              key={tab}
              aria-pressed={status === tab}
              className={status === tab ? "active" : ""}
              onClick={() => {
                setMessage("");
                setStatus(tab);
              }}
            >
              {WITHDRAWAL_STATUS_LABELS[tab]}
            </button>
          ))}
        </div>
        <label className="admin-search">
          <span className="sr-only">Search withdrawals</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search user, destination, method…"
          />
        </label>
      </div>
      {message && (
        <p className="admin-feedback" role="status">
          {message}
        </p>
      )}
      {list.isPending && (
        <div
          className="admin-list"
          role="status"
          aria-label="Loading withdrawals"
        >
          <div className="admin-skeleton" />
          <div className="admin-skeleton" />
        </div>
      )}
      {list.isError && (
        <div className="admin-notice admin-notice-error" role="alert">
          <strong>Could not load withdrawals</strong>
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
      {list.data && filtered.length === 0 && (
        <div className="admin-empty">
          <strong>
            {search
              ? "No matching withdrawals"
              : "No withdrawals in this queue"}
          </strong>
          <span>
            {search
              ? "Try another user ID, destination, or method."
              : "New requests will appear here."}
          </span>
        </div>
      )}
      <div className="admin-list">
        {filtered.map((withdrawal) => (
          <WithdrawalRow
            key={withdrawal.id}
            withdrawal={withdrawal}
            busy={review.isPending}
            onComplete={() =>
              setConfirmWithdrawal({ withdrawal, action: "complete" })
            }
            onReject={(note) =>
              setConfirmWithdrawal({ withdrawal, action: "reject", note })
            }
          />
        ))}
      </div>
      <AdminConfirmDialog
        open={confirmWithdrawal !== null}
        title={
          confirmWithdrawal?.action === "reject"
            ? "Reject withdrawal?"
            : "Mark withdrawal as paid?"
        }
        description={
          confirmWithdrawal
            ? confirmWithdrawal.action === "complete"
              ? `Confirm that ${confirmWithdrawal.withdrawal.currency} ${formatCents(confirmWithdrawal.withdrawal.amountCents)} was sent to ${confirmWithdrawal.withdrawal.destination}.`
              : `Reject the ${confirmWithdrawal.withdrawal.currency} ${formatCents(confirmWithdrawal.withdrawal.amountCents)} withdrawal and refund the user?`
            : "Confirm this withdrawal review."
        }
        confirmLabel={
          confirmWithdrawal?.action === "reject"
            ? "Reject and refund"
            : "Confirm payout"
        }
        pending={review.isPending}
        onOpenChange={(open) => {
          if (!open) setConfirmWithdrawal(null);
        }}
        onConfirm={() => {
          if (confirmWithdrawal)
            review.mutate({
              id: confirmWithdrawal.withdrawal.id,
              action: confirmWithdrawal.action,
              ...(confirmWithdrawal.note === undefined
                ? {}
                : { note: confirmWithdrawal.note }),
            });
        }}
      />
    </AdminShell>
  );
}

function WithdrawalRow({
  withdrawal,
  busy,
  onComplete,
  onReject,
}: {
  withdrawal: WithdrawalRequest;
  busy: boolean;
  onComplete: () => void;
  onReject: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  const pending = withdrawal.status === "pending";
  return (
    <article className="admin-record">
      <div className="admin-record-top">
        <div>
          <span className="admin-record-eyebrow">
            {withdrawal.method} · {withdrawal.currency}
          </span>
          <h2>
            {withdrawal.currency} {formatCents(withdrawal.amountCents)}
          </h2>
        </div>
        <span className={`admin-status ${withdrawal.status}`}>
          {WITHDRAWAL_STATUS_LABELS[withdrawal.status]}
        </span>
      </div>
      <div className="admin-record-meta">
        <span>
          User <strong>{withdrawal.telegramId}</strong>
        </span>
        <span>
          Requested{" "}
          <time dateTime={new Date(withdrawal.createdAt).toISOString()}>
            {new Date(withdrawal.createdAt).toLocaleString()}
          </time>
        </span>
      </div>
      <div className="admin-destination">
        <span>Payout destination</span>
        <strong>{withdrawal.destination}</strong>
      </div>
      {withdrawal.adminNote && (
        <p className="admin-note">Previous note: {withdrawal.adminNote}</p>
      )}
      {pending && (
        <div className="admin-record-actions">
          <label className="admin-search admin-reject-note">
            <span className="sr-only">Reason for rejecting withdrawal</span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Reason for rejection"
              maxLength={300}
            />
          </label>
          <button
            className="admin-button admin-button-danger"
            disabled={busy || note.trim() === ""}
            onClick={() => onReject(note.trim())}
          >
            Reject &amp; refund
          </button>
          <button
            className="admin-button admin-button-primary"
            disabled={busy}
            onClick={onComplete}
          >
            Mark as paid
          </button>
        </div>
      )}
    </article>
  );
}
