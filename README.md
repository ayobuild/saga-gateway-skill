# Saga Gateway Skill

Penghubung antara AI (OpenCode, Claude Desktop, Cursor, dll) dan **Saga Gateway** (layanan WhatsApp API).
Dengan ini AI bisa mengecek WhatsApp, menautkan nomor, dan mengirim pesan lewat obrolan biasa.

> Alamat server sudah ditanam: `https://api.saga-gateway.id`

## Untuk user: cara paling gampang

Kalau memakai server resmi, kamu **tidak perlu mengunduh atau menginstal apa pun**. Cukup daftarkan alamat server di aplikasi AI kamu:

```json
{
  "mcpServers": {
    "saga-gateway": {
      "type": "remote",
      "url": "https://mcp.saga-gateway.id",
      "headers": { "Authorization": "Bearer api-key-kamu" }
    }
  }
}
```

Belum punya API key? Minta AI memanggil `get_api_key` (cukup nomor WhatsApp + password).
Di mode lokal, key langsung aktif untuk langkah berikutnya. Di mode online, tempel key di bagian `Authorization` lalu sambungkan ulang.

> MCP itu standar yang membuat AI bisa memakai "tool" tambahan. Kamu tidak perlu memahami detailnya untuk memakainya.

## Alur pemakaian

```mermaid
flowchart TD
  A([Mulai]) --> B{Punya akun Saga Gateway?}
  B -- belum --> B1[Daftar di https://saga-gateway.id]
  B1 --> C
  B -- sudah --> C[Daftarkan server di aplikasi AI]
  C --> D{Sudah punya API key?}
  D -- belum --> D1[Minta AI ambil key: nomor WA + password]
  D1 --> E[Key aktif: lokal otomatis, online tempel di pengaturan]
  D -- sudah --> E
  E --> F{Apakah AI bisa mengirim WhatsApp?}
  F -- belum --> F1[Cek koneksi: kalau belum tersambung, scan QR atau pairing]
  F1 --> G
  F -- sudah --> G[Pakai: kirim pesan (auto cek nomor), cek laporan]
```

| # | Yang kamu lakukan | Hasil |
|---|---|---|
| 0 | Punya akun Saga Gateway + nomor WhatsApp aktif | Bisa masuk |
| 1 | Daftarkan server di aplikasi AI | AI melihat menu `saga-gateway` |
| 2 | Ambil API key (kalau belum ada) | Key tersimpan di pengaturan |
| 3 | Cek koneksi WhatsApp | Kalau belum nyambung: scan QR atau masukkan kode pairing |
| 4 | Cek nomor tujuan (wajib) | Otomatis saat kirim; bisa juga manual dengan `check_whatsapp_number` |
| 5 | Kirim pesan (teks, gambar, dokumen) | Pesan masuk antrean |
| 6 | Cek laporan pengiriman | Tahu status: pending / berhasil / gagal |

Setelah terpasang, cukup bicara biasa ke AI:

- "Cek status WhatsApp saya."
- "Tautkan WhatsApp pakai pairing code."
- "Kirim WA ke 628xxx: Halo, ini tes."
- "Pesan tadi sudah terkirim belum?"

## Tool yang tersedia

| Tool | Gampangnya | Jenis |
|---|---|---|
| `get_api_key` | Ambil API key pakai nomor WA + password | setup |
| `scan_whatsapp` | Tautkan nomor WA (scan QR atau kode pairing) | aksi |
| `close_whatsapp` | Putuskan koneksi WA (data tetap aman) | aksi |
| `check_whatsapp_number` | Cek nomor punya WhatsApp atau tidak | baca |
| `upload_media` | Unggah file dulu supaya bisa dikirim sebagai gambar/dokumen | aksi |
| `send_whatsapp` | Kirim pesan ke satu kontak | aksi |
| `get_session_statistic` | Cek WhatsApp tersambung atau belum | baca |
| `get_message_logs` | Cek laporan pesan yang dikirim | baca |

Hal penting:
- `upload_media` di mode lokal memakai `file_path`; di mode remote kirim isi file sebagai `file_base64` + `filename` (server tidak bisa membaca file di laptop user).
- Pesan "berhasil dikirim" dari server berarti **masuk antrean**, belum tentu sudah diterima HP tujuan.
- Tidak ada penanda anti-kirim-ganda. Kalau ragu, cek laporan dulu sebelum kirim ulang.
- `upload_media` butuh paket Premium/Enterprise.

## Untuk yang mau menjalankan sendiri (developer)

### Prasyarat

- Node.js 20+ atau Bun 1.x
- Akun Saga Gateway
- Aplikasi AI yang bisa memakai MCP (OpenCode, Claude Desktop, Cursor, dll)

### Pasang dari kode

```bash
git clone https://github.com/ayobuild/saga-gateway-skill.git saga-gateway-skill
cd saga-gateway-skill
npm install
npm run build
```

Jalankan di laptop: `node dist/index.js` (mode lokal) atau `npm run dev`.

Kalau sudah dipublikasikan ke npm: `npx saga-gateway-skill`.

### Jalankan dengan Docker

```bash
docker compose up -d --build
```

Container memakai mode online di port 8080, dipublikasikan di `8081` (port `8080` host dipakai project landing). Cek server hidup: `curl http://localhost:8081/health`.
Lihat log: `docker compose logs -f mcp`. Hentikan: `docker compose down`.

### Daftarkan di aplikasi AI

Mode lokal (format umum):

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

Di OpenCode (`~/.config/opencode/opencode.jsonc`) bentuknya:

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

### Mode server online (HTTP)

Kalau mau dipasang sebagai layanan tetap (mis. di `mcp.saga-gateway.id`):

```bash
MCP_TRANSPORT=http MCP_ADDR=:8080 node dist/index.js
```

Pengaturan:
- `MCP_TRANSPORT=http` — aktifkan mode online (default: lokal)
- `MCP_ADDR` — alamat/port (default `:8080`)
- `SAGA_GATEWAY_API_KEY` — opsional; user bisa mengirim key sendiri per permintaan

Di sisi user, cukup daftarkan alamatnya:

```jsonc
"mcp": {
  "servers": {
    "saga-gateway": {
      "type": "remote",
      "url": "https://mcp.saga-gateway.id",
      "headers": { "Authorization": "Bearer api-key-kamu" },
      "enabled": true
    }
  }
}
```

Setiap permintaan membawa API key user sendiri, jadi satu server bisa melayani banyak user.

Endpoint MCP ada di root domain (`/`), bukan `/mcp`.

Beberapa nomor WhatsApp dalam satu aplikasi AI: daftarkan satu entry MCP per nomor (masing-masing dengan API key sendiri). Satu entry = satu nomor.
Pembuatan domain + sertifikat HTTPS adalah pekerjaan di luar repo ini.

## Kalau ada masalah

| Yang terlihat | Kemungkinan | Solusi |
|---|---|---|
| `401 Invalid Token` | API key salah atau berubah | Ambil key lagi lewat `get_api_key` |
| `SAGA_GATEWAY_API_KEY wajib` | Key belum diisi | Jalankan `get_api_key` (lokal) atau isi header lalu sambungkan ulang |
| `403` saat upload media | Paket Free | Naikkan ke Premium/Enterprise |
| `422` saat kirim | Isian pesan tidak lengkap/salah | Cek tujuan, tipe, dan isi pesan |
| WhatsApp `close`/`connecting` | Nomor belum tertaut | Scan QR atau pairing, lalu cek lagi |
| Terkirim `200` tapi belum sampai | Masih antrean | Cek `get_message_logs` sebelum kirim ulang |

## Keamanan

- Jangan menyimpan atau membagikan API key di tempat umum.
- Password hanya dipakai sekali saat mengambil API key.
- Batasi akses tool yang bisa mengirim pesan atau menautkan perangkat.

## Cocok untuk siapa

Cocok:
- User AI yang ingin mengoperasikan WhatsApp lewat obrolan AI.
- Tim operasional/CS yang butuh kirim dan cek cepat.

Kurang cocok:
- Integrasi penuh ke aplikasi produksi → pakai API Saga Gateway langsung.
- User awam tanpa aplikasi AI yang mendukung MCP → lebih cocok dashboard resmi.

## Skill untuk AI agent

Panduan lengkap pemakaian tool untuk AI ada di `skills/saga-gateway/SKILL.md`.
Server juga menyediakannya lewat MCP: resource `skill://saga-gateway` dan prompt `saga-gateway` (bisa dipanggil client sebagai perintah).

## Lisensi

[MIT](./LICENSE)
