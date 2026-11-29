// Query untuk BUILD situs publik (dipakai content loader & astro.config). Hanya membaca artikel terbit.
import { query } from "./lib.mjs";

const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== ""));

/** Artikel terbit + nama kategori (bahasa artikel), urut sesuai posisi. */
export async function fetchPublishedPosts() {
  const rows = await query(
    `SELECT * FROM posts WHERE status = 'published' AND deleted_at IS NULL ORDER BY pub_date DESC, id DESC`
  );
  if (!rows.length) return [];
  const cats = await query(
    `SELECT pc.post_id, pc.position, c.name_en, c.name_zh, c.slug
       FROM post_categories pc JOIN categories c ON c.id = pc.category_id
      WHERE pc.post_id IN (?) ORDER BY pc.position, c.id`,
    [rows.map((r) => r.id)]
  );
  const byPost = new Map();
  for (const c of cats) {
    const list = byPost.get(c.post_id) ?? [];
    list.push(c);
    byPost.set(c.post_id, list);
  }
  return rows.map((r) => ({
    row: r,
    tags: (byPost.get(r.id) ?? [])
      .map((c) => (r.lang === "zh" ? c.name_zh || c.name_en : c.name_en || c.name_zh) || c.slug)
      .filter(Boolean),
  }));
}

/** Ubah baris DB menjadi data entri koleksi `blog` (null dibuang agar lolos skema Zod). */
export function rowToEntryData(row, tags) {
  return clean({
    title: row.title,
    description: row.description || `${row.title} — Yifang Group`,
    pubDate: row.pub_date,
    updatedDate: row.updated_date,
    image: row.cover_url,
    imageAlt: row.cover_alt,
    imageSrcset: row.cover_srcset,
    imageOg: row.cover_og_url,
    ogImage: row.og_url,
    format: row.format,
    translationKey: row.translation_key,
    author: row.author_name,
    tags: tags.length ? tags : undefined,
    draft: false,
    contentLang: row.content_lang,
  });
}

/** Peta redirect 301: slug lama -> slug sekarang (artikel yang slug-nya pernah diganti). */
export async function fetchRedirects() {
  const rows = await query(
    `SELECT h.lang, h.old_slug, p.slug
       FROM slug_history h JOIN posts p ON p.id = h.post_id
      WHERE p.status = 'published' AND p.deleted_at IS NULL AND h.old_slug <> p.slug`
  );
  const map = {};
  for (const r of rows) map[`/${r.lang}/blogs/${r.old_slug}`] = `/${r.lang}/blogs/${r.slug}/`;
  return map;
}

/** Tanggal terakhir diubah per URL artikel (untuk <lastmod> sitemap). */
export async function fetchLastmods(site) {
  const rows = await query(
    `SELECT lang, slug, COALESCE(updated_date, pub_date) AS d
       FROM posts WHERE status = 'published' AND deleted_at IS NULL`
  );
  const map = new Map();
  for (const r of rows) map.set(`${site}/${r.lang}/blogs/${encodeURI(r.slug)}/`, r.d);
  return map;
}
