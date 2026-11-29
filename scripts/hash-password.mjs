#!/usr/bin/env node
// Membuat ADMIN_PASSWORD_HASH (scrypt) dan SESSION_SECRET untuk file .env
//   npm run hash-password
import crypto from "node:crypto";
import readline from "node:readline";

const N = 16384, r = 8, p = 1, keylen = 64;

// Satu pembaca input untuk semua pertanyaan (aman untuk terminal TTY maupun pipe/mintty)
const tty = Boolean(process.stdin.isTTY);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
let muted = false;
const origWrite = rl._writeToOutput;
rl._writeToOutput = (s) => {
  if (!muted) origWrite.call(rl, s);
};
const lines = rl[Symbol.asyncIterator]();
async function ask(question, hide = false) {
  process.stdout.write(question);
  muted = hide && tty;
  const { value } = await lines.next();
  muted = false;
  if (hide && tty) process.stdout.write("\n");
  return value ?? "";
}

const password = await ask("Password admin (disembunyikan): ", true);
const confirm = await ask("Ulangi password: ", true);
if (password.length < 10) {
  rl.close();
  console.error("Password minimal 10 karakter.");
  process.exit(1);
}
if (password !== confirm) {
  rl.close();
  console.error("Password tidak sama.");
  process.exit(1);
}

rl.close();

const salt = crypto.randomBytes(16);
const hash = crypto.scryptSync(password.normalize("NFKC"), salt, keylen, { N, r, p });

console.log("\nSalin baris berikut ke file .env:\n");
console.log(`ADMIN_PASSWORD_HASH=scrypt:${salt.toString("hex")}:${hash.toString("hex")}`);
console.log(`SESSION_SECRET=${crypto.randomBytes(48).toString("base64url")}`);
console.log("\n(ADMIN_USERNAME isi sendiri.) Mengganti password = semua sesi lama otomatis tidak berlaku.\n");
