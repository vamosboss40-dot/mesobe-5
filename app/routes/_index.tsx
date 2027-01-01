import {
  IconArrowsExchange,
  IconBrandInstagram,
  IconBrandTelegram,
  IconBrandTiktok,
  IconCheck,
  IconPlayerPlay,
  IconDownload,
  IconGift,
  IconHome,
  IconListCheck,
  IconMoon,
  IconRefresh,
  IconTicket,
  IconTrophy,
  IconUser,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "react-router";

import { AdminNavLink } from "@/components/AdminNavLink";
import { AdsgramGateLink } from "@/components/AdsgramGateLink";
import {
  BoxSheet,
  SpinSheet,
  useGamesStatus,
} from "@/components/games/GameSheets";
import { HomeBillboard } from "@/components/HomeBillboard";
import {
  Dialog,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/base-ui";
import { WalletSheet } from "@/components/wallet/WalletSheet";
import { showActionGate } from "@/lib/adsgram";
import { formatEtb, useMesobeStatus } from "@/lib/mesobe";
import { walletApi } from "@/lib/wallet";

export function meta() {
  return [
    { title: "Mesobe Earn V2" },
    { name: "description", content: "Your Mesobe Earn dashboard" },
  ];
}

const navItems = [
  { label: "Home", icon: IconHome },
  { label: "Tasks", icon: IconListCheck },
  { label: "Earn", icon: IconPlayerPlay },
  { label: "Refer", icon: IconUsers },
  { label: "Profile", icon: IconUser },
];

export default function HomeRoute() {
  const [message, setMessage] = useState("");
  const [socialContactOpen, setSocialContactOpen] = useState(false);
  const [code, setCode] = useState("");
  const [softLight, setSoftLight] = useState(false);
  const [walletTab, setWalletTab] = useState<"swap" | "withdraw" | null>(null);
  const [gameSheet, setGameSheet] = useState<"spin" | "box" | null>(null);
  const bonusClaimLocked = useRef(false);
  const games = useGamesStatus().data;

  const queryClient = useQueryClient();
  const status = useMesobeStatus().data;
  const redeem = useMutation({
    mutationFn: (value: string) =>
      walletApi<{ credited: number }>("wallet/redeem", {
        body: { code: value },
      }),
    onSuccess: (result) => {
      setCode("");
      setMessage(`+${result.credited} MESOBE added.`);
      void queryClient.invalidateQueries({ queryKey: ["mesobe-status"] });
    },
    onError: (error: Error) => setMessage(error.message),
  });
  const dailyBonus = useQuery({
    queryKey: ["daily-bonus"],
    queryFn: () =>
      walletApi<{
        amount: number;
        claimedToday: boolean;
        adWatchedToday: boolean;
      }>("wallet/daily-bonus"),
  });
  const claimBonus = useMutation({
    mutationFn: async () => {
      if (!dailyBonus.data?.adWatchedToday) {
        if (!status?.adProviders.adsgram || !status.actionGateBlockId) {
          throw new Error("Daily bonus ads are not available right now.");
        }
        await showActionGate(status.actionGateBlockId, status.debug);
        await walletApi("wallet/daily-bonus-ad", { method: "POST" });
      }
      return walletApi<{ credited: number }>("wallet/daily-bonus", {
        method: "POST",
      });
    },
    onSuccess: (result) => {
      setMessage(`+${result.credited} MESOBE added.`);
      void queryClient.invalidateQueries({ queryKey: ["daily-bonus"] });
      void queryClient.invalidateQueries({ queryKey: ["mesobe-status"] });
    },
    onError: (error: Error) => {
      setMessage(error.message);
      void queryClient.invalidateQueries({ queryKey: ["daily-bonus"] });
    },
    onSettled: () => {
      bonusClaimLocked.current = false;
    },
  });
  const balance = status?.balance;
  const configuredAdminUsername =
    import.meta.env.VITE_ADMIN_TELEGRAM_USERNAME?.trim().replace(/^@/, "");
  const adminUsername =
    configuredAdminUsername &&
    /^[a-zA-Z0-9_]{5,32}$/.test(configuredAdminUsername)
      ? configuredAdminUsername
      : null;
  const adminTelegramUrl = adminUsername
    ? `https://t.me/${adminUsername}`
    : null;

  const comingSoon = (name: string) => setMessage(`${name} is coming soon.`);

  return (
    <main className={`mesobe-app ${softLight ? "mesobe-soft" : ""}`}>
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
              onClick={() => setSoftLight(!softLight)}
            >
              <IconMoon size={21} />
            </button>
          </div>
        </header>
        <div className="lights" aria-hidden="true">
          {Array.from({ length: 16 }, (_, i) => (
            <span key={i} />
          ))}
        </div>

        <div className="content">
          <section className="greeting">
            <div className="avatar">🪙</div>
            <div>
              <p className="muted welcome">Welcome back,</p>
              <h1>
                {status ? `ID ${status.telegramId}` : "—"} <span>✦</span>
              </h1>
            </div>
            <span className="greeting-sparkle">✳</span>
          </section>

          <HomeBillboard onMessage={setMessage} />

          <section className="balance-card">
            <div className="balance-head">
              <span>TOTAL BALANCE</span>
            </div>
            <div className="balance">
              {balance?.toLocaleString("en-US") ?? "—"}
            </div>
            <div className="currency">
              <span className="mesobe-icon">🪙</span>
              <span>MESOBE</span>
              <span className="dollar">
                ETB{" "}
                {balance === undefined || !status
                  ? "—"
                  : formatEtb(balance, status.rate.etbPerMesobe)}
              </span>
            </div>
            <p className="exchange-rate">
              1 MESOBE = {status ? status.rate.etbPerMesobe.toFixed(5) : "—"}{" "}
              ETB
            </p>
            <div className="quick-actions">
              <button onClick={() => comingSoon("Earn")}>
                <span className="action-icon active">
                  <IconPlayerPlay />
                </span>
                <span>Earn</span>
              </button>
              <button onClick={() => setWalletTab("swap")}>
                <span className="action-icon">
                  <IconArrowsExchange />
                </span>
                <span>Convert</span>
              </button>
              <button onClick={() => setWalletTab("withdraw")}>
                <span className="action-icon">
                  <IconDownload />
                </span>
                <span>Withdraw</span>
              </button>
            </div>
          </section>

          <div className="game-grid">
            <button className="game-card" onClick={() => setGameSheet("spin")}>
              <IconRefresh className="game-icon green" stroke={1.8} />
              <strong>Spin Wheel</strong>
              <span>{games?.spin.spinsAvailable ?? 0} free spins</span>
            </button>
            <button
              className="game-card lucky"
              onClick={() => setGameSheet("box")}
            >
              <IconGift className="game-icon yellow" stroke={1.8} />
              <strong>Lucky Box</strong>
              <span>{games?.box.available ?? 0} free boxes</span>
            </button>
          </div>

          <Link to="/campaigns" className="promo-card">
            <span className="promo-icon">
              <IconBrandTelegram size={26} stroke={1.8} />
            </span>
            <div>
              <strong>Promote your Telegram channels</strong>
              <p>Get real members for your channel with MESOBE rewards</p>
            </div>
            <span className="promo-go">Create →</span>
          </Link>
          <button
            className="promo-card social-promo-card"
            type="button"
            onClick={() => setSocialContactOpen(true)}
          >
            <span className="promo-icon social-promo-icon">
              <IconBrandTiktok size={21} />
              <IconBrandInstagram size={21} />
            </span>
            <div>
              <strong>Promote your TikTok &amp; Instagram accounts</strong>
              <p>Ask the admin to add a social task</p>
            </div>
            <span className="promo-go">Info →</span>
          </button>

          <Dialog open={socialContactOpen} onOpenChange={setSocialContactOpen}>
            <DialogPopup
              className="join-gate-overlay"
              backdropClassName="join-gate-backdrop"
              showClose={false}
            >
              <div className="join-gate-panel social-contact-panel">
                <DialogTitle>
                  Promote your TikTok &amp; Instagram accounts
                </DialogTitle>
                <DialogDescription>
                  የTikTok ወይም Instagram task እንዲጨመርልዎ አድሚኑን በTelegram ያናግሩ።
                </DialogDescription>
                {adminTelegramUrl ? (
                  <a
                    className="task-start social-contact-link"
                    href={adminTelegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => {
                      const webApp = window.Telegram?.WebApp;
                      if (webApp?.openTelegramLink && adminTelegramUrl) {
                        event.preventDefault();
                        webApp.openTelegramLink(adminTelegramUrl);
                      }
                    }}
                  >
                    @{adminUsername}
                  </a>
                ) : (
                  <p className="join-gate-error" role="status">
                    Админы Telegram нэр тохируулаагүй байна.
                  </p>
                )}
                <button
                  className="camp-submit"
                  type="button"
                  onClick={() => setSocialContactOpen(false)}
                >
                  Хаах
                </button>
              </div>
            </DialogPopup>
          </Dialog>

          <section className="challenge card">
            <div className="challenge-heading">
              <span className="trophy">
                <IconTrophy size={29} stroke={1.8} />
              </span>
              <div className="challenge-title">
                <h2>15-Day Leaderboards</h2>
                <p>Task + Ad · Active Referrals</p>
              </div>
              <span className="pool">ETB 2,750 each</span>
            </div>
            <p className="challenge-copy">
              Compete in either board and earn MESOBE prizes every 15 days.
            </p>
            <Link
              className="primary-button leaderboard-home-link"
              to="/leaderboard"
            >
              View leaderboards
            </Link>
          </section>

          <section className="redeem card">
            <span className="ticket">
              <IconTicket size={27} />
            </span>
            <div className="redeem-body">
              <p>
                <strong>Have a code?</strong>{" "}
                <span>Redeem for free MESOBE</span>
              </p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!code.trim()) {
                    setMessage("Enter a code to redeem.");
                    return;
                  }
                  redeem.mutate(code.trim());
                }}
              >
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="Enter code"
                  aria-label="Enter code"
                />
                <button type="submit" disabled={redeem.isPending}>
                  Redeem
                </button>
              </form>
            </div>
          </section>

          <section className="daily card">
            <div className="daily-head">
              <span className="gift-emoji">🎁</span>
              <div>
                <span className="eyebrow">DAILY BONUS</span>
                <h2>Mesobe Drop</h2>
                <p>Keep your invite link in your bio</p>
              </div>
            </div>
            <button
              className="gold-button"
              disabled={
                !dailyBonus.data ||
                dailyBonus.data.claimedToday ||
                claimBonus.isPending ||
                (!dailyBonus.data.adWatchedToday &&
                  (!status?.adProviders.adsgram || !status.actionGateBlockId))
              }
              onClick={() => {
                if (bonusClaimLocked.current) return;
                bonusClaimLocked.current = true;
                claimBonus.mutate();
              }}
            >
              {dailyBonus.data?.claimedToday
                ? "Claimed today"
                : claimBonus.isPending
                  ? "Please wait…"
                  : dailyBonus.data?.adWatchedToday
                    ? `Claim +${dailyBonus.data.amount}`
                    : `Watch ad · Claim +${dailyBonus.data?.amount ?? 100}`}
            </button>
          </section>
          <p className="footnote">
            A little more mesobe, every day. <span>✦</span>
          </p>
        </div>

        <nav className="bottom-nav" aria-label="Main navigation">
          {navItems.map(({ label, icon: Icon }) =>
            label === "Home" ||
            label === "Tasks" ||
            label === "Earn" ||
            label === "Refer" ||
            label === "Profile" ? (
              <AdsgramGateLink
                key={label}
                to={
                  label === "Home"
                    ? "/"
                    : label === "Tasks"
                      ? "/tasks"
                      : label === "Earn"
                        ? "/earn"
                        : label === "Refer"
                          ? "/refer"
                          : "/profile"
                }
                className={label === "Home" ? "selected" : ""}
                current={label === "Home"}
                gate={label === "Profile"}
                onNavigate={() =>
                  label === "Home" &&
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }
              >
                <Icon size={23} stroke={1.8} />
                <span>{label}</span>
              </AdsgramGateLink>
            ) : (
              <button key={label} onClick={() => comingSoon(label)}>
                <Icon size={23} stroke={1.8} />
                <span>{label}</span>
              </button>
            ),
          )}
          <AdminNavLink />
        </nav>
      </div>
      <WalletSheet
        key={walletTab ?? "closed"}
        open={walletTab !== null}
        initialTab={walletTab ?? "withdraw"}
        onClose={() => setWalletTab(null)}
      />
      <SpinSheet
        open={gameSheet === "spin"}
        onClose={() => setGameSheet(null)}
        notify={setMessage}
      />
      <BoxSheet
        open={gameSheet === "box"}
        onClose={() => setGameSheet(null)}
        notify={setMessage}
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
