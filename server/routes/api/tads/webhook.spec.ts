import { createHmac } from "node:crypto";

import { H3 } from "h3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const creditTadsReward = vi.hoisted(() => vi.fn());

vi.mock("../../../lib/tads.js", () => ({ creditTadsReward }));

const { default: handler } = await import("./webhook.post.js");

const SECRET = "fake";
const NOW_SECONDS = 1_800_000_000;
const PATH = "/api/tads/webhook";
const validBody = JSON.stringify({ telegram_id: "445566", widget_id: "14890" });

const app = new H3().post(PATH, handler);

function hmac(body: string, timestamp = NOW_SECONDS, secret = SECRET) {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
}

function sign(body: string, timestamp = NOW_SECONDS, secret = SECRET) {
  return `t=${timestamp},v1=${hmac(body, timestamp, secret)}`;
}

async function post(body: string, signature?: string) {
  const headers = new Headers({ "content-type": "application/json" });
  if (signature !== undefined) headers.set("x-tads-signature", signature);
  return app.request(PATH, { method: "POST", headers, body });
}

describe("POST /api/tads/webhook", () => {
  beforeEach(() => {
    vi.stubEnv("TADS_WEBHOOK_SECRET", SECRET);
    vi.spyOn(Date, "now").mockReturnValue(NOW_SECONDS * 1000);
    creditTadsReward.mockReset();
    creditTadsReward.mockResolvedValue({ credited: true, amount: 1 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("credits a validly signed payload", async () => {
    const response = await post(validBody, sign(validBody));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      credited: true,
      amount: 1,
    });
    expect(creditTadsReward).toHaveBeenCalledExactlyOnceWith(
      "445566",
      `tads:14890:${hmac(validBody)}`,
      "14890",
    );
  });

  it("uses the same event key for an identical replay", async () => {
    creditTadsReward
      .mockResolvedValueOnce({ credited: true, amount: 1 })
      .mockResolvedValueOnce({ credited: false, reason: "duplicate" });
    const signature = sign(validBody);

    const first = await post(validBody, signature);
    const replay = await post(validBody, signature);

    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual({
      ok: true,
      credited: false,
      reason: "duplicate",
    });
    expect(creditTadsReward).toHaveBeenCalledTimes(2);
    expect(creditTadsReward.mock.calls[1]).toEqual(
      creditTadsReward.mock.calls[0],
    );
  });

  it("accepts uppercase hex and keeps the lowercase event key", async () => {
    const digest = hmac(validBody);
    const response = await post(
      validBody,
      `t=${NOW_SECONDS},v1=${digest.toUpperCase()}`,
    );

    expect(response.status).toBe(200);
    expect(creditTadsReward).toHaveBeenCalledExactlyOnceWith(
      "445566",
      `tads:14890:${digest}`,
      "14890",
    );
  });

  it("credits STATIC placement 14897 under a distinct placement key", async () => {
    const body = JSON.stringify({ telegram_id: "445566", widget_id: "14897" });
    const digest = hmac(body);
    const response = await post(body, sign(body));

    expect(response.status).toBe(200);
    expect(creditTadsReward).toHaveBeenCalledExactlyOnceWith(
      "445566",
      `tads:14897:${digest}`,
      "14897",
    );
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["malformed", "not-a-signature"],
    ["short", `t=${NOW_SECONDS},v1=abcd`],
    ["non-hex", `t=${NOW_SECONDS},v1=${"z".repeat(64)}`],
    ["incorrect", `t=${NOW_SECONDS},v1=${"0".repeat(64)}`],
    ["signed with another secret", sign(validBody, NOW_SECONDS, "other")],
    ["signed over another body", sign(`${validBody} `)],
  ])("returns 401 when the signature is %s", async (_name, signature) => {
    const response = await post(validBody, signature);

    expect(response.status).toBe(401);
    expect(creditTadsReward).not.toHaveBeenCalled();
  });

  it.each([
    ["stale", NOW_SECONDS - 301],
    ["future", NOW_SECONDS + 301],
  ])("returns 401 for a %s timestamp", async (_name, timestamp) => {
    const response = await post(validBody, sign(validBody, timestamp));

    expect(response.status).toBe(401);
    expect(creditTadsReward).not.toHaveBeenCalled();
  });

  it.each([
    ["unset", undefined],
    ["blank", "   "],
  ])("fails closed with 503 when the secret is %s", async (_name, secret) => {
    vi.stubEnv("TADS_WEBHOOK_SECRET", secret);

    const response = await post(validBody, sign(validBody));

    expect(response.status).toBe(503);
    expect(creditTadsReward).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid JSON", "{"],
    ["empty", ""],
    ["null", "null"],
    ["missing telegram_id", JSON.stringify({ widget_id: "14890" })],
    [
      "non-numeric telegram_id",
      JSON.stringify({ telegram_id: "abc", widget_id: "14890" }),
    ],
    ["missing widget_id", JSON.stringify({ telegram_id: "445566" })],
    [
      "wrong widget_id",
      JSON.stringify({ telegram_id: "445566", widget_id: "1" }),
    ],
  ])("returns 400 for a signed %s body", async (_name, body) => {
    const response = await post(body, sign(body));

    expect(response.status).toBe(400);
    expect(creditTadsReward).not.toHaveBeenCalled();
  });
});
