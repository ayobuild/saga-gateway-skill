import assert from "node:assert/strict";
import { test } from "node:test";
import { redact } from "./redact.js";

test("redact menyamarkan api_key dan password di objek bersarang", () => {
  const input = {
    data: { api_key: "rahasia", phone_number: "628", nested: [{ password: "pw", ok: 1 }] },
    message: "ok",
  };
  assert.deepEqual(redact(input), {
    data: { api_key: "***", phone_number: "628", nested: [{ password: "***", ok: 1 }] },
    message: "ok",
  });
  assert.equal(redact("teks"), "teks");
});
