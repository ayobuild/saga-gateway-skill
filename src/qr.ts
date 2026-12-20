import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { inflateSync } from "node:zlib";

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

type Png = { width: number; height: number; bpp: number; pixels: Buffer };

// ponytail: 8-bit RGB/RGBA non-interlaced saja, cukup untuk QR dari gateway.
function decodePng(buf: Buffer): Png {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("bukan PNG");
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      if (data[12] !== 0) throw new Error("PNG interlaced tidak didukung");
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) throw new Error("PNG harus RGB/RGBA 8-bit");
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(width * height * bpp);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= bpp ? pixels[y * stride + x - bpp] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[(y - 1) * stride + x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += left;
      else if (filter === 2) v += up;
      else if (filter === 3) v += (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        v += pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      pixels[y * stride + x] = v & 255;
    }
  }
  return { width, height, bpp, pixels };
}

/** Render QR PNG sebagai teks blok, bisa dibaca langsung di chat/terminal. */
export function qrToAscii(png: Buffer): string {
  const { width, height, bpp, pixels } = decodePng(png);
  const dark = (x: number, y: number) => pixels[(y * width + x) * bpp] < 128;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!dark(x, y)) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error("QR kosong");

  // sisi atas finder pattern = 7 modul gelap berurutan
  let run = 0;
  while (minX + run <= maxX && dark(minX + run, minY)) run++;
  const module = Math.max(1, Math.round(run / 7));
  const cols = Math.round((maxX - minX + 1) / module);
  const rows = Math.round((maxY - minY + 1) / module);

  const quiet = "  ".repeat(2);
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = "";
    for (let c = 0; c < cols; c++) {
      const x = Math.floor(minX + (c + 0.5) * module);
      const y = Math.floor(minY + (r + 0.5) * module);
      line += dark(x, y) ? "██" : "  ";
    }
    lines.push(quiet + line + quiet);
  }
  return lines.join("\n");
}
