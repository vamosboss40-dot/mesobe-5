import {
  IconArrowLeft,
  IconCoin,
  IconMessage,
  IconPhoto,
  IconSettings,
  IconCreditCardPay,
  IconShieldCheck,
  IconSpeakerphone,
  IconTicket,
  IconUsers,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, NavLink } from "react-router";

import { walletApi } from "@/lib/wallet";

export function useAdminAccess() {
  return useQuery({
    queryKey: ["admin-me"],
    queryFn: () => walletApi<{ isAdmin: boolean }>("admin/me"),
    retry: false,
    staleTime: 30_000,
  });
}

const links = [
  { to: "/admin", label: "Overview", icon: IconShieldCheck, end: true },
  { to: "/admin/users", label: "Users", icon: IconUsers },
  { to: "/admin/deposits", label: "Deposits", icon: IconCoin },
  { to: "/admin/withdrawals", label: "Withdrawals", icon: IconCreditCardPay },
  { to: "/admin/redeem-codes", label: "Redeem codes", icon: IconTicket },
  { to: "/admin/social-tasks", label: "Social tasks", icon: IconSpeakerphone },
  { to: "/admin/social-rewards", label: "Campaign rewards", icon: IconCoin },
  { to: "/admin/billboards", label: "Home billboards", icon: IconPhoto },
  { to: "/admin/ad-providers", label: "Ad providers", icon: IconSettings },
  { to: "/admin/broadcasts", label: "Broadcasts", icon: IconMessage },
];

export function AdminShell({
  title,
  children,
  requirePageAccess = true,
}: {
  title: string;
  children: ReactNode;
  requirePageAccess?: boolean;
}) {
  const access = useAdminAccess();

  return (
    <main className="mesobe-app admin-app">
      <div className="app-shell">
        <header className="admin-header">
          <div className="admin-brand">
            <span className="admin-brand-mark">
              <IconShieldCheck size={21} />
            </span>
            <div>
              <strong>Mesobe</strong>
              <span>ADMIN WORKSPACE</span>
            </div>
          </div>
          <Link className="admin-home-link" to="/profile">
            <IconArrowLeft size={16} /> Back to app
          </Link>
        </header>
        <div className="admin-layout">
          <aside className="admin-sidebar" aria-label="Admin navigation">
            <p className="admin-nav-label">WORKSPACE</p>
            {links.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end ?? false}
                className={({ isActive }) =>
                  `admin-nav-link${isActive ? " active" : ""}`
                }
              >
                <Icon size={19} stroke={1.8} />
                <span>{label}</span>
              </NavLink>
            ))}
          </aside>
          <section className="admin-main">
            <div className="admin-page-heading">
              <span>OPERATIONS</span>
              <h1>{title}</h1>
            </div>
            {!requirePageAccess ? (
              children
            ) : access.isPending ? (
              <div className="admin-notice" role="status">
                Checking admin access…
              </div>
            ) : access.isError ? (
              <div className="admin-notice admin-notice-error" role="alert">
                <strong>Admin access unavailable</strong>
                <p>{access.error.message}</p>
                <button
                  className="admin-button admin-button-secondary"
                  onClick={() => void access.refetch()}
                  disabled={access.isFetching}
                >
                  Try again
                </button>
              </div>
            ) : !access.data.isAdmin ? (
              <div className="admin-notice admin-notice-error" role="alert">
                <strong>Admin access required</strong>
                <p>This workspace is limited to authorized administrators.</p>
              </div>
            ) : (
              children
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
