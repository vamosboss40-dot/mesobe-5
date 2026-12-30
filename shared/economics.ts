export const MESOBE_PER_AD = 40;
export const ETB_PER_AD = 0.75;
export const ETB_PER_MESOBE = ETB_PER_AD / MESOBE_PER_AD;
export const ETB_PER_USDT = 200;

export const CHANNEL_JOIN_REWARD_MESOBE = Math.round(0.5 / ETB_PER_MESOBE);

export const REFERRAL_REWARD_MESOBE = Math.round(5 / ETB_PER_MESOBE);
export const REFERRAL_QUALIFY_ADS = 15;
export const REFERRAL_COMMISSION_PERCENT = 20;

export function mesobeForEtb(etb: number) {
  return Math.floor((etb * MESOBE_PER_AD) / ETB_PER_AD);
}
