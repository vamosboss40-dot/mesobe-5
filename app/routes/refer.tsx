import {
  IconCheck,
  IconCopy,
  IconGift,
  IconHome,
  IconListCheck,
  IconMoon,
  IconPlayerPlay,
  IconSend,
  IconUser,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { AdminNavLink } from "@/components/AdminNavLink";
import { AdsgramGateLink } from "@/components/AdsgramGateLink";
import { formatEtb, useMesobeStatus } from "@/lib/mesobe";
import { walletApi } from "@/lib/wallet";

import { REFERRAL_REWARD_MESOBE } from "../../shared/economics";

export function meta() {
  return [
    { title: "Refer & Earn · Mesobe Earn V2" },
    { name: "description", content: "Invite friends and earn MESOBE" },
  ];
}

interface ReferralSummary {
  inviteLink: string;
  rewardMesobe: number;
  qualifyAds: number;
  invited: number;
  active: number;
  earnedMesobe: number;
}

export default function ReferRoute() {
  const [message, setMessage] = useState("");
  const [softLight, setSoftLight] = useState(false);
  const status = useMesobeStatus().data;
  const summary = useQuery({
    queryKey: ["referral-summary"],
    queryFn: () => walletApi<ReferralSummary>("referrals/summary"),
    retry: false,
  });
  const link = summary.data?.inviteLink ?? "";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Invite link copied.");
    } catch {
      setMessage("Could not copy. Long-press the link to copy it.");
    }
  };

  const shareLink = () => {
    const text = "Join me on Mesobe Earn and start earning MESOBE";
    window.open(
      `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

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
          {Array.from({ length: 16 }, (_, index) => (
            <span key={index} />
          ))}
        </div>

        <div className="content refer-content">
          <section className="holiday-banner holiday-banner-art">
            <img
              src="https://cdn.builder.io/api/v1/image/assets%2F55c473771fe24e9f80b5e8c6ef532dd5%2F7c83d36822364dbaa3f6ded1d8a744d5?format=webp&width=800&height=1200"
              alt="Mesobe Earn: Watch Ads and Earn Rewards"
            />
          </section>

          <section className="refer-intro">
            <span className="tasks-eyebrow">
              <span>🪙</span> INVITE &amp; EARN
            </span>
            <h2>Refer &amp; Earn</h2>
          </section>

          <section className="refer-reward-card">
            <div className="refer-total">
              <span className="refer-badge" aria-hidden="true">
                🪙
              </span>
              <div>
                <span className="refer-overline">YOU EARN PER FRIEND</span>
                <strong>
                  +{REFERRAL_REWARD_MESOBE.toLocaleString("en-US")}
                </strong>
                <p>
                  MESOBE · ≈{" "}
                  {status
                    ? formatEtb(
                        REFERRAL_REWARD_MESOBE,
                        status.rate.etbPerMesobe,
                      )
                    : "—"}{" "}
                  ETB
                </p>
              </div>
            </div>
            <div className="activation-note">
              <IconGift size={22} />
              <span>
                Paid when your friend watches {summary.data?.qualifyAds ?? 15}{" "}
                ads
              </span>
            </div>
          </section>

          <section className="refer-stats" aria-label="Referral totals">
            <article className="refer-stat">
              <span>FRIENDS</span>
              <strong className="purple">{summary.data?.invited ?? 0}</strong>
            </article>
            <article className="refer-stat">
              <span>ACTIVE</span>
              <strong className="green">{summary.data?.active ?? 0}</strong>
            </article>
            <article className="refer-stat">
              <span>TOTAL EARNED</span>
              <strong className="gold">
                {(summary.data?.earnedMesobe ?? 0).toLocaleString("en-US")}
              </strong>
            </article>
          </section>

          <section className="invite-card">
            <span className="invite-label">YOUR INVITE LINK</span>
            <p className="invite-placeholder">
              {summary.isError
                ? "Open this app from Telegram to get your invite link."
                : link || "Loading your invite link…"}
            </p>
            <div className="invite-actions">
              <button
                className="copy-invite"
                disabled={!link}
                onClick={copyLink}
              >
                <IconCopy size={23} /> Copy
              </button>
              <button
                className="share-invite"
                disabled={!link}
                onClick={shareLink}
              >
                <IconSend size={23} /> Share
              </button>
            </div>
          </section>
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
          <AdsgramGateLink to="/refer" className="selected" current>
            <IconUsers size={23} stroke={1.8} />
            <span>Refer</span>
          </AdsgramGateLink>
          <AdsgramGateLink to="/profile" gate>
            <IconUser size={23} stroke={1.8} />
            <span>Profile</span>
          </AdsgramGateLink>
          <AdminNavLink />
        </nav>
      </div>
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
