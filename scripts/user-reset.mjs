#!/usr/bin/env node
// Darurat (lupa password / terkunci): atur ulang password atau buat pengguna dari terminal server.
//   npm run user:reset -- <username>                  (atur ulang password)
//   npm run user:reset -- <username> --create --role=superadmin --name="Nama Lengkap"
import crypto from "node:crypto";
import readline from "node:readline";
import { closePool, dbConfigured, exec, query } from "../db/lib.mjs";

const args = process.argv.slice(2);
const username = (args.find((a) => !a.startsWith("--")) ?? "").toLowerCase();
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const create = args.includes("--create");

if (!dbConfigured()) {
  console.error("Database belum dikonfigurasi (.env).");
  process.exit(1);
}
if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
  console.error('Pakai: npm run user:reset -- <username> [--create --role=superadmin --name="Nama"]');
  process.exit(1);
}

const tty = Boolean(process.stdin.isTTY);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
let muted = false;
const orig = rl._writeToOutput;
rl._writeToOutput = (s) => {
  if (!muted) orig.call(rl, s);
};
const lines = rl[Symbol.asyncIterator]();
async function ask(q, hide = false) {
  process.stdout.write(q);
  muted = hide && tty;
  const { value } = await lines.next();
  muted = false;
  if (hide && tty) process.stdout.write("\n");
  return value ?? "";
}

try {
  const password = await ask("Password baru (min. 10 karakter, disembunyikan): ", true);
  const again = await ask("Ulangi password: ", true);
  if (password.length < 10) throw new Error("Password minimal 10 karakter");
  if (password !== again) throw new Error("Password tidak sama");

  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 });
  const hash = `scrypt:${salt.toString("hex")}:${key.toString("hex")}`;

  const [user] = await query("SELECT id FROM users WHERE username = ?", [username]);
  if (user) {
    await exec("UPDATE users SET password_hash = ?, is_active = 1, token_version = token_version + 1 WHERE id = ?", [hash, user.id]);
    console.log(`\n  ✓ password "${username}" diganti dan akunnya diaktifkan. Semua sesi lama otomatis keluar.\n`);
  } else if (create) {
    const [role] = await query("SELECT id FROM roles WHERE slug = ?", [flag("role") ?? "superadmin"]);
    if (!role) throw new Error("Peran tidak ditemukan");
    await exec(
      "INSERT INTO users (username, display_name, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, 1)",
      [username, flag("name") ?? username, hash, role.id]
    );
    console.log(`\n  ✓ pengguna "${username}" dibuat.\n`);
  } else {
    throw new Error(`Pengguna "${username}" tidak ada. Tambahkan --create untuk membuatnya.`);
  }
} catch (err) {
  console.error("\nGagal:", err.message, "\n");
  process.exitCode = 1;
} finally {
  rl.close();
  await closePool();
}
