import { ONCLICKA_SPOT_ID } from "../../shared/onclicka";

export type OnclickaShow = () => Promise<unknown>;

let sdkPromise: Promise<OnclickaShow> | null = null;

declare global {
  interface Window {
    initCdTma?: (options: { id: number }) => Promise<OnclickaShow>;
  }
}

export function initOnclicka() {
  if (window.initCdTma) return window.initCdTma({ id: ONCLICKA_SPOT_ID });
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-mesob-onclicka="true"]',
    );
    const script = existing ?? document.createElement("script");
    const cleanup = () => {
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    };
    const onLoad = () => {
      cleanup();
      if (window.initCdTma) resolve();
      else reject(new Error("OnClickA SDK did not expose its initializer."));
    };
    const onError = () => {
      cleanup();
      script.remove();
      reject(new Error("Mesob Ad4 SDK could not load."));
    };
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);
    if (!existing) {
      script.src = "https://js.onclckvd.com/in-stream-ad-admanager/tma.js";
      script.async = true;
      script.dataset.mesobOnclicka = "true";
      document.head.append(script);
    }
  })
    .then(() => window.initCdTma!({ id: ONCLICKA_SPOT_ID }))
    .catch((error: unknown) => {
      sdkPromise = null;
      throw error;
    });
  return sdkPromise;
}
