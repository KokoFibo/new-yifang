# MySQL (satu server dengan aplikasi)

## 1. Buat database dan pengguna
```sql
CREATE DATABASE yifang_web CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'yifang'@'localhost' IDENTIFIED BY 'password-kuat-anda';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON yifang_web.* TO 'yifang'@'localhost';
FLUSH PRIVILEGES;
```
Isi `DB_*` di `.env` (lihat `.env.example`). MySQL cukup mendengarkan `127.0.0.1` (`bind-address`); jangan buka port 3306 ke internet.

## 2. Buat tabel, akun admin, dan impor artikel lama
```bash
npm run db:migrate            # tabel + peran bawaan (superadmin, admin, editor, author)
npm run db:seed               # akun super admin dari ADMIN_USERNAME + ADMIN_PASSWORD_HASH di .env
npm run db:import -- --dry-run   # laporan saja
npm run db:import             # pindahkan 60 artikel + gambar (ke S3 jika S3_BUCKET diisi)
```
`db:import` aman diulang (artikel dengan bahasa+slug yang sama diperbarui). Setelah impor, file `src/content/blog/*.md` hanya arsip;
sumber data utama adalah MySQL. `BLOG_SOURCE=files` di `.env` membuat build membaca file lagi (jalan darurat).

## 3. Tabel
| Tabel | Isi |
|---|---|
| `users`, `roles` | akun admin + peran/izin (RBAC) |
| `posts`, `post_categories`, `categories` | artikel (EN/ZH), kategori dua bahasa |
| `media` | gambar di S3 (URL, ukuran, varian) |
| `slug_history` | slug lama → redirect 301 otomatis saat build |
| `audit_log` | log aktivitas admin |

Hapus artikel = *soft delete* (`deleted_at`); datanya masih ada di database.

## 4. Backup (disarankan)
```bash
# /etc/cron.daily/yifang-db-backup
mysqldump --single-transaction --routines yifang_web | gzip > /var/backups/yifang_web-$(date +%F).sql.gz
find /var/backups -name 'yifang_web-*.sql.gz' -mtime +14 -delete
```

## 5. Lupa password / terkunci
```bash
npm run user:reset -- <username>
npm run user:reset -- <username> --create --role=superadmin --name="Nama Lengkap"
```
