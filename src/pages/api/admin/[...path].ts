import type { APIRoute } from "astro";
import { clientIp } from "../../../server/auth";
import { dispatch } from "../../../server/handlers";
import { HttpError, json } from "../../../server/http";

export const prerender = false;

export const ALL: APIRoute = async ({ request, params, url, locals, cookies, clientAddress }) => {
  try {
    return await dispatch(request.method, `/${params.path ?? ""}`, {
      request,
      url,
      user: locals.user ?? null,
      clientAddress: clientIp(request, clientAddress),
      cookies,
    });
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { ok: false, error: err.message });
    const code = (err as any)?.code as string | undefined;
    if (code && /^(ECONNREFUSED|ER_ACCESS_DENIED|ER_BAD_DB|PROTOCOL_)/.test(code)) {
      console.error("[admin] database:", (err as Error).message);
      return json(503, { ok: false, error: "Tidak bisa terhubung ke database. Periksa konfigurasi DB_* dan layanan MySQL." });
    }
    console.error("[admin] error tak terduga:", err);
    return json(500, { ok: false, error: "Terjadi kesalahan di server" });
  }
};
