import { configureTracking } from "@agent-native/core/client/analytics";
import { appPath } from "@agent-native/core/client/api-path";
import { createAgentNativeQueryClient } from "@agent-native/core/client/create-query-client";
import { getLocaleInitScript, useT } from "@agent-native/core/client/i18n";
import { getThemeInitScript } from "@agent-native/core/client/theme";
import { useDbSync } from "@agent-native/core/client/use-db-sync";
import { AppProviders } from "@agent-native/toolkit/app/providers";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
} from "react-router";
import type { LinksFunction } from "react-router";

import { JoinGate } from "@/components/access/JoinGate";
import { Layout as AppLayout } from "@/components/layout/Layout";
import { AppToolkitProvider } from "@/components/ui/toolkit-provider";
import { useNavigationState } from "@/hooks/use-navigation-state";
import { i18nCatalog } from "@/i18n";
import { APP_NAME, APP_TITLE } from "@/lib/app-config";
import { useMesobeStatus } from "@/lib/mesobe";
import { loadMonetagSdk } from "@/lib/monetag";
import { TAB_ID } from "@/lib/tab-id";
import { initTelegramMiniApp, TELEGRAM_SDK } from "@/lib/telegram";

import stylesheet from "./global.css?url";
import tokensStylesheet from "./tokens/tokens.css?url";

configureTracking({
  getDefaultProps: (_name, properties) => ({
    ...properties,
    app: APP_NAME,
  }),
});

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: stylesheet },
  { rel: "stylesheet", href: tokensStylesheet },
];

const THEME_INIT_SCRIPT = getThemeInitScript();

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"
        />
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
        {/* guard:allow-raw-color - theme-color metadata requires a concrete browser-chrome color. */}
        <meta name="theme-color" content="#18181B" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <meta name="apple-mobile-web-app-title" content={APP_TITLE} />
        <link rel="icon" type="image/svg+xml" href={appPath("/favicon.svg")} />
        <link rel="apple-touch-icon" href={appPath("/icon-180.svg")} />
        {/* Must run before routing drops the launch data from the URL. */}
        <script src={TELEGRAM_SDK} />
        <script
          src="https://w.tads.me/widget.js"
          data-app="app_fWZWr9bTETF1K0AS"
        />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

function DbSyncSetup() {
  const qc = useQueryClient();
  useNavigationState();
  useDbSync({
    queryClient: qc,
    ignoreSource: TAB_ID,
  });
  return null;
}

// Keep in sync with workspaceAppPublicPaths in server/plugins/auth.ts.
const PUBLIC_PATHS = [
  "/",
  "/tasks",
  "/earn",
  "/refer",
  "/leaderboard",
  "/profile",
  "/admin",
  "/admin/users",
  "/admin/deposits",
  "/admin/withdrawals",
  "/admin/redeem-codes",
  "/admin/social-tasks",
  "/admin/social-rewards",
  "/admin/billboards",
  "/admin/ad-providers",
  "/admin/broadcasts",
];

function MonetagInAppSetup() {
  const { data: status } = useMesobeStatus();
  const enabled = status?.adProviders.monetag === true;

  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    void loadMonetagSdk()
      .then((showAd) => {
        if (!mounted) return;
        const result = showAd({
          type: "inApp",
          inAppSettings: {
            frequency: 2,
            capping: 0.1,
            interval: 15,
            timeout: 5,
            everyPage: false,
          },
        });
        if (result && typeof result.then === "function") {
          void result.catch((error: unknown) => {
            if (import.meta.env.DEV)
              console.warn("Monetag in-app ad failed", error);
          });
        }
      })
      .catch((error: unknown) => {
        if (import.meta.env.DEV)
          console.warn("Monetag SDK failed to load", error);
      });
    return () => {
      mounted = false;
    };
  }, [enabled]);

  return null;
}

export default function Root() {
  const location = useLocation();
  const isPublicPath = PUBLIC_PATHS.includes(location.pathname);
  const [queryClient] = useState(() => createAgentNativeQueryClient());
  useEffect(initTelegramMiniApp, []);
  return (
    <AppToolkitProvider>
      <AppProviders
        queryClient={queryClient}
        i18n={{ catalog: i18nCatalog }}
        isPublicPath={isPublicPath}
      >
        {!isPublicPath && <DbSyncSetup />}
        {!location.pathname.startsWith("/admin") && <MonetagInAppSetup />}
        <JoinGate>
          <AppLayout>
            <Outlet />
          </AppLayout>
        </JoinGate>
      </AppProviders>
    </AppToolkitProvider>
  );
}

export { ErrorBoundary } from "@agent-native/toolkit/app/shared";
