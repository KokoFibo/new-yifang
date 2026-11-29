// Helper SEO bersama: URL absolut, trailing slash, hreflang, locale.

/** Domain produksi. Hanya domain ini yang boleh diindeks mesin pencari. */
export const PRODUCTION_URL = "https://yifang.co.id";

/**
 * Domain situs saat ini = `site` di astro.config (dari env SITE_URL saat build).
 * Contoh staging: SITE_URL=https://newyifang.yifang.co.id
 */
export const SITE_URL: string = (import.meta.env.SITE ?? PRODUCTION_URL).replace(/\/+$/, "");

/** false di staging/domain sementara -> semua halaman noindex, robots Disallow, tanpa sitemap & analytics. */
export const INDEXABLE: boolean = SITE_URL === PRODUCTION_URL;
export const SITE_NAME = "Yifang Group";
export const SUPPORTED_LANGS = ["en", "zh"] as const;
export type Lang = (typeof SUPPORTED_LANGS)[number];

export const LOCALE_META: Record<Lang, { html: string; og: string }> = {
  en: { html: "en", og: "en_US" },
  zh: { html: "zh-CN", og: "zh_CN" },
};

/** Ubah path relatif menjadi URL absolut (karakter non-ASCII otomatis di-encode). */
export function abs(pathOrUrl: string): string {
  return new URL(pathOrUrl, SITE_URL).href;
}

/** Pastikan path halaman diakhiri "/" (file seperti .xml/.webp dibiarkan). */
export function withSlash(path: string): string {
  if (path.endsWith("/") || /\.[a-z0-9]+$/i.test(path)) return path;
  return `${path}/`;
}

/** Ganti segmen bahasa pertama pada path: /en/blogs/x/ -> /zh/blogs/x/ */
export function swapLang(pathname: string, target: Lang): string {
  const segs = pathname.split("/").filter(Boolean);
  if (segs.length === 0) return `/${target}/`;
  segs[0] = target;
  return withSlash(`/${segs.join("/")}`);
}

export function truncate(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1).replace(/[\s,.;:，。；：]+\S*$/, "") + "…";
}

export function isLang(value: unknown): value is Lang {
  return value === "en" || value === "zh";
}
