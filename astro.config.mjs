// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";
import node from "@astrojs/node";
import vue from "@astrojs/vue";
import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "vite";
import { dbConfigured } from "./db/lib.mjs";
import { fetchLastmods, fetchRedirects } from "./db/queries.mjs";

// Domain situs dari env SITE_URL (file .env atau environment). Default = produksi.
// Staging: SITE_URL=https://newyifang.yifang.co.id  -> otomatis noindex (lihat src/lib/seo.ts)
const env = { ...loadEnv(process.env.NODE_ENV ?? "production", process.cwd(), ""), ...process.env };
const SITE = (env.SITE_URL || "https://yifang.co.id").replace(/\/+$/, "");
const PRODUCTION = "https://yifang.co.id";

/**
 * Peta URL artikel -> tanggal terakhir diubah (untuk <lastmod> di sitemap) dan redirect slug lama.
 * Dibaca dari MySQL bila dikonfigurasi, jika tidak dari frontmatter file .md.
 */
function lastmodFromFiles() {
  const map = new Map();
  const root = path.resolve("./src/content/blog");
  if (!fs.existsSync(root)) return map;
  for (const lang of fs.readdirSync(root)) {
    const dir = path.join(root, lang);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".md")) continue;
      const raw = fs.readFileSync(path.join(dir, file), "utf8");
      const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!fm || /^draft:\s*true\s*$/m.test(fm[1])) continue;
      const upd = fm[1].match(/^updatedDate:\s*["']?(\d{4}-\d{2}-\d{2})/m);
      const pub = fm[1].match(/^pubDate:\s*["']?(\d{4}-\d{2}-\d{2})/m);
      const date = upd?.[1] ?? pub?.[1];
      if (date) map.set(`${SITE}/${lang}/blogs/${encodeURI(file.replace(/\.md$/, ""))}/`, date);
    }
  }
  return map;
}

let lastmodMap = new Map();
let redirects = {};
if (dbConfigured() && env.BLOG_SOURCE !== "files") {
  try {
    lastmodMap = await fetchLastmods(SITE);
    redirects = await fetchRedirects();
  } catch (err) {
    console.warn("[astro.config] Gagal membaca MySQL untuk sitemap/redirect:", err.message);
  }
} else {
  lastmodMap = lastmodFromFiles();
}

/**
 * Plugin rehype kecil (tanpa dependensi): semua <img> di dalam Markdown
 * otomatis memakai lazy loading + decoding async.
 */
function rehypeLazyImages() {
  /** @param {any} node */
  const walk = (node) => {
    if (node.type === "element" && node.tagName === "img") {
      node.properties = {
        loading: "lazy",
        decoding: "async",
        ...node.properties,
      };
    }
    if (node.children) node.children.forEach(walk);
  };
  return (/** @type {any} */ tree) => walk(tree);
}

// https://astro.build/config
export default defineConfig({
  site: SITE,
  // Halaman publik tetap statis (prerender). Hanya /admin dan /api/admin yang
  // dijalankan di server Node (lihat `export const prerender = false`).
  output: "static",
  adapter: node({ mode: "standalone" }),
  // Hasil build bisa diarahkan ke folder release lewat env (dipakai scripts/rebuild.sh)
  outDir: env.BUILD_OUT_DIR || "./dist",

  vite: {
    plugins: [tailwindcss()],
  },

  i18n: {
    defaultLocale: "en",
    locales: ["en", "zh"],
    // "manual": middleware i18n bawaan Astro dimatikan supaya halaman di luar
    // prefix bahasa (/admin) tidak di-404-kan. Redirect "/" ditangani
    // nginx + src/pages/index.astro.
    routing: "manual",
  },

  // checkOrigin bawaan Astro membandingkan Origin dengan URL internal (http://127.0.0.1)
  // sehingga gagal di belakang nginx+HTTPS. Pemeriksaan Origin dilakukan sendiri di
  // src/middleware.ts untuk semua request tulis ke /admin dan /api/admin.
  security: { checkOrigin: false },

  // Slug artikel yang pernah diganti -> redirect 301 ke slug baru (dari tabel slug_history)
  redirects,

  markdown: {
    rehypePlugins: [rehypeLazyImages],
  },

  // Sitemap hanya dibuat untuk domain produksi (staging tidak boleh dikenalkan ke Google)
  integrations: [
    vue({ appEntrypoint: "/src/admin/_app" }),
    ...(SITE !== PRODUCTION ? [] : [
    sitemap({
      i18n: {
        defaultLocale: "en",
        locales: { en: "en", zh: "zh-CN" },
      },
      filter: (page) =>
        !page.includes("/admin") && !page.includes("/api/") && !page.includes("/404"),
      serialize(item) {
        const lm = lastmodMap.get(item.url);
        if (lm) item.lastmod = new Date(lm).toISOString();
        return item;
      },
    }),
    ]),
  ],
});
