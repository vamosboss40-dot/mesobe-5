import { MONETAG_ZONE_ID } from "../../shared/monetag";

export type MonetagRewardEvent = {
  reward_event_type?: "valued" | "non_valued";
};
export type MonetagShow = {
  (options: { type: "pop"; ymid: string }): Promise<MonetagRewardEvent | void>;
  (options: { ymid: string }): Promise<MonetagRewardEvent | void>;
  (options: {
    type: "inApp";
    inAppSettings: {
      frequency: number;
      capping: number;
      interval: number;
      timeout: number;
      everyPage: boolean;
    };
  }): Promise<unknown> | void;
};

let sdkPromise: Promise<MonetagShow> | null = null;

declare global {
  interface Window {
    [key: `show_${string}`]: MonetagShow | undefined;
  }
}

export function loadMonetagSdk() {
  const sdkName = `show_${MONETAG_ZONE_ID}` as const;
  if (window[sdkName]) return Promise.resolve(window[sdkName]!);
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise<MonetagShow>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-sdk="${sdkName}"]`,
    );
    const script = existing ?? document.createElement("script");
    const cleanup = () => {
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    };
    const onLoad = () => {
      const showAd = window[sdkName];
      cleanup();
      if (showAd) resolve(showAd);
      else reject(new Error("Monetag SDK did not expose its show function."));
    };
    const onError = () => {
      cleanup();
      script.remove();
      reject(new Error("Monetag SDK could not load."));
    };
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);
    if (!existing) {
      script.src = "https://libtl.com/sdk.js";
      script.async = true;
      script.dataset.zone = MONETAG_ZONE_ID;
      script.dataset.sdk = sdkName;
      document.head.append(script);
    }
  }).catch((error: unknown) => {
    sdkPromise = null;
    throw error;
  });
  return sdkPromise;
}
