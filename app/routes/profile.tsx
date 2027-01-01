import {
  IconArrowsExchange,
  IconCheck,
  IconExternalLink,
  IconHome,
  IconHistory,
  IconListCheck,
  IconMoon,
  IconPlayerPlay,
  IconTicket,
  IconUser,
  IconUsers,
  IconWallet,
  IconX,
} from "@tabler/icons-react";
import { useState } from "react";

import { AdminNavLink } from "@/components/AdminNavLink";
import { AdsgramGateLink } from "@/components/AdsgramGateLink";
import { WalletSheet } from "@/components/wallet/WalletSheet";
import { formatEtb, useMesobeStatus } from "@/lib/mesobe";

import { ETB_PER_USDT, mesobeForEtb } from "../../shared/economics";

type WalletTab = "topup" | "swap" | "withdraw" | "payout";

export function meta() {
  return [
    { title: "Profile · Mesobe Earn V2" },
    { name: "description", content: "Your Mesobe Earn account and wallet" },
  ];
}

const walletItems: {
  title: string;
  detail: string;
  icon: typeof IconWallet;
  tone: string;
  tab?: WalletTab;
}[] = [
  {
    title: "Top up",
    detail: "Deposit ETB via Telebirr or USDT via BEP20",
    icon: IconWallet,
    tone: "green",
    tab: "topup",
  },
  {
    title: "Swap",
    detail: "MESOBE, ETB & USDT — swap between all three",
    icon: IconArrowsExchange,
    tone: "yellow",
    tab: "swap",
  },
  {
    title: "Withdraw ETB",
    detail: "Min 100 ETB · to Telebirr",
    icon: IconWallet,
    tone: "green",
    tab: "withdraw",
  },
  {
    title: "Withdraw USDT",
    detail: "Min 0.5 USDT · BEP20 address",
    icon: IconWallet,
    tone: "green",
    tab: "withdraw",
  },
  {
    title: "Set wallet",
    detail: "Telebirr for ETB · USDT BEP20 for USDT",
    icon: IconTicket,
    tone: "purple",
    tab: "payout",
  },
  {
    title: "History",
    detail: "All your withdrawals",
    icon: IconHistory,
    tone: "red",
    tab: "withdraw",
  },
];

const helpItems = [
  {
    title: "Payout proofs",
    detail: "See every payout we send",
    icon: IconCheck,
    tone: "green",
  },
  {
    title: "Community",
    detail: "News & announcements",
    icon: IconUsers,
    tone: "red",
  },
];

export default function ProfileRoute() {
  const status = useMesobeStatus().data;
  const balance = status?.balance;
  const [darkMode, setDarkMode] = useState(true);
  const [message, setMessage] = useState("");
  const [walletTab, setWalletTab] = useState<WalletTab | null>(null);
  const [swapEtb, setSwapEtb] = useState("100");
  const swapAmount = Number(swapEtb);
  const swapValid =
    swapEtb.trim() !== "" && Number.isFinite(swapAmount) && swapAmount > 0;
  const swapPreview =
    swapValid && status
      ? mesobeForEtb(swapAmount).toLocaleString("en-US")
      : "—";

  return (
    <main className={`mesobe-app ${darkMode ? "" : "mesobe-soft"}`}>
      <div className="app-shell">
        <header className="top-bar">
          <div className="brand">
            <span className="brand-fruit">🪙</span>
            <span>
              Mesobe Earn <b>V2</b>
            </span>
          </div>
          <div className="header-right">
            <span className="header-label">YOUR REWARDS SPACE</span>
            <button
              className="moon-toggle"
              aria-label="Toggle background glow"
              onClick={() => setDarkMode(!darkMode)}
            >
              <IconMoon size={21} />
            </button>
          </div>
        </header>
        <div className="lights" aria-hidden="true">
          {Array.from({ length: 16 }, (_, index) => (
            <span key={index} />
          ))}
        </div>

        <div className="content profile-content">
          <section className="holiday-banner holiday-banner-art">
            <img
              src="https://cdn.builder.io/api/v1/image/assets%2F55c473771fe24e9f80b5e8c6ef532dd5%2F7c83d36822364dbaa3f6ded1d8a744d5?format=webp&width=800&height=1200"
              alt="Mesobe Earn: Watch Ads and Earn Rewards"
            />
          </section>

          <section className="profile-intro">
            <span className="tasks-eyebrow">
              <span>🪙</span> YOUR ACCOUNT
            </span>
            <h2>Profile</h2>
          </section>

          <section className="profile-account">
            <span className="account-avatar" aria-hidden="true">
              🪙
            </span>
            <div className="account-identity">
              <strong>Telegram</strong>
              <span>{status ? `ID ${status.telegramId}` : "—"}</span>
            </div>
            <div className="account-balance">
              <strong>{balance?.toLocaleString("en-US") ?? "—"}</strong>
              <span>
                {balance === undefined || !status
                  ? "—"
                  : formatEtb(balance, status.rate.etbPerMesobe)}{" "}
                ETB
              </span>
            </div>
          </section>

          <section className="profile-section">
            <h3 className="profile-section-heading">
              <span />
              SWAP PREVIEW
            </h3>
            <div className="card">
              <label>
                ETB
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={swapEtb}
                  onChange={(event) => setSwapEtb(event.target.value)}
                />
              </label>
              <p>≈ {swapPreview} MESOBE</p>
              <p>
                ≈ {swapValid ? (swapAmount / ETB_PER_USDT).toFixed(2) : "—"}{" "}
                USDT
              </p>
            </div>
          </section>

          <section className="profile-section">
            <h3 className="profile-section-heading">
              <span />
              WALLET
            </h3>
            <div className="profile-menu">
              {walletItems.map(({ title, detail, icon: Icon, tone, tab }) => (
                <button
                  className="profile-row"
                  key={title}
                  onClick={() =>
                    tab
                      ? setWalletTab(tab)
                      : setMessage(`${title} is not connected yet.`)
                  }
                >
                  <span className={`profile-row-icon ${tone}`}>
                    <Icon size={25} stroke={1.8} />
                  </span>
                  <span className="profile-row-copy">
                    <strong>{title}</strong>
                    <span>{detail}</span>
                  </span>
                  <span className="profile-chevron">›</span>
                </button>
              ))}
            </div>
          </section>

          <section className="profile-section community-section">
            <h3 className="profile-section-heading">
              <span />
              COMMUNITY
            </h3>
            <div className="profile-menu">
              <button
                className="profile-row"
                aria-pressed={darkMode}
                onClick={() => setDarkMode(!darkMode)}
              >
                <span className="profile-row-icon moon-row">
                  <IconMoon size={25} />
                </span>
                <span className="profile-row-copy">
                  <strong>Dark mode</strong>
                  <span>{darkMode ? "On" : "Off"}</span>
                </span>
                <span
                  className={`theme-switch ${darkMode ? "on" : ""}`}
                  aria-hidden="true"
                >
                  <span />
                </span>
              </button>
            </div>
          </section>

          <section className="profile-section help-section">
            <h3 className="profile-section-heading">
              <span />
              HELP &amp; LINKS
            </h3>
            <div className="profile-menu">
              {helpItems.map(({ title, detail, icon: Icon, tone }) => (
                <button
                  className="profile-row"
                  key={title}
                  onClick={() => setMessage(`${title} link is not set up yet.`)}
                >
                  <span className={`profile-row-icon ${tone}`}>
                    <Icon size={25} stroke={1.8} />
                  </span>
                  <span className="profile-row-copy">
                    <strong>{title}</strong>
                    <span>{detail}</span>
                  </span>
                  <IconExternalLink className="external-link-icon" size={22} />
                </button>
              ))}
            </div>
          </section>

          <footer className="profile-footer">
            <span>🪙</span> Mesobe Earn v2.0
          </footer>
        </div>

        <nav className="bottom-nav" aria-label="Main navigation">
          <AdsgramGateLink to="/">
            <IconHome size={23} stroke={1.8} />
            <span>Home</span>
          </AdsgramGateLink>
          <AdsgramGateLink to="/tasks">
            <IconListCheck size={23} stroke={1.8} />
            <span>Tasks</span>
          </AdsgramGateLink>
          <AdsgramGateLink to="/earn">
            <IconPlayerPlay size={23} stroke={1.8} />
            <span>Earn</span>
          </AdsgramGateLink>
          <AdsgramGateLink to="/refer">
            <IconUsers size={23} stroke={1.8} />
            <span>Refer</span>
          </AdsgramGateLink>
          <AdsgramGateLink to="/profile" gate className="selected" current>
            <IconUser size={23} stroke={1.8} />
            <span>Profile</span>
          </AdsgramGateLink>
          <AdminNavLink />
        </nav>
      </div>
      <WalletSheet
        key={walletTab ?? "closed"}
        open={walletTab !== null}
        initialTab={walletTab ?? "topup"}
        onClose={() => setWalletTab(null)}
      />
      {message && (
        <div className="toast" role="status">
          <IconCheck size={18} />
          <span>{message}</span>
          <button aria-label="Dismiss message" onClick={() => setMessage("")}>
            <IconX size={17} />
          </button>
        </div>
      )}
    </main>
  );
}
