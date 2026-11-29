// Router API admin kecil: satu endpoint Astro ([...path].ts) meneruskan ke handler di sini.
import type { AstroCookies } from "astro";
import { HttpError, json } from "./http";
import { can, type SessionUser } from "./permissions";

export interface Ctx {
  request: Request;
  url: URL;
  user: SessionUser;
  params: Record<string, string>;
  clientAddress: string;
  cookies: AstroCookies;
}
export type Handler = (c: Ctx) => Promise<Response>;

interface Route {
  method: string;
  re: RegExp;
  keys: string[];
  /** izin yang dibutuhkan; array = salah satu cukup; undefined = cukup login */
  perm?: string | string[];
  public?: boolean;
  handler: Handler;
}

const routes: Route[] = [];

export function route(method: string, pattern: string, opts: { perm?: string | string[]; public?: boolean }, handler: Handler) {
  const keys: string[] = [];
  const re = new RegExp(
    "^" + pattern.replace(/:([a-zA-Z]+)/g, (_m, k: string) => (keys.push(k), "([^/]+)")) + "/?$"
  );
  routes.push({ method, re, keys, handler, ...opts });
}

export async function dispatch(
  method: string,
  path: string,
  base: Omit<Ctx, "user" | "params"> & { user: SessionUser | null }
): Promise<Response> {
  let pathMatched = false;
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    pathMatched = true;
    if (r.method !== method) continue;

    if (!r.public) {
      if (!base.user) throw new HttpError(401, "Sesi berakhir, silakan login ulang");
      const needs = r.perm === undefined ? [] : Array.isArray(r.perm) ? r.perm : [r.perm];
      if (needs.length && !needs.some((p) => can(base.user!, p))) throw new HttpError(403, "Anda tidak punya izin untuk aksi ini");
    }
    const params: Record<string, string> = {};
    r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
    return r.handler({ ...base, user: base.user as SessionUser, params });
  }
  if (pathMatched) throw new HttpError(405, "Metode tidak diizinkan");
  return json(404, { ok: false, error: "Endpoint tidak ditemukan" });
}
