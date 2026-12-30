export const TELEGRAM_SDK = "https://telegram.org/js/telegram-web-app.js";

// Matches the app's dark background, so Telegram's own chrome blends in.
const CHROME_COLOR = "#030e06";

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        ready(): void;
        expand(): void;
        openTelegramLink(url: string): void;
        isVersionAtLeast(version: string): boolean;
        setHeaderColor(color: string): void;
        setBackgroundColor(color: string): void;
        disableVerticalSwipes(): void;
      };
    };
  }
}

export function initTelegramMiniApp() {
  const webApp = window.Telegram?.WebApp;
  // The SDK also loads in ordinary browsers, where initData is empty.
  if (!webApp?.initData) return;
  webApp.ready();
  webApp.expand();
  if (webApp.isVersionAtLeast("6.1")) {
    webApp.setHeaderColor(CHROME_COLOR);
    webApp.setBackgroundColor(CHROME_COLOR);
  }
  // Without this, scrolling down a page can close the Mini App.
  if (webApp.isVersionAtLeast("7.7")) webApp.disableVerticalSwipes();
}

export const getTelegramInitData = () =>
  window.Telegram?.WebApp?.initData ?? "";
