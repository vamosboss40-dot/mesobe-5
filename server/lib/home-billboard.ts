import { and, asc, eq, isNull, or, sql } from "drizzle-orm";

import type { BillboardSlide } from "../../shared/billboard.js";
import { isSafeBillboardAction } from "../../shared/billboard.js";
import { getDb, schema } from "../db.js";

const { homeBillboardEvents, homeBillboardSlides } = schema;

function isLive(slide: BillboardSlide, now: number) {
  return (
    slide.isActive &&
    (slide.startAt === null || slide.startAt <= now) &&
    (slide.endAt === null || slide.endAt > now) &&
    isSafeBillboardAction(slide)
  );
}

export async function listHomeBillboardSlides(now = Date.now()) {
  const slides = await getDb()
    .select()
    .from(homeBillboardSlides)
    .where(
      and(
        eq(homeBillboardSlides.isActive, true),
        or(
          isNull(homeBillboardSlides.startAt),
          sql`${homeBillboardSlides.startAt} <= ${now}`,
        ),
        or(
          isNull(homeBillboardSlides.endAt),
          sql`${homeBillboardSlides.endAt} > ${now}`,
        ),
      ),
    )
    .orderBy(
      asc(homeBillboardSlides.priority),
      asc(homeBillboardSlides.createdAt),
    );
  return slides.filter((slide) =>
    isSafeBillboardAction(slide as BillboardSlide),
  );
}

export async function listAdminBillboardSlides() {
  const [slides, eventCounts] = await Promise.all([
    getDb()
      .select()
      .from(homeBillboardSlides)
      .orderBy(
        asc(homeBillboardSlides.priority),
        asc(homeBillboardSlides.createdAt),
      ),
    getDb().execute(sql`
      select ${homeBillboardEvents.slideId} as slide_id,
        count(*) filter (where ${homeBillboardEvents.eventType} = 'impression')::int as impressions,
        count(*) filter (where ${homeBillboardEvents.eventType} = 'click')::int as clicks
      from ${homeBillboardEvents}
      group by ${homeBillboardEvents.slideId}
    `),
  ]);
  const counts = new Map(
    (
      eventCounts as {
        rows: {
          slide_id: string;
          impressions: number | string;
          clicks: number | string;
        }[];
      }
    ).rows.map((row) => [
      row.slide_id,
      { impressions: Number(row.impressions), clicks: Number(row.clicks) },
    ]),
  );
  return slides.map((slide) => ({
    ...slide,
    impressions: counts.get(slide.id)?.impressions ?? 0,
    clicks: counts.get(slide.id)?.clicks ?? 0,
  }));
}

export async function saveHomeBillboardSlide(slide: BillboardSlide) {
  const now = Date.now();
  await getDb()
    .insert(homeBillboardSlides)
    .values({ ...slide, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: homeBillboardSlides.id,
      set: { ...slide, updatedAt: now },
    });
  return listAdminBillboardSlides();
}

export async function trackHomeBillboardEvent(input: {
  slideId: string;
  eventType: "impression" | "click";
  telegramId: string;
  viewId: string;
}) {
  const [slide] = await getDb()
    .select()
    .from(homeBillboardSlides)
    .where(eq(homeBillboardSlides.id, input.slideId));
  if (!slide || !isLive(slide as BillboardSlide, Date.now())) return false;

  const eventKey =
    input.eventType === "impression"
      ? `impression:${input.telegramId}:${input.slideId}:${input.viewId}`
      : `click:${crypto.randomUUID()}`;
  await getDb()
    .insert(homeBillboardEvents)
    .values({
      id: crypto.randomUUID(),
      eventKey,
      slideId: input.slideId,
      eventType: input.eventType,
      telegramId: input.telegramId,
      viewId: input.viewId,
      createdAt: Date.now(),
    })
    .onConflictDoNothing({ target: homeBillboardEvents.eventKey });
  return true;
}
