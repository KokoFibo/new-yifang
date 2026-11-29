# Yifang Web

Situs Yifang Group — Astro 5 + Tailwind 4, dua bahasa (`/en/`, `/zh/`).
Halaman publik **statis** (cepat & SEO-friendly); artikel dibaca dari **MySQL** saat build.
Panel admin adalah aplikasi **Vue 3 + PrimeVue** di `/admin/`; gambar disimpan di **AWS S3**.

## Arsitektur
```
Browser ── nginx ──┬─ halaman publik: file statis (releases/current/client)
                   └─ /admin, /api/admin ─► Node (Astro SSR, PM2)
                                              ├─ MySQL  (artikel, pengguna, peran, media, log)
                                              ├─ AWS S3 (gambar WebP + varian)
                                              └─ Gemini (terjemahan & saran deskripsi, opsional)
Publikasi: admin ► simpan di MySQL ► tombol Terbitkan ► scripts/rebuild.sh ► build statis baru ► situs diperbarui (±1–2 menit)
```

## Memulai (development)
```bash
npm install
cp .env.example .env                    # isi DB_*, SESSION_SECRET, ADMIN_*  (S3 boleh kosong di development)
npm run hash-password                   # membuat ADMIN_PASSWORD_HASH + SESSION_SECRET untuk .env
npm run db:migrate && npm run db:seed   # tabel + peran + akun super admin pertama
npm run db:import -- --dry-run          # lihat dulu; lalu npm run db:import untuk memindahkan 60 artikel lama
npm run dev                             # http://localhost:4321/admin/
```
Panduan: `deploy/DATABASE.md` (MySQL), `deploy/S3.md` (AWS), `deploy/GO-LIVE.md` (staging → produksi), `deploy/nginx*.example`.

## Panel admin (`/admin/`)
- **Pengguna & peran**: banyak akun di database. Peran bawaan: Super Admin, Admin, Editor, Penulis; peran kustom dan izin per peran
  dibuat dari menu *Peran & izin*. Penulis hanya melihat/mengedit artikel miliknya dan menyimpan draft; menerbitkan butuh izin `posts.publish`.
- **Editor artikel (WYSIWYG, TipTap)**: judul H2–H4, tebal/miring/garis bawah/coret, warna teks & stabilo, rata teks, daftar, kutipan, tautan,
  tabel (baris/kolom, gabung/pecah sel, warna sel), gambar kiri/tengah/kanan, tab HTML. Tempel dari Word / Google Docs dibersihkan otomatis.
- **SEO**: slug otomatis (Latin; Mandarin untuk versi ZH), meta description otomatis (+ ✨ AI), pratinjau hasil Google, checklist SEO,
  gambar OG khusus (1200×630) atau otomatis dari sampul. Slug yang diganti otomatis dialihkan (301).
- **Terjemahan Indonesia → Mandarin**: judul, slug Mandarin, deskripsi, isi, kategori; hasil dibuka di form ZH dan bisa diedit sebelum disimpan.
- **Media**: semua gambar jadi WebP + varian responsif di S3, nama file mengikuti judul; perpustakaan untuk memakai ulang gambar.
- **Kategori** dua bahasa, **log aktivitas**, status build dan tombol *Terbitkan ke situs*.
- Keamanan: password scrypt, cookie `HttpOnly` + `SameSite=Strict`, batas percobaan login, cek Origin, HTML artikel disaring di server (`sanitize-html`).

## Struktur kode
| Folder | Isi |
|---|---|
| `db/` | skema MySQL, koneksi, izin, penyimpanan S3/lokal, query build (dipakai bersama server, build, dan skrip) |
| `scripts/` | `db-migrate`, `db-seed`, `import-content`, `user-reset`, `hash-password`, `rebuild.sh` |
| `src/server/` | API admin: auth, router, handler, repositori (posts, users, roles, categories, media), pipeline gambar |
| `src/admin/` | aplikasi Vue + PrimeVue (halaman, komponen, tema, router) |
| `src/pages/[lang]/blogs/` | daftar, kategori, pagination, dan halaman baca artikel |
| `src/lib/` | helper SEO, blog, schema JSON-LD, penyaring HTML |

## SEO situs publik (ringkas)
`src/components/SEO.astro`: canonical, hreflang EN↔ZH (berdasar `translation_key`), Open Graph/Twitter, JSON-LD (`BlogPosting`, `BreadcrumbList`, dsb.).
Sitemap i18n dengan `lastmod` dari MySQL, redirect slug lama dari `slug_history`. Domain staging otomatis `noindex` (lihat `SITE_URL`).

## Perintah
`npm run dev` · `npm run build` · `npm run db:migrate` · `npm run db:seed` · `npm run db:import` · `npm run user:reset -- <username>` · `npm run hash-password`
