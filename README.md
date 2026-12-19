# Saga Gateway Skill

MCP server lokal untuk **Saga Gateway (WhatsApp API)**.
Biar AI agent (OpenCode / Claude Desktop / Cursor / dll) bisa kirim dan cek WhatsApp langsung lewat tool, tanpa bikin backend integrasi tambahan.

> Jalan di **laptop user** (stdio MCP), hemat setup server integrasi. Butuh API key Saga Gateway saja (base URL sudah ditanam).

## About

Saga Gateway Skill adalah MCP server (stdio) yang menjembatani AI agent dengan Saga Gateway WhatsApp API (`https://api.saga-gateway.id`).
Cocok untuk user yang mau operasi WhatsApp dari chat AI: ambil API key, cek nomor terdaftar, kirim pesan, cek status session, dan verifikasi message log.

- **Mode**: lokal/stdio (bukan service publik)
- **Auth**: `SAGA_GATEWAY_API_KEY` saja (bisa diambil lewat tool `get_api_key` dengan nomor WA + password)
- **Distribusi**: source-only (clone + `go build`)

## Isi Repo

- `main.go` — MCP server (`saga-gateway-skill`) + registrasi tool
- `client.go` — HTTP client ke Saga Gateway API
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

## Prasyarat

- Go 1.25+ (untuk build dari source)
- Akun/API Saga Gateway
- MCP client yang support stdio (OpenCode, Claude Desktop, Cursor, dll)

## Install (source)

### 1. Clone / download
```bash
git clone <REPO_URL> saga-gateway-skill
cd saga-gateway-skill
```
Atau download ZIP source lalu extract.

### 2. Set API key
Set env (pilih salah satu):
- **Config MCP** (disarankan): isi `env.SAGA_GATEWAY_API_KEY` di config client (lihat contoh di bawah).
- **Shell global**: `export SAGA_GATEWAY_API_KEY=api-key-kamu` (masukkan ke `~/.zshrc` / `~/.bashrc`).

Belum punya API key: jalankan server dulu (tanpa key), panggil tool `get_api_key` (nomor WA + password), lalu set key-nya dan restart MCP client.

Belum punya API key? Bisa ambil lewat tool `get_api_key` (input nomor WA + password), lalu simpan ke env.

### 3. Build binary
```bash
mkdir -p build
go build -o build/saga-gateway-skill .
```
Binary hasil build: `./build/saga-gateway-skill`.

> Alternatif (setelah repo dipublish): `go install <MODULE_PATH>@latest` lalu pakai binary `saga-gateway-skill` dari `$GOBIN`.

## Daftarkan ke MCP Client

Server jalan lokal via stdio. Contoh config (sesuaikan format client kamu):

```json
{
  "mcpServers": {
    "saga-gateway": {
      "command": "/absolute/path/ke/saga-gateway-skill",
      "env": {
        "SAGA_GATEWAY_API_KEY": "api-key-kamu"
      }
    }
  }
}
```
Ganti `command` dengan path absolut binary hasil build/install (mis. `.../saga-gateway-skill/build/saga-gateway-skill`). Restart MCP client setelah config.

## Cara Pakai (contoh prompt)

- "Cek status session WhatsApp Saga Gateway."
- "Kirim WA text ke 62812xxx dengan pesan: Halo, ini test."
- "Cek message log outgoing terakhir untuk 62812xxx."

Alur aman yang disarankan:
1. `get_session_statistic` → pastikan device `open`
2. `send_whatsapp`
3. `get_message_logs` → verifikasi `pending/success/failed`

## Skill (untuk AI Agent)

Skill ada di:
```text
skills/saga-gateway/SKILL.md
```

Berisi panduan pemakaian tool, format payload, guard, dan alur verifikasi. Paketkan bersama MCP ini supaya agent tidak salah pakai (mis. retry buta / salah format broadcast).

## Catatan Keamanan

- Jangan commit API key.
- Simpan key di env/config lokal.
- Batasi akses write tool (`send_whatsapp`) sesuai kebutuhan.

## Kapan Cocok / Tidak

Cocok:
- User AI agent/power user yang ingin operasi WA lewat chat AI.
- Tim ops/CS yang butuh kirim/cek cepat tanpa bikin integrasi backend.

Kurang cocok:
- Integrasi produk/backend produksi penuh → pakai API Saga Gateway langsung.
- User awam non-teknis tanpa MCP client → lebih cocok dashboard/UI/no-code.

## Lisensi

[MIT](./LICENSE)
