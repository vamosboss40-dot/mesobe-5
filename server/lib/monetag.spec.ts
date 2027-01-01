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

const { creditMonetagReward, startMonetagSession } =
  await import("./monetag.js");
const { setAdProviderEnabled } = await import("./ad-provider-settings.js");
const { schema } = await import("../db.js");
const { MONETAG_ZONE_ID } = await import("../../shared/monetag.js");
const { MESOBE_PER_AD } = await import("../../shared/economics.js");

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

describe("Monetag reward postbacks", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
    await setAdProviderEnabled("monetag", true, "admin");
  });

  it("allows another ad after 15 seconds", async () => {
    const telegramId = "817264";
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      const started = await startMonetagSession(telegramId);
      const { sessionId } = (await started.json()) as { sessionId: string };
      await creditMonetagReward({
        sessionId,
        zoneId: MONETAG_ZONE_ID,
        rewardEventType: "valued",
      });
      clock.mockReturnValue(now + 14_999);
      expect((await startMonetagSession(telegramId)).status).toBe(429);
      clock.mockReturnValue(now + 15_000);
      expect((await startMonetagSession(telegramId)).status).toBe(200);
    } finally {
      clock.mockRestore();
    }
  });

  it("credits a valued postback once per pending session", async () => {
    const sessionId = crypto.randomUUID();
    await db()
      .insert(schema.adViews)
      .values({
        id: sessionId,
        telegramId: "817263",
        adType: "monetag",
        status: "pending",
        reward: MESOBE_PER_AD,
        createdAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      });

    const input = {
      sessionId,
      zoneId: MONETAG_ZONE_ID,
      rewardEventType: "valued",
    };
    expect(await creditMonetagReward(input)).toEqual({
      credited: true,
      amount: MESOBE_PER_AD,
    });
    expect(await creditMonetagReward(input)).toEqual({
      credited: false,
      reason: "session_missing_or_used",
    });
    const [wallet] = await db()
      .select()
      .from(schema.mesobeWallets)
      .where(eq(schema.mesobeWallets.telegramId, "817263"));
    expect(wallet?.balance).toBe(MESOBE_PER_AD);
  });

  it("does not credit unvalued or wrong-zone events", async () => {
    const sessionId = crypto.randomUUID();
    await db()
      .insert(schema.adViews)
      .values({
        id: sessionId,
        telegramId: "918273",
        adType: "monetag",
        status: "pending",
        reward: MESOBE_PER_AD,
        createdAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      });

    expect(
      await creditMonetagReward({
        sessionId,
        zoneId: MONETAG_ZONE_ID,
        rewardEventType: "non_valued",
      }),
    ).toEqual({ credited: false, reason: "not_valued" });
    expect(
      await creditMonetagReward({
        sessionId,
        zoneId: "other-zone",
        rewardEventType: "valued",
      }),
    ).toEqual({ credited: false, reason: "not_valued" });
  });
});
