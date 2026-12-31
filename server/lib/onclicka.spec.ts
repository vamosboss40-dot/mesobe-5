import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../db.js", async () => {
  const schema = await import("../../drizzle/schema.js");
  return { schema, getDb: () => hoisted.db };
});

const { creditOnclickaReward, startOnclickaSession } =
  await import("./onclicka.js");
const { ONCLICKA_SPOT_ID } = await import("../../shared/onclicka.js");
const { setAdProviderEnabled } = await import("./ad-provider-settings.js");
const { schema } = await import("../db.js");
const { MESOBE_PER_AD } = await import("../../shared/economics.js");

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

describe("OnClickA rewarded views", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
    process.env.ONCLICKA_POSTBACK_SECRET = "onclicka-test-secret";
    await setAdProviderEnabled("onclicka", true, "admin");
  });

  it("credits one pending session once and ignores callback retries", async () => {
    const userId = "618273";
    const response = await startOnclickaSession(userId);
    const payload = await (response as Response).json();
    expect(payload.sessionId).toBeDefined();

    expect(await creditOnclickaReward(userId, ONCLICKA_SPOT_ID)).toEqual({
      credited: true,
      amount: MESOBE_PER_AD,
    });
    expect(await creditOnclickaReward(userId, ONCLICKA_SPOT_ID)).toEqual({
      credited: false,
      reason: "cooldown",
    });
    const [wallet] = await db()
      .select()
      .from(schema.mesobeWallets)
      .where(eq(schema.mesobeWallets.telegramId, userId));
    const ledger = await db()
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.telegramId, userId));
    expect(wallet?.balance).toBe(MESOBE_PER_AD);
    expect(ledger).toHaveLength(1);
  });

  it("does not credit an unknown spot or a user without a pending view", async () => {
    expect(await creditOnclickaReward("718293", 999)).toEqual({
      credited: false,
      reason: "invalid_spot",
    });
    expect(await creditOnclickaReward("718293", ONCLICKA_SPOT_ID)).toEqual({
      credited: false,
      reason: "no_pending_session",
    });
  });
});
