export type GigaHubRewardClaim = {
  rewardId: string | number;
  userId: string;
  projectId: string | number;
  amount: number;
  hash: string;
};

export type GigaHubOfferWall = {
  open(): void;
  close(): void;
  hasOffers(): boolean;
  pending(): Promise<GigaHubRewardClaim[]>;
  confirmReward(rewardId: string | number, hash: string): Promise<boolean>;
  on(event: string, handler: (data: GigaHubRewardClaim) => void): void;
  off(event: string, handler: (data: GigaHubRewardClaim) => void): void;
};

type GigaHubLoader = (options: {
  projectId: string;
}) => Promise<GigaHubOfferWall>;

const PROJECT_ID = "10111";
let sdkPromise: Promise<GigaHubOfferWall> | null = null;

declare global {
  interface Window {
    loadOfferWallSDK?: GigaHubLoader;
  }
}

function loadScript() {
  if (window.loadOfferWallSDK) return Promise.resolve();

  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-mesob-gigahub="true"]',
    );
    const script = existing ?? document.createElement("script");
    const cleanup = () => {
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    };
    const onLoad = () => {
      cleanup();
      if (window.loadOfferWallSDK) resolve();
      else reject(new Error("GigaHub SDK did not expose its loader."));
    };
    const onError = () => {
      cleanup();
      script.remove();
      reject(new Error("GigaHub SDK could not load."));
    };
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);
    if (!existing) {
      script.src = `https://wall.giga.pub/api/v1/loader.js?projectId=${PROJECT_ID}`;
      script.async = true;
      script.dataset.mesobGigahub = "true";
      document.head.append(script);
    }
  });
}

export function loadGigaHubOfferWall() {
  if (sdkPromise) return sdkPromise;
  sdkPromise = loadScript()
    .then(() => window.loadOfferWallSDK!({ projectId: PROJECT_ID }))
    .catch((error: unknown) => {
      sdkPromise = null;
      throw error;
    });
  return sdkPromise;
}
