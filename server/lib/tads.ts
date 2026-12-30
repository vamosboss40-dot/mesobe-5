import { sql } from "drizzle-orm";

import { MESOBE_PER_AD } from "../../shared/economics.js";
import { getDb, schema } from "../db.js";
import { isAdProviderEnabled } from "./ad-provider-settings.js";
import { creditReferrerCommission } from "./referrals.js";

const { mesobeWallets, rewardEvents } = schema;

export async function creditTadsReward(
  telegramId: string,
  eventKey: string,
  placement = "14890",
) {
  if (!(await isAdProviderEnabled("tads"))) {
    return { credited: false, reason: "provider_disabled" };
  }

  return getDb().transaction(async (tx) => {
    const [event] = await tx
      .insert(rewardEvents)
      .values({
        id: crypto.randomUUID(),
        eventKey,
        telegramId,
        adType: placement === "14897" ? "tads-static-14897" : "tads",
        source: "tads",
        amount: MESOBE_PER_AD,
        createdAt: Date.now(),
      })
      .onConflictDoNothing({ target: rewardEvents.eventKey })
      .returning({ eventKey: rewardEvents.eventKey });
    if (!event) return { credited: false, reason: "duplicate" };

    await tx
      .insert(mesobeWallets)
      .values({ telegramId, balance: MESOBE_PER_AD })
      .onConflictDoUpdate({
        target: mesobeWallets.telegramId,
        set: { balance: sql`${mesobeWallets.balance} + ${MESOBE_PER_AD}` },
      });
    await creditReferrerCommission(tx, telegramId, MESOBE_PER_AD, eventKey);
    return { credited: true, amount: MESOBE_PER_AD };
  });
}
