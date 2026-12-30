import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  DEPOSIT_STATUS_LABELS,
  WITHDRAW_MIN,
  WITHDRAWAL_STATUS_LABELS,
  formatCents,
  walletApi,
  type Coin,
  type PayoutAddresses,
  type WalletInfo,
} from "@/lib/wallet";

type Tab = "topup" | "swap" | "withdraw" | "payout";

const COINS: Coin[] = ["MESOBE", "ETB", "USDT"];

export function WalletSheet({
  open,
  initialTab,
  onClose,
}: {
  open: boolean;
  initialTab: Tab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [notice, setNotice] = useState("");
  const info = useQuery({
    queryKey: ["wallet-info"],
    queryFn: () => walletApi<WalletInfo>("wallet/deposit-info"),
    enabled: open,
    retry: false,
  });

  if (!open) return null;

  return (
    <div className="wallet-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Wallet">
      <div className="wallet-sheet">
        <header className="wallet-sheet-head">
          <div role="tablist" className="wallet-tabs">
            <button role="tab" aria-selected={tab === "topup"} onClick={() => setTab("topup")}>Top up</button>
            <button role="tab" aria-selected={tab === "swap"} onClick={() => setTab("swap")}>Swap</button>
            <button role="tab" aria-selected={tab === "withdraw"} onClick={() => setTab("withdraw")}>Withdraw</button>
            <button role="tab" aria-selected={tab === "payout"} onClick={() => setTab("payout")}>Payout</button>
          </div>
          <button aria-label="Close" onClick={onClose}>×</button>
        </header>

        {info.isError && <p className="wallet-error">{(info.error as Error).message}</p>}
        {info.data && (
          <p className="wallet-balances">
            {COINS.map((coin) => (
              <span key={coin}>
                {coin}: {coin === "MESOBE" ? info.data.balances.MESOBE.toLocaleString("en-US") : formatCents(info.data.balances[coin])}
              </span>
            ))}
          </p>
        )}

        {tab === "topup" && info.data && (
          <TopUpForm info={info.data} onSubmitted={setNotice} />
        )}
        {tab === "swap" && info.data && (
          <SwapForm balances={info.data.balances} onSwapped={setNotice} />
        )}
        {tab === "withdraw" && info.data && (
          <WithdrawForm info={info.data} onSubmitted={setNotice} />
        )}
        {tab === "payout" && info.data && (
          <PayoutForm saved={info.data.payoutAddresses} onSaved={setNotice} />
        )}
        {notice && <p className="wallet-notice" role="status">{notice}</p>}
      </div>
    </div>
  );
}

function TopUpForm({ info, onSubmitted }: { info: WalletInfo; onSubmitted: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [currency, setCurrency] = useState<"ETB" | "USDT">("ETB");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [error, setError] = useState("");

  const submit = useMutation({
    mutationFn: () =>
      walletApi("wallet/deposits", {
        body: {
          currency,
          amount: Number(amount),
          reference: reference.trim(),
          proofUrl: proofUrl.trim() || undefined,
        },
      }),
    onSuccess: () => {
      setAmount("");
      setReference("");
      setProofUrl("");
      setError("");
      onSubmitted("Deposit submitted. It will show as credited after review.");
      void queryClient.invalidateQueries({ queryKey: ["wallet-info"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const destination =
    currency === "ETB"
      ? info.destinations.telebirr.account
        ? `Telebirr: ${info.destinations.telebirr.account}${info.destinations.telebirr.name ? ` (${info.destinations.telebirr.name})` : ""}`
        : null
      : info.destinations.usdtBep20.address
        ? `USDT BEP20: ${info.destinations.usdtBep20.address}`
        : null;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!destination) {
      setError("Deposits are not set up yet. Try again later.");
      return;
    }
    submit.mutate();
  }

  return (
    <form className="wallet-form" onSubmit={handleSubmit}>
      <label>
        Method
        <select value={currency} onChange={(event) => setCurrency(event.target.value as "ETB" | "USDT")}>
          <option value="ETB">ETB via Telebirr</option>
          <option value="USDT">USDT via BEP20</option>
        </select>
      </label>
      <p className="wallet-destination">{destination ?? "Address not set up yet."}</p>
      <label>
        Amount ({currency})
        <input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
      </label>
      <label>
        {currency === "ETB" ? "Telebirr transaction reference" : "BEP20 transaction hash"}
        <input value={reference} onChange={(event) => setReference(event.target.value)} minLength={4} maxLength={120} required />
      </label>
      <label>
        Proof link (optional, https)
        <input type="url" value={proofUrl} onChange={(event) => setProofUrl(event.target.value)} maxLength={500} />
      </label>
      {error && <p className="wallet-error">{error}</p>}
      <button type="submit" disabled={submit.isPending}>Submit deposit</button>

      <h4>Your deposits</h4>
      {info.deposits.length === 0 && <p className="wallet-muted">No deposits yet.</p>}
      <ul className="wallet-history">
        {info.deposits.map((deposit) => (
          <li key={deposit.id}>
            <span>{deposit.currency} {formatCents(deposit.amountCents)}</span>
            <span className={`deposit-badge ${deposit.status}`}>{DEPOSIT_STATUS_LABELS[deposit.status]}</span>
            {deposit.adminNote && <small>{deposit.adminNote}</small>}
          </li>
        ))}
      </ul>
    </form>
  );
}

function SwapForm({ balances, onSwapped }: { balances: Record<Coin, number>; onSwapped: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [from, setFrom] = useState<Coin>("ETB");
  const [to, setTo] = useState<Coin>("MESOBE");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");

  const swap = useMutation({
    mutationFn: () => walletApi("wallet/swap", { body: { from, to, amount: Number(amount) } }),
    onSuccess: () => {
      setAmount("");
      setError("");
      onSwapped("Swap complete.");
      void queryClient.invalidateQueries({ queryKey: ["wallet-info"] });
      void queryClient.invalidateQueries({ queryKey: ["mesobe-status"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <form
      className="wallet-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (from === to) {
          setError("Choose two different coins.");
          return;
        }
        swap.mutate();
      }}
    >
      <label>
        From
        <select value={from} onChange={(event) => setFrom(event.target.value as Coin)}>
          {COINS.map((coin) => <option key={coin} value={coin}>{coin}</option>)}
        </select>
      </label>
      <label>
        To
        <select value={to} onChange={(event) => setTo(event.target.value as Coin)}>
          {COINS.map((coin) => <option key={coin} value={coin}>{coin}</option>)}
        </select>
      </label>
      <label>
        Amount ({from})
        <input type="number" min="0" step={from === "MESOBE" ? "1" : "0.01"} value={amount} onChange={(event) => setAmount(event.target.value)} required />
      </label>
      <p className="wallet-muted">Available: {from === "MESOBE" ? balances.MESOBE.toLocaleString("en-US") : formatCents(balances[from])} {from}</p>
      {error && <p className="wallet-error">{error}</p>}
      <button type="submit" disabled={swap.isPending}>Swap</button>
    </form>
  );
}

function savedPayoutFor(currency: "ETB" | "USDT", saved: PayoutAddresses) {
  return (currency === "ETB" ? saved.telebirr : saved.usdtBep20) ?? "";
}

function PayoutForm({ saved, onSaved }: { saved: PayoutAddresses; onSaved: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [telebirr, setTelebirr] = useState(saved.telebirr ?? "");
  const [usdtBep20, setUsdtBep20] = useState(saved.usdtBep20 ?? "");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () => walletApi("wallet/payout-addresses", { body: { telebirr, usdtBep20 } }),
    onSuccess: () => {
      setError("");
      onSaved("Payout addresses saved.");
      void queryClient.invalidateQueries({ queryKey: ["wallet-info"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <form
      className="wallet-form"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <label>
        Telebirr phone number (for ETB withdrawals)
        <input value={telebirr} onChange={(event) => setTelebirr(event.target.value)} maxLength={64} />
      </label>
      <label>
        USDT BEP20 address (0x…, for USDT withdrawals)
        <input value={usdtBep20} onChange={(event) => setUsdtBep20(event.target.value)} maxLength={64} />
      </label>
      <p className="wallet-muted">Leave a field empty to remove it.</p>
      {error && <p className="wallet-error">{error}</p>}
      <button type="submit" disabled={save.isPending}>Save payout addresses</button>
    </form>
  );
}

function WithdrawForm({ info, onSubmitted }: { info: WalletInfo; onSubmitted: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [currency, setCurrency] = useState<"ETB" | "USDT">("ETB");
  const [amount, setAmount] = useState("");
  const [destination, setDestination] = useState(() => savedPayoutFor("ETB", info.payoutAddresses));
  const [error, setError] = useState("");

  const available = currency === "ETB" ? info.balances.ETB : info.balances.USDT;

  const submit = useMutation({
    mutationFn: () =>
      walletApi("wallet/withdrawals", {
        body: { currency, amount: Number(amount), destination: destination.trim() },
      }),
    onSuccess: () => {
      setAmount("");
      setError("");
      onSubmitted("Withdrawal requested. It will be paid after review.");
      void queryClient.invalidateQueries({ queryKey: ["wallet-info"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <form
      className="wallet-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit.mutate();
      }}
    >
      <label>
        Currency
        <select
          value={currency}
          onChange={(event) => {
            const next = event.target.value as "ETB" | "USDT";
            setCurrency(next);
            setDestination(savedPayoutFor(next, info.payoutAddresses));
          }}
        >
          <option value="ETB">ETB to Telebirr</option>
          <option value="USDT">USDT via BEP20</option>
        </select>
      </label>
      <label>
        Amount ({currency}, min {WITHDRAW_MIN[currency]})
        <input type="number" min={WITHDRAW_MIN[currency]} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
      </label>
      <p className="wallet-muted">Available: {formatCents(available)} {currency}</p>
      <label>
        {currency === "ETB" ? "Telebirr phone number" : "USDT BEP20 address (0x…)"}
        <input value={destination} onChange={(event) => setDestination(event.target.value)} maxLength={64} required />
      </label>
      {error && <p className="wallet-error">{error}</p>}
      <button type="submit" disabled={submit.isPending}>Request withdrawal</button>

      <h4>Your withdrawals</h4>
      {info.withdrawals.length === 0 && <p className="wallet-muted">No withdrawals yet.</p>}
      <ul className="wallet-history">
        {info.withdrawals.map((withdrawal) => (
          <li key={withdrawal.id}>
            <span>{withdrawal.currency} {formatCents(withdrawal.amountCents)}</span>
            <span className={`deposit-badge ${withdrawal.status}`}>{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</span>
            {withdrawal.adminNote && <small>{withdrawal.adminNote}</small>}
          </li>
        ))}
      </ul>
    </form>
  );
}
