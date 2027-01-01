import { createHash } from "node:crypto";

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

const { creditGigaHubReward } = await import("./gigahub.js");
const { setAdProviderEnabled } = await import("./ad-provider-settings.js");
const { schema } = await import("../db.js");
const { MESOBE_PER_AD } = await import("../../shared/economics.js");

const SECRET = "giga-test-secret";
const USER_ID = "445566";

function claim(rewardId = "offer-1", userId = USER_ID, amount = 12.5) {
  const projectId = "10111";
  const hash = createHash("sha1")
    .update(`${userId}:${projectId}:${rewardId}:${amount}:${SECRET}`)
    .digest("hex");
  return { rewardId, userId, projectId, amount, hash };
}

describe("GigaHub reward verification", () => {
  beforeAll(async () => {
    vi.stubEnv("GIGAHUB_REWARD_SECRET", SECRET);
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = db;
    await setAdProviderEnabled("gigahub", true, "admin");
  });

  it("verifies the provider hash and pays the fixed MESOBE amount", async () => {
    const result = await creditGigaHubReward(claim(), USER_ID);
    const db = hoisted.db as ReturnType<typeof drizzle>;
    const [wallet] = await db
      .select()
      .from(schema.mesobeWallets)
      .where(eq(schema.mesobeWallets.telegramId, USER_ID));
    const [ledger] = await db
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.telegramId, USER_ID));

    expect(result).toMatchObject({ credited: true, amount: MESOBE_PER_AD });
    expect(result.confirmationHash).toBe(
      createHash("sha1")
        .update(`445566:10111:offer-1:12.5:confirm:${SECRET}`)
        .digest("hex"),
    );
    expect(wallet?.balance).toBe(MESOBE_PER_AD);
    expect(ledger).toMatchObject({
      eventKey: "gigahub:10111:offer-1",
      adType: "gigahub",
      source: "gigahub",
      amount: MESOBE_PER_AD,
    });
  });

  it("does not pay or confirm a replay twice", async () => {
    const result = await creditGigaHubReward(claim(), USER_ID);
    const db = hoisted.db as ReturnType<typeof drizzle>;
    const [wallet] = await db
      .select()
      .from(schema.mesobeWallets)
      .where(eq(schema.mesobeWallets.telegramId, USER_ID));
    const events = await db
      .select()
      .from(schema.rewardEvents)
      .where(eq(schema.rewardEvents.telegramId, USER_ID));

    expect(result).toMatchObject({ credited: false, reason: "duplicate" });
    expect(result.confirmationHash).toBeTruthy();
    expect(wallet?.balance).toBe(MESOBE_PER_AD);
    expect(events).toHaveLength(1);
  });

  it("requires a matching Telegram identity and valid project hash", async () => {
    expect(
      await creditGigaHubReward(claim("offer-2", "998877"), USER_ID),
    ).toMatchObject({ credited: false, reason: "user_mismatch" });
    expect(
      await creditGigaHubReward(
        { ...claim("offer-3"), projectId: "10112" },
        USER_ID,
      ),
    ).toMatchObject({ credited: false, reason: "project_mismatch" });
    expect(
      await creditGigaHubReward(
        { ...claim("offer-4"), hash: "0".repeat(40) },
        USER_ID,
      ),
    ).toMatchObject({ credited: false, reason: "invalid_hash" });
    expect(
      await creditGigaHubReward(claim("offer-7", USER_ID, 0), USER_ID),
    ).toMatchObject({ credited: false, reason: "invalid_amount" });
  });

  it("fails closed if the reward secret is missing", async () => {
    vi.stubEnv("GIGAHUB_REWARD_SECRET", "   ");
    try {
      expect(await creditGigaHubReward(claim("offer-5"), USER_ID)).toEqual({
        credited: false,
        reason: "secret_not_configured",
      });
    } finally {
      vi.stubEnv("GIGAHUB_REWARD_SECRET", SECRET);
    }
  });

  it("rejects rewards while Mesob Ad5 is disabled", async () => {
    await setAdProviderEnabled("gigahub", false, "admin");
    try {
      expect(await creditGigaHubReward(claim("offer-6"), USER_ID)).toEqual({
        credited: false,
        reason: "provider_disabled",
      });
    } finally {
      await setAdProviderEnabled("gigahub", true, "admin");
    }
  });
});
