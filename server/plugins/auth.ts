import { createAuthPlugin } from "@agent-native/core/server";

// Email/password auth with optional Google OAuth (enabled automatically when
// GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set). No marketing copy — a
// blank app defines its own brand on the login page when it needs one by setting loginHtml in this config.
export default createAuthPlugin({
  rootAuth: false, // auth is not serverd on / by default
  // Mini App users have no email login; these routes verify Telegram or the webhook secret themselves.
  publicPaths: [
    "/api/adsgram",
    "/api/gigahub",
    "/api/monetag",
    "/api/onclicka",
    "/api/access",
    "/api/telegram/webhook",
    "/api/tads",
    "/api/wallet",
    "/api/referrals",
    "/api/leaderboards",
    "/api/billboard",
    "/api/billboard-image",
    "/api/games",
    "/api/social",
    "/api/admin",
  ],
  workspaceAppPublicPaths: [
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
  ],
});
