import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import { walletApi } from "@/lib/wallet";

interface RedeemCode {
  code: string;
  amountMesobe: number;
  maxRedemptions: number;
  redeemedCount: number;
  createdAt: number;
}

export function meta() {
  return [
    { title: "Redeem codes · Mesobe Earn" },
    { name: "description", content: "Create MESOBE redeem codes" },
  ];
}

export default function AdminRedeemCodesRoute() {
  const queryClient = useQueryClient();
  const access = useAdminAccess();
  const [code, setCode] = useState("");
  const [amount, setAmount] = useState("");
  const [maxRedemptions, setMaxRedemptions] = useState("1");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");

  const list = useQuery({
    queryKey: ["admin-redeem-codes"],
    queryFn: () => walletApi<{ codes: RedeemCode[] }>("admin/redeem-codes"),
    retry: false,
    enabled: access.data?.isAdmin === true,
  });

  const create = useMutation({
    mutationFn: () =>
      walletApi<{ code: RedeemCode }>("admin/redeem-codes", {
        body: {
          code,
          amountMesobe: Number(amount),
          maxRedemptions: Number(maxRedemptions),
        },
      }),
    onSuccess: (result) => {
      setMessage(`Code ${result.code.code} created.`);
      setCode("");
      setAmount("");
      setMaxRedemptions("1");
      void queryClient.invalidateQueries({ queryKey: ["admin-redeem-codes"] });
    },
    onError: (error: Error) => setMessage(error.message),
  });

  const filtered = useMemo(() => {
    const records = list.data?.codes ?? [];
    const needle = search.trim().toLowerCase();
    return needle
      ? records.filter((item) => item.code.toLowerCase().includes(needle))
      : records;
  }, [list.data, search]);

  return (
    <AdminShell title="Redeem codes">
      <div className="admin-code-layout">
        <form
          className="admin-create-card"
          onSubmit={(event) => {
            event.preventDefault();
            setMessage("");
            create.mutate();
          }}
        >
          <div className="admin-section-heading">
            <span>Create code</span>
            <span className="admin-create-mark">+</span>
          </div>
          <label className="admin-field">
            Code
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="MESO2026"
              pattern="[A-Z0-9_-]{4,32}"
              minLength={4}
              maxLength={32}
              autoComplete="off"
              required
            />
          </label>
          <label className="admin-field">
            MESOBE per claim
            <input
              type="number"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              min="1"
              max="1000000"
              step="1"
              inputMode="numeric"
              required
            />
          </label>
          <label className="admin-field">
            Maximum claims
            <input
              type="number"
              value={maxRedemptions}
              onChange={(event) => setMaxRedemptions(event.target.value)}
              min="1"
              max="100000"
              step="1"
              inputMode="numeric"
              required
            />
          </label>
          <button
            className="admin-button admin-button-primary admin-create-submit"
            type="submit"
            disabled={create.isPending}
          >
            {create.isPending ? "Creating…" : "Create redeem code"}
          </button>
        </form>
        <section className="admin-code-list-section">
          <div className="admin-code-list-heading">
            <div className="admin-section-heading">
              <span>Recent codes</span>
              <span className="admin-code-total">
                {list.data?.codes.length ?? "—"}
              </span>
            </div>
            <label className="admin-search">
              <span className="sr-only">Search redeem codes</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Find a code…"
              />
            </label>
          </div>
          {message && (
            <p className="admin-feedback" role="status">
              {message}
            </p>
          )}
          {list.isPending && (
            <div className="admin-list">
              <div className="admin-skeleton" />
              <div className="admin-skeleton" />
            </div>
          )}
          {list.isError && (
            <div className="admin-notice admin-notice-error" role="alert">
              <strong>Could not load redeem codes</strong>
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
                {search ? "No matching codes" : "No redeem codes yet"}
              </strong>
              <span>
                {search
                  ? "Try a different code."
                  : "Create a code to issue a reward."}
              </span>
            </div>
          )}
          <div className="admin-code-list">
            {filtered.map((item) => {
              const remaining = Math.max(
                0,
                item.maxRedemptions - item.redeemedCount,
              );
              const progress = Math.min(
                100,
                (item.redeemedCount / item.maxRedemptions) * 100,
              );
              return (
                <article key={item.code} className="admin-code-card">
                  <div className="admin-code-card-top">
                    <strong>{item.code}</strong>
                    <span
                      className={
                        remaining === 0
                          ? "admin-code-exhausted"
                          : "admin-code-available"
                      }
                    >
                      {remaining === 0 ? "Fully claimed" : `${remaining} left`}
                    </span>
                  </div>
                  <div className="admin-code-reward">
                    <strong>{item.amountMesobe.toLocaleString()}</strong>
                    <span>MESOBE per claim</span>
                  </div>
                  <div
                    className="admin-code-progress"
                    role="progressbar"
                    aria-label={`${item.code} claims`}
                    aria-valuemin={0}
                    aria-valuemax={item.maxRedemptions}
                    aria-valuenow={item.redeemedCount}
                  >
                    <span style={{ width: `${progress}%` }} />
                  </div>
                  <div className="admin-code-meta">
                    <span>
                      {item.redeemedCount} / {item.maxRedemptions} claimed
                    </span>
                    <time dateTime={new Date(item.createdAt).toISOString()}>
                      {new Date(item.createdAt).toLocaleDateString()}
                    </time>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
