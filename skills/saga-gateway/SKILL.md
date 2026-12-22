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

## Cara jalan
- **Lokal (stdio)**: MCP server jalan di laptop user, dipanggil MCP client (OpenCode/Claude/Cursor).
- **Remote (HTTP MCP)**: server di-deploy (mis. `mcp.saga-gateway.id`), client cukup daftarkan URL + header `Authorization: Bearer <api_key>`. Tidak perlu binary.
- Yang tetap harus tersedia: API key + session WhatsApp gateway aktif.

## Env
- `SAGA_GATEWAY_API_KEY` (wajib untuk tool kirim/cek/log/statistik; boleh kosong saat bootstrap `get_api_key`)
- Set via env MCP client / shell global (`export`), bukan file `.env` manual.
- Base URL ditanam: `https://api.saga-gateway.id`
- Timeout ditanam: 30 detik

## Alur setup (setelah clone / install)

1. **Daftarkan MCP** ke client: stdio lokal (`command` + `env`) atau remote (`url` + header `Authorization`).
2. **Pastikan API key**:
   - Sudah punya key → set `SAGA_GATEWAY_API_KEY` / header, lalu pakai langsung.
   - Belum punya → panggil `get_api_key` (`phone_number`, `password`).
     - Mode lokal/stdio: key otomatis dipakai panggilan berikutnya (`api_key_cached: true`); simpan ke env bila ingin tetap ada setelah restart.
     - Mode online/HTTP: tempel key di header `Authorization` lalu sambungkan ulang.
   - Password hanya dipakai sekali; key tidak expired kecuali data akun diubah.
3. **Pastikan device konek**: `get_session_statistic` → cek `status_device`.
   - `open` → lanjut.
   - `close` / `connecting` / belum tertaut → `scan_whatsapp`:
     - `qr` → buka PNG hasil `qr_saved_to` lalu scan dari HP;
     - atau `pairing` → masukkan kode 8 digit di WhatsApp (Perangkat Tertaut → Tautkan dengan nomor telepon).
   - Ulangi `get_session_statistic` sampai `open` (butuh beberapa detik setelah scan).
4. **Siap dipakai**: (media: `upload_media`) → `send_whatsapp` → `get_message_logs`. Wajib: nomor WA dicek dulu — `send_whatsapp` otomatis cek (kecuali JID grup); `check_whatsapp_number` tetap bisa dipakai manual.

## Tool MCP yang tersedia

Urut sesuai alur pakai.

1. `get_api_key` (auth/setup)
   - Ambil API key dari nomor WA + password. Param: `phone_number`, `password`.
   - Hanya untuk bootstrap. Mode lokal: hasil `api_key` langsung aktif di proses yang berjalan. Mode online: kirim lewat header `Authorization` di request berikutnya.
2. `scan_whatsapp` (write, butuh API key)
   - Tautkan nomor WA ke gateway. Param: `mode` (`qr` | `pairing`), opsional `save_path`.
   - `qr` → response berisi QR (data URL); otomatis didecode dan disimpan sebagai PNG, field `code` diganti `saved:<path>` (`qr_saved_to`). Default path: `<temp>/saga-gateway-qr.png`.
   - `qr` juga mengembalikan `qr_ascii` (teks blok) agar QR bisa langsung ditampilkan di chat; matikan dengan `ascii: false`.
   - Response MCP memuat `image` block (PNG base64) selain teks; client yang mendukung bisa merender QR langsung. Bila tidak, pakai `qr_ascii`.
   - Mode remote/HTTP: field path bernama `qr_saved_to_server` (lokasi di server, bukan di mesin user); `code` = `image`.
   - `pairing` → kode 8 digit untuk ditautkan via nomor telepon.
   - Setelah scan/pairing, tunggu lalu cek `get_session_statistic`.
3. `get_session_statistic` (read, butuh API key)
   - Cek status device/session. Pastikan `status_device` = `open` sebelum kirim.
4. `check_whatsapp_number` (read, butuh API key)
   - Preflight: cek nomor terdaftar di WhatsApp. Param: `phone_number`.
   - Endpoint: `GET /contacts/check-registered-whatsapp?to=...`
5. `upload_media` (write, butuh API key)
   - Upload file ke file management gateway. Param: `file_path` (mode lokal) atau `file_base64` + `filename` (mode remote; server tidak bisa membaca disk user).
   - Endpoint: `POST /media` (multipart, field `file`). Hasil: `url`.
   - Wajib sebelum kirim `image`/`document`. Butuh paket Premium/Enterprise (`403` di paket Free).
   - Ekstensi yang diterima: csv, xls, xlsx, png, jpg, jpeg, pdf.
6. `send_whatsapp` (write, butuh API key)
   - Kirim pesan WA ke **satu kontak**. Sebelum kirim, otomatis cek nomor terdaftar WA (skip check untuk JID grup `@g.us`); gagal jika nomor tidak terdaftar. Param utama:
     - `type`: `text` | `image` | `document`
     - `to` (wajib): nomor tujuan (`08xx`/`628xx`/`+62`) atau JID grup (`...@g.us`)
     - `text`: isi pesan (support placeholder `{name}` / `{key}`)
     - `url` (hasil `upload_media`), `caption` (opsional) untuk `image`/`document`
     - `metadata`: object untuk isi placeholder
7. `get_message_logs` (read, butuh API key)
   - Verifikasi hasil kirim. Param: `q`, `direction` (`incoming|outgoing`), `limit`.
8. `close_whatsapp` (write, butuh API key)
   - Putuskan koneksi WhatsApp dari gateway tanpa menghapus data. Tanpa param.
   - Endpoint: `POST /whatsapp/close`. Untuk memakai nomor lagi: `scan_whatsapp` dari awal.
9. `get_chat_contacts` (read, butuh API key)
   - Ambil daftar kontak/nomor yang pernah chat (live chat inbox).
   - Endpoint: `GET /whatsapp/chat-contacts`.
10. `get_chat_history` (read, butuh API key)
    - Ambil riwayat chat dengan satu nomor.
    - Param: `to` (wajib), `limit` (default 20, maks 200).
    - Endpoint: `GET /whatsapp/chat-history?to=&limit=`.
11. `list_reminders` (read, butuh API key)
    - Ambil daftar reminder milik sesi.
    - Param: `page`, `limit`, `q`. Endpoint: `GET /reminders`.
12. `create_reminder` (write, butuh API key)
    - Buat reminder/jadwal kirim WhatsApp. Konfirmasi ke user sebelum create.
    - Endpoint: `POST /reminders`.
    - Field utama: `title`, `contacts[]`, `type` (`text`/`media`), `message`/`url`+`mediaType`, `schedule_type` (`once`/`daily`/`weekly`/`monthly`), `schedule_time` (ISO), `timezone`, `is_active`.

## Contoh payload tool

### Text
```json
{"type":"text","to":"6281234567890","text":"Halo {name}, pesanan {order_id} siap.","metadata":{"name":"Budi","order_id":"INV-001"}}
```

### Image / Document
Flow: `upload_media` (file lokal) → dapat `url` → `send_whatsapp`.
```json
{"type":"image","to":"6281234567890","url":"https://cdn.saga-gateway.id/media/brosur.jpg","caption":"Invoice {order_id}","metadata":{"order_id":"INV-001"}}
```

### Document
```json
{"type":"document","to":"6281234567890","url":"https://cdn.saga-gateway.id/media/invoice.pdf","caption":"Invoice {order_id}","metadata":{"order_id":"INV-001"}}
```

## Konsep penting
- API key Saga Gateway tidak expired kecuali data akun diubah; simpan sekali di env.
- HTTP `200` = pesan **diterima & masuk antrean**, bukan jaminan sudah terkirim ke HP penerima.
- **Tidak ada idempotency key**. Retry bisa menyebabkan kirim dobel.
- Nomor bisa dinormalisasi gateway (`08xx`/`+62` -> `628xx`). JID grup dipakai apa adanya.
- Placeholder pakai `{name}` / `{key}` (bukan `{{name}}`).

## Guard wajib
- Jangan hardcode API key; pakai env.
- Jangan minta nomor/password kalau `SAGA_GATEWAY_API_KEY` sudah ada; `get_api_key` hanya saat bootstrap.
- Sebelum kirim penting: cek `get_session_statistic` (device harus `open`). Jangan kirim saat `close`/`connecting`.
- Jangan retry buta saat timeout/error jaringan; cek `get_message_logs` dulu (filter `q` nomor tujuan, `direction=outgoing`).
- Validasi nomor/input sebelum kirim.
- Kirim banyak nomor: panggil tool per nomor dengan jeda/rate control, jangan loop cepat.
- Bedakan aksi read vs write; untuk aksi write sensitif, minta konfirmasi user.

## Alur aman kirim
1. `get_session_statistic` → pastikan `open`.
2. (opsional) `check_whatsapp_number` → pastikan nomor tujuan terdaftar WA.
3. Untuk media: `upload_media` (file lokal) → simpan `url`.
4. `send_whatsapp` → kirim payload (pakai `url` hasil upload untuk image/document).
5. `get_message_logs` → cek status `pending/success/failed`.

## Error umum
- `422`: payload salah (field tidak sesuai, salah pakai `to` vs `senderNumbers`).
- `400/401`: auth/session/device/quota/tenant invalid.
- `200` tapi belum sampai: masih antrean/pending; cek message log.
