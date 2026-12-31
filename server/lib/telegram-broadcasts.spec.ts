import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  db: null as unknown,
  send: vi.fn(),
}));

vi.mock("../db.js", async () => {
  const schema = await import("../../drizzle/schema.js");
  return { schema, getDb: () => hoisted.db };
});

vi.mock("./telegram-bot.js", async () => {
  class TelegramApiError extends Error {
    constructor(
      message: string,
      readonly status?: number,
      readonly retryAfterSec?: number,
    ) {
      super(message);
    }
  }
  return {
    TelegramApiError,
    sendBroadcastText: hoisted.send,
    sendBroadcastPhoto: hoisted.send,
  };
});

const { schema } = await import("../db.js");
const { createTelegramBroadcast, processTelegramBroadcastBatch } =
  await import("./telegram-broadcasts.js");
const {
  telegramBotUsers,
  telegramBroadcastDeliveries,
  telegramBroadcastImageUploads,
  telegramBroadcasts,
  rateLimitBuckets,
} = schema;

function db() {
  return hoisted.db as ReturnType<typeof drizzle>;
}

async function addUsers(count: number, prefix: string) {
  await db()
    .insert(telegramBotUsers)
    .values(
      Array.from({ length: count }, (_, index) => ({
        telegramId: `${prefix}${index}`,
        startedAt: Date.now(),
      })),
    );
}

describe("Telegram broadcast delivery", () => {
  beforeAll(async () => {
    const instance = drizzle(new PGlite(), { schema });
    await migrate(instance, { migrationsFolder: "./drizzle/migrations" });
    hoisted.db = instance;
  });

  beforeEach(async () => {
    await db().delete(telegramBroadcastDeliveries);
    await db().delete(telegramBroadcasts);
    await db().delete(telegramBroadcastImageUploads);
    await db().delete(telegramBotUsers);
    await db()
      .delete(rateLimitBuckets)
      .where(eq(rateLimitBuckets.key, "telegram:broadcast"));
    hoisted.send.mockReset();
  });

  it("queues all registered users and processes bounded resumable batches", async () => {
    await addUsers(13, "batch-");
    const broadcast = await createTelegramBroadcast("admin", {
      message: "Update",
      imageUploadId: null,
    });
    expect(broadcast.total).toBe(13);

    hoisted.send.mockResolvedValue({ message_id: 1 });
    const first = await processTelegramBroadcastBatch(broadcast.id);
    expect(first.sent).toBe(12);
    expect(first.remaining).toBe(1);
    const second = await processTelegramBroadcastBatch(broadcast.id);
    expect(second.sent).toBe(1);
    expect(second.remaining).toBe(0);

    const deliveries = await db()
      .select({ status: telegramBroadcastDeliveries.status })
      .from(telegramBroadcastDeliveries)
      .where(eq(telegramBroadcastDeliveries.broadcastId, broadcast.id));
    expect(deliveries.filter((item) => item.status === "sent")).toHaveLength(
      13,
    );
  });

  it("sends a privately stored image by Telegram file id", async () => {
    await addUsers(1, "photo-");
    await db().insert(telegramBroadcastImageUploads).values({
      id: "upload-photo",
      createdBy: "admin",
      telegramFileId: "telegram-photo-file",
      telegramChatId: "-100123",
      telegramMessageId: 77,
      mimeType: "image/png",
      uploadedAt: Date.now(),
    });
    const broadcast = await createTelegramBroadcast("admin", {
      message: "Caption",
      imageUploadId: "upload-photo",
    });
    const [saved] = await db()
      .select()
      .from(telegramBroadcasts)
      .where(eq(telegramBroadcasts.id, broadcast.id));
    expect(saved).toMatchObject({
      imageUrl: null,
      telegramFileId: "telegram-photo-file",
      telegramChatId: "-100123",
      telegramMessageId: 77,
      imageMimeType: "image/png",
    });

    hoisted.send.mockClear().mockResolvedValue({ message_id: 1 });
    await processTelegramBroadcastBatch(broadcast.id);
    expect(hoisted.send).toHaveBeenCalledWith(
      "photo-0",
      "telegram-photo-file",
      "Caption",
    );
  });

  it("returns a rate-limited delivery to the queue without consuming the batch", async () => {
    await addUsers(1, "rate-");
    const broadcast = await createTelegramBroadcast("admin", {
      message: "Update",
      imageUploadId: null,
    });
    const { TelegramApiError } = await import("./telegram-bot.js");
    hoisted.send.mockRejectedValueOnce(
      new TelegramApiError("Too Many Requests", 429, 7),
    );

    const result = await processTelegramBroadcastBatch(broadcast.id);
    expect(result).toMatchObject({
      sent: 0,
      remaining: broadcast.total,
      retryAfterSec: 7,
    });
    const [delivery] = await db()
      .select({ status: telegramBroadcastDeliveries.status })
      .from(telegramBroadcastDeliveries)
      .where(eq(telegramBroadcastDeliveries.broadcastId, broadcast.id));
    expect(delivery?.status).toBe("queued");
  });
});
