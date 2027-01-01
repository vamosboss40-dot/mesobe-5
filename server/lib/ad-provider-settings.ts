import { eq } from "drizzle-orm";

import { getDb, schema } from "../db.js";

export type AdProvider =
  | "adsgram"
  | "monetag"
  | "onclicka"
  | "tads"
  | "gigahub";
export type AdProviderSettings = Record<AdProvider, boolean>;

const { adProviderSettings } = schema;

export async function getAdProviderSettings(): Promise<AdProviderSettings> {
  const rows = await getDb().select().from(adProviderSettings);
  const settings: AdProviderSettings = {
    adsgram: true,
    monetag: false,
    onclicka: false,
    tads: true,
    gigahub: false,
  };
  for (const row of rows) {
    if (
      row.provider === "adsgram" ||
      row.provider === "monetag" ||
      row.provider === "onclicka" ||
      row.provider === "tads" ||
      row.provider === "gigahub"
    ) {
      settings[row.provider] = row.enabled;
    }
  }
  settings.onclicka = false;
  return settings;
}

export async function setAdProviderEnabled(
  provider: AdProvider,
  enabled: boolean,
  adminId: string,
) {
  await getDb()
    .insert(adProviderSettings)
    .values({ provider, enabled, updatedAt: Date.now(), updatedBy: adminId })
    .onConflictDoUpdate({
      target: adProviderSettings.provider,
      set: { enabled, updatedAt: Date.now(), updatedBy: adminId },
    });
  return getAdProviderSettings();
}

export async function isAdProviderEnabled(provider: AdProvider) {
  if (provider === "onclicka") return false;

  const [row] = await getDb()
    .select({ enabled: adProviderSettings.enabled })
    .from(adProviderSettings)
    .where(eq(adProviderSettings.provider, provider));
  return row?.enabled ?? (provider === "adsgram" || provider === "tads");
}
