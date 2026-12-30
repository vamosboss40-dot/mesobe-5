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

const { schema } = await import("../db.js");
const { getGamesStatus, openLuckyBox, spinWheel } = await import("./games.js");
const { getBalances, WalletError } = await import("./wallet.js");
const { SPIN_REWARD_MESOBE, utcDayStart, BOX_MAX_MESOBE } =
  await import("../../shared/games.js");
const { adViews, referrals } = schema;

const USER = "960";

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

async function creditSpinUnlocks(telegramId: string, count: number) {
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    await db()
      .insert(adViews)
      .values({
        id: crypto.randomUUID(),
        telegramId,
        adType: "spin",
        status: "credited",
        reward: 0,
        createdAt: now,
        expiresAt: now + 60_000,
        creditedAt: Math.max(now - 1000, utcDayStart(now)),
      });
  }
}

describe("spin and lucky box", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
  });

  it("grants three spins every day regardless of ad views", async () => {
    expect((await getGamesStatus(USER)).spin.spinsAvailable).toBe(3);

    await creditSpinUnlocks(USER, 8);
    expect((await getGamesStatus(USER)).spin.spinsAvailable).toBe(3);
  });

  it("pays a fixed spin reward and blocks spins beyond unlocked ones", async () => {
    await expect(spinWheel(USER)).resolves.toEqual({
      credited: SPIN_REWARD_MESOBE,
    });
    await spinWheel(USER);
    await spinWheel(USER);
    await expect(spinWheel(USER)).rejects.toThrow(WalletError);
    expect((await getGamesStatus(USER)).spin).toMatchObject({
      spinsAvailable: 0,
      spinsUsed: 3,
    });
    expect((await getBalances(USER)).MESOBE).toBe(SPIN_REWARD_MESOBE * 3);
  });

  it("allows all three daily spins without ad views", async () => {
    const user = "961";
    expect((await getGamesStatus(user)).spin.spinsAvailable).toBe(3);
    await spinWheel(user);
    await spinWheel(user);
    await spinWheel(user);
    await expect(spinWheel(user)).rejects.toThrow("No spins available today");
  });

  it("opens one lucky box per ten referrals who watched fifteen ads", async () => {
    await expect(openLuckyBox("970")).rejects.toThrow("No lucky box available");

    for (let i = 0; i < 10; i++) {
      await db()
        .insert(referrals)
        .values({
          inviteeTelegramId: `98${i}`,
          referrerTelegramId: "970",
          createdAt: Date.now(),
          qualifiedAt: Date.now(),
        });
    }
    expect((await getGamesStatus("970")).box).toMatchObject({
      available: 1,
      referralsQualified: 10,
    });

    const { credited } = await openLuckyBox("970");
    expect(credited).toBeGreaterThanOrEqual(1);
    expect(credited).toBeLessThanOrEqual(BOX_MAX_MESOBE);
    expect((await getBalances("970")).MESOBE).toBe(credited);
    await expect(openLuckyBox("970")).rejects.toThrow("No lucky box available");
    expect((await getGamesStatus("970")).box).toMatchObject({
      available: 0,
      opened: 1,
    });
  });

  it("does not count unqualified or blocked referrals toward a box", async () => {
    await db()
      .insert(referrals)
      .values([
        {
          inviteeTelegramId: "991",
          referrerTelegramId: "971",
          createdAt: Date.now(),
          qualifiedAt: null,
        },
        {
          inviteeTelegramId: "992",
          referrerTelegramId: "971",
          createdAt: Date.now(),
          qualifiedAt: Date.now(),
          blockedReason: "shared_ip",
        },
      ]);
    expect((await getGamesStatus("971")).box.referralsQualified).toBe(0);
  });

  it("keeps spin ad views out of the paid ad total", async () => {
    const rows = await db()
      .select()
      .from(adViews)
      .where(eq(adViews.telegramId, USER));
    expect(rows.filter((row) => row.adType === "spin")).toHaveLength(8);
  });
});
