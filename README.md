# Saga Gateway Skill

MCP server untuk **Saga Gateway (WhatsApp API)**.
Biar AI agent (OpenCode / Claude Desktop / Cursor / dll) bisa kirim dan cek WhatsApp langsung lewat tool, tanpa bikin backend integrasi tambahan.

> Jalan di **laptop user** (stdio MCP) atau sebagai **service remote** (HTTP MCP). Base URL sudah ditanam: `https://api.saga-gateway.id`.

## About

Saga Gateway Skill adalah MCP server yang menjembatani AI agent dengan Saga Gateway WhatsApp API.
Cocok untuk operasi WhatsApp dari chat AI: ambil API key, tautkan nomor (QR/pairing), cek nomor terdaftar, kirim pesan, cek status session, dan verifikasi message log.

- **Runtime**: Node.js 20+ (TypeScript); Bun 1.x juga didukung
- **Mode**: lokal/stdio **atau** remote HTTP MCP (streamable)
- **Auth**: `SAGA_GATEWAY_API_KEY` saja (bisa diambil lewat tool `get_api_key` dengan nomor WA + password)

## Untuk User (paling simpel)

Kalau memakai server resmi, tidak perlu clone/build. Daftarkan MCP remote di client:

```json
{
  "mcpServers": {
    "saga-gateway": {
      "type": "remote",
      "url": "https://mcp.saga-gateway.id/mcp",
      "headers": { "Authorization": "Bearer api-key-kamu" }
    }
  }
}
```

Belum punya API key: panggil tool `get_api_key` (nomor WA + password), lalu isi key-nya di header dan restart client.
Bagian di bawah untuk yang mau self-host / develop.

## Isi Repo

- `src/index.ts` — MCP server + registrasi tool (stdio & HTTP)
- `src/client.ts` — HTTP client ke Saga Gateway API
- `src/qr.ts` — decode data URL QR jadi file PNG
- `skills/saga-gateway/SKILL.md` — skill/instruksi untuk AI agent

## Tool MCP

| Tool | Fungsi | Tipe |
|---|---|---|
| `get_api_key` | Ambil API key pakai nomor WA + password (setup awal) | auth |
| `scan_whatsapp` | Tautkan nomor WA (QR / pairing code); QR PNG disimpan ke file | write |
| `check_whatsapp_number` | Cek nomor terdaftar di WhatsApp (preflight) | read |
| `upload_media` | Upload file lokal ke file management gateway, dapat `url` | write |
| `send_whatsapp` | Kirim pesan WA ke satu kontak (text/image/document) | write |
| `get_session_statistic` | Cek status device/session gateway | read |
| `get_message_logs` | Cek log pesan untuk verifikasi | read |

Catatan penting:
- HTTP `200` dari `send_whatsapp` = **masuk antrean**, bukan jaminan terkirim.
- Tidak ada idempotency key; jangan retry buta, cek log dulu.
- `upload_media` butuh paket Premium/Enterprise.

## Prasyarat

- Node.js 20+ atau Bun 1.x (kalau self-host)
- Akun/API Saga Gateway
- MCP client yang support stdio atau HTTP (OpenCode, Claude Desktop, Cursor, dll)

## Install (source)

```bash
git clone <REPO_URL> saga-gateway-skill
cd saga-gateway-skill
npm install
npm run build
```

Jalankan lokal: `node dist/index.js` (stdio) atau `npm run dev`.

## Daftarkan ke MCP Client

### Stdio (lokal)

```json
{
  "mcpServers": {
    "saga-gateway": {
      "command": "node",
      "args": ["/absolute/path/ke/saga-gateway-skill/dist/index.js"],
      "env": { "SAGA_GATEWAY_API_KEY": "api-key-kamu" }
    }
  }
}
```

### Remote (HTTP MCP)

Jalankan server:

```bash
MCP_TRANSPORT=http MCP_ADDR=:8080 node dist/index.js
```

Env:
- `MCP_TRANSPORT=http` — aktifkan mode HTTP (default: stdio)
- `MCP_ADDR` — alamat listen (default `:8080`)
- `SAGA_GATEWAY_API_KEY` — opsional di server; user bisa kirim per request

Client cukup daftarkan URL:

```json
{
  "mcpServers": {
    "saga-gateway": {
      "type": "remote",
      "url": "https://mcp.saga-gateway.id/mcp",
      "headers": { "Authorization": "Bearer api-key-kamu" }
    }
  }
}
```

`Authorization: Bearer <api_key>` dibaca per request; satu server bisa melayani banyak user.
Deploy domain (`mcp.saga-gateway.id`) + TLS adalah infra di luar repo ini.

## Cara Pakai (contoh prompt)

- "Cek status session WhatsApp Saga Gateway."
- "Tautkan nomor WA pakai pairing code."
- "Kirim WA text ke 62812xxx dengan pesan: Halo, ini test."
- "Cek message log outgoing terakhir untuk 62812xxx."

Alur aman yang disarankan:
1. `get_session_statistic` → pastikan device `open`
2. (opsional) `check_whatsapp_number`
3. untuk media: `upload_media` → dapat `url`
4. `send_whatsapp`
5. `get_message_logs` → verifikasi `pending/success/failed`

## Skill (untuk AI Agent)

```text
skills/saga-gateway/SKILL.md
```

Berisi panduan pemakaian tool, format payload, guard, dan alur verifikasi.

## Catatan Keamanan

- Jangan commit API key.
- Simpan key di env/config lokal.
- Batasi akses write tool (`send_whatsapp`, `scan_whatsapp`, `upload_media`) sesuai kebutuhan.

## Kapan Cocok / Tidak

Cocok:
- User AI agent/power user yang ingin operasi WA lewat chat AI.
- Tim ops/CS yang butuh kirim/cek cepat tanpa bikin integrasi backend.

Kurang cocok:
- Integrasi produk/backend produksi penuh → pakai API Saga Gateway langsung.
- User awam non-teknis tanpa MCP client → lebih cocok dashboard/UI/no-code.

## Lisensi

[MIT](./LICENSE)
