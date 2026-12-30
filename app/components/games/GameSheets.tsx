import { IconGift, IconX } from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { showActionGate } from "@/lib/adsgram";
import { useMesobeStatus } from "@/lib/mesobe";
import { walletApi } from "@/lib/wallet";

import { REFERRAL_QUALIFY_ADS } from "../../../shared/economics";
import type { GamesStatus } from "../../../shared/games";

const SEGMENTS = [
  { label: "100", color: "#6fd34f" },
  { label: "200", color: "#fdc41f" },
  { label: "250", color: "#f63a3f" },
  { label: "500", color: "#1fb1ec" },
  { label: "750", color: "#b388f5" },
  { label: "Try again", color: "#1c2e20" },
];

interface SheetProps {
  open: boolean;
  onClose: () => void;
  notify: (message: string) => void;
}

export function useGamesStatus() {
  return useQuery({
    queryKey: ["games-status"],
    queryFn: () => walletApi<GamesStatus>("games/status"),
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function SpinSheet({ open, onClose, notify }: SheetProps) {
  const queryClient = useQueryClient();
  const games = useGamesStatus().data;
  const status = useMesobeStatus().data;
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const spinLocked = useRef(false);

  if (!open) return null;

  const spin = games?.spin;
  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ["games-status"] });
  }

  async function spinWheel() {
    if (spinLocked.current || !spin || spin.spinsAvailable <= 0) return;
    spinLocked.current = true;
    setSpinning(true);
    try {
      if (status?.adProviders.adsgram && status.actionGateBlockId) {
        await showActionGate(status.actionGateBlockId, status.debug);
      } else {
        notify("Ad gate is unavailable; continuing with your spin.");
      }
      const result = await walletApi<{ credited: number }>("games/spin", {
        method: "POST",
      });
      setAngle((current) => (Math.floor(current / 360) + 6) * 360);
      await sleep(4200);
      notify(`+${result.credited} MESOBE added.`);
      await refreshAll();
    } catch (failure) {
      notify((failure as Error).message);
    } finally {
      spinLocked.current = false;
      setSpinning(false);
    }
  }

  return (
    <div className="wallet-sheet-backdrop" onClick={onClose}>
      <div
        className="wallet-sheet game-sheet"
        role="dialog"
        aria-label="Daily Spin"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="wallet-sheet-head">
          <h2>Daily Spin</h2>
          <button aria-label="Close" onClick={onClose}>
            <IconX size={20} />
          </button>
        </div>

        <div className="spin-stage">
          <span className="spin-pointer" aria-hidden="true" />
          <div
            className="spin-wheel"
            style={{
              transform: `rotate(${angle}deg)`,
              transitionDuration: spinning ? "4s" : "0s",
            }}
          >
            {SEGMENTS.map((segment, index) => (
              <span
                key={segment.label}
                className="spin-label"
                style={{
                  transform: `rotate(${index * 60}deg) translateY(-92px) rotate(${-index * 60}deg)`,
                }}
              >
                {segment.label}
              </span>
            ))}
            <span className="spin-hub" aria-hidden="true" />
          </div>
        </div>
        <p className="spin-count">
          {spin
            ? `${spin.spinsAvailable} / ${spin.dailyMax} free spins left`
            : "—"}
        </p>
        <button
          className="spin-button"
          disabled={spinning || !spin || spin.spinsAvailable <= 0}
          onClick={spinWheel}
        >
          {spinning ? "Spinning…" : "Spin"}
        </button>
      </div>
    </div>
  );
}

export function BoxSheet({ open, onClose, notify }: SheetProps) {
  const queryClient = useQueryClient();
  const games = useGamesStatus().data;
  const [lastReward, setLastReward] = useState<number | null>(null);
  const [opening, setOpening] = useState(false);

  if (!open) return null;

  const box = games?.box;
  const progress = box ? box.referralsQualified % box.referralsRequired : 0;

  async function openBox() {
    if (opening || !box || box.available <= 0) return;
    setOpening(true);
    try {
      const result = await walletApi<{ credited: number }>("games/box", {
        method: "POST",
      });
      setLastReward(result.credited);
      notify(`+${result.credited} MESOBE added.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["games-status"] }),
        queryClient.invalidateQueries({ queryKey: ["mesobe-status"] }),
      ]);
    } catch (failure) {
      notify((failure as Error).message);
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="wallet-sheet-backdrop" onClick={onClose}>
      <div
        className="wallet-sheet game-sheet"
        role="dialog"
        aria-label="Lucky Box"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="wallet-sheet-head">
          <h2>Lucky Box</h2>
          <button aria-label="Close" onClick={onClose}>
            <IconX size={20} />
          </button>
        </div>

        <div className="box-stage">
          <IconGift size={96} stroke={1.4} />
        </div>
        <p className="box-reward">
          {lastReward !== null
            ? `+${lastReward.toLocaleString("en-US")} MESOBE`
            : box
              ? `${box.minMesobe}–${box.maxMesobe} MESOBE`
              : "—"}
        </p>
        <p className="spin-count">
          {box
            ? `${box.available} boxes available · ${progress}/${box.referralsRequired} referrals toward next box`
            : "—"}
        </p>
        <p className="unlock-box">
          Each box needs {box?.referralsRequired ?? 10} friends who each watched{" "}
          {REFERRAL_QUALIFY_ADS} ads.
        </p>
        <button
          className="spin-button"
          disabled={opening || !box || box.available <= 0}
          onClick={openBox}
        >
          {opening ? "Opening…" : "Open box"}
        </button>
      </div>
    </div>
  );
}
