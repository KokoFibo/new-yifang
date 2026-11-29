// Semua logika data blog di satu tempat (dipakai halaman daftar, kategori, artikel, RSS).
import { getCollection, type CollectionEntry } from "astro:content";
import fs from "node:fs";
import path from "node:path";
import type { Lang } from "./seo";

export type ContentLang = "en" | "id" | "zh";

export interface BlogPost {
  entry: CollectionEntry<"blog">;
  lang: Lang;
  slug: string;
  url: string; // path dengan trailing slash, mis. /en/blogs/judul/
  title: string;
  description: string;
  pubDate: Date;
  updatedDate?: Date;
  image?: string;
  imageAlt: string;
  ogImage?: string;
  imageSrcset?: string;
  imageOg?: string;
  format: "md" | "html";
  /** Kunci pasangan terjemahan (EN/ZH) */
  key: string;
  author: string;
  tags: string[];
  category: string;
  readingMinutes: number;
  contentLang: ContentLang;
}

export interface Category {
  name: string;
  slug: string;
  count: number;
}

const ID_WORDS = new Set(
  "yang dan untuk dengan di ke dari ini itu adalah pada dalam akan tidak juga atau karena sebagai agar bisa kamu anda kita mereka kami saat para oleh sudah masih lebih".split(
    " "
  )
);
const EN_WORDS = new Set(
  "the and of to in is for with that on are as this you your we they from at by be it an or not have has can will".split(
    " "
  )
);

/** Deteksi bahasa isi artikel (artikel di folder /en/ saat ini berbahasa Indonesia). */
export function detectContentLang(folderLang: Lang, body: string, explicit?: ContentLang): ContentLang {
  if (explicit) return explicit;
  if (folderLang === "zh") return "zh";
  const tokens = body.replace(/<[^>]*>/g, " ").toLowerCase().match(/[a-z]+/g)?.slice(0, 600) ?? [];
  let id = 0;
  let en = 0;
  for (const t of tokens) {
    if (ID_WORDS.has(t)) id++;
    if (EN_WORDS.has(t)) en++;
  }
  return id > en ? "id" : "en";
}

export function readingTime(body: string, contentLang: ContentLang): number {
  const text = body
    .replace(/<[^>]*>/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!?\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/[#>*_`~-]/g, " ");
  if (contentLang === "zh") {
    const chars = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
    return Math.max(1, Math.ceil(chars / 400));
  }
  const words = (text.match(/\S+/g) ?? []).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function slugifyTag(tag: string): string {
  return tag
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

function toPost(entry: CollectionEntry<"blog">): BlogPost {
  const [folder, ...rest] = entry.id.split("/");
  const lang = folder as Lang;
  const slug = rest.join("/");
  const d = entry.data;
  const contentLang = detectContentLang(lang, entry.body ?? "", d.contentLang);
  return {
    entry,
    lang,
    slug,
    url: `/${lang}/blogs/${slug}/`,
    title: d.title,
    description: d.description,
    pubDate: d.pubDate,
    updatedDate: d.updatedDate,
    image: d.image,
    imageAlt: d.imageAlt ?? d.title,
    ogImage: d.ogImage,
    imageSrcset: d.imageSrcset,
    imageOg: d.imageOg,
    format: d.format,
    key: d.translationKey ?? slug,
    author: d.author,
    tags: d.tags,
    category: d.tags[0] ?? "",
    readingMinutes: readingTime(entry.body ?? "", contentLang),
    contentLang,
  };
}

/** Semua artikel terbit (bukan draft), terbaru dulu. */
export async function getPosts(lang?: Lang): Promise<BlogPost[]> {
  const entries = await getCollection("blog", ({ id, data }) => {
    if (data.draft) return false;
    return lang ? id.startsWith(`${lang}/`) : true;
  });
  return entries
    .map(toPost)
    .sort((a, b) => b.pubDate.valueOf() - a.pubDate.valueOf());
}

export function getCategories(posts: BlogPost[]): Category[] {
  const map = new Map<string, Category>();
  for (const p of posts) {
    for (const name of p.tags) {
      const slug = slugifyTag(name);
      if (!slug) continue;
      const cur = map.get(slug);
      if (cur) cur.count++;
      else map.set(slug, { name, slug, count: 1 });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function paginate<T>(items: T[], page: number, perPage: number) {
  const totalPages = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(Math.max(1, page), totalPages);
  return {
    items: items.slice((current - 1) * perPage, current * perPage),
    page: current,
    totalPages,
  };
}

export function getRelated(post: BlogPost, all: BlogPost[], limit = 3): BlogPost[] {
  return all
    .filter((p) => p.slug !== post.slug && p.lang === post.lang)
    .map((p) => ({ p, score: p.tags.filter((t) => post.tags.includes(t)).length }))
    .sort((a, b) => b.score - a.score || b.p.pubDate.valueOf() - a.p.pubDate.valueOf())
    .slice(0, limit)
    .map((x) => x.p);
}

export function formatDate(date: Date, lang: Lang | ContentLang): string {
  const locale = lang === "zh" ? "zh-CN" : lang === "id" ? "id-ID" : "en-US";
  return date.toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
}

/**
 * Varian gambar hasil upload admin: nama-480.webp, nama-800.webp, nama-1200.webp, nama-og.webp.
 * Dicek saat build; gambar lama (tanpa varian) tetap bekerja tanpa srcset.
 */
export interface ResolvedImage {
  src: string;
  srcset?: string;
  og: string;
  /** true jika `og` sudah berukuran standar 1200x630 */
  ogStandard: boolean;
}

export function resolveImage(src?: string, extra?: { srcset?: string; og?: string }): ResolvedImage | undefined {
  if (!src) return undefined;
  // Gambar dari database/S3: variasi sudah tercatat di database, tidak perlu cek file
  if (/^https?:\/\//i.test(src) || extra?.srcset || extra?.og) {
    return { src, srcset: extra?.srcset, og: extra?.og ?? src, ogStandard: Boolean(extra?.og) };
  }
  const result: ResolvedImage = { src, og: src, ogStandard: false };
  if (!/^\/images\/.+\.webp$/i.test(src)) return result;
  const base = src.replace(/\.webp$/i, "");
  const publicDir = path.resolve("public");
  const exists = (p: string) => fs.existsSync(path.join(publicDir, p));
  const sets = [480, 800, 1200]
    .filter((w) => exists(`${base}-${w}.webp`))
    .map((w) => `${base}-${w}.webp ${w}w`);
  if (sets.length) result.srcset = sets.join(", ");
  if (exists(`${base}-og.webp`)) {
    result.og = `${base}-og.webp`;
    result.ogStandard = true;
  }
  return result;
}
