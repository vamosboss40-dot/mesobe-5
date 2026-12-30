const ADSGRAM_SDK = "https://sad.adsgram.ai/js/sad.min.js";

declare global {
  interface Window {
    Adsgram?: {
      init(options: { blockId: string; debug?: boolean }): {
        show(): Promise<unknown>;
      };
    };
  }
}

const loading = new Map<string, Promise<void>>();

function loadScript(src: string) {
  let promise = loading.get(src);
  if (!promise) {
    promise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        loading.delete(src);
        reject(new Error("Could not load ads. Check your connection."));
      };
      document.head.appendChild(script);
    });
    loading.set(src, promise);
  }
  return promise;
}

export const loadAdsgram = () => loadScript(ADSGRAM_SDK);

const controllers = new Map<
  string,
  ReturnType<NonNullable<Window["Adsgram"]>["init"]>
>();

export async function showAd(blockId: string, debug: boolean) {
  await loadAdsgram();
  if (!window.Adsgram) throw new Error("Could not load ads.");
  let controller = controllers.get(blockId);
  if (!controller) {
    controller = window.Adsgram.init({ blockId, ...(debug && { debug }) });
    controllers.set(blockId, controller);
  }
  await controller.show();
}

let actionGateShowing = false;

export async function showActionGate(blockId: string, debug: boolean) {
  if (actionGateShowing) throw new Error("An ad is already open.");
  actionGateShowing = true;
  try {
    await showAd(blockId, debug);
  } finally {
    actionGateShowing = false;
  }
}
