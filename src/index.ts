#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { createServer as createHttpServer, type IncomingMessage } from "node:http";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { RequestHandlerExtra } from "@modelcontextprotocol/sdk/shared/protocol.js";
import type { ServerNotification, ServerRequest } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { SagaClient, SagaHTTPError, type Json } from "./client.js";
import { decodeDataUrl, qrToAscii, saveDataUrl } from "./qr.js";
import { redact } from "./redact.js";

type Extra = RequestHandlerExtra<ServerRequest, ServerNotification>;
type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
type ToolResult = { content: Content[]; isError?: boolean };

// key hasil login di mode lokal; hanya satu user per proses, aman di-cache.
// mode HTTP tidak boleh cache global: satu server melayani banyak user.
let cachedApiKey = "";

function isHttpMode(): boolean {
  return (process.env.MCP_TRANSPORT ?? "").toLowerCase() === "http";
}

function clientFor(extra: Extra): SagaClient {
  const raw = extra.requestInfo?.headers?.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  const key =
    header?.replace(/^Bearer\s+/i, "").trim() ||
    (isHttpMode() ? "" : cachedApiKey) ||
    process.env.SAGA_GATEWAY_API_KEY?.trim() ||
    "";
  return new SagaClient(key);
}

function toolResult(name: string, request: unknown, res: unknown, err?: unknown): ToolResult {
  const out: Json = { tool: name };
  if (request !== undefined) out.request = request;
  // get_api_key memang mengembalikan key ke user; tool lain tidak perlu menampakkannya
  if (res !== undefined) out.response = name === "get_api_key" ? res : redact(res);
  if (err !== undefined) out.error = err instanceof Error ? err.message : String(err);
  const result: ToolResult = { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  if (err !== undefined) result.isError = true;
  return result;
}

async function runTool(name: string, request: unknown, fn: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return toolResult(name, request, await fn());
  } catch (err) {
    const res = err instanceof SagaHTTPError ? err.response : undefined;
    return toolResult(name, request, res, err);
  }
}

const SKILL_URI = "skill://saga-gateway";
const SKILL_PATH = fileURLToPath(new URL("../skills/saga-gateway/SKILL.md", import.meta.url));

export function createServer(): McpServer {
  const server = new McpServer({ name: "saga-gateway-skill", version: "0.2.0" });

  server.registerResource(
    "saga-gateway-skill",
    SKILL_URI,
    {
      title: "Saga Gateway Skill",
      description: "Panduan pemakaian tool, kontrak payload, guard, dan alur verifikasi.",
      mimeType: "text/markdown",
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: "text/markdown", text: await readFile(SKILL_PATH, "utf8") }],
    })
  );

  server.registerPrompt(
    "saga-gateway",
    { title: "Saga Gateway Skill", description: "Muat panduan skill Saga Gateway ke konteks." },
    async () => ({
      messages: [{ role: "user", content: { type: "text", text: await readFile(SKILL_PATH, "utf8") } }],
    })
  );

  server.registerTool(
    "get_api_key",
    {
      description:
        "Ambil API key Saga Gateway pakai nomor WA + password (untuk setup env SAGA_GATEWAY_API_KEY / header Authorization). Password tidak disimpan.",
      inputSchema: {
        phone_number: z.string().describe("Nomor WhatsApp akun Saga Gateway (08xx/628xx/+62)."),
        password: z.string().describe("Password akun Saga Gateway."),
      },
    },
    (args) =>
      runTool("get_api_key", { phone_number: args.phone_number, password: "***" }, async () => {
        const res = await new SagaClient("").login(args.phone_number, args.password);
        if (!isHttpMode() && typeof res.api_key === "string" && res.api_key) {
          cachedApiKey = res.api_key;
          res.api_key_cached = true;
        }
        return res;
      })
  );

  server.registerTool(
    "scan_whatsapp",
    {
      description:
        "Tautkan nomor WhatsApp ke gateway (QR atau pairing code). Untuk mode qr, gambar QR (data URL) disimpan sebagai PNG dan field code diganti path file. Setelah scan/pairing, cek status dengan get_session_statistic.",
      inputSchema: {
        mode: z.enum(["qr", "pairing"]).describe("qr = scan gambar, pairing = kode 8 digit."),
        save_path: z.string().optional().describe("Path file PNG untuk QR. Default: <temp>/saga-gateway-qr.png"),
        ascii: z.boolean().optional().describe("Sertakan QR versi teks (default true) agar bisa dibaca langsung di chat."),
      },
    },
    async (args, extra) => {
      let qrPng = "";
      const result = await runTool("scan_whatsapp", { mode: args.mode }, async () => {
        const res = await clientFor(extra).scanWhatsApp(args.mode);
        if (args.mode === "qr" && typeof res.code === "string" && res.code.startsWith("data:image")) {
          const dataUrl = res.code;
          try {
            qrPng = decodeDataUrl(dataUrl).toString("base64");
          } catch (err) {
            res.qr_image_error = err instanceof Error ? err.message : String(err);
          }
          try {
            const path = await saveDataUrl(dataUrl, args.save_path);
            if (isHttpMode()) {
              // path ada di server, bukan di mesin user
              res.qr_saved_to_server = path;
              res.code = "image";
            } else {
              res.qr_saved_to = path;
              res.code = `saved:${path}`;
            }
          } catch (err) {
            res.qr_save_error = err instanceof Error ? err.message : String(err);
          }
          if (args.ascii !== false) {
            try {
              res.qr_ascii = qrToAscii(decodeDataUrl(dataUrl));
            } catch (err) {
              res.qr_ascii_error = err instanceof Error ? err.message : String(err);
            }
          }
        }
        return res;
      });
      // image block: client yang mendukung bisa render QR langsung di chat
      if (qrPng) result.content.push({ type: "image", data: qrPng, mimeType: "image/png" });
      return result;
    }
  );

  server.registerTool(
    "close_whatsapp",
    {
      description:
        "Putuskan koneksi WhatsApp dari gateway tanpa menghapus data (kontak, log, reminder tetap aman). Untuk memakai nomor lagi: scan_whatsapp dari awal.",
      inputSchema: {},
    },
    (_args, extra) => runTool("close_whatsapp", undefined, () => clientFor(extra).closeWhatsApp())
  );

  server.registerTool(
    "check_whatsapp_number",
    {
      description: "Cek apakah nomor terdaftar di WhatsApp (preflight sebelum kirim).",
      inputSchema: { phone_number: z.string().describe("Nomor yang dicek (08xx/628xx/+62).") },
    },
    (args, extra) =>
      runTool("check_whatsapp_number", { phone_number: args.phone_number }, () =>
        clientFor(extra).checkRegisteredWA(args.phone_number)
      )
  );

  server.registerTool(
    "send_whatsapp",
    {
      description:
        "Kirim pesan WhatsApp ke satu kontak via Saga Gateway (text, image, document). Preflight: cek nomor WA terdaftar dulu (kecuali JID grup). Respons 200 = masuk antrean (bukan pasti terkirim).",
      inputSchema: {
        type: z.enum(["text", "image", "document"]).default("text"),
        to: z.string().describe("Nomor tujuan (08xx/628xx/+62) atau JID grup."),
        text: z.string().optional().describe("Isi pesan (type=text). Mendukung {name} dan metadata key."),
        url: z.string().optional().describe("URL media hasil upload_media (type=image|document)."),
        caption: z.string().optional().describe("Caption media, opsional."),
        metadata: z.record(z.string(), z.unknown()).optional().describe("Key-value untuk placeholder {key}."),
      },
    },
    (args, extra) =>
      runTool("send_whatsapp", { ...args, url: args.url ?? "" }, async () => {
        const client = clientFor(extra);
        const to = String(args.to ?? "").trim();
        if (!to.endsWith("@g.us")) {
          const check = await client.checkRegisteredWA(to);
          const msg = String(check.message ?? "");
          const registered = /registered/i.test(msg) && !/not registered|belum/i.test(msg);
          if (!registered) {
            throw new Error(`Nomor tidak terdaftar di WhatsApp: ${to}. ${msg || "check-registered-whatsapp gagal"}`);
          }
        }

        const payload: Json = { to: args.to };
        if (args.type === "text") {
          payload.type = "text";
          if (args.text) payload.text = args.text;
        } else {
          payload.type = "media";
          payload.mediaType = args.type;
          if (args.url) payload.url = args.url;
          if (args.caption !== undefined) payload.caption = args.caption;
        }
        if (args.metadata !== undefined) payload.metadata = args.metadata;
        return client.send(payload);
      })
  );

  server.registerTool(
    "upload_media",
    {
      description:
        "Upload file lokal ke file management Saga Gateway (POST /media) dan dapatkan url untuk send_whatsapp image/document. Butuh paket Premium/Enterprise.",
      inputSchema: {
        file_path: z.string().optional().describe("Path absolut file lokal (mode lokal/stdio)."),
        file_base64: z.string().optional().describe("Isi file dalam base64 (mode remote: server tidak bisa membaca disk user)."),
        filename: z.string().optional().describe("Nama file media. Default: nama dari file_path atau upload.bin."),
      },
    },
    (args, extra) =>
      runTool(
        "upload_media",
        {
          file_path: args.file_path ?? "",
          file_base64: args.file_base64 ? `<${args.file_base64.length} chars base64>` : "",
          filename: args.filename ?? "",
        },
        async () => {
          let data: Buffer;
          let filename = args.filename?.trim() ?? "";
          if (args.file_base64) {
            data = Buffer.from(args.file_base64, "base64");
            filename ||= "upload.bin";
          } else if (args.file_path) {
            data = await readFile(args.file_path);
            filename ||= basename(args.file_path);
          } else {
            throw new Error("isi salah satu: file_path (lokal) atau file_base64 (remote)");
          }
          if (data.length === 0) throw new Error("file kosong atau base64 tidak valid");
          return clientFor(extra).uploadMedia(data, filename);
        }
      )
  );

  server.registerTool(
    "get_session_statistic",
    {
      description: "Cek status device/session saga-gateway (status_device open/close/connecting, dll).",
      inputSchema: {},
    },
    (_args, extra) => runTool("get_session_statistic", undefined, () => clientFor(extra).statistic())
  );

  server.registerTool(
    "get_message_logs",
    {
      description: "Ambil message logs untuk verifikasi hasil kirim.",
      inputSchema: {
        q: z.string().optional().describe("Filter isi/nomor pesan (opsional)."),
        direction: z.string().optional().describe("outgoing | incoming | all"),
        limit: z.number().int().positive().max(100).optional().describe("Batas hasil (default 20)."),
      },
    },
    (args, extra) =>
      runTool("get_message_logs", args, () => clientFor(extra).messageLogs(args.q ?? "", args.direction ?? "", args.limit ?? 20))
  );

  server.registerTool(
    "get_chat_contacts",
    {
      description: "Ambil daftar kontak/nomor yang pernah chat di sesi WhatsApp ini (live chat inbox).",
      inputSchema: {},
    },
    (_args, extra) => runTool("get_chat_contacts", undefined, () => clientFor(extra).chatContacts())
  );

  server.registerTool(
    "get_chat_history",
    {
      description: "Ambil riwayat chat dengan satu nomor (live chat). Berguna untuk cek konteks sebelum kirim.",
      inputSchema: {
        to: z.string().describe("Nomor tujuan (contoh: 628123456789)."),
        limit: z.number().int().positive().max(200).optional().describe("Jumlah pesan terakhir (default 20, maks 200)."),
      },
    },
    (args, extra) =>
      runTool("get_chat_history", args, () => clientFor(extra).chatHistory(args.to, args.limit ?? 20))
  );

  server.registerTool(
    "list_reminders",
    {
      description: "Ambil daftar reminder WhatsApp milik sesi ini.",
      inputSchema: {
        page: z.number().int().positive().optional().describe("Halaman (default 1)."),
        limit: z.number().int().positive().max(100).optional().describe("Jumlah per halaman (default 20)."),
        q: z.string().optional().describe("Filter pencarian (opsional)."),
      },
    },
    (args, extra) =>
      runTool("list_reminders", args, () => clientFor(extra).listReminders(args.page ?? 1, args.limit ?? 20, args.q ?? ""))
  );

  server.registerTool(
    "create_reminder",
    {
      description:
        "Buat reminder WhatsApp (jadwal kirim pesan). Untuk media, upload dulu via upload_media lalu isi url+mediaType.",
      inputSchema: {
        title: z.string().describe("Judul reminder."),
        contacts: z.array(z.string()).min(1).max(250).describe("Daftar nomor tujuan."),
        type: z.enum(["text", "media"]).optional().describe("Jenis pesan. Default: text."),
        message: z.string().optional().describe("Isi pesan (wajib untuk type text)."),
        url: z.string().optional().describe("URL media (wajib untuk type media)."),
        mediaType: z.enum(["document", "image", "video"]).optional().describe("Tipe media (wajib untuk type media)."),
        schedule_type: z.enum(["once", "daily", "weekly", "monthly"]).describe("Tipe jadwal."),
        schedule_time: z.string().describe("Waktu jadwal (ISO/date-time string)."),
        is_active: z.boolean().optional().describe("Aktifkan reminder. Default: true."),
        timezone: z.string().describe("Timezone, contoh: Asia/Jakarta."),
        reply_gated_max_in_flight: z.number().int().min(1).max(50).optional().describe("Slot paralel reply-gated (opsional)."),
        metadata: z.record(z.string(), z.string()).optional().describe("Placeholder {key} untuk message (opsional)."),
      },
    },
    (args, extra) => {
      const payload: Json = {
        title: args.title,
        contacts: args.contacts,
        type: args.type ?? "text",
        schedule_type: args.schedule_type,
        schedule_time: args.schedule_time,
        is_active: args.is_active ?? true,
        timezone: args.timezone,
      };
      if (args.message !== undefined) payload.message = args.message;
      if (args.url !== undefined) payload.url = args.url;
      if (args.mediaType !== undefined) payload.mediaType = args.mediaType;
      if (args.reply_gated_max_in_flight !== undefined) payload.reply_gated_max_in_flight = args.reply_gated_max_in_flight;
      if (args.metadata !== undefined) payload.metadata = args.metadata;
      return runTool("create_reminder", { ...payload, contacts: `[${args.contacts.length} nomor]` }, () =>
        clientFor(extra).createReminder(payload)
      );
    }
  );
  return server;
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  if (req.method !== "POST") return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : undefined;
}

async function startHttp() {
  const addr = process.env.MCP_ADDR?.trim() || ":8080";
  const port = Number(addr.slice(addr.lastIndexOf(":") + 1));

  const httpServer = createHttpServer(async (req, res) => {
    const path = (req.url ?? "/").split("?")[0];
    if (path === "/health") {
      res.writeHead(200, { "Content-Type": "text/plain" }).end("ok");
      return;
    }
    if (path !== "/") {
      res.writeHead(404).end();
      return;
    }
    try {
      const server = createServer();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, await readBody(req));
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null }));
    }
  });

  await new Promise<void>((resolve) => httpServer.listen(port, resolve));
  console.error(`MCP HTTP (streamable) listening on ${addr}`);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      httpServer.close(() => process.exit(0));
      setTimeout(() => process.exit(1), 5000).unref();
    });
  }
}

if (isHttpMode()) {
  await startHttp();
} else {
  await createServer().connect(new StdioServerTransport());
}
