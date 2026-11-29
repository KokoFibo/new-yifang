// Koneksi MySQL (mysql2). Satu pool untuk seluruh proses.
import mysql from "mysql2/promise";
import { getEnv } from "./env.mjs";

export function dbConfigured() {
  return Boolean(getEnv("DB_HOST") && getEnv("DB_USER") && getEnv("DB_NAME"));
}

let pool = null;
export function getPool() {
  if (!dbConfigured()) {
    throw new Error("Database belum dikonfigurasi: isi DB_HOST, DB_USER, DB_PASSWORD, DB_NAME di .env");
  }
  if (!pool) {
    pool = mysql.createPool({
      host: getEnv("DB_HOST"),
      port: Number(getEnv("DB_PORT") ?? 3306),
      user: getEnv("DB_USER"),
      password: getEnv("DB_PASSWORD") ?? "",
      database: getEnv("DB_NAME"),
      waitForConnections: true,
      connectionLimit: Number(getEnv("DB_POOL") ?? 8),
      charset: "utf8mb4",
      dateStrings: true, // DATE/DATETIME sebagai string, tanpa konversi zona waktu
      timezone: "Z",
    });
  }
  return pool;
}

/** SELECT -> array baris. Parameter memakai placeholder `?` (di-escape otomatis). */
export async function query(sql, params = []) {
  const [rows] = await getPool().query(sql, params);
  return rows;
}

/** INSERT/UPDATE/DELETE -> { insertId, affectedRows } */
export async function exec(sql, params = []) {
  const [res] = await getPool().query(sql, params);
  return res;
}

/** Transaksi: fn menerima { query, exec } yang terikat pada koneksi transaksi. */
export async function tx(fn) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn({
      query: async (sql, params = []) => (await conn.query(sql, params))[0],
      exec: async (sql, params = []) => (await conn.query(sql, params))[0],
    });
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function closePool() {
  if (pool) await pool.end();
  pool = null;
}
