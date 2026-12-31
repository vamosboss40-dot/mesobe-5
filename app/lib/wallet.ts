import { appPath } from "@agent-native/core/client/api-path";

import { getTelegramInitData } from "@/lib/telegram";

export type Coin = "MESOBE" | "ETB" | "USDT";
export type DepositStatus = "pending" | "approved" | "rejected";

export interface Destinations {
  telebirr: { account: string | null; name: string | null };
  usdtBep20: { address: string | null };
}

export interface DepositRequest {
  id: string;
  telegramId: string;
  currency: "ETB" | "USDT";
  method: string;
  amountCents: number;
  status: DepositStatus;
  proofRef: string;
  proofUrl: string | null;
  adminNote: string | null;
  createdAt: number;
}

export type WithdrawalStatus = "pending" | "completed" | "rejected";

export interface WithdrawalRequest {
  id: string;
  telegramId: string;
  currency: "ETB" | "USDT";
  method: string;
  amountCents: number;
  destination: string;
  status: WithdrawalStatus;
  adminNote: string | null;
  createdAt: number;
}

export interface PayoutAddresses {
  telebirr: string | null;
  usdtBep20: string | null;
}

export interface WalletInfo {
  destinations: Destinations;
  balances: Record<Coin, number>;
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  payoutAddresses: PayoutAddresses;
}

export async function walletApi<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(appPath(`/api/${path}`), {
    method: options.method ?? (options.body === undefined ? "GET" : "POST"),
    headers: {
      "x-telegram-init-data": getTelegramInitData(),
      ...(options.body === undefined
        ? {}
        : { "content-type": "application/json" }),
    },
    body: options.body === undefined ? null : JSON.stringify(options.body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "Something went wrong. Try again.");
  }
  return data as T;
}

export async function adminProofImage(id: string) {
  const response = await fetch(
    appPath(`/api/admin/social-task-submissions/${id}/image`),
    { headers: { "x-telegram-init-data": getTelegramInitData() } },
  );
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error ?? "Screenshot unavailable.");
  }
  return response.blob();
}

export const DEPOSIT_STATUS_LABELS: Record<DepositStatus, string> = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
};

export const WITHDRAWAL_STATUS_LABELS: Record<WithdrawalStatus, string> = {
  pending: "Pending payout",
  completed: "Paid",
  rejected: "Rejected (refunded)",
};

export const WITHDRAW_MIN: Record<"ETB" | "USDT", number> = {
  ETB: 100,
  USDT: 0.5,
};

export function formatCents(cents: number) {
  return (cents / 100).toFixed(2);
}
