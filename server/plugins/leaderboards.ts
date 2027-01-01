import { defineNitroPlugin } from "@agent-native/core/server";

import { settleExpiredLeaderboards } from "../lib/leaderboards.js";

export default defineNitroPlugin(() => {
  const settle = () => {
    void settleExpiredLeaderboards().catch((error: unknown) => {
      console.error("[leaderboards] settlement failed", error);
    });
  };
  settle();
  setInterval(settle, 60_000);
});
