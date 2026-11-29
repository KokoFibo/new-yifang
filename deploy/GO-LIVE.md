# Dari newyifang.yifang.co.id ke yifang.co.id

## A. Staging sekarang (newyifang.yifang.co.id)

1. DNS: record `A` (atau `CNAME`) `newyifang.yifang.co.id` → IP VPS.
2. `.env` di server (lengkap di `.env.example`): `SITE_URL=https://newyifang.yifang.co.id`, `DB_*` (MySQL, lihat `deploy/DATABASE.md`),
   `S3_*` + `AWS_*` (lihat `deploy/S3.md`), `SESSION_SECRET`, `ADMIN_*`, `GEMINI_API_KEY`.
   Lalu: `npm run db:migrate && npm run db:seed && npm run db:import`.
3. Nginx: pakai `deploy/nginx.staging.conf.example` (+ `deploy/yifang-headers.conf`), lalu `certbot --nginx -d newyifang.yifang.co.id`.
4. Build + jalankan: `bash scripts/rebuild.sh && pm2 start ecosystem.config.cjs && pm2 save`.

Selama `SITE_URL` bukan `https://yifang.co.id`, situs otomatis:
- `<meta robots="noindex,nofollow">` di semua halaman + header `X-Robots-Tag` dari nginx,
- `robots.txt` = `Disallow: /`,
- tanpa sitemap dan tanpa Google Analytics (data produksi tidak tercampur),
- canonical/hreflang/OG menunjuk ke domain staging itu sendiri.

Cek: `curl -s https://newyifang.yifang.co.id/robots.txt` harus berisi `Disallow: /`.

## B. Checklist sebelum pindah (staging sudah "sempurna")

- [ ] `npm run build` bersih tanpa error/warning penting; klik semua halaman EN dan ZH.
- [ ] Login admin → buat artikel → upload gambar → Terbitkan → artikel muncul setelah build.
- [ ] Bandingkan URL lama vs baru. Ekspor daftar URL situs lama (sitemap lama / Search Console →
      Halaman) dan pastikan setiap URL punya padanan. Jika ada yang berubah, siapkan redirect 301 di nginx.
- [ ] Lighthouse (Mobile) pada beranda, daftar blog, dan satu artikel: Performance/SEO/Accessibility.
- [ ] Rich Results Test untuk satu artikel (BlogPosting + Breadcrumb valid).
- [ ] Ganti password admin dengan yang kuat (`npm run hash-password`).

## C. Hari pindah (go-live)

1. `.env`: ubah `SITE_URL=https://yifang.co.id`.
2. Rebuild: `bash scripts/rebuild.sh` (canonical, sitemap, robots, analytics otomatis aktif).
3. Nginx: ganti ke `deploy/nginx.conf.example` (server_name `yifang.co.id` + redirect `www`),
   sertifikat `certbot --nginx -d yifang.co.id -d www.yifang.co.id`, lalu reload.
4. Untuk staging yang tersisa, buat redirect 301 `newyifang.yifang.co.id` → `https://yifang.co.id$request_uri`
   (atau matikan).
5. Verifikasi:
   - `curl -s https://yifang.co.id/robots.txt` memuat `Sitemap:` dan **tidak** `Disallow: /`.
   - View source: tidak ada `noindex`; canonical = `https://yifang.co.id/...`.
   - `https://yifang.co.id/sitemap-index.xml` terbuka.
6. Google Search Console: tambahkan/verify properti `yifang.co.id`, kirim `sitemap-index.xml`,
   periksa laporan Pengindeksan dan Core Web Vitals selama 1–2 minggu.

## D. Catatan

- Jangan membuka akses staging ke Google dengan menghapus `noindex` secara manual; cukup ubah `SITE_URL` saat go-live.
- Panel admin tetap di `/admin/` pada domain yang sama dan tidak pernah diindeks.

- Jika memakai `server` staging dan produksi bersamaan di nginx, blok `map $http_accept_language $yf_lang` hanya boleh ada di satu file (duplikat = error `nginx -t`).
