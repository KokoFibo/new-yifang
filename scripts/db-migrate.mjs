#!/usr/bin/env node
// Membuat tabel + peran bawaan.   npm run db:migrate
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closePool, dbConfigured, exec, query } from "../db/lib.mjs";
import { SYSTEM_ROLES } from "../db/permissions.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

if (!dbConfigured()) {
  console.error("Database belum dikonfigurasi. Isi DB_HOST, DB_USER, DB_PASSWORD, DB_NAME di .env");
  process.exit(1);
}

const sql = fs
  .readFileSync(path.join(here, "..", "db", "schema.sql"), "utf8")
  .split(/\r?\n/)
  .filter((l) => !l.trim().startsWith("--"))
  .join("\n");
const statements = sql.split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);

try {
  for (const stmt of statements) {
    await exec(stmt);
    const name = stmt.match(/CREATE TABLE IF NOT EXISTS\s+(\w+)/i)?.[1];
    if (name) console.log(`  ✓ tabel ${name}`);
  }

  for (const r of SYSTEM_ROLES) {
    const json = JSON.stringify(r.permissions);
    await exec(
      `INSERT INTO roles (slug, name, description, permissions, is_system) VALUES (?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE is_system = 1${r.slug === "superadmin" ? ", permissions = VALUES(permissions)" : ""}`,
      [r.slug, r.name, r.description, json]
    );
  }
  const roles = await query("SELECT slug FROM roles ORDER BY id");
  console.log(`  ✓ peran: ${roles.map((r) => r.slug).join(", ")}`);
  console.log("\nMigrasi selesai. Langkah berikut: npm run db:seed  (membuat akun admin dari .env)\n");
} catch (err) {
  console.error("\nMigrasi gagal:", err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
