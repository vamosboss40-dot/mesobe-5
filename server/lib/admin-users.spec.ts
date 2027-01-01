import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../db.js", async () => {
  const schema = await import("../../drizzle/schema.js");
  return { schema, getDb: () => hoisted.db };
});

const { listAdminUsers } = await import("./admin-users.js");
const { schema } = await import("../db.js");

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

describe("Admin user balances", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
  });

  it("combines user registries, defaults missing balances to zero, and searches IDs", async () => {
    const now = Date.now();
    await db().delete(schema.telegramBotUsers);
    await db().delete(schema.mesobeWallets);
    await db().delete(schema.accessGates);
    await db()
      .insert(schema.telegramBotUsers)
      .values([
        { telegramId: "users-page-2", startedAt: now, blockedAt: null },
        { telegramId: "users-page-3", startedAt: now, blockedAt: null },
      ]);
    await db()
      .insert(schema.mesobeWallets)
      .values([
        { telegramId: "users-page-1", balance: 120 },
        { telegramId: "users-page-2", balance: 85 },
      ]);
    await db().insert(schema.accessGates).values({
      telegramId: "users-page-3",
      createdAt: now,
      verifiedAt: now,
    });

    await expect(listAdminUsers(1, "users-page-")).resolves.toMatchObject({
      users: [
        { telegramId: "users-page-1", balance: 120 },
        { telegramId: "users-page-2", balance: 85 },
        { telegramId: "users-page-3", balance: 0 },
      ],
      total: 3,
      page: 1,
      pageSize: 50,
    });
    await expect(listAdminUsers(1, "page-2")).resolves.toMatchObject({
      users: [{ telegramId: "users-page-2", balance: 85 }],
      total: 1,
    });
  });
});
