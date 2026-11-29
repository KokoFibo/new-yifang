import { defineCollection, z } from "astro:content";
import { glob, type Loader } from "astro/loaders";
import { dbConfigured } from "../db/lib.mjs";
import { getEnv } from "../db/env.mjs";
import { fetchPublishedPosts, rowToEntryData } from "../db/queries.mjs";

/**
 * Koleksi data JSON per bahasa: src/content/<nama>/{en,zh}.json
 * id entri = "en" | "zh", jadi getEntry("<nama>", lang) berfungsi seperti sebelumnya.
 * Skema sengaja longgar (isi tiap section berbeda-beda).
 */
const dataCollection = (name: string) =>
  defineCollection({
    loader: glob({ pattern: "*.json", base: `./src/content/${name}` }),
    schema: z.record(z.any()),
  });

const dataNames = [
  "homepage",
  "vision",
  "achievement",
  "sustainable",
  "certification",
  "company",
  "carousel",
  "navigation",
  "one-stop-solution",
  "ems-logos",
  "evs-logos",
  "yifang-academy",
  "ysm",
  "ycme",
  "yev",
  "yam",
  "career",
  "jobs",
  "blogs-page",
  "contact",
  "footer",
  "hero",
  "christmas-hero",
] as const;

/**
 * Artikel blog. Jika database dikonfigurasi (DB_HOST, DB_USER, DB_NAME di .env), artikel dibaca dari MySQL
 * saat build; jika tidak, dibaca dari file src/content/blog/<lang>/<slug>.md (cara lama).
 * `id` dipertahankan persis "<lang>/<slug>" (huruf besar/kecil & karakter Mandarin tidak diubah).
 */
function blogLoader(): Loader {
  const files = glob({
    pattern: "**/*.md",
    base: "./src/content/blog",
    generateId: ({ entry }) => entry.replace(/\.md$/, ""),
  });
  return {
    name: "blog-mysql-or-files",
    async load(context) {
      // BLOG_SOURCE=files memaksa membaca file .md (jalan darurat jika MySQL bermasalah)
      if (!dbConfigured() || getEnv("BLOG_SOURCE") === "files") return files.load(context);

      const { store, parseData, renderMarkdown, generateDigest, logger } = context;
      store.clear();
      const posts = await fetchPublishedPosts();
      for (const { row, tags } of posts) {
        const id = `${row.lang}/${row.slug}`;
        const data = await parseData({ id, data: rowToEntryData(row, tags) });
        store.set({
          id,
          data,
          body: row.body,
          digest: generateDigest(`${row.updated_at}|${row.slug}|${row.body.length}`),
          // Artikel Markdown lama perlu `rendered`; artikel HTML dirender langsung oleh halaman artikel
          ...(row.format === "md" ? { rendered: await renderMarkdown(row.body) } : {}),
        });
      }
      logger.info(`blog: ${posts.length} artikel dibaca dari MySQL`);
    },
  };
}

const blog = defineCollection({
  loader: blogLoader(),
  schema: z.object({
    title: z.string().min(1),
    description: z.string().default(""),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    image: z.string().optional(),
    imageAlt: z.string().optional(),
    // Variasi gambar sampul dari database (srcset responsif & gambar OG 1200x630)
    imageSrcset: z.string().optional(),
    imageOg: z.string().optional(),
    // Gambar khusus untuk media sosial/Open Graph (1200x630). Kosong = dibuat dari gambar sampul.
    ogImage: z.string().optional(),
    // "md" = Markdown (artikel lama), "html" = HTML bersih dari editor visual
    format: z.enum(["md", "html"]).default("md"),
    // Kunci pasangan terjemahan. Kosong = pasangan dikenali dari slug yang sama.
    translationKey: z.string().optional(),
    author: z.string().default("Yifang Admin"),
    tags: z.array(z.string()).default(["Tips & Tricks"]),
    draft: z.boolean().default(false),
    // Bahasa isi artikel. Jika kosong, dideteksi otomatis (lihat src/lib/blog.ts)
    contentLang: z.enum(["en", "id", "zh"]).optional(),
  }),
});

export const collections = {
  blog,
  ...Object.fromEntries(dataNames.map((n) => [n, dataCollection(n)])),
};
