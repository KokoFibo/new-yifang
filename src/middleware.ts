// Proteksi /admin dan /api/admin. Halaman publik tidak tersentuh (langsung next()).
import { defineMiddleware } from "astro:middleware";
import { SESSION_COOKIE, getSessionUser, sameOrigin } from "./server/auth";

const SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
};

/** Header diubah di tempat agar cookie dari Astro.cookies tidak hilang. */
function secure(res: Response): Response {
  try {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    return res;
  } catch {
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
}

const json = (status: number, body: unknown) =>
  secure(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  const isApi = pathname.startsWith("/api/admin/");
  const isPage = pathname === "/admin" || pathname.startsWith("/admin/");
  if (!isApi && !isPage) return next();

  if (!["GET", "HEAD", "OPTIONS"].includes(context.request.method) && !sameOrigin(context.request)) {
    return json(403, { ok: false, error: "Origin tidak valid" });
  }

  // Muat pengguna dari sesi (null bila belum login). Pemeriksaan izin dilakukan router API / aplikasi admin.
  try {
    context.locals.user = (await getSessionUser(context.cookies.get(SESSION_COOKIE)?.value)) ?? undefined;
  } catch (err) {
    console.error("[auth] gagal memuat sesi:", (err as Error).message);
    if (isApi) return json(503, { ok: false, error: "Tidak bisa terhubung ke database." });
    context.locals.user = undefined;
  }

  const isLogin = pathname === "/admin/login" || pathname === "/admin/login/";
  if (isPage && !context.locals.user && !isLogin) {
    return secure(context.redirect(`/admin/login/?next=${encodeURIComponent(pathname)}`));
  }
  if (isPage && context.locals.user && isLogin) return secure(context.redirect("/admin/"));

  return secure(await next());
});
