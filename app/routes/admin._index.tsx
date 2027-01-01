import {
  IconArrowUpRight,
  IconCalendarStats,
  IconCoin,
  IconCreditCardPay,
  IconListCheck,
  IconSpeakerphone,
  IconTicket,
  IconUsers,
  IconVideo,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import {
  walletApi,
  type DepositRequest,
  type WithdrawalRequest,
} from "@/lib/wallet";

export function meta() {
  return [
    { title: "Admin · Mesobe Earn" },
    { name: "description", content: "Mesobe operations workspace" },
  ];
}

export default function AdminIndexRoute() {
  const access = useAdminAccess();
  const overview = useQuery({
    queryKey: ["admin-overview-stats"],
    queryFn: () =>
      walletApi<{
        totalUsers: number;
        completedTasks: number;
        completedAdTasks: number;
        completedAdTasksToday: number;
      }>("admin/overview"),
    retry: false,
    enabled: access.data?.isAdmin === true,
  });
  const deposits = useQuery({
    queryKey: ["admin-overview-deposits"],
    queryFn: () =>
      walletApi<{ deposits: DepositRequest[] }>(
        "admin/deposits?status=pending",
      ),
    retry: false,
    enabled: access.data?.isAdmin === true,
  });
  const withdrawals = useQuery({
    queryKey: ["admin-overview-withdrawals"],
    queryFn: () =>
      walletApi<{ withdrawals: WithdrawalRequest[] }>(
        "admin/withdrawals?status=pending",
      ),
    retry: false,
    enabled: access.data?.isAdmin === true,
  });

  return (
    <AdminShell title="Operations overview">
      <div className="admin-metrics-grid" aria-label="Platform totals">
        <article className="admin-overview-card admin-metric-card">
          <span className="admin-overview-icon">
            <IconUsers size={22} />
          </span>
          <span className="admin-overview-copy">
            <strong>Total users</strong>
            <span>Unique Telegram users and wallet accounts</span>
          </span>
          <span className="admin-overview-count">
            {overview.isPending
              ? "—"
              : overview.isError
                ? "!"
                : overview.data.totalUsers.toLocaleString()}
          </span>
        </article>
        <article className="admin-overview-card admin-metric-card">
          <span className="admin-overview-icon gold">
            <IconListCheck size={22} />
          </span>
          <span className="admin-overview-copy">
            <strong>Completed social tasks</strong>
            <span>Social task claims completed</span>
          </span>
          <span className="admin-overview-count">
            {overview.isPending
              ? "—"
              : overview.isError
                ? "!"
                : overview.data.completedTasks.toLocaleString()}
          </span>
        </article>
        <article className="admin-overview-card admin-metric-card">
          <span className="admin-overview-icon">
            <IconVideo size={22} />
          </span>
          <span className="admin-overview-copy">
            <strong>Completed ad tasks</strong>
            <span>All-time credited ad tasks</span>
          </span>
          <span className="admin-overview-count">
            {overview.isPending
              ? "—"
              : overview.isError
                ? "!"
                : overview.data.completedAdTasks.toLocaleString()}
          </span>
        </article>
        <article className="admin-overview-card admin-metric-card">
          <span className="admin-overview-icon gold">
            <IconCalendarStats size={22} />
          </span>
          <span className="admin-overview-copy">
            <strong>Ad tasks today</strong>
            <span>Credited today (UTC)</span>
          </span>
          <span className="admin-overview-count">
            {overview.isPending
              ? "—"
              : overview.isError
                ? "!"
                : overview.data.completedAdTasksToday.toLocaleString()}
          </span>
        </article>
      </div>
      {overview.isError && (
        <p className="admin-overview-error" role="status">
          Platform totals could not be loaded. Try opening the page again.
        </p>
      )}
      <div className="admin-overview-grid">
        <Link className="admin-overview-card" to="/admin/deposits">
          <span className="admin-overview-icon">
            <IconCoin size={22} />
          </span>
          <span className="admin-overview-copy">
            <strong>Deposit review</strong>
            <span>Approve or reject incoming top-ups</span>
          </span>
          <span className="admin-overview-count">
            {deposits.isPending
              ? "—"
              : deposits.isError
                ? "!"
                : deposits.data.deposits.length}
          </span>
          <IconArrowUpRight className="admin-overview-arrow" size={19} />
        </Link>
        <Link className="admin-overview-card" to="/admin/withdrawals">
          <span className="admin-overview-icon gold">
            <IconCreditCardPay size={22} />
          </span>
          <span className="admin-overview-copy">
            <strong>Withdrawal queue</strong>
            <span>Complete payouts or refund requests</span>
          </span>
          <span className="admin-overview-count">
            {withdrawals.isPending
              ? "—"
              : withdrawals.isError
                ? "!"
                : withdrawals.data.withdrawals.length}
          </span>
          <IconArrowUpRight className="admin-overview-arrow" size={19} />
        </Link>
        <Link className="admin-overview-card" to="/admin/social-tasks">
          <span className="admin-overview-icon gold">
            <IconSpeakerphone size={22} />
          </span>
          <span className="admin-overview-copy">
            <strong>Social tasks</strong>
            <span>Create TikTok and Instagram tasks and review proof</span>
          </span>
          <IconArrowUpRight className="admin-overview-arrow" size={19} />
        </Link>
        <Link className="admin-overview-card" to="/admin/redeem-codes">
          <span className="admin-overview-icon purple">
            <IconTicket size={22} />
          </span>
          <span className="admin-overview-copy">
            <strong>Redeem codes</strong>
            <span>Create and review reward codes</span>
          </span>
          <IconArrowUpRight className="admin-overview-arrow" size={19} />
        </Link>
      </div>
      {(deposits.isError || withdrawals.isError) && (
        <p className="admin-overview-error" role="status">
          Some queue counts could not be loaded. Open a section to retry.
        </p>
      )}
      <div className="admin-overview-note">
        <span className="admin-live-dot" /> Latest pending requests are ready
        for review.
      </div>
    </AdminShell>
  );
}
