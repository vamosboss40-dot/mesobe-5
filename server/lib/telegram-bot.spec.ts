import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadTelegramFile, sendSocialProofFile } from "./telegram-bot.js";

const mockedFetch = vi.fn();

function telegramResponse(result: unknown, status = 200) {
  return new Response(JSON.stringify({ ok: status < 400, result }), { status });
}

describe("Telegram social proof storage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    mockedFetch.mockReset();
  });

  it("sends proof to the private channel and returns the largest photo file id", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token");
    vi.stubEnv("TELEGRAM_PROOF_CHANNEL_ID", "-100123");
    vi.stubGlobal("fetch", mockedFetch);
    mockedFetch
      .mockResolvedValueOnce(
        telegramResponse({
          id: -100123,
          type: "channel",
        }),
      )
      .mockResolvedValueOnce(
        telegramResponse({
          message_id: 42,
          chat: { id: -100123 },
          photo: [
            { file_id: "small", width: 90, height: 90, file_size: 500 },
            { file_id: "large", width: 800, height: 800, file_size: 5000 },
          ],
        }),
      );

    const result = await sendSocialProofFile(
      new Uint8Array([1, 2, 3]),
      "image/png",
      "222",
    );
    const body = mockedFetch.mock.calls[1]?.[1]?.body as FormData;

    expect(mockedFetch.mock.calls[0]?.[0]).toContain("/getChat");
    expect(mockedFetch.mock.calls[1]?.[0]).toContain("/sendPhoto");
    expect(body.get("chat_id")).toBe("-100123");
    expect(body.get("photo")).toBeInstanceOf(Blob);
    expect(result).toEqual({
      fileId: "large",
      chatId: "-100123",
      messageId: 42,
    });
  });

  it("rejects a public proof channel", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token");
    vi.stubEnv("TELEGRAM_PROOF_CHANNEL_ID", "@publicproofs");
    vi.stubGlobal("fetch", mockedFetch);
    mockedFetch.mockResolvedValueOnce(
      telegramResponse({
        id: -100123,
        type: "channel",
        username: "publicproofs",
      }),
    );

    await expect(
      sendSocialProofFile(new Uint8Array([1]), "image/png", "222"),
    ).rejects.toMatchObject({
      message: "Telegram image storage must be a private channel.",
      status: 503,
    });
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });

  it("stores WebP as a Telegram document", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token");
    vi.stubEnv("TELEGRAM_PROOF_CHANNEL_ID", "-100123");
    vi.stubGlobal("fetch", mockedFetch);
    mockedFetch
      .mockResolvedValueOnce(
        telegramResponse({
          id: -100123,
          type: "channel",
        }),
      )
      .mockResolvedValueOnce(
        telegramResponse({
          message_id: 43,
          chat: { id: -100123 },
          document: { file_id: "webp-file" },
        }),
      );

    const result = await sendSocialProofFile(
      new Uint8Array([1, 2, 3]),
      "image/webp",
      "222",
    );
    const body = mockedFetch.mock.calls[1]?.[1]?.body as FormData;

    expect(mockedFetch.mock.calls[1]?.[0]).toContain("/sendDocument");
    expect(body.get("document")).toBeInstanceOf(Blob);
    expect(result.fileId).toBe("webp-file");
  });

  it("downloads a Telegram file using the bot token only on the server", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token");
    vi.stubGlobal("fetch", mockedFetch);
    mockedFetch
      .mockResolvedValueOnce(
        telegramResponse({ file_path: "photos/proof.jpg" }),
      )
      .mockResolvedValueOnce(new Response(new Uint8Array([4, 5, 6])));

    const result = await downloadTelegramFile("file-id");

    expect(mockedFetch.mock.calls[0]?.[0]).toContain("/getFile");
    expect(String(mockedFetch.mock.calls[1]?.[0])).toContain(
      "/file/bottest-token/photos/proof.jpg",
    );
    expect([...result]).toEqual([4, 5, 6]);
  });

  it("reports missing Telegram channel configuration", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token");
    vi.stubEnv("TELEGRAM_PROOF_CHANNEL_ID", "");

    await expect(
      sendSocialProofFile(new Uint8Array([1]), "image/png", "222"),
    ).rejects.toMatchObject({
      message: "TELEGRAM_PROOF_CHANNEL_ID is not configured.",
      status: 503,
    });
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("reports missing Telegram bot configuration", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");

    await expect(downloadTelegramFile("file-id")).rejects.toMatchObject({
      message: "TELEGRAM_BOT_TOKEN is not configured.",
      status: 503,
    });
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("preserves Telegram invalid-file errors for the admin proxy", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token");
    vi.stubGlobal("fetch", mockedFetch);
    mockedFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          description: "Bad Request: invalid file_id",
          error_code: 400,
        }),
        { status: 400 },
      ),
    );

    await expect(downloadTelegramFile("expired-file-id")).rejects.toMatchObject(
      {
        status: 400,
      },
    );
  });
});
