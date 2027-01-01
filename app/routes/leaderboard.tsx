import {
  IconHome,
  IconListCheck,
  IconPlayerPlay,
  IconTrophy,
  IconUser,
  IconUsers,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { AdminNavLink } from "@/components/AdminNavLink";
import { AdsgramGateLink } from "@/components/AdsgramGateLink";
import { walletApi } from "@/lib/wallet";

import { mesobeForEtb } from "../../shared/economics";

type Entry = {
  rank: number;
  label: string;
  score: number;
  prizeEtb: number;
  prizeMesobe: number;
  isYou: boolean;
};

type Board = {
  entries: Entry[];
  yourRank: number | null;
  yourScore: number;
};

type Leaderboards = {
  cycleStartAt: number;
  cycleEndsAt: number;
  serverNow: number;
  activity: Board;
  referrals: Board;
};

export function meta() {
  return [
    { title: "Leaderboards · Mesobe Earn V2" },
    { name: "description", content: "Compete for MESOBE rewards" },
  ];
}

function countdown(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return `${days}d ${hours}h ${minutes}m ${seconds}s`;
}

export default function LeaderboardRoute() {
  const [selected, setSelected] = useState<"activity" | "referrals">(
    "activity",
  );
  const [now, setNow] = useState(Date.now());
  const query = useQuery({
    queryKey: ["leaderboards"],
    queryFn: () => walletApi<Leaderboards>("leaderboards"),
    refetchInterval: 30_000,
    retry: false,
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const data = query.data;
  const board = data?.[selected];
  const effectiveServerNow = data
    ? data.serverNow + Math.max(0, now - query.dataUpdatedAt)
    : now;

  return (
    <main className="mesobe-app">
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
          </div>
        </header>
        <div className="lights" aria-hidden="true">
          {Array.from({ length: 16 }, (_, index) => (
            <span key={index} />
          ))}
        </div>

        <div className="content leaderboard-content">
          <section className="leaderboard-intro">
            <span className="tasks-eyebrow">
              <IconTrophy size={17} /> 15-DAY COMPETITION
            </span>
            <h1>Leaderboards</h1>
            <p>
              Earn MESOBE by completing tasks, watching ads, and inviting active
              friends.
            </p>
          </section>

          <section className="leaderboard-cycle card">
            <div>
              <span className="leaderboard-label">CURRENT CYCLE ENDS IN</span>
              <strong>
                {data
                  ? countdown(data.cycleEndsAt - effectiveServerNow)
                  : "Loading…"}
              </strong>
            </div>
            <span className="pool">Every 15 days</span>
          </section>

          <div
            className="leaderboard-tabs"
            role="tablist"
            aria-label="Leaderboard type"
          >
            <button
              id="leaderboard-tab-activity"
              role="tab"
              aria-selected={selected === "activity"}
              aria-controls="leaderboard-panel"
              className={selected === "activity" ? "active" : ""}
              onClick={() => setSelected("activity")}
            >
              Task + Ad
            </button>
            <button
              id="leaderboard-tab-referrals"
              role="tab"
              aria-selected={selected === "referrals"}
              aria-controls="leaderboard-panel"
              className={selected === "referrals" ? "active" : ""}
              onClick={() => setSelected("referrals")}
            >
              Active Referrals
            </button>
          </div>

          {query.isPending ? (
            <section className="leaderboard-empty card">
              Loading rankings…
            </section>
          ) : query.isError ? (
            <section className="leaderboard-empty card" role="alert">
              <strong>Could not load rankings</strong>
              <button
                className="primary-button"
                onClick={() => void query.refetch()}
              >
                Try again
              </button>
            </section>
          ) : board ? (
            <section
              id="leaderboard-panel"
              role="tabpanel"
              aria-labelledby={`leaderboard-tab-${selected}`}
            >
              <div className="leaderboard-your-rank card">
                <div>
                  <span className="leaderboard-label">YOUR CURRENT RANK</span>
                  <strong>{board.yourRank ? `#${board.yourRank}` : "—"}</strong>
                </div>
                <div className="leaderboard-your-score">
                  <span className="leaderboard-label">YOUR SCORE</span>
                  <strong>{board.yourScore.toLocaleString("en-US")}</strong>
                </div>
              </div>
              <div className="leaderboard-prizes card">
                <h2>MESOBE prizes</h2>
                <div>
                  <span>1st</span>
                  <strong>
                    {mesobeForEtb(750).toLocaleString("en-US")} MESOBE
                    <small>≈750 ETB</small>
                  </strong>
                </div>
                <div>
                  <span>2nd</span>
                  <strong>
                    {mesobeForEtb(500).toLocaleString("en-US")} MESOBE
                    <small>≈500 ETB</small>
                  </strong>
                </div>
                <div>
                  <span>3rd</span>
                  <strong>
                    {mesobeForEtb(300).toLocaleString("en-US")} MESOBE
                    <small>≈300 ETB</small>
                  </strong>
                </div>
                <div>
                  <span>4th–10th</span>
                  <strong>
                    {mesobeForEtb(100).toLocaleString("en-US")} MESOBE each
                    <small>≈100 ETB each</small>
                  </strong>
                </div>
                <div>
                  <span>11th–20th</span>
                  <strong>
                    {mesobeForEtb(50).toLocaleString("en-US")} MESOBE each
                    <small>≈50 ETB each</small>
                  </strong>
                </div>
                <p>
                  ETB prizes are converted to MESOBE at the app rate when the
                  cycle ends.
                </p>
              </div>
              <div className="leaderboard-list card">
                <div className="leaderboard-list-heading">
                  <h2>
                    {selected === "activity"
                      ? "Completed activity"
                      : "New active referrals"}
                  </h2>
                  <span>Top 20</span>
                </div>
                {board.entries.length === 0 ? (
                  <div className="leaderboard-empty-inline">
                    No scores yet this cycle. Be the first!
                  </div>
                ) : (
                  <ol>
                    {board.entries.map((entry) => (
                      <li
                        className={entry.isYou ? "is-you" : ""}
                        key={entry.rank}
                      >
                        <span className="leaderboard-rank">{entry.rank}</span>
                        <span className="leaderboard-member">
                          <strong>{entry.isYou ? "You" : entry.label}</strong>
                          <small>
                            {entry.score.toLocaleString("en-US")}{" "}
                            {selected === "activity" ? "actions" : "referrals"}
                          </small>
                        </span>
                        <span className="leaderboard-prize-value">
                          {entry.prizeEtb ? (
                            <>
                              <strong>
                                {entry.prizeMesobe.toLocaleString("en-US")}{" "}
                                MESOBE
                              </strong>
                              <small>≈ {entry.prizeEtb} ETB</small>
                            </>
                          ) : (
                            "—"
                          )}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="leaderboard-note">
                  {selected === "activity"
                    ? "Approved social tasks and credited non-spin ad views count."
                    : "Only referrals newly qualified during this 15-day cycle count."}
                </p>
              </div>
            </section>
          ) : null}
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
          <AdsgramGateLink to="/profile" gate>
            <IconUser size={23} stroke={1.8} />
            <span>Profile</span>
          </AdsgramGateLink>
          <AdminNavLink />
        </nav>
      </div>
    </main>
  );
}
