#!/usr/bin/env node
// Membuat akun super admin pertama dari .env (ADMIN_USERNAME + ADMIN_PASSWORD_HASH).   npm run db:seed
import { closePool, dbConfigured, exec, query } from "../db/lib.mjs";
import { getEnv } from "../db/env.mjs";

if (!dbConfigured()) {
  console.error("Database belum dikonfigurasi (.env).");
  process.exit(1);
}

const username = (getEnv("ADMIN_USERNAME") ?? "").trim().toLowerCase();
const hash = getEnv("ADMIN_PASSWORD_HASH") ?? "";
const display = getEnv("ADMIN_NAME") ?? username;

try {
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM users");
  if (n > 0 && !process.argv.includes("--force")) {
    console.log(`Sudah ada ${n} pengguna di database. Lewati (gunakan --force untuk menambah/memperbarui akun dari .env).`);
  } else {
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error("ADMIN_USERNAME di .env kosong atau tidak valid (huruf kecil/angka . _ - , 3–40 karakter)");
    if (!/^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/.test(hash)) throw new Error("ADMIN_PASSWORD_HASH di .env kosong atau formatnya salah (buat dengan: npm run hash-password)");
    const [role] = await query("SELECT id FROM roles WHERE slug = 'superadmin'");
    if (!role) throw new Error("Peran superadmin belum ada. Jalankan dulu: npm run db:migrate");
    await exec(
      `INSERT INTO users (username, display_name, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role_id = VALUES(role_id), is_active = 1, token_version = token_version + 1`,
      [username, display, hash, role.id]
    );
    console.log(`  ✓ akun super admin "${username}" siap. Password sama dengan yang Anda pakai sekarang.`);
    console.log("  Tambah pengguna lain dari menu Pengguna di panel admin.\n");
  }
} catch (err) {
  console.error("Seed gagal:", err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
