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

const {
  listAdminBillboardSlides,
  listHomeBillboardSlides,
  saveHomeBillboardSlide,
  trackHomeBillboardEvent,
} = await import("./home-billboard.js");
const { schema } = await import("../db.js");
const { isSafeBillboardAction, isSafeBillboardImage } =
  await import("../../shared/billboard.js");
type BillboardSlide = import("../../shared/billboard.js").BillboardSlide;

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

function slide(overrides: Partial<BillboardSlide> = {}): BillboardSlide {
  return {
    id: "live-slide",
    title: "Live promotion",
    subtitle: "Try it now",
    badge: null,
    imageUrl: "https://images.example.test/banner.webp",
    aspectRatio: "16/9" as const,
    ctaLabel: "Open",
    actionType: "route" as const,
    actionValue: "/earn",
    provider: null,
    isActive: true,
    priority: 1,
    startAt: null,
    endAt: null,
    ...overrides,
  };
}

describe("Home billboard", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
  });

  it("filters inactive, future, and expired slides and orders live slides", async () => {
    await db().delete(schema.homeBillboardEvents);
    await db().delete(schema.homeBillboardSlides);
    const now = Date.now();
    await saveHomeBillboardSlide(slide({ id: "live-later", priority: 20 }));
    await saveHomeBillboardSlide(slide({ id: "live-first", priority: 10 }));
    await saveHomeBillboardSlide(
      slide({ id: "inactive", isActive: false, priority: 0 }),
    );
    await saveHomeBillboardSlide(
      slide({ id: "future", startAt: now + 60_000 }),
    );
    await saveHomeBillboardSlide(slide({ id: "expired", endAt: now }));

    expect((await listHomeBillboardSlides(now)).map((item) => item.id)).toEqual(
      ["live-first", "live-later"],
    );
  });

  it("tracks one impression per view, every click, and ignores expired slides", async () => {
    const viewId = crypto.randomUUID();
    expect(
      await trackHomeBillboardEvent({
        slideId: "live-first",
        eventType: "impression",
        telegramId: "123",
        viewId,
      }),
    ).toBe(true);
    await trackHomeBillboardEvent({
      slideId: "live-first",
      eventType: "impression",
      telegramId: "123",
      viewId,
    });
    await trackHomeBillboardEvent({
      slideId: "live-first",
      eventType: "click",
      telegramId: "123",
      viewId,
    });
    expect(
      await trackHomeBillboardEvent({
        slideId: "expired",
        eventType: "click",
        telegramId: "123",
        viewId,
      }),
    ).toBe(false);

    const metrics = await listAdminBillboardSlides();
    expect(metrics.find((item) => item.id === "live-first")).toMatchObject({
      impressions: 1,
      clicks: 1,
    });
    const events = await db()
      .select()
      .from(schema.homeBillboardEvents)
      .where(eq(schema.homeBillboardEvents.slideId, "live-first"));
    expect(events).toHaveLength(2);
  });

  it("allows safe actions and rejects insecure external destinations", () => {
    expect(
      isSafeBillboardAction({
        actionType: "route",
        actionValue: "/leaderboard",
        provider: null,
      }),
    ).toBe(true);
    expect(
      isSafeBillboardAction({
        actionType: "external_url",
        actionValue: "https://example.test/promo",
        provider: null,
      }),
    ).toBe(true);
    expect(
      isSafeBillboardAction({
        actionType: "external_url",
        actionValue: "http://example.test/promo",
        provider: null,
      }),
    ).toBe(false);
    expect(
      isSafeBillboardAction({
        actionType: "route",
        actionValue: "//evil.test",
        provider: null,
      }),
    ).toBe(false);
    expect(isSafeBillboardImage("https://images.example.test/banner.png")).toBe(
      true,
    );
    expect(
      isSafeBillboardImage(`/api/billboard-image?id=${crypto.randomUUID()}`),
    ).toBe(true);
    expect(isSafeBillboardImage("http://images.example.test/banner.png")).toBe(
      false,
    );
    expect(isSafeBillboardImage("//evil.test/image.png")).toBe(false);
    expect(
      isSafeBillboardImage(
        `/api/billboard-image?id=${crypto.randomUUID()}&id=${crypto.randomUUID()}`,
      ),
    ).toBe(false);
  });
});
