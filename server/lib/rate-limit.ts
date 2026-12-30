import { sql } from "drizzle-orm";

import { getDb, schema } from "../db.js";

const { rateLimitBuckets } = schema;

export async function takeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
) {
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const [bucket] = await getDb()
    .insert(rateLimitBuckets)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: rateLimitBuckets.key,
      set: {
        count: sql`CASE WHEN ${rateLimitBuckets.windowStart} = excluded.window_start THEN ${rateLimitBuckets.count} + 1 ELSE 1 END`,
        windowStart: sql`excluded.window_start`,
      },
    })
    .returning({ count: rateLimitBuckets.count });

  if (bucket!.count <= limit) return { allowed: true as const };
  return {
    allowed: false as const,
    retryAfterSec: Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000)),
  };
}
