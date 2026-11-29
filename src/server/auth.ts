// Autentikasi admin berbasis database: banyak pengguna + peran, sesi cookie bertanda tangan.
import crypto from "node:crypto";
import { dbConfigured, query, exec } from "../../db/lib.mjs";
import { getEnv, isProd } from "../lib/admin/env";
import { parseJsonColumn } from "./http";
import type { SessionUser } from "./permissions";

export const SESSION_COOKIE = "yf_admin";
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 jam

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function authConfigured(): boolean {
  const secret = getEnv("SESSION_SECRET");
  return dbConfigured() && Boolean(secret && secret.length >= 32);
}

export function missingEnv(): string[] {
  const out: string[] = [];
  for (const k of ["DB_HOST", "DB_USER", "DB_NAME"]) if (!getEnv(k)) out.push(k);
  const secret = getEnv("SESSION_SECRET");
  if (!secret) out.push("SESSION_SECRET");
  else if (secret.length < 32) out.push("SESSION_SECRET (minimal 32 karakter)");
  return out;
}

// ---------- Password ----------
const scryptAsync = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    crypto.scrypt(password.normalize("NFKC"), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p }, (e, k) => (e ? reject(e) : resolve(k)));
  });

const safeEqual = (a: Buffer, b: Buffer) => a.length === b.length && crypto.timingSafeEqual(a, b);

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(password, salt);
  return `scrypt:${salt.toString("hex")}:${key.toString("hex")}`;
}

const DUMMY = { salt: Buffer.alloc(16), hash: Buffer.alloc(SCRYPT.keylen) };

/** Selalu menjalankan scrypt (juga bila pengguna tidak ada) agar waktu respons seragam. */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [scheme, saltHex, hashHex] = (stored ?? "").split(":");
  const valid = scheme === "scrypt" && /^[0-9a-f]+$/.test(saltHex ?? "") && /^[0-9a-f]+$/.test(hashHex ?? "");
  const salt = valid ? Buffer.from(saltHex, "hex") : DUMMY.salt;
  const expected = valid ? Buffer.from(hashHex, "hex") : DUMMY.hash;
  const actual = await scryptAsync(password, salt);
  return valid && safeEqual(actual, expected);
}

export const PASSWORD_MIN = 10;
export function checkPasswordStrength(pw: string): string | null {
  if (typeof pw !== "string" || pw.length < PASSWORD_MIN) return `Password minimal ${PASSWORD_MIN} karakter`;
  if (pw.length > 200) return "Password terlalu panjang";
  if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw)) return "Password harus mengandung huruf dan angka";
  return null;
}

// ---------- Pengguna & sesi ----------
interface UserRow {
  id: number;
  username: string;
  display_name: string;
  email: string | null;
  password_hash: string;
  is_active: number;
  token_version: number;
  role_id: number;
  role_slug: string;
  role_name: string;
  permissions: unknown;
}

const USER_SQL = `SELECT u.id, u.username, u.display_name, u.email, u.password_hash, u.is_active, u.token_version,
                         u.role_id, r.slug AS role_slug, r.name AS role_name, r.permissions
                    FROM users u JOIN roles r ON r.id = u.role_id`;

const toSessionUser = (r: UserRow): SessionUser => ({
  id: r.id,
  username: r.username,
  name: r.display_name,
  email: r.email,
  roleId: r.role_id,
  roleSlug: r.role_slug,
  roleName: r.role_name,
  permissions: parseJsonColumn<string[]>(r.permissions, []),
});

// Cache singkat agar tiap request API tidak selalu memukul database
const cache = new Map<number, { at: number; tv: number; user: SessionUser }>();
const CACHE_MS = 10_000;
export const invalidateUserCache = (id?: number) => (id === undefined ? cache.clear() : cache.delete(id));

const b64u = (v: Buffer | string) => Buffer.from(v).toString("base64url");
const sign = (payload: string) => crypto.createHmac("sha256", getEnv("SESSION_SECRET") ?? "").update(payload).digest("base64url");

export function createSession(userId: number, tokenVersion: number): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = b64u(JSON.stringify({ u: userId, tv: tokenVersion, exp: now + SESSION_TTL_SECONDS }));
  return `${payload}.${sign(payload)}`;
}

export async function getSessionUser(token: string | undefined): Promise<SessionUser | null> {
  if (!token || !authConfigured()) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !safeEqual(Buffer.from(sign(payload)), Buffer.from(sig))) return null;
  let data: { u: number; tv: number; exp: number };
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof data.u !== "number" || typeof data.exp !== "number" || data.exp < Date.now() / 1000) return null;

  const hit = cache.get(data.u);
  if (hit && Date.now() - hit.at < CACHE_MS && hit.tv === data.tv) return hit.user;

  const [row] = (await query(`${USER_SQL} WHERE u.id = ?`, [data.u])) as UserRow[];
  if (!row || !row.is_active || row.token_version !== data.tv) {
    cache.delete(data.u);
    return null;
  }
  const user = toSessionUser(row);
  cache.set(data.u, { at: Date.now(), tv: row.token_version, user });
  return user;
}

export async function loginWithPassword(username: string, password: string): Promise<{ user: SessionUser; token: string } | null> {
  const [row] = (await query(`${USER_SQL} WHERE u.username = ?`, [username.trim().toLowerCase()])) as UserRow[];
  const okPw = await verifyPassword(password, row?.password_hash);
  if (!row || !okPw || !row.is_active) return null;
  await exec("UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?", [row.id]);
  return { user: toSessionUser(row), token: createSession(row.id, row.token_version) };
}

export function cookieOptions() {
  const secure = getEnv("COOKIE_SECURE") ? getEnv("COOKIE_SECURE") !== "false" : isProd();
  return { path: "/", httpOnly: true, sameSite: "strict" as const, secure, maxAge: SESSION_TTL_SECONDS };
}

// ---------- Pembatasan percobaan login (in-memory) ----------
const MAX_FAILS = 6;
const WINDOW_MS = 15 * 60 * 1000;
const attempts = new Map<string, { count: number; first: number; lockedUntil: number }>();

export function clientIp(request: Request, fallback?: string): string {
  return request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || fallback || "unknown";
}

export function loginLockedFor(key: string): number {
  const rec = attempts.get(key);
  if (!rec) return 0;
  const left = rec.lockedUntil - Date.now();
  if (left > 0) return Math.ceil(left / 1000);
  if (Date.now() - rec.first > WINDOW_MS) attempts.delete(key);
  return 0;
}
export function recordLoginFailure(key: string) {
  const now = Date.now();
  const rec = attempts.get(key);
  if (!rec || now - rec.first > WINDOW_MS) return void attempts.set(key, { count: 1, first: now, lockedUntil: 0 });
  rec.count++;
  if (rec.count >= MAX_FAILS) rec.lockedUntil = now + WINDOW_MS;
}
export const recordLoginSuccess = (key: string) => void attempts.delete(key);

// ---------- Pemeriksaan Origin (proteksi CSRF untuk request tulis) ----------
export function sameOrigin(request: Request): boolean {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const source = request.headers.get("origin") || request.headers.get("referer");
  if (!host || !source) return false;
  try {
    return new URL(source).host === host;
  } catch {
    return false;
  }
}
