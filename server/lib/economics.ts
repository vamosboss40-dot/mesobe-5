import { ETB_PER_AD } from "../../shared/economics.js";

export const AD_REVENUE_ETB = { gross: 2, platform: 1.25 } as const;

export const AD_USER_SHARE_ETB = AD_REVENUE_ETB.gross - AD_REVENUE_ETB.platform;

if (AD_USER_SHARE_ETB !== ETB_PER_AD) {
  throw new Error("Ad revenue split does not match the MESOBE payout rate.");
}
