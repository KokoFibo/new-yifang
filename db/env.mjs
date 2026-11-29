// Membaca konfigurasi: process.env (PM2 / --env-file) -> file .env -> (opsional) import.meta.env.
// Dipakai bersama oleh server admin, skrip CLI, dan astro.config.
import fs from "node:fs";
import path from "node:path";

export function parseDotEnv(raw) {
  const out = {};
  for (const line of String(raw).replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, "").trim();
    out[m[1]] = v;
  }
  return out;
}

let cache = null;
function fileEnv() {
  const file = path.join(process.env.APP_ROOT || process.cwd(), ".env");
  try {
    const mtime = fs.statSync(file).mtimeMs;
    if (!cache || cache.mtime !== mtime) cache = { mtime, values: parseDotEnv(fs.readFileSync(file, "utf8")) };
    return cache.values;
  } catch {
    return {};
  }
}

export function getEnv(name) {
  const p = process.env[name];
  if (p !== undefined && p !== "") return p;
  const f = fileEnv()[name];
  return f !== undefined && f !== "" ? f : undefined;
}

export const appRoot = () => path.resolve(getEnv("APP_ROOT") || process.cwd());
