import assert from "node:assert/strict";
import { test } from "node:test";
import { SagaClient, SagaHTTPError } from "./client.js";

test("send memakai base URL, Bearer key, dan JSON payload", async () => {
  const original = globalThis.fetch;
  let seen: { url: string; init: RequestInit } | undefined;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    seen = { url: String(url), init: init ?? {} };
    return new Response(JSON.stringify({ message: "Message sent successfully" }), { status: 200 });
  }) as typeof fetch;
  try {
    const res = await new SagaClient("key-1").send({ to: "628", type: "text", text: "hai" });
    assert.equal(seen?.url, "https://api.saga-gateway.id/whatsapp/send");
    assert.equal((seen?.init.headers as Record<string, string>).Authorization, "Bearer key-1");
    assert.deepEqual(JSON.parse(String(seen?.init.body)), { to: "628", type: "text", text: "hai" });
    assert.equal(res.message, "Message sent successfully");
  } finally {
    globalThis.fetch = original;
  }
});

test("error non-2xx dilempar sebagai SagaHTTPError dengan response API", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ message: "Invalid Token" }), { status: 401 })) as typeof fetch;
  try {
    await assert.rejects(new SagaClient("salah").statistic(), (err) => {
      assert.ok(err instanceof SagaHTTPError);
      assert.match(err.message, /401/);
      assert.equal(err.response.message, "Invalid Token");
      return true;
    });
  } finally {
    globalThis.fetch = original;
  }
});

test("tool butuh API key menolak jalan tanpa key", () => {
  assert.throws(() => new SagaClient("").statistic(), /SAGA_GATEWAY_API_KEY wajib/);
});

test("uploadMedia mengirim multipart dengan nama file", async () => {
  const original = globalThis.fetch;
  let body: FormData | undefined;
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    body = init?.body as FormData;
    return new Response(JSON.stringify({ url: "https://cdn.saga-gateway.id/media/foto.png" }), { status: 200 });
  }) as typeof fetch;
  try {
    const res = await new SagaClient("key").uploadMedia(Buffer.from("isi-file"), "foto.png");
    const file = body?.get("file") as File;
    assert.equal(file.name, "foto.png");
    assert.equal(file.type, "image/png");
    assert.equal(Buffer.from(await file.arrayBuffer()).toString(), "isi-file");
    assert.equal(res.url, "https://cdn.saga-gateway.id/media/foto.png");
  } finally {
    globalThis.fetch = original;
  }
});

test("closeWhatsApp menganggap sesi tidak ditemukan sebagai sudah tertutup", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ message: "Session 628 not found." }), { status: 400 })) as typeof fetch;
  try {
    const res = await new SagaClient("key").closeWhatsApp();
    assert.match(String(res.message), /already closed/i);
    assert.equal(res._http_status, 200);
  } finally {
    globalThis.fetch = original;
  }
});

test("closeWhatsApp menganggap connection closed sebagai sudah tertutup", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ message: "Connection Closed" }), { status: 400 })) as typeof fetch;
  try {
    const res = await new SagaClient("key").closeWhatsApp();
    assert.match(String(res.message), /already closed/i);
  } finally {
    globalThis.fetch = original;
  }
});
