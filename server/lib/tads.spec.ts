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

const { creditTadsReward } = await import("./tads.js");
const { schema } = await import("../db.js");
const { MESOBE_PER_AD } = await import("../../shared/economics.js");

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

describe("TADS rewards", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
  });

  it("credits each TADS webhook event once under its own provider", async () => {
    const first = await creditTadsReward("445566", "tads:14890:signature-one");
    const retry = await creditTadsReward("445566", "tads:14890:signature-one");
    const [wallet] = await db()
      .select()
      .from(schema.mesobeWallets)
      .where(eq(schema.mesobeWallets.telegramId, "445566"));
    const ledger = await db()
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.telegramId, "445566"));

    expect(first).toEqual({ credited: true, amount: MESOBE_PER_AD });
    expect(retry).toEqual({ credited: false, reason: "duplicate" });
    expect(wallet?.balance).toBe(MESOBE_PER_AD);
    expect(ledger).toMatchObject([
      { eventKey: "tads:14890:signature-one", adType: "tads", source: "tads" },
    ]);
  });

  it("keeps STATIC placement rewards distinct from fullscreen rewards", async () => {
    const result = await creditTadsReward(
      "778899",
      "tads:14897:signature-static",
      "14897",
    );
    const [event] = await db()
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.telegramId, "778899"));

    expect(result).toEqual({ credited: true, amount: MESOBE_PER_AD });
    expect(event).toMatchObject({
      eventKey: "tads:14897:signature-static",
      adType: "tads-static-14897",
      source: "tads",
    });
  });
});
