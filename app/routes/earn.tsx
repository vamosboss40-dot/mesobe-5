import { appPath } from "@agent-native/core/client/api-path";
import {
  IconCheck,
  IconCircleCheck,
  IconCoin,
  IconHome,
  IconListCheck,
  IconMoon,
  IconPlayerPlay,
  IconUser,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

import { AdminNavLink } from "@/components/AdminNavLink";
import { AdsgramGateLink } from "@/components/AdsgramGateLink";
import { AdsgramTaskCard } from "@/components/earn/AdsgramTaskCard";
import { showAd } from "@/lib/adsgram";
import { loadGigaHubOfferWall } from "@/lib/gigahub";
import type { GigaHubOfferWall, GigaHubRewardClaim } from "@/lib/gigahub";
import { mesobeApi, useMesobeStatus } from "@/lib/mesobe";
import { loadMonetagSdk } from "@/lib/monetag";
import type { MonetagShow } from "@/lib/monetag";
import { initOnclicka } from "@/lib/onclicka";
import type { OnclickaShow } from "@/lib/onclicka";
import { getTelegramInitData } from "@/lib/telegram";

import type { AdType, MesobeStatus } from "../../shared/adsgram";
import { MESOBE_PER_AD } from "../../shared/economics";
import { MONETAG_ZONE_ID } from "../../shared/monetag";
import { ONCLICKA_AD_CODE_ID, ONCLICKA_SPOT_ID } from "../../shared/onclicka";

type TadsFullscreenController = {
  showAd(): Promise<unknown>;
};

type TadsStaticController = {
  loadAd(): Promise<unknown>;
  showAd(): Promise<unknown>;
  destroy?(): void;
};

type TadsSdk = {
  ads: {
    init(options: {
      placement: number;
      type: "FULLSCREEN_REWARDED";
      onAdsNotFound: () => void;
      onShowReward: (adId: unknown) => void;
    }): Promise<TadsFullscreenController>;
    init(options: {
      placement: number;
      type: "STATIC";
      onAdsNotFound: () => void;
      onClickReward: (adId: unknown) => void;
    }): Promise<TadsStaticController>;
  };
};

declare global {
  interface Window {
    tads?: TadsSdk;
  }
}

function tadsLog(event: string, details?: unknown) {
  if (import.meta.env.DEV) console.info(`[TADS] ${event}`, details ?? "");
}

async function waitForTadsSdk() {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (window.tads?.ads?.init) return window.tads;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(
    "Mesob Ad3 rewarded API did not become available from the root script.",
  );
}

function waitForPaint() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

export function meta() {
  return [
    { title: "Watch & Earn · Mesobe Earn V2" },
    { name: "description", content: "Watch ads and collect MESOBE" },
  ];
}

const adOffers = [
  { adType: "reward", name: "Mesob Ad1 Rewards" },
  { adType: "int", name: "Mesob Ad1 Int" },
] as const;

const missions = [
  { name: "Watch 50 ads", target: 50, reward: "+2000 MESOBE" },
  { name: "Watch 100 ads", target: 100, reward: "+3500 MESOBE" },
  { name: "Invite 200 ads", target: 200, reward: "+10000 MESOBE" },
];

function formatRemaining(ms: number) {
  const total = Math.ceil(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}h ${minutes}m` : `${minutes}:${seconds}`;
}

export default function EarnRoute() {
  const [message, setMessage] = useState("");
  const [softLight, setSoftLight] = useState(false);
  const [playing, setPlaying] = useState<AdType | null>(null);
  const [adTab, setAdTab] = useState<
    "adsgram" | "monetag" | "onclicka" | "tads" | "gigahub"
  >("adsgram");
  const [gigaHubSdk, setGigaHubSdk] = useState<GigaHubOfferWall | null>(null);
  const [gigaHubMessage, setGigaHubMessage] = useState("");
  const [monetagReady, setMonetagReady] = useState(false);
  const [monetagShow, setMonetagShow] = useState<MonetagShow | null>(null);
  const [monetagSessionId, setMonetagSessionId] = useState<string | null>(null);
  const [monetagShowing, setMonetagShowing] = useState(false);
  const [monetagMessage, setMonetagMessage] = useState("");
  const [onclickaShow, setOnclickaShow] = useState<OnclickaShow | null>(null);
  const [onclickaSessionId, setOnclickaSessionId] = useState<string | null>(
    null,
  );
  const [onclickaShowing, setOnclickaShowing] = useState(false);
  const [onclickaMessage, setOnclickaMessage] = useState("");
  const [tadsMessage, setTadsMessage] = useState("");
  const [tadsLoading, setTadsLoading] = useState(false);
  const [tadsShowing, setTadsShowing] = useState(false);
  const [tadsController, setTadsController] =
    useState<TadsFullscreenController | null>(null);
  const [tadsAttempt, setTadsAttempt] = useState(0);
  const [staticTadsState, setStaticTadsState] = useState<
    "loading" | "ready" | "empty" | "error"
  >("loading");
  const [staticTadsMessage, setStaticTadsMessage] = useState("");
  const [staticTadsAttempt, setStaticTadsAttempt] = useState(0);
  const tadsRewardShown = useRef(false);
  const [now, setNow] = useState(0);
  // A ref locks synchronously, so a double tap cannot pass before re-render.
  const isAdPlaying = useRef(false);
  const taskSession = useRef<Promise<string | null>>(Promise.resolve(null));
  const statusQuery = useMesobeStatus();
  const { data: status, error, refetch } = statusQuery;
  const adsgramEnabled = status?.adProviders.adsgram === true;
  const monetagEnabled = status?.adProviders.monetag === true;
  const onclickaEnabled = status?.adProviders.onclicka === true;
  const tadsEnabled = status?.adProviders.tads === true;
  const gigaHubEnabled = status?.adProviders.gigahub === true;
  const statusLoaded = status !== undefined;

  // Server time, so changing the phone clock does not skip a cooldown.
  const serverNow = status
    ? status.serverNow + Math.max(0, now - status.receivedAt)
    : 0;
  const taskWait = status ? status.nextTaskAvailableAt - serverNow : 0;
  const resetTimes = status
    ? [
        status.nextTaskAvailableAt,
        status.offers.reward.resetsAt,
        status.offers.int.resetsAt,
      ]
    : [];
  const hasTimer = resetTimes.some((time) => time !== null && time > serverNow);

  useEffect(() => {
    const available = [
      adsgramEnabled ? "adsgram" : null,
      monetagEnabled ? "monetag" : null,
      onclickaEnabled ? "onclicka" : null,
      tadsEnabled ? "tads" : null,
      gigaHubEnabled ? "gigahub" : null,
    ].filter(Boolean);
    if (!available.includes(adTab)) {
      setAdTab(
        (available[0] as
          | "adsgram"
          | "monetag"
          | "onclicka"
          | "tads"
          | "gigahub") ?? "adsgram",
      );
    }
  }, [
    adTab,
    adsgramEnabled,
    gigaHubEnabled,
    monetagEnabled,
    onclickaEnabled,
    tadsEnabled,
  ]);

  useEffect(() => {
    if (!gigaHubEnabled) return;
    let mounted = true;
    let sdk: GigaHubOfferWall | null = null;
    const handleRewardClaim = async (claim: GigaHubRewardClaim) => {
      try {
        const response = await fetch(appPath("/api/gigahub/reward"), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-telegram-init-data": getTelegramInitData(),
          },
          body: JSON.stringify(claim),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.confirmationHash) {
          throw new Error(
            result.error ?? "GigaHub reward could not be verified.",
          );
        }
        const confirmed = await sdk!.confirmReward(
          claim.rewardId,
          result.confirmationHash,
        );
        if (!confirmed) {
          throw new Error("GigaHub reward confirmation is still pending.");
        }
        await refetch();
        if (mounted) setGigaHubMessage(`+${MESOBE_PER_AD} MESOBE added.`);
      } catch (failure) {
        if (mounted) {
          setGigaHubMessage(
            failure instanceof Error
              ? failure.message
              : "GigaHub reward could not be verified.",
          );
        }
      }
    };
    const onRewardClaim = (claim: GigaHubRewardClaim) => {
      void handleRewardClaim(claim);
    };
    setGigaHubSdk(null);
    setGigaHubMessage("Loading GigaHub offerwall…");
    void loadGigaHubOfferWall()
      .then((loadedSdk) => {
        if (!mounted) return;
        sdk = loadedSdk;
        sdk.on("rewardClaim", onRewardClaim);
        setGigaHubSdk(sdk);
        setGigaHubMessage("GigaHub offerwall is ready.");
        void sdk
          .pending()
          .then((claims) => Promise.all(claims.map(handleRewardClaim)))
          .catch(() => {
            if (mounted) {
              setGigaHubMessage(
                "GigaHub is ready; pending reward verification could not be loaded.",
              );
            }
          });
      })
      .catch((failure: unknown) => {
        if (mounted) {
          setGigaHubMessage(
            failure instanceof Error
              ? failure.message
              : "GigaHub offerwall could not load.",
          );
        }
      });
    return () => {
      mounted = false;
      if (sdk) {
        sdk.off("rewardClaim", onRewardClaim);
        sdk.close();
      }
    };
  }, [gigaHubEnabled, refetch]);

  useEffect(() => {
    if (!monetagEnabled) return;
    let mounted = true;
    void loadMonetagSdk()
      .then((showAd) => {
        if (mounted) {
          setMonetagShow(() => showAd);
          setMonetagReady(true);
        }
      })
      .catch((failure: unknown) => {
        if (mounted) {
          setMonetagMessage(
            failure instanceof Error
              ? failure.message
              : "Mesob Ad2 SDK could not load.",
          );
        }
      });
    return () => {
      mounted = false;
    };
  }, [monetagEnabled]);

  useEffect(() => {
    if (adTab !== "monetag" || !monetagEnabled || !statusLoaded) return;
    let mounted = true;
    setMonetagSessionId(null);
    setMonetagMessage("Preparing Mesob Ad2 reward…");
    void fetch(appPath("/api/monetag/session"), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-telegram-init-data": getTelegramInitData(),
      },
      body: "{}",
    })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(result.error ?? "Mesob Ad2 is unavailable.");
        if (mounted) {
          setMonetagSessionId(result.sessionId);
          setMonetagMessage("Mesob Ad2 reward is ready.");
        }
      })
      .catch((failure: unknown) => {
        if (mounted) {
          setMonetagMessage(
            failure instanceof Error
              ? failure.message
              : "Mesob Ad2 is unavailable.",
          );
        }
      });
    return () => {
      mounted = false;
    };
  }, [adTab, monetagEnabled, statusLoaded]);

  useEffect(() => {
    if (adTab !== "onclicka" || !onclickaEnabled) return;
    let mounted = true;
    setOnclickaMessage("Loading Mesob Ad4 rewarded video…");
    void initOnclicka()
      .then((show) => {
        if (mounted) {
          setOnclickaShow(() => show);
          setOnclickaMessage("Mesob Ad4 is ready.");
        }
      })
      .catch((failure: unknown) => {
        if (mounted) {
          setOnclickaMessage(
            failure instanceof Error
              ? failure.message
              : "Mesob Ad4 could not load.",
          );
        }
      });
    return () => {
      mounted = false;
    };
  }, [adTab, onclickaEnabled]);

  useEffect(() => {
    if (adTab !== "onclicka" || !onclickaEnabled || !statusLoaded) return;
    let mounted = true;
    setOnclickaSessionId(null);
    void fetch(appPath("/api/onclicka/session"), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-telegram-init-data": getTelegramInitData(),
      },
      body: "{}",
    })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(result.error ?? "Mesob Ad4 is unavailable.");
        if (mounted) setOnclickaSessionId(result.sessionId);
      })
      .catch((failure: unknown) => {
        if (mounted) {
          setOnclickaMessage(
            failure instanceof Error
              ? failure.message
              : "Mesob Ad4 is unavailable.",
          );
        }
      });
    return () => {
      mounted = false;
    };
  }, [adTab, onclickaEnabled, statusLoaded]);

  async function showOnclickaAd() {
    if (!onclickaShow || !onclickaSessionId || onclickaShowing) return;
    const sessionId = onclickaSessionId;
    setOnclickaShowing(true);
    setOnclickaMessage("Opening Mesob Ad4 rewarded video…");
    try {
      await onclickaShow();
      for (let attempt = 0; attempt < 8; attempt++) {
        const next = await mesobeApi<MesobeStatus>(
          `status?sessionId=${sessionId}`,
        );
        if (next.sessionStatus === "credited") {
          await refetch();
          setOnclickaSessionId(null);
          setOnclickaMessage(`+${MESOBE_PER_AD} MESOBE added.`);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      await refetch();
      setOnclickaMessage("Reward is waiting for server confirmation.");
    } catch (failure) {
      await fetch(appPath("/api/onclicka/session"), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-telegram-init-data": getTelegramInitData(),
        },
        body: JSON.stringify({ cancelSessionId: sessionId }),
      });
      setOnclickaMessage(
        failure instanceof Error
          ? `Mesob Ad4 ad could not be shown: ${failure.message}`
          : "Mesob Ad4 ad could not be shown.",
      );
    } finally {
      setOnclickaShowing(false);
    }
  }

  function openGigaHubOfferWall() {
    if (!gigaHubSdk) return;
    if (!gigaHubSdk.hasOffers()) {
      setGigaHubMessage("No GigaHub offers are available right now.");
      return;
    }
    try {
      gigaHubSdk.open();
      setGigaHubMessage(
        "GigaHub offerwall opened. MESOBE rewards are not connected yet.",
      );
    } catch {
      setGigaHubMessage(
        "GigaHub offerwall could not be opened. Please try again.",
      );
    }
  }

  async function showMonetagAd(format: "popup" | "interstitial") {
    if (!monetagShow || !monetagSessionId || monetagShowing) return;
    const sessionId = monetagSessionId;

    setMonetagShowing(true);
    setMonetagMessage(`Opening Mesob Ad2 ${format} ad…`);
    try {
      const event = await (format === "popup"
        ? monetagShow({ type: "pop", ymid: sessionId })
        : monetagShow({ ymid: sessionId }));
      if (event?.reward_event_type === "non_valued") {
        setMonetagMessage("This ad was not eligible for a reward.");
        return;
      }
      for (let attempt = 0; attempt < 8; attempt++) {
        const next = await mesobeApi<MesobeStatus>(
          `status?sessionId=${sessionId}`,
        );
        if (next.sessionStatus === "credited") {
          await refetch();
          setMonetagSessionId(null);
          setMonetagMessage(`+${MESOBE_PER_AD} MESOBE added.`);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      await refetch();
      setMonetagMessage("Reward is waiting for server confirmation.");
    } catch (failure) {
      setMonetagMessage(
        failure instanceof Error
          ? `Mesob Ad2 ad could not be verified: ${failure.message}`
          : "Mesob Ad2 ad could not be verified.",
      );
    } finally {
      setMonetagShowing(false);
    }
  }

  useEffect(() => {
    if (adTab !== "tads" || !tadsEnabled || !statusLoaded) return;
    let mounted = true;
    let noFill = false;
    setTadsController(null);
    setTadsLoading(true);
    setTadsMessage("Preparing fullscreen rewarded ad…");

    async function loadTadsAd() {
      try {
        await waitForPaint();
        const panel = document.getElementById("earn-panel-tads");
        if (!panel?.isConnected || panel.getClientRects().length === 0) {
          throw new Error("The active Mesob Ad3 tab is not visible.");
        }

        const sdk = await waitForTadsSdk();
        if (!mounted) return;
        tadsLog("TADS rewarded API ready; initializing placement 14890");
        const controller = await sdk.ads.init({
          placement: 14890,
          type: "FULLSCREEN_REWARDED",
          onAdsNotFound: () => {
            noFill = true;
            tadsLog("no-fill: TADS reported no available ad");
            if (mounted) {
              setTadsController(null);
              setTadsShowing(false);
              setTadsMessage(
                "No Mesob Ad3 rewarded ad is available right now. Please try again later.",
              );
              setTadsLoading(false);
            }
          },
          onShowReward: (adId) => {
            tadsRewardShown.current = true;
            tadsLog("reward impression callback", { adId });
            if (mounted) {
              setTadsMessage(
                `Ad viewed. +${MESOBE_PER_AD} MESOBE is pending Mesob Ad3 confirmation.`,
              );
            }
          },
        });
        if (!mounted || noFill) return;
        setTadsController(controller);
        setTadsMessage("Mesob Ad3 fullscreen rewarded ad is ready.");
        tadsLog("controller initialized for placement 14890");
      } catch (failure) {
        tadsLog("init error", failure);
        if (mounted) {
          setTadsController(null);
          setTadsMessage(
            failure instanceof Error
              ? `Mesob Ad3 could not load an ad: ${failure.message}`
              : "Mesob Ad3 could not load an ad. Please try again.",
          );
        }
      } finally {
        if (mounted && !noFill) setTadsLoading(false);
      }
    }

    void loadTadsAd();
    return () => {
      mounted = false;
      setTadsController(null);
    };
  }, [adTab, statusLoaded, tadsAttempt, tadsEnabled]);

  useEffect(() => {
    if (adTab !== "tads" || !tadsEnabled || !statusLoaded) return;
    let mounted = true;
    let noFill = false;
    let controller: TadsStaticController | undefined;
    setStaticTadsState("loading");
    setStaticTadsMessage("Loading sponsored text and graphic…");

    async function loadStaticTadsAd() {
      try {
        await waitForPaint();
        const container = document.getElementById("tads-container-14897");
        if (
          !container?.isConnected ||
          container.getClientRects().length === 0
        ) {
          throw new Error(
            "The active Mesob Ad3 sponsored placement is not visible.",
          );
        }

        const sdk = await waitForTadsSdk();
        if (!mounted) return;
        tadsLog("initializing STATIC placement 14897");
        controller = await sdk.ads.init({
          placement: 14897,
          type: "STATIC",
          onAdsNotFound: () => {
            noFill = true;
            tadsLog("no-fill: STATIC placement 14897 has no ad");
            if (mounted) {
              setStaticTadsState("empty");
              setStaticTadsMessage(
                "No sponsored content is available right now.",
              );
            }
          },
          onClickReward: (adId) => {
            tadsLog(
              "STATIC click reward is pending signed webhook confirmation",
              {
                adId,
                placement: 14897,
              },
            );
            if (mounted) {
              setStaticTadsMessage(
                `Click recorded. +${MESOBE_PER_AD} MESOBE is pending Mesob Ad3 confirmation.`,
              );
            }
          },
        });
        if (!mounted || noFill) {
          controller.destroy?.();
          return;
        }
        await controller.loadAd();
        if (!mounted || noFill) return;
        await controller.showAd();
        if (mounted && !noFill) {
          setStaticTadsState("ready");
          setStaticTadsMessage(
            "Sponsored content is ready. Rewards are confirmed by Mesob Ad3.",
          );
        }
      } catch (failure) {
        tadsLog("STATIC placement 14897 load error", failure);
        if (mounted && !noFill) {
          setStaticTadsState("error");
          setStaticTadsMessage(
            failure instanceof Error
              ? `Sponsored content could not load: ${failure.message}`
              : "Sponsored content could not load. Please try again.",
          );
        }
      }
    }

    void loadStaticTadsAd();
    return () => {
      mounted = false;
      controller?.destroy?.();
      document.getElementById("tads-container-14897")?.replaceChildren();
    };
  }, [adTab, statusLoaded, staticTadsAttempt, tadsEnabled]);

  async function showTadsAd() {
    if (!tadsController || tadsShowing) return;
    tadsRewardShown.current = false;
    flushSync(() => setTadsShowing(true));
    setTadsMessage("Opening fullscreen rewarded ad…");
    tadsLog("showAd requested by user");
    try {
      await tadsController.showAd();
      if (!tadsRewardShown.current) {
        setTadsMessage("Ad closed without a reward callback.");
        tadsLog("showAd resolved without reward callback");
      } else {
        setTadsMessage(
          `Ad viewed. +${MESOBE_PER_AD} MESOBE is pending Mesob Ad3 confirmation.`,
        );
        tadsLog("showAd resolved with reward callback");
      }
    } catch (failure) {
      setTadsMessage(
        failure instanceof Error
          ? `Mesob Ad3 ad could not be shown: ${failure.message}`
          : "Mesob Ad3 ad could not be shown. Please try again.",
      );
      tadsLog("showAd error", failure);
    } finally {
      setTadsShowing(false);
    }
  }

  useLayoutEffect(() => {
    if (!tadsShowing) return;
    const bodyOverflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    const main = document.querySelector<HTMLElement>(".agent-native-app-main");
    const mainOverflow = main?.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    if (main) main.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = rootOverflow;
      if (main) main.style.overflow = mainOverflow ?? "";
    };
  }, [tadsShowing]);

  useEffect(() => {
    if (!hasTimer) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      void refetch();
    };
  }, [hasTimer, refetch]);

  async function confirmReward(adType: AdType, sessionId: string) {
    setMessage("Verifying your reward…");
    if (adType === "int" || adType === "task") {
      await mesobeApi("claim", { adType });
    } else if (status?.debug) {
      await mesobeApi("confirm", { adType });
    }
    for (let attempt = 0; attempt < 8; attempt++) {
      const next = await mesobeApi<MesobeStatus>(
        `status?sessionId=${sessionId}`,
      );
      if (next.sessionStatus === "credited") {
        await refetch();
        setMessage(`+${next.offers[adType].reward} MESOBE added.`);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    await refetch();
    setMessage("Reward not confirmed yet. Check your balance shortly.");
  }

  async function watch(adType: "reward" | "int") {
    if (isAdPlaying.current) return;
    if (!status) {
      setMessage(error?.message ?? "Loading your rewards…");
      return;
    }
    const offer = status.offers[adType];
    if (!offer.blockId) {
      setMessage("This ad is not set up yet.");
      return;
    }

    isAdPlaying.current = true;
    setPlaying(adType);
    let sessionId: string | undefined;
    try {
      ({ sessionId } = await mesobeApi<{ sessionId: string }>("session", {
        adType,
      }));
      try {
        await showAd(offer.blockId, status.debug);
      } catch {
        await mesobeApi("session", { cancelSessionId: sessionId });
        setMessage("No ad was completed, so no reward. Try again shortly.");
        return;
      }
      await confirmReward(adType, sessionId);
    } catch (failure) {
      setMessage((failure as Error).message);
      await refetch();
    } finally {
      isAdPlaying.current = false;
      setPlaying(null);
    }
  }

  function startTask() {
    if (isAdPlaying.current) return;
    taskSession.current = mesobeApi<{ sessionId: string }>("session", {
      adType: "task",
    })
      .then(({ sessionId }) => sessionId)
      .catch((failure: Error) => {
        setMessage(failure.message);
        return null;
      });
  }

  async function rewardTask() {
    try {
      const sessionId = await taskSession.current;
      if (sessionId) await confirmReward("task", sessionId);
    } catch (failure) {
      setMessage((failure as Error).message);
    }
  }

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

        <div className="content earn-content">
          <section className="holiday-banner holiday-banner-art">
            <img
              src="https://cdn.builder.io/api/v1/image/assets%2F55c473771fe24e9f80b5e8c6ef532dd5%2F7c83d36822364dbaa3f6ded1d8a744d5?format=webp&width=800&height=1200"
              alt="Mesobe Earn: Watch Ads and Earn Rewards"
            />
          </section>

          <section className="earn-intro">
            <span className="tasks-eyebrow">
              <span>🪙</span> MESOBE EARN V2
            </span>
            <h2>Watch &amp; Earn</h2>
            <p>Watch ads, continue and collect MESOBE</p>
          </section>

          <section className="earn-steps" aria-label="How to earn">
            <div>
              <IconPlayerPlay />
              <span>1. Watch ads</span>
            </div>
            <div>
              <IconCircleCheck />
              <span>2. Continue</span>
            </div>
            <div>
              <span className="step-mesobe">🪙</span>
              <span>3. Get MESOBE</span>
            </div>
          </section>

          {(adsgramEnabled ||
            monetagEnabled ||
            onclickaEnabled ||
            tadsEnabled ||
            gigaHubEnabled) && (
            <div
              className="earn-ad-tabs"
              role="tablist"
              aria-label="Ad providers"
            >
              {adsgramEnabled && (
                <button
                  id="earn-tab-adsgram"
                  className={adTab === "adsgram" ? "active" : ""}
                  role="tab"
                  aria-selected={adTab === "adsgram"}
                  aria-controls="earn-panel-adsgram"
                  onClick={() => setAdTab("adsgram")}
                >
                  Mesob Ad1
                </button>
              )}
              {monetagEnabled && (
                <button
                  id="earn-tab-monetag"
                  className={adTab === "monetag" ? "active" : ""}
                  role="tab"
                  aria-selected={adTab === "monetag"}
                  aria-controls="earn-panel-monetag"
                  onClick={() => setAdTab("monetag")}
                >
                  Mesob Ad2
                </button>
              )}
              {tadsEnabled && (
                <button
                  id="earn-tab-tads"
                  className={adTab === "tads" ? "active" : ""}
                  role="tab"
                  aria-selected={adTab === "tads"}
                  aria-controls="earn-panel-tads"
                  onClick={() => setAdTab("tads")}
                >
                  Mesob Ad3
                </button>
              )}
              {gigaHubEnabled && (
                <button
                  id="earn-tab-gigahub"
                  className={adTab === "gigahub" ? "active" : ""}
                  role="tab"
                  aria-selected={adTab === "gigahub"}
                  aria-controls="earn-panel-gigahub"
                  onClick={() => setAdTab("gigahub")}
                >
                  Mesob Ad5
                </button>
              )}
              {onclickaEnabled && (
                <button
                  id="earn-tab-onclicka"
                  className={adTab === "onclicka" ? "active" : ""}
                  role="tab"
                  aria-selected={adTab === "onclicka"}
                  aria-controls="earn-panel-onclicka"
                  onClick={() => setAdTab("onclicka")}
                >
                  Mesob Ad4
                </button>
              )}
            </div>
          )}

          {statusQuery.isPending ? (
            <p className="ad-unavailable" role="status">
              Checking ad availability…
            </p>
          ) : statusQuery.isError ? (
            <p className="ad-unavailable" role="alert">
              Could not load ad settings: {statusQuery.error.message}
            </p>
          ) : adsgramEnabled && adTab === "adsgram" ? (
            <section
              id="earn-panel-adsgram"
              role="tabpanel"
              aria-labelledby="earn-tab-adsgram"
            >
              {error && (
                <p className="ad-unavailable" role="status">
                  {error.message}
                </p>
              )}
              <section className="ad-offers" aria-label="Mesob Ad1 offers">
                {adOffers.map(({ adType, name }) => {
                  const offer = status?.offers[adType];
                  const wait = offer?.resetsAt ? offer.resetsAt - serverNow : 0;
                  return (
                    <article className="ad-offer" key={adType}>
                      <span className="ad-status" aria-hidden="true" />
                      <div className="adsgram-logo" aria-hidden="true">
                        A
                      </div>
                      <div className="ad-offer-info">
                        <h3>{name}</h3>
                        <p>
                          {offer?.used ?? 0}/{offer?.cap ?? 25} watched · 12h
                        </p>
                        <span className="task-reward">
                          <IconCoin size={17} /> +{offer?.reward ?? "—"}
                        </span>
                      </div>
                      <span className="ad-tag">AD</span>
                      <button
                        className="watch-button"
                        disabled={!status || playing !== null || wait > 0}
                        aria-busy={playing === adType}
                        onClick={() => watch(adType)}
                      >
                        {playing === adType
                          ? "Loading…"
                          : wait > 0
                            ? formatRemaining(wait)
                            : "Watch ads"}
                      </button>
                    </article>
                  );
                })}
              </section>
              <AdsgramTaskCard
                blockId={status?.offers.task.blockId ?? ""}
                debug={status?.debug ?? false}
                reward={status?.offers.task.reward ?? 0}
                cooldownLabel={taskWait > 0 ? formatRemaining(taskWait) : null}
                disabled={!status || playing !== null}
                notice={
                  status && !status.offers.task.blockId
                    ? "Task ads are not set up yet."
                    : null
                }
                onStart={startTask}
                onReward={rewardTask}
                onFallback={watch}
              />

              <section className="missions">
                <h3 className="mission-heading">
                  <span />
                  Missions
                </h3>
                {missions.map(({ name, target, reward }) => (
                  <article className="mission-card" key={name}>
                    <span className="mission-icon" aria-hidden="true">
                      ?
                    </span>
                    <div className="mission-info">
                      <h4>{name}</h4>
                      <p>
                        {Math.min(status?.totalWatched ?? 0, target)}/{target}{" "}
                        ads · <span>{reward}</span>
                      </p>
                    </div>
                    <button className="claim-button" disabled>
                      Claim
                    </button>
                    <div className="mission-progress">
                      <span />
                    </div>
                  </article>
                ))}
              </section>
            </section>
          ) : monetagEnabled && adTab === "monetag" ? (
            <section
              id="earn-panel-monetag"
              role="tabpanel"
              aria-labelledby="earn-tab-monetag"
              className="tads-panel"
            >
              <p className="ad-unavailable" role="status">
                {monetagMessage ||
                  (monetagReady
                    ? "Preparing Mesob Ad2 reward…"
                    : "Loading Mesob Ad2 ads…")}
              </p>
              <section className="ad-offers" aria-label="Mesob Ad2 offers">
                {(
                  [
                    ["popup", "Mesob Ad2 Popup"],
                    ["interstitial", "Mesob Ad2 Interstitial"],
                  ] as const
                ).map(([format, name]) => (
                  <article className="ad-offer" key={format}>
                    <span className="ad-status" aria-hidden="true" />
                    <div className="monetag-logo" aria-hidden="true">
                      M
                    </div>
                    <div className="ad-offer-info">
                      <h3>{name}</h3>
                      <p>Reward confirmed by Mesob Ad2</p>
                      <span className="task-reward">
                        <IconCoin size={17} /> +{MESOBE_PER_AD}
                      </span>
                    </div>
                    <span className="ad-tag">AD</span>
                    <button
                      className="watch-button"
                      type="button"
                      disabled={
                        !monetagReady || !monetagSessionId || monetagShowing
                      }
                      onClick={() => void showMonetagAd(format)}
                    >
                      {monetagShowing
                        ? "Verifying…"
                        : monetagReady && monetagSessionId
                          ? "Watch ads"
                          : "Preparing…"}
                    </button>
                  </article>
                ))}
              </section>
            </section>
          ) : onclickaEnabled && adTab === "onclicka" ? (
            <section
              id="earn-panel-onclicka"
              role="tabpanel"
              aria-labelledby="earn-tab-onclicka"
              className="tads-panel"
            >
              {onclickaMessage && (
                <p className="ad-unavailable" role="status">
                  {onclickaMessage}
                </p>
              )}
              <section className="ad-offers" aria-label="Mesob Ad4 offers">
                <article className="ad-offer">
                  <span className="ad-status" aria-hidden="true" />
                  <div className="monetag-logo" aria-hidden="true">
                    4
                  </div>
                  <div className="ad-offer-info">
                    <h3>Mesob Ad4 Rewarded Video</h3>
                    <p>
                      Code {ONCLICKA_AD_CODE_ID} · Spot {ONCLICKA_SPOT_ID} ·
                      server confirmed
                    </p>
                    <span className="task-reward">
                      <IconCoin size={17} /> +{MESOBE_PER_AD}
                    </span>
                  </div>
                  <span className="ad-tag">AD</span>
                  <button
                    className="watch-button"
                    type="button"
                    disabled={
                      !onclickaShow || !onclickaSessionId || onclickaShowing
                    }
                    onClick={() => void showOnclickaAd()}
                  >
                    {onclickaShowing
                      ? "Verifying…"
                      : onclickaShow && onclickaSessionId
                        ? "Watch ads"
                        : "Preparing…"}
                  </button>
                </article>
              </section>
            </section>
          ) : tadsEnabled && adTab === "tads" ? (
            <section
              id="earn-panel-tads"
              role="tabpanel"
              aria-labelledby="earn-tab-tads"
              className="tads-panel"
            >
              {tadsMessage && (
                <p
                  className={
                    tadsLoading || tadsController
                      ? "ad-unavailable"
                      : "ad-unavailable tads-error"
                  }
                  role={tadsLoading || tadsController ? "status" : "alert"}
                >
                  {tadsMessage}
                </p>
              )}
              {tadsController && (
                <button
                  className="watch-button tads-retry"
                  type="button"
                  disabled={tadsShowing}
                  onClick={showTadsAd}
                >
                  {tadsShowing ? "Opening ad…" : "Watch fullscreen ad"}
                </button>
              )}
              {!tadsLoading && !tadsController && tadsMessage && (
                <button
                  className="watch-button tads-retry"
                  type="button"
                  onClick={() => setTadsAttempt((attempt) => attempt + 1)}
                >
                  Retry fullscreen ad
                </button>
              )}

              <article
                className="tads-static-card"
                aria-label="Sponsored content"
              >
                <div className="tads-static-heading">
                  <span>Sponsored</span>
                  <span className="tads-static-tag">MESOB AD3 · STATIC</span>
                </div>
                {staticTadsState !== "empty" && (
                  <div
                    id="tads-container-14897"
                    className="tads-static-container"
                    aria-busy={staticTadsState === "loading"}
                  />
                )}
                {staticTadsMessage && (
                  <p
                    className={`tads-static-message${staticTadsState === "error" ? " is-error" : ""}`}
                    role="status"
                  >
                    {staticTadsMessage}
                  </p>
                )}
                {(staticTadsState === "empty" ||
                  staticTadsState === "error") && (
                  <button
                    className="tads-static-retry"
                    type="button"
                    onClick={() =>
                      setStaticTadsAttempt((attempt) => attempt + 1)
                    }
                  >
                    Retry sponsored content
                  </button>
                )}
              </article>
            </section>
          ) : gigaHubEnabled && adTab === "gigahub" ? (
            <section
              id="earn-panel-gigahub"
              role="tabpanel"
              aria-labelledby="earn-tab-gigahub"
              className="tads-panel"
            >
              <p className="giga-hub-message" role="status">
                {gigaHubMessage || "Preparing GigaHub offerwall…"}
              </p>
              <p className="giga-hub-reward-note">
                Each server-verified GigaHub offer claim earns {MESOBE_PER_AD}{" "}
                MESOBE.
              </p>
              <button
                className="watch-button tads-retry"
                type="button"
                disabled={!gigaHubSdk}
                onClick={openGigaHubOfferWall}
              >
                {gigaHubSdk ? "Open GigaHub offerwall" : "Preparing…"}
              </button>
            </section>
          ) : (
            <p className="ad-unavailable" role="status">
              Ad providers are currently paused.
            </p>
          )}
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
          <AdsgramGateLink to="/earn" className="selected" current>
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
      {message && (
        <div className="toast" role="status">
          <IconCheck size={18} />
          <span>{message}</span>
          <button aria-label="Dismiss message" onClick={() => setMessage("")}>
            <IconX size={17} />
          </button>
        </div>
      )}
      {tadsShowing &&
        createPortal(
          <div className="tads-fullscreen-backdrop" aria-hidden="true" />,
          document.body,
        )}
    </main>
  );
}
