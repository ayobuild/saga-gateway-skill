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

## Alur Pakai (end-to-end)

```mermaid
flowchart TD
  A([Mulai]) --> B{Sudah punya akun Saga Gateway + nomor WA?}
  B -- belum --> B1[Daftar / login di https://saga-gateway.id]
  B1 --> C
  B -- sudah --> C[Registrasi MCP di client]
  C --> D[Panggil get_api_key: nomor WA + password]
  D --> E[Simpan API key ke env / header, restart client]
  E --> F[scan_whatsapp: QR atau pairing]
  F --> G[get_session_statistic: status open]
  G --> H{Nomor tujuan valid?}
  H -- cek --> H1[check_whatsapp_number]
  H1 --> I
  H -- langsung --> I{Kirim media?}
  I -- ya --> J[upload_media: dapat url]
  I -- tidak --> K[send_whatsapp]
  J --> K
  K --> L[get_message_logs: verifikasi pending/success/failed]
```

| # | Yang kamu lakukan | Tool | Hasil |
|---|---|---|---|
| 0 | Punya akun + nomor WA aktif di Saga Gateway | - | kredensial login |
| 1 | Daftarkan MCP di client (remote atau lokal) | - | tool `saga-gateway` muncul |
| 2 | Minta agent ambil API key | `get_api_key` | `api_key` |
| 3 | Simpan key ke env/header, restart client | - | semua tool bisa dipakai |
| 4 | Cek device sudah konek | `get_session_statistic` | `status_device: open` |
| 5 | Belum konek? tautkan nomor WA | `scan_whatsapp` (`qr`/`pairing`) | scan QR PNG / kode 8 digit, lalu ulangi cek sampai `open` |
| 6 | (Opsional) cek nomor tujuan | `check_whatsapp_number` | terdaftar / tidak |
| 7 | (Media) upload file lokal | `upload_media` | `url` |
| 8 | Kirim pesan | `send_whatsapp` | masuk antrean |
| 9 | Verifikasi | `get_message_logs` | `pending`/`success`/`failed` |

Setelah daftar MCP, kamu cukup bicara natural ke agent:

- "Ambil API key Saga Gateway, nomor 628xxx, password xxx."
- "Tautkan WhatsApp pakai pairing code."
- "Cek status session WhatsApp."
- "Kirim WA ke 628xxx: Halo, ini test."

Agent membaca `skills/saga-gateway/SKILL.md` lalu memilih tool sendiri.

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
| `scan_whatsapp` | Tautkan nomor WA (QR / pairing code); QR disimpan sebagai PNG + teks ASCII | write |
| `close_whatsapp` | Putuskan koneksi WA dari gateway (data tetap aman) | write |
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

Format umum (Claude Desktop / Cursor / dll):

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

OpenCode (`~/.config/opencode/opencode.jsonc`) memakai key `mcp`:

```jsonc
"mcp": {
  "servers": {
    "saga-gateway": {
      "type": "local",
      "command": ["node", "/absolute/path/ke/saga-gateway-skill/dist/index.js"],
      "environment": { "SAGA_GATEWAY_API_KEY": "api-key-kamu" },
      "enabled": true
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

Di OpenCode:

```jsonc
"mcp": {
  "servers": {
    "saga-gateway": {
      "type": "remote",
      "url": "https://mcp.saga-gateway.id/mcp",
      "headers": { "Authorization": "Bearer api-key-kamu" },
      "enabled": true
    }
  }
}
```

`Authorization: Bearer <api_key>` dibaca per request; satu server bisa melayani banyak user.
Deploy domain (`mcp.saga-gateway.id`) + TLS adalah infra di luar repo ini.

## Skill (untuk AI Agent)

```text
skills/saga-gateway/SKILL.md
```

Berisi panduan pemakaian tool, format payload, guard, dan alur verifikasi.

## Troubleshooting

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| `401 Invalid Token` | API key salah atau akun berubah | panggil `get_api_key` lagi, update env/header |
| `SAGA_GATEWAY_API_KEY wajib` | key belum di-set | set env / `Authorization` lalu restart |
| `403` di `upload_media` | paket Free | upgrade ke Premium/Enterprise |
| `422` saat kirim | payload salah | cek `type`, `to`, `text`/`url` |
| device `close`/`connecting` | nomor WA belum tertaut | `scan_whatsapp` lalu cek statistik |
| kirim `200` tapi tidak diterima | masih antrean | cek `get_message_logs` sebelum retry |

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
