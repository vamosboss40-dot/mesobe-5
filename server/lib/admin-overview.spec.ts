import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../db.js", async () => {
  const schema = await import("../../drizzle/schema.js");
  return { schema, getDb: () => hoisted.db };
});

const { getAdminOverview } = await import("./admin-overview.js");
const { schema } = await import("../db.js");

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

describe("admin overview", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
  });

  it("counts unique users across registries and completed social claims", async () => {
    const now = Date.now();
    await db().insert(schema.telegramBotUsers).values({
      telegramId: "admin-user-1",
      startedAt: now,
      blockedAt: null,
    });
    await db()
      .insert(schema.mesobeWallets)
      .values([{ telegramId: "admin-user-1" }, { telegramId: "admin-user-2" }]);
    await db().insert(schema.accessGates).values({
      telegramId: "admin-user-3",
      createdAt: now,
      verifiedAt: now,
    });
    await db()
      .insert(schema.socialTaskClaims)
      .values([
        {
          id: "admin-task-claim-1",
          campaignId: "admin-campaign-1",
          telegramId: "admin-user-1",
          amount: 100,
          createdAt: now,
        },
        {
          id: "admin-task-claim-2",
          campaignId: "admin-campaign-2",
          telegramId: "admin-user-2",
          amount: 100,
          createdAt: now,
        },
      ]);

    await expect(getAdminOverview()).resolves.toEqual({
      totalUsers: 3,
      completedTasks: 2,
    });
  });
});
