import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { AdminConfirmDialog } from "@/components/admin/AdminConfirmDialog";
import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import {
  DEPOSIT_STATUS_LABELS,
  formatCents,
  walletApi,
  type DepositRequest,
  type DepositStatus,
} from "@/lib/wallet";

const TABS: DepositStatus[] = ["pending", "approved", "rejected"];

export function meta() {
  return [
    { title: "Deposit review · Mesobe Earn" },
    { name: "description", content: "Review wallet top-up requests" },
  ];
}

export default function AdminDepositsRoute() {
  const queryClient = useQueryClient();
  const access = useAdminAccess();
  const [status, setStatus] = useState<DepositStatus>("pending");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [confirmDeposit, setConfirmDeposit] = useState<{
    deposit: DepositRequest;
    action: "approve" | "reject";
    note?: string;
  } | null>(null);

  const list = useQuery({
    queryKey: ["admin-deposits", status],
    queryFn: () =>
      walletApi<{ deposits: DepositRequest[] }>(
        `admin/deposits?status=${status}`,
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
      action: "approve" | "reject";
      note?: string;
    }) =>
      walletApi(`admin/deposits/${id}/${action}`, {
        body: action === "reject" ? { note } : {},
      }),
    onSuccess: (_result, variables) => {
      setMessage(
        variables.action === "approve"
          ? "Deposit approved and wallet credited."
          : "Deposit rejected.",
      );
      setConfirmDeposit(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-deposits"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-overview-deposits"],
      });
    },
    onError: (error: Error) => setMessage(error.message),
  });

  const filtered = useMemo(() => {
    const records = list.data?.deposits ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return records;
    return records.filter((item) =>
      [item.telegramId, item.proofRef, item.method, item.currency].some(
        (value) => value.toLowerCase().includes(needle),
      ),
    );
  }, [list.data, search]);

  return (
    <AdminShell title="Deposit review">
      <div className="admin-toolbar">
        <div
          className="admin-tabs"
          role="group"
          aria-label="Filter deposits by status"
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
              {DEPOSIT_STATUS_LABELS[tab]}
            </button>
          ))}
        </div>
        <label className="admin-search">
          <span className="sr-only">Search deposits</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search user, reference, method…"
          />
        </label>
      </div>
      {message && (
        <p className="admin-feedback" role="status">
          {message}
        </p>
      )}
      {list.isPending && (
        <div className="admin-list" role="status" aria-label="Loading deposits">
          <div className="admin-skeleton" />
          <div className="admin-skeleton" />
        </div>
      )}
      {list.isError && (
        <div className="admin-notice admin-notice-error" role="alert">
          <strong>Could not load deposits</strong>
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
            {search ? "No matching deposits" : "No deposits in this queue"}
          </strong>
          <span>
            {search
              ? "Try another user ID, reference, or method."
              : "New requests will appear here."}
          </span>
        </div>
      )}
      <div className="admin-list">
        {filtered.map((deposit) => (
          <DepositRow
            key={deposit.id}
            deposit={deposit}
            busy={review.isPending}
            onApprove={() => setConfirmDeposit({ deposit, action: "approve" })}
            onReject={(note) =>
              setConfirmDeposit({ deposit, action: "reject", note })
            }
          />
        ))}
      </div>
      <AdminConfirmDialog
        open={confirmDeposit !== null}
        title={
          confirmDeposit?.action === "reject"
            ? "Reject deposit?"
            : "Approve deposit?"
        }
        description={
          confirmDeposit
            ? confirmDeposit.action === "approve"
              ? `This will credit ${confirmDeposit.deposit.currency} ${formatCents(confirmDeposit.deposit.amountCents)} to Telegram user ${confirmDeposit.deposit.telegramId}.`
              : `Reject the ${confirmDeposit.deposit.currency} ${formatCents(confirmDeposit.deposit.amountCents)} deposit from Telegram user ${confirmDeposit.deposit.telegramId}?`
            : "Confirm this deposit review."
        }
        confirmLabel={
          confirmDeposit?.action === "reject"
            ? "Confirm rejection"
            : "Approve and credit"
        }
        pending={review.isPending}
        onOpenChange={(open) => {
          if (!open) setConfirmDeposit(null);
        }}
        onConfirm={() => {
          if (confirmDeposit)
            review.mutate({
              id: confirmDeposit.deposit.id,
              action: confirmDeposit.action,
              ...(confirmDeposit.note === undefined
                ? {}
                : { note: confirmDeposit.note }),
            });
        }}
      />
    </AdminShell>
  );
}

function DepositRow({
  deposit,
  busy,
  onApprove,
  onReject,
}: {
  deposit: DepositRequest;
  busy: boolean;
  onApprove: () => void;
  onReject: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  const pending = deposit.status === "pending";
  return (
    <article className="admin-record">
      <div className="admin-record-top">
        <div>
          <span className="admin-record-eyebrow">
            {deposit.method} · {deposit.currency}
          </span>
          <h2>
            {deposit.currency} {formatCents(deposit.amountCents)}
          </h2>
        </div>
        <span className={`admin-status ${deposit.status}`}>
          {DEPOSIT_STATUS_LABELS[deposit.status]}
        </span>
      </div>
      <div className="admin-record-meta">
        <span>
          User <strong>{deposit.telegramId}</strong>
        </span>
        <span>
          Reference <strong>{deposit.proofRef}</strong>
        </span>
        <time dateTime={new Date(deposit.createdAt).toISOString()}>
          {new Date(deposit.createdAt).toLocaleString()}
        </time>
      </div>
      {deposit.proofUrl && (
        <a
          className="admin-proof-link"
          href={deposit.proofUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open payment proof <span aria-hidden="true">↗</span>
        </a>
      )}
      {deposit.adminNote && (
        <p className="admin-note">Previous note: {deposit.adminNote}</p>
      )}
      {pending && (
        <div className="admin-record-actions">
          <label className="admin-search admin-reject-note">
            <span className="sr-only">Reason for rejecting deposit</span>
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
            Reject
          </button>
          <button
            className="admin-button admin-button-primary"
            disabled={busy}
            onClick={onApprove}
          >
            Approve
          </button>
        </div>
      )}
    </article>
  );
}
