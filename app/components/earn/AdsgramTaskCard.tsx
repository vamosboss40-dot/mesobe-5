import { IconCoin, IconPlayerPlay } from "@tabler/icons-react";
import { createElement, useEffect, useRef, useState } from "react";

import { loadAdsgram } from "@/lib/adsgram";

interface Props {
  blockId: string;
  debug: boolean;
  reward: number;
  cooldownLabel: string | null;
  disabled: boolean;
  notice: string | null;
  onStart: () => void;
  onReward: () => void;
  onFallback: (adType: "reward" | "int") => void;
}

export function AdsgramTaskCard(props: Props) {
  const { blockId, debug, reward, cooldownLabel, disabled, notice } = props;
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const taskRef = useRef<HTMLElement>(null);
  const handlers = useRef(props);
  handlers.current = props;

  const showTask = ready && !problem && !cooldownLabel && !disabled;

  useEffect(() => {
    if (!blockId) return;
    let active = true;
    loadAdsgram()
      .then(() => active && setReady(true))
      .catch((error: Error) => active && setProblem(error.message));
    return () => {
      active = false;
    };
  }, [blockId, attempt]);

  useEffect(() => {
    const task = taskRef.current;
    if (!task) return;
    const listeners: Record<string, () => void> = {
      click: () => handlers.current.onStart(),
      reward: () => handlers.current.onReward(),
      onBannerNotFound: () => setProblem("No task ad right now."),
      onError: () => setProblem("The task ad could not load."),
      onTooLongSession: () =>
        setProblem("Please restart the app to get new ads."),
    };
    const entries = Object.entries(listeners);
    entries.forEach(([name, fn]) => task.addEventListener(name, fn));
    return () =>
      entries.forEach(([name, fn]) => task.removeEventListener(name, fn));
  }, [showTask, attempt]);

  const retry = () => {
    setProblem(null);
    setAttempt((value) => value + 1);
  };

  return (
    <section className="ad-task-card">
      <div className="ad-task-heading">
        <span className="task-play">
          <IconPlayerPlay size={24} />
        </span>
        <div>
          <h3>Mesob Ad1 Task</h3>
          <p>No limit · 2-minute break after each reward</p>
        </div>
        <span className="task-reward">
          <IconCoin size={17} /> +{reward}
        </span>
      </div>
      <div className="ad-task-steps">
        1. Watch ads&nbsp; → &nbsp;2. Continue&nbsp; → &nbsp;3. +{reward} MESOBE
      </div>

      {showTask ? (
        createElement(
          "adsgram-task",
          {
            key: attempt,
            ref: taskRef,
            class: "adsgram-task",
            "data-block-id": blockId.startsWith("task-")
              ? blockId
              : `task-${blockId}`,
            "data-debug": String(debug),
          },
          <span slot="reward">+{reward} MESOBE</span>,
          <div slot="button" className="watch-button adsgram-task-button">
            Watch ads
          </div>,
          <div slot="claim" className="watch-button adsgram-task-button">
            Claim
          </div>,
          <div slot="done" className="watch-button adsgram-task-button">
            Done
          </div>,
        )
      ) : (
        <div className="ad-preview">
          <div className="ad-placeholder" />
          <div className="ad-preview-copy">
            <span>+{reward} MESOBE · Watch ads, then Continue</span>
          </div>
          <button className="watch-button" disabled>
            {cooldownLabel ?? "Watch ads"}
          </button>
        </div>
      )}

      {problem ? (
        <div className="ad-fallback" role="status">
          <p>{problem} Earn with another ad instead.</p>
          <div>
            <button onClick={() => props.onFallback("reward")}>
              Mesob Ad1 Rewards
            </button>
            <button onClick={() => props.onFallback("int")}>
              Mesob Ad1 Int
            </button>
            <button onClick={retry}>Retry</button>
          </div>
        </div>
      ) : (
        notice && (
          <p className="ad-unavailable" role="status">
            {notice}
          </p>
        )
      )}
    </section>
  );
}
