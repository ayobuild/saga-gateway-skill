import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { qrToAscii, saveDataUrl } from "./qr.js";

test("saveDataUrl menulis isi base64 ke file", async () => {
  const want = Buffer.from("png-bytes");
  const dir = await mkdtemp(join(tmpdir(), "saga-qr-"));
  const path = join(dir, "sub", "qr.png");

  const got = await saveDataUrl(`data:image/png;base64,${want.toString("base64")}`, path);
  assert.equal(got, path);
  assert.deepEqual(await readFile(path), want);

  await assert.rejects(saveDataUrl("bukan-data-url"));
});

test("qrToAscii menolak input bukan PNG", () => {
  assert.throws(() => qrToAscii(Buffer.from("bukan png")));
});
