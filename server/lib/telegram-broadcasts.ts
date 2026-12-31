import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  sql,
} from "drizzle-orm";

import { getDb, schema } from "../db.js";
import { takeRateLimit } from "./rate-limit.js";
import {
  downloadTelegramFile,
  sendBroadcastPhoto,
  sendBroadcastText,
  TelegramApiError,
} from "./telegram-bot.js";

const { telegramBotUsers, telegramBroadcastDeliveries, telegramBroadcasts } =
  schema;
const BATCH_SIZE = 12;

export type BroadcastPayload = {
  message: string;
  imageUploadId: string | null;
};

export async function createTelegramBroadcast(
  createdBy: string,
  input: BroadcastPayload,
) {
  const id = crypto.randomUUID();
  const createdAt = Date.now();
  const db = getDb();
  await db.transaction(async (tx) => {
    const [image] = input.imageUploadId
      ? await tx
          .update(schema.telegramBroadcastImageUploads)
          .set({ usedAt: createdAt })
          .where(
            and(
              eq(schema.telegramBroadcastImageUploads.id, input.imageUploadId),
              eq(schema.telegramBroadcastImageUploads.createdBy, createdBy),
              isNull(schema.telegramBroadcastImageUploads.usedAt),
              gt(
                schema.telegramBroadcastImageUploads.uploadedAt,
                createdAt - 30 * 60 * 1000,
              ),
            ),
          )
          .returning()
      : [null];
    if (input.imageUploadId && !image) {
      throw new Error("Broadcast image upload is missing or expired.");
    }
    await tx.insert(telegramBroadcasts).values({
      id,
      message: input.message,
      imageUrl: null,
      telegramFileId: image?.telegramFileId ?? null,
      telegramChatId: image?.telegramChatId ?? null,
      telegramMessageId: image?.telegramMessageId ?? null,
      imageMimeType: image?.mimeType ?? null,
      createdBy,
      createdAt,
    });
    await tx.insert(telegramBroadcastDeliveries).select(
      tx
        .select({
          id: sql<string>`${id} || ':' || ${telegramBotUsers.telegramId}`.as(
            "id",
          ),
          broadcastId: sql<string>`${id}`.as("broadcastId"),
          telegramId: telegramBotUsers.telegramId,
          status: sql<string>`'queued'`.as("status"),
          attempts: sql<number>`0`.as("attempts"),
          lastError: sql<string | null>`null`.as("lastError"),
          queuedAt: sql<number>`${createdAt}`.as("queuedAt"),
          sentAt: sql<number | null>`null`.as("sentAt"),
        })
        .from(telegramBotUsers)
        .where(isNull(telegramBotUsers.blockedAt)),
    );
  });
  const [total] = await db
    .select({ total: count() })
    .from(telegramBroadcastDeliveries)
    .where(eq(telegramBroadcastDeliveries.broadcastId, id));
  return { id, total: total?.total ?? 0 };
}

export async function listTelegramBroadcasts() {
  const db = getDb();
  const broadcasts = await db
    .select()
    .from(telegramBroadcasts)
    .orderBy(desc(telegramBroadcasts.createdAt))
    .limit(100);
  if (broadcasts.length === 0) return [];
  const broadcastIds = broadcasts.map((broadcast) => broadcast.id);
  const [grouped, uncertainRows] = await Promise.all([
    db
      .select({
        broadcastId: telegramBroadcastDeliveries.broadcastId,
        status: telegramBroadcastDeliveries.status,
        total: count(),
      })
      .from(telegramBroadcastDeliveries)
      .where(inArray(telegramBroadcastDeliveries.broadcastId, broadcastIds))
      .groupBy(
        telegramBroadcastDeliveries.broadcastId,
        telegramBroadcastDeliveries.status,
      ),
    db
      .select({
        id: telegramBroadcastDeliveries.id,
        broadcastId: telegramBroadcastDeliveries.broadcastId,
        telegramId: telegramBroadcastDeliveries.telegramId,
        status: telegramBroadcastDeliveries.status,
        lastError: telegramBroadcastDeliveries.lastError,
      })
      .from(telegramBroadcastDeliveries)
      .where(
        and(
          inArray(telegramBroadcastDeliveries.broadcastId, broadcastIds),
          inArray(telegramBroadcastDeliveries.status, ["sending", "uncertain"]),
        ),
      ),
  ]);
  const totals = new Map<string, Record<string, number>>();
  for (const row of grouped) {
    const counts = totals.get(row.broadcastId) ?? {};
    counts[row.status] = row.total;
    totals.set(row.broadcastId, counts);
  }
  const uncertainByBroadcast = new Map<string, typeof uncertainRows>();
  for (const row of uncertainRows) {
    const rows = uncertainByBroadcast.get(row.broadcastId) ?? [];
    rows.push(row);
    uncertainByBroadcast.set(row.broadcastId, rows);
  }
  return broadcasts.map((broadcast) => {
    const counts = totals.get(broadcast.id) ?? {};
    const uncertainDeliveries = uncertainByBroadcast.get(broadcast.id) ?? [];
    return {
      id: broadcast.id,
      message: broadcast.message,
      imageUrl: broadcast.imageUrl,
      hasImage: Boolean(broadcast.imageUrl || broadcast.telegramFileId),
      createdBy: broadcast.createdBy,
      createdAt: broadcast.createdAt,
      completedAt: broadcast.completedAt,
      total: Object.values(counts).reduce((sum, value) => sum + value, 0),
      queued: counts.queued ?? 0,
      sending: counts.sending ?? 0,
      sent: counts.sent ?? 0,
      failed: counts.failed ?? 0,
      uncertain: (counts.uncertain ?? 0) + (counts.sending ?? 0),
      uncertainDeliveries,
    };
  });
}

export async function processTelegramBroadcastBatch(broadcastId: string) {
  const db = getDb();
  const [broadcast] = await db
    .select()
    .from(telegramBroadcasts)
    .where(eq(telegramBroadcasts.id, broadcastId));
  if (!broadcast) throw new Error("Broadcast not found.");

  const queued = await db
    .select({ id: telegramBroadcastDeliveries.id })
    .from(telegramBroadcastDeliveries)
    .where(
      and(
        eq(telegramBroadcastDeliveries.broadcastId, broadcastId),
        eq(telegramBroadcastDeliveries.status, "queued"),
      ),
    )
    .orderBy(asc(telegramBroadcastDeliveries.queuedAt))
    .limit(BATCH_SIZE);

  let sent = 0;
  let failed = 0;
  let uncertain = 0;
  let retryAfterSec: number | null = null;
  for (const item of queued) {
    const [delivery] = await db
      .update(telegramBroadcastDeliveries)
      .set({
        status: "sending",
        attempts: sql`${telegramBroadcastDeliveries.attempts} + 1`,
        lastError: null,
      })
      .where(
        and(
          eq(telegramBroadcastDeliveries.id, item.id),
          eq(telegramBroadcastDeliveries.status, "queued"),
        ),
      )
      .returning({
        id: telegramBroadcastDeliveries.id,
        telegramId: telegramBroadcastDeliveries.telegramId,
      });
    if (!delivery) continue;

    const rate = await takeRateLimit("telegram:broadcast", 20, 1000);
    if (!rate.allowed) {
      retryAfterSec = rate.retryAfterSec;
      await db
        .update(telegramBroadcastDeliveries)
        .set({ status: "queued" })
        .where(eq(telegramBroadcastDeliveries.id, delivery.id));
      break;
    }

    try {
      const photo = broadcast.telegramFileId ?? broadcast.imageUrl;
      if (photo) {
        await sendBroadcastPhoto(delivery.telegramId, photo, broadcast.message);
      } else {
        await sendBroadcastText(delivery.telegramId, broadcast.message);
      }
      await db
        .update(telegramBroadcastDeliveries)
        .set({ status: "sent", sentAt: Date.now(), lastError: null })
        .where(eq(telegramBroadcastDeliveries.id, delivery.id));
      sent += 1;
    } catch (error) {
      if (error instanceof TelegramApiError && error.status === 429) {
        retryAfterSec = error.retryAfterSec ?? 5;
        await db
          .update(telegramBroadcastDeliveries)
          .set({ status: "queued", lastError: null })
          .where(eq(telegramBroadcastDeliveries.id, delivery.id));
        break;
      }
      const isUncertain =
        !(error instanceof TelegramApiError) || (error.status ?? 0) >= 500;
      const lastError =
        error instanceof Error
          ? error.message.slice(0, 300)
          : "Telegram delivery failed.";
      await db
        .update(telegramBroadcastDeliveries)
        .set({ status: isUncertain ? "uncertain" : "failed", lastError })
        .where(eq(telegramBroadcastDeliveries.id, delivery.id));
      if (error instanceof TelegramApiError && error.status === 403) {
        await db
          .update(telegramBotUsers)
          .set({ blockedAt: Date.now() })
          .where(eq(telegramBotUsers.telegramId, delivery.telegramId));
      }
      if (isUncertain) uncertain += 1;
      else failed += 1;
    }
  }

  const [remaining] = await db
    .select({ total: count() })
    .from(telegramBroadcastDeliveries)
    .where(
      and(
        eq(telegramBroadcastDeliveries.broadcastId, broadcastId),
        inArray(telegramBroadcastDeliveries.status, ["queued", "sending"]),
      ),
    );
  if ((remaining?.total ?? 0) === 0) {
    await db
      .update(telegramBroadcasts)
      .set({ completedAt: Date.now() })
      .where(
        and(
          eq(telegramBroadcasts.id, broadcastId),
          isNull(telegramBroadcasts.completedAt),
        ),
      );
  }
  return {
    sent,
    failed,
    uncertain,
    remaining: remaining?.total ?? 0,
    retryAfterSec,
  };
}

export async function getTelegramBroadcastImage(broadcastId: string) {
  const [broadcast] = await getDb()
    .select({
      telegramFileId: telegramBroadcasts.telegramFileId,
      imageMimeType: telegramBroadcasts.imageMimeType,
    })
    .from(telegramBroadcasts)
    .where(eq(telegramBroadcasts.id, broadcastId));
  if (!broadcast?.telegramFileId) return null;
  const data = await downloadTelegramFile(broadcast.telegramFileId);
  return { data, mimeType: broadcast.imageMimeType };
}

export async function retryFailedTelegramDeliveries(broadcastId: string) {
  const db = getDb();
  const updated = await db
    .update(telegramBroadcastDeliveries)
    .set({ status: "queued", lastError: null })
    .where(
      and(
        eq(telegramBroadcastDeliveries.broadcastId, broadcastId),
        eq(telegramBroadcastDeliveries.status, "failed"),
      ),
    )
    .returning({ id: telegramBroadcastDeliveries.id });
  if (updated.length > 0) {
    await db
      .update(telegramBroadcasts)
      .set({ completedAt: null })
      .where(eq(telegramBroadcasts.id, broadcastId));
  }
  return updated.length;
}

export async function resolveUncertainTelegramDelivery(
  broadcastId: string,
  deliveryId: string,
  resolution: "sent" | "retry",
) {
  const [updated] = await getDb()
    .update(telegramBroadcastDeliveries)
    .set(
      resolution === "sent"
        ? { status: "sent", sentAt: Date.now(), lastError: null }
        : { status: "queued", lastError: null },
    )
    .where(
      and(
        eq(telegramBroadcastDeliveries.broadcastId, broadcastId),
        eq(telegramBroadcastDeliveries.id, deliveryId),
        inArray(telegramBroadcastDeliveries.status, ["sending", "uncertain"]),
      ),
    )
    .returning({ id: telegramBroadcastDeliveries.id });
  if (updated && resolution === "retry") {
    await getDb()
      .update(telegramBroadcasts)
      .set({ completedAt: null })
      .where(eq(telegramBroadcasts.id, broadcastId));
  }
  return { changed: updated !== undefined };
}
