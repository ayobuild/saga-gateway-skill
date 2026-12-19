---
name: saga-gateway
description: Gunakan saat user ingin kirim/cek WhatsApp lewat Saga Gateway via MCP tool lokal (send_whatsapp, get_session_statistic, get_message_logs), setup integrasi, atau debug pesan pending/gagal. Berisi kontrak payload, guard aman, dan alur verifikasi.
---

# Saga Gateway Skill

Skill untuk pakai **Saga Gateway MCP** (server MCP lokal di repo ini) agar AI agent bisa kirim dan verifikasi WhatsApp lewat Saga Gateway.

## Kapan dipakai
- User minta kirim pesan WhatsApp lewat Saga Gateway.
- Cek status device/session gateway.
- Cek log pesan keluar/masuk untuk verifikasi.
- Setup agent/AI supaya bisa pakai Saga Gateway tanpa bikin backend tambahan.

## Cara jalan (lokal)
- MCP server ini **jalan di laptop user** (stdio), dipanggil oleh MCP client (OpenCode/Claude/Cursor).
- Bukan layanan publik yang harus di-deploy terpisah.
- Yang tetap harus tersedia: API key + session WhatsApp gateway aktif.

## Env
- `SAGA_GATEWAY_API_KEY` (wajib untuk tool kirim/cek/log/statistik; boleh kosong saat bootstrap `get_api_key`)
- Set via env MCP client / shell global (`export`), bukan file `.env` manual.
- Base URL ditanam: `https://api.saga-gateway.id`
- Timeout ditanam: 30 detik

## Tool MCP yang tersedia
1. `get_api_key` (auth/setup)
   - Ambil API key dari nomor WA + password. Param: `phone_number`, `password`.
   - Gunakan untuk setup awal; simpan hasil `api_key` ke env `SAGA_GATEWAY_API_KEY`, lalu restart MCP client/server.
2. `scan_whatsapp` (write, butuh API key)
   - Tautkan nomor WA ke gateway. Param: `mode` (`qr` | `pairing`), opsional `save_path`.
   - `qr` → response berisi QR (data URL); otomatis didecode dan disimpan sebagai PNG, field `code` diganti `saved:<path>` (`qr_saved_to`). Default path: `<temp>/saga-gateway-qr.png`. User tinggal buka file PNG itu untuk scan.
   - `pairing` → kode 8 digit untuk ditautkan via nomor telepon.
   - Setelah scan/pairing, tunggu lalu cek `get_session_statistic`.
3. `check_whatsapp_number` (read, butuh API key)
   - Preflight: cek nomor terdaftar di WhatsApp. Param: `phone_number`.
   - Endpoint: `GET /contacts/check-registered-whatsapp?to=...`
4. `get_session_statistic` (read, butuh API key)
   - Cek status device/session. Pastikan `status_device` = `open` sebelum kirim.
5. `get_message_logs` (read, butuh API key)
   - Verifikasi hasil kirim. Param: `q`, `direction` (`incoming|outgoing`), `limit`.
6. `send_whatsapp` (write, butuh API key)
   - Kirim pesan WA. Param utama:
     - `type`: `text` | `media` | `vcard`
     - `to`: nomor tujuan (`08xx`/`628xx`/`+62`) atau JID grup (`...@g.us`) untuk kirim 1 tujuan
     - `text`: isi pesan (support placeholder `{name}` / `{key}`)
     - `url`, `mediaType` (`image|video|document|audio`), `caption` (wajib ada saat media, boleh string kosong)
     - `contactName`, `contactPhone` untuk vcard
     - `isBroadcast`: `true` untuk blast
     - `senderNumbers`: daftar nomor tujuan blast (1-250), pakai ini saat broadcast (jangan pakai `to`)
     - `metadata`: object untuk isi placeholder

## Contoh payload tool

### Text
```json
{"type":"text","to":"6281234567890","text":"Halo {name}, pesanan {order_id} siap.","metadata":{"name":"Budi","order_id":"INV-001"}}
```

### Media
```json
{"type":"media","to":"6281234567890","url":"https://contoh.com/file.jpg","mediaType":"image","caption":"Invoice {order_id}","metadata":{"order_id":"INV-001"}}
```

### VCard
```json
{"type":"vcard","to":"6281234567890","contactName":"CS Saga","contactPhone":"628111111111"}
```

### Broadcast
```json
{"type":"text","isBroadcast":true,"senderNumbers":["628111","628222"],"text":"Halo {name}","metadata":{"name":"Pelanggan"}}
```

## Konsep penting
- API key Saga Gateway tidak expired kecuali data akun diubah; simpan sekali di env.
- HTTP `200` = pesan **diterima & masuk antrean**, bukan jaminan sudah terkirim ke HP penerima.
- **Tidak ada idempotency key**. Retry bisa menyebabkan kirim dobel.
- Nomor bisa dinormalisasi gateway (`08xx`/`+62` -> `628xx`). JID grup dipakai apa adanya.
- Placeholder pakai `{name}` / `{key}` (bukan `{{name}}`).

## Guard wajib
- Jangan hardcode API key; pakai env.
- Sebelum kirim penting: cek `get_session_statistic` (device harus `open`).
- Jangan retry buta saat timeout/error jaringan; cek `get_message_logs` dulu (filter `q` nomor tujuan, `direction=outgoing`).
- Validasi nomor/input sebelum kirim.
- Blast: batasi jumlah, jangan loop tanpa jeda/rate control.
- Bedakan aksi read vs write; untuk aksi write sensitif, minta konfirmasi user.

## Alur aman kirim
1. `get_session_statistic` → pastikan `open`.
2. (opsional) `check_whatsapp_number` → pastikan nomor tujuan terdaftar WA.
3. `send_whatsapp` → kirim payload.
4. `get_message_logs` → cek status `pending/success/failed`.

## Error umum
- `422`: payload salah (field tidak sesuai, salah pakai `to` vs `senderNumbers`).
- `400/401`: auth/session/device/quota/tenant invalid.
- `200` tapi belum sampai: masih antrean/pending; cek message log.
