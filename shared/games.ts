export const SPIN_REWARD_MESOBE = 100;
export const SPIN_DAILY_MAX = 3;
export const SPIN_ADS_PER_SPIN = 2;
export const SPIN_UNLOCK_DAILY_CAP = SPIN_DAILY_MAX * SPIN_ADS_PER_SPIN;

export const BOX_REFERRALS_REQUIRED = 10;
export const BOX_MIN_MESOBE = 1;
export const BOX_MAX_MESOBE = 150;

export function utcDayKey(now: number) {
  return new Date(now).toISOString().slice(0, 10);
}

export function utcDayStart(now: number) {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export interface GamesStatus {
  spin: {
    spinsAvailable: number;
    spinsUsed: number;
    dailyMax: number;
    reward: number;
  };
  box: {
    available: number;
    opened: number;
    referralsQualified: number;
    referralsRequired: number;
    minMesobe: number;
    maxMesobe: number;
  };
}
