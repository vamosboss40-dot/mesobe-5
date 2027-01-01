export type AdType = "reward" | "int" | "task" | "spin";

export interface AdOfferStatus {
  blockId: string;
  reward: number;
  used: number;
  cap: number | null;
  resetsAt: number | null;
}

export interface MesobeStatus {
  telegramId: string;
  balance: number;
  totalWatched: number;
  debug: boolean;
  adProviders: {
    adsgram: boolean;
    monetag: boolean;
    onclicka: boolean;
    tads: boolean;
    gigahub: boolean;
  };
  actionGateBlockId: string;
  serverNow: number;
  nextTaskAvailableAt: number;
  offers: Record<AdType, AdOfferStatus>;
  rate: { etbPerMesobe: number };
  sessionStatus: string | null;
}
