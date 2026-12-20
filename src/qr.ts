import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export function decodeDataUrl(dataUrl: string): Buffer {
  const i = dataUrl.indexOf("base64,");
  if (i === -1) throw new Error("bukan data URL base64");
  return Buffer.from(dataUrl.slice(i + "base64,".length), "base64");
}

export async function saveDataUrl(dataUrl: string, path?: string): Promise<string> {
  const target = path || join(tmpdir(), "saga-gateway-qr.png");
  const buf = decodeDataUrl(dataUrl);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, buf);
  return target;
}
