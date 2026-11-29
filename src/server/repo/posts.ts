import { exec, query, tx } from "../../../db/lib.mjs";
import { isAllowedImageUrl } from "../../../db/storage.mjs";
import { sanitizeBodyHtml } from "../../lib/admin/sanitize";
import { HttpError } from "../http";
import { can, type SessionUser } from "../permissions";
import { cleanName, resolveCategoryIds, type Q } from "./categories";

export type Lang = "en" | "zh";
export const isLang = (v: unknown): v is Lang => v === "en" || v === "zh";

const SLUG_RE = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/;
const SLUG_ZH_RE = /^[\p{Script=Han}A-Za-z0-9]+(?:-[\p{Script=Han}A-Za-z0-9]+)*$/u;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isSlug = (v: unknown, lang: Lang = "en"): v is string =>
  typeof v === "string" && v.length > 0 && Array.from(v).length <= (lang === "zh" ? 60 : 160) && (lang === "zh" ? SLUG_ZH_RE : SLUG_RE).test(v);
export const isKey = (v: unknown): v is string => typeof v === "string" && v.length <= 160 && SLUG_RE.test(v);

export interface PostDto {
  id: number;
  lang: Lang;
  slug: string;
  translationKey: string;
  title: string;
  description: string;
  body: string;
  format: "md" | "html";
  status: "draft" | "published";
  pubDate: string;
  updatedDate: string | null;
  author: string;
  coverUrl: string | null;
  coverAlt: string | null;
  coverSrcset: string | null;
  coverOgUrl: string | null;
  ogUrl: string | null;
  tags: string[];
  createdBy: number | null;
  createdByName: string | null;
  updatedAt: string;
  sibling: { id: number; slug: string; title: string; status: string } | null;
}

const tagName = (lang: Lang, c: any) => (lang === "zh" ? c.name_zh || c.name_en : c.name_en || c.name_zh) || c.slug;

export async function getPost(id: number): Promise<PostDto | null> {
  const [p] = await query(
    `SELECT p.*, u.display_name AS creator FROM posts p LEFT JOIN users u ON u.id = p.created_by WHERE p.id = ? AND p.deleted_at IS NULL`,
    [id]
  );
  if (!p) return null;
  const cats = await query(
    `SELECT c.slug, c.name_en, c.name_zh FROM post_categories pc JOIN categories c ON c.id = pc.category_id
      WHERE pc.post_id = ? ORDER BY pc.position, c.id`,
    [id]
  );
  const [sib] = await query(
    `SELECT id, slug, title, status FROM posts WHERE translation_key = ? AND lang <> ? AND deleted_at IS NULL LIMIT 1`,
    [p.translation_key, p.lang]
  );
  return {
    id: p.id,
    lang: p.lang,
    slug: p.slug,
    translationKey: p.translation_key,
    title: p.title,
    description: p.description ?? "",
    body: p.body ?? "",
    format: p.format,
    status: p.status,
    pubDate: p.pub_date,
    updatedDate: p.updated_date,
    author: p.author_name,
    coverUrl: p.cover_url,
    coverAlt: p.cover_alt,
    coverSrcset: p.cover_srcset,
    coverOgUrl: p.cover_og_url,
    ogUrl: p.og_url,
    tags: cats.map((c: any) => tagName(p.lang, c)),
    createdBy: p.created_by,
    createdByName: p.creator,
    updatedAt: p.updated_at,
    sibling: sib ? { id: sib.id, slug: sib.slug, title: sib.title, status: sib.status } : null,
  };
}

// ---------------- Daftar ----------------
export interface ListFilters {
  lang?: string;
  status?: string;
  q?: string;
  page: number;
  pageSize: number;
  sort?: string;
  order?: string;
  onlyUserId?: number; // hanya artikel buatan pengguna ini
}

export async function listPosts(f: ListFilters) {
  const where = ["p.deleted_at IS NULL"];
  const params: any[] = [];
  if (isLang(f.lang)) (where.push("p.lang = ?"), params.push(f.lang));
  if (f.status === "draft" || f.status === "published") (where.push("p.status = ?"), params.push(f.status));
  if (f.q) (where.push("(p.title LIKE ? OR p.slug LIKE ?)"), params.push(`%${f.q}%`, `%${f.q}%`));
  if (f.onlyUserId) (where.push("p.created_by = ?"), params.push(f.onlyUserId));

  const sortCol = ({ title: "p.title", pubDate: "p.pub_date", updatedAt: "p.updated_at", status: "p.status" } as Record<string, string>)[f.sort ?? ""] ?? "p.pub_date";
  const dir = f.order === "asc" ? "ASC" : "DESC";

  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM posts p WHERE ${where.join(" AND ")}`, params);
  const rows = await query(
    `SELECT p.id, p.lang, p.slug, p.translation_key, p.title, p.status, p.pub_date, p.updated_at, p.author_name, p.cover_url, p.created_by,
            u.display_name AS creator,
            (SELECT IF(p.lang = 'zh', COALESCE(c.name_zh, c.name_en), COALESCE(c.name_en, c.name_zh))
               FROM post_categories pc JOIN categories c ON c.id = pc.category_id
              WHERE pc.post_id = p.id ORDER BY pc.position LIMIT 1) AS category,
            (SELECT s.id FROM posts s WHERE s.translation_key = p.translation_key AND s.lang <> p.lang AND s.deleted_at IS NULL LIMIT 1) AS sibling_id
       FROM posts p LEFT JOIN users u ON u.id = p.created_by
      WHERE ${where.join(" AND ")}
      ORDER BY ${sortCol} ${dir}, p.id DESC
      LIMIT ? OFFSET ?`,
    [...params, f.pageSize, (f.page - 1) * f.pageSize]
  );
  return {
    total: Number(total),
    items: rows.map((r: any) => ({
      id: r.id,
      lang: r.lang,
      slug: r.slug,
      translationKey: r.translation_key,
      title: r.title,
      status: r.status,
      pubDate: r.pub_date,
      updatedAt: r.updated_at,
      author: r.author_name,
      coverUrl: r.cover_url,
      category: r.category,
      createdBy: r.created_by,
      createdByName: r.creator,
      hasSibling: Boolean(r.sibling_id),
    })),
  };
}

// ---------------- Validasi ----------------
interface Valid {
  lang: Lang;
  slug: string;
  translationKey: string | null;
  title: string;
  description: string;
  body: string;
  format: "md" | "html";
  status: "draft" | "published";
  pubDate: string;
  author: string;
  coverUrl: string | null;
  coverAlt: string | null;
  coverSrcset: string | null;
  coverOgUrl: string | null;
  ogUrl: string | null;
  tags: string[];
}

function validImage(url: unknown, label: string): string | null {
  if (url == null || url === "") return null;
  if (!isAllowedImageUrl(url as string)) throw new HttpError(422, `${label} tidak valid`);
  return url as string;
}

export function validate(input: any): Valid {
  const fail = (m: string): never => {
    throw new HttpError(422, m);
  };
  if (!input || typeof input !== "object") fail("Data tidak valid");
  const lang = input.lang;
  if (!isLang(lang)) fail("Bahasa tidak valid");
  const slug = String(input.slug ?? "");
  if (!isSlug(slug, lang)) {
    fail(lang === "zh" ? "Slug hanya boleh karakter Mandarin, huruf, angka, dan tanda hubung (maks 60 karakter)" : "Slug hanya boleh huruf, angka, dan tanda hubung");
  }
  const status = input.status === "published" ? "published" : "draft";

  const title = String(input.title ?? "").trim();
  if (title.length < (status === "published" ? 5 : 1) || title.length > 200) fail("Judul harus 5–200 karakter");
  const description = String(input.description ?? "").trim();
  if (description.length > 300) fail("Deskripsi maksimal 300 karakter");
  if (status === "published" && description.length < 20) fail("Deskripsi minimal 20 karakter untuk diterbitkan");

  const pubDate = String(input.pubDate ?? "");
  if (!DATE_RE.test(pubDate) || Number.isNaN(Date.parse(pubDate))) fail("Tanggal terbit tidak valid");

  const tags = [...new Set((Array.isArray(input.tags) ? input.tags : []).map(cleanName).filter(Boolean))] as string[];
  if (tags.length > 8) fail("Maksimal 8 kategori");
  if (status === "published" && tags.length < 1) fail("Pilih minimal 1 kategori untuk diterbitkan");

  const author = String(input.author ?? "").trim() || "Yifang Admin";
  if (author.length > 100) fail("Nama penulis terlalu panjang");

  // Kunci pasangan terjemahan harus slug Latin. Tanpa kunci: pakai slug bila Latin, selain itu ditentukan saat simpan.
  const rawKey = input.translationKey ? String(input.translationKey) : isKey(slug) ? slug : null;
  if (rawKey !== null && !isKey(rawKey)) fail("Kunci terjemahan tidak valid (harus slug Latin)");
  const translationKey = rawKey;

  const format: "md" | "html" = input.format === "md" ? "md" : "html";
  let body = String(input.body ?? "");
  if (body.length > 600_000) fail("Isi artikel terlalu panjang");
  if (format === "html") body = sanitizeBodyHtml(body);
  if (status === "published" && body.replace(/<[^>]*>/g, "").trim().length < 50) fail("Isi artikel terlalu pendek untuk diterbitkan");

  const coverUrl = validImage(input.coverUrl, "Gambar sampul");
  let coverSrcset: string | null = null;
  if (input.coverSrcset) {
    coverSrcset = String(input.coverSrcset);
    const parts = coverSrcset.split(/,\s*/);
    const okSet = parts.length <= 6 && parts.every((p) => /^\S+ \d{2,4}w$/.test(p) && isAllowedImageUrl(p.split(" ")[0]));
    if (!okSet) fail("srcset sampul tidak valid");
  }

  return {
    lang,
    slug,
    translationKey,
    title,
    description,
    body: body.replace(/\r\n/g, "\n"),
    format,
    status,
    pubDate,
    author,
    coverUrl,
    coverAlt: input.coverAlt ? String(input.coverAlt).trim().slice(0, 250) : null,
    coverSrcset,
    coverOgUrl: validImage(input.coverOgUrl, "Gambar OG sampul"),
    ogUrl: validImage(input.ogUrl, "Gambar OG"),
    tags,
  };
}

// ---------------- Tulis ----------------
async function setCategories(t: Q, postId: number, lang: Lang, names: string[]) {
  const ids = await resolveCategoryIds(t, lang, names);
  await t.exec("DELETE FROM post_categories WHERE post_id = ?", [postId]);
  for (let i = 0; i < ids.length; i++) {
    await t.exec("INSERT INTO post_categories (post_id, category_id, position) VALUES (?, ?, ?)", [postId, ids[i], i]);
  }
}

const today = () => new Date().toISOString().slice(0, 10);

export async function createPost(input: any, user: SessionUser): Promise<PostDto> {
  const v = validate(input);
  if (v.status === "published" && !can(user, "posts.publish")) throw new HttpError(403, "Anda tidak punya izin menerbitkan artikel. Simpan sebagai draft.");

  const id = await tx(async (t) => {
    if ((await t.query("SELECT id FROM posts WHERE lang = ? AND slug = ?", [v.lang, v.slug])).length) {
      throw new HttpError(409, "Slug sudah dipakai artikel lain");
    }
    // slug ini mungkin pernah dipakai artikel lain yang kemudian diganti: lepaskan dari riwayat redirect
    await t.exec("DELETE FROM slug_history WHERE lang = ? AND old_slug = ?", [v.lang, v.slug]);
    const res = await t.exec(
      `INSERT INTO posts (lang, slug, translation_key, title, description, body, format, status, pub_date, author_name,
                          cover_url, cover_alt, cover_srcset, cover_og_url, og_url, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [v.lang, v.slug, v.translationKey ?? `zh-${Math.random().toString(36).slice(2, 10)}`, v.title, v.description, v.body, v.format, v.status, v.pubDate, v.author,
       v.coverUrl, v.coverAlt, v.coverSrcset, v.coverOgUrl, v.ogUrl, user.id, user.id]
    );
    await setCategories(t, res.insertId, v.lang, v.tags);
    return res.insertId as number;
  });
  return (await getPost(id))!;
}

export async function updatePost(id: number, input: any, user: SessionUser): Promise<PostDto> {
  const existing = await getPost(id);
  if (!existing) throw new HttpError(404, "Artikel tidak ditemukan");
  const mine = existing.createdBy === user.id;
  if (!can(user, "posts.edit_all") && !(mine && can(user, "posts.edit_own"))) throw new HttpError(403, "Anda tidak boleh mengedit artikel ini");

  const v = validate({ ...input, lang: existing.lang }); // bahasa tidak bisa diubah
  const publishing = v.status === "published";
  if (publishing && existing.status !== "published" && !can(user, "posts.publish")) {
    throw new HttpError(403, "Anda tidak punya izin menerbitkan artikel. Simpan sebagai draft.");
  }
  if (!publishing && existing.status === "published" && !can(user, "posts.publish")) {
    throw new HttpError(403, "Anda tidak punya izin membatalkan terbit artikel.");
  }

  await tx(async (t) => {
    const renamed = v.slug !== existing.slug;
    if (renamed) {
      if ((await t.query("SELECT id FROM posts WHERE lang = ? AND slug = ? AND id <> ?", [v.lang, v.slug, id])).length) {
        throw new HttpError(409, "Slug sudah dipakai artikel lain");
      }
      // URL lama -> redirect 301 ke slug baru; slug baru dilepas dari riwayat jika pernah dipakai
      await t.exec("DELETE FROM slug_history WHERE lang = ? AND old_slug = ?", [v.lang, v.slug]);
      await t.exec("INSERT IGNORE INTO slug_history (post_id, lang, old_slug) VALUES (?, ?, ?)", [id, v.lang, existing.slug]);
    }

    // Kunci pasangan: artikel EN yang kuncinya sama dengan slug-nya "membawa" pasangannya saat slug diganti
    let key = v.translationKey;
    if (!input.translationKey) key = existing.translationKey;
    if (renamed && v.lang === "en" && existing.translationKey === existing.slug) {
      key = v.slug;
      await t.exec("UPDATE posts SET translation_key = ? WHERE translation_key = ?", [key, existing.translationKey]);
    }

    const wasPublished = existing.status === "published";
    const updatedDate = wasPublished && publishing && v.pubDate !== today() ? today() : existing.updatedDate;

    await t.exec(
      `UPDATE posts SET slug = ?, translation_key = ?, title = ?, description = ?, body = ?, format = ?, status = ?, pub_date = ?,
              updated_date = ?, author_name = ?, cover_url = ?, cover_alt = ?, cover_srcset = ?, cover_og_url = ?, og_url = ?, updated_by = ?
        WHERE id = ?`,
      [v.slug, key, v.title, v.description, v.body, v.format, v.status, v.pubDate, updatedDate, v.author,
       v.coverUrl, v.coverAlt, v.coverSrcset, v.coverOgUrl, v.ogUrl, user.id, id]
    );
    await setCategories(t, id, v.lang, v.tags);
  });
  return (await getPost(id))!;
}

export async function deletePost(id: number) {
  const existing = await getPost(id);
  if (!existing) throw new HttpError(404, "Artikel tidak ditemukan");
  // Soft delete; slug dilepas agar bisa dipakai lagi. Data tetap ada di database.
  await exec(
    "UPDATE posts SET deleted_at = UTC_TIMESTAMP(), slug = CONCAT(LEFT(slug, 150), '~del', id), status = 'draft' WHERE id = ?",
    [id]
  );
}

export async function suggestSlug(lang: Lang, base: string, exceptId?: number): Promise<{ slug: string; changed: boolean }> {
  let candidate = base;
  for (let i = 2; i < 200; i++) {
    const rows = await query("SELECT id FROM posts WHERE lang = ? AND slug = ? AND deleted_at IS NULL AND id <> ?", [lang, candidate, exceptId ?? 0]);
    if (!rows.length) break;
    candidate = `${base}-${i}`;
  }
  return { slug: candidate, changed: candidate !== base };
}

export async function dashboardStats() {
  const byStatus = await query(`SELECT status, lang, COUNT(*) AS n FROM posts WHERE deleted_at IS NULL GROUP BY status, lang`);
  const [{ media }] = await query("SELECT COUNT(*) AS media FROM media WHERE deleted_at IS NULL");
  const [{ categories }] = await query("SELECT COUNT(*) AS categories FROM categories");
  const [{ users }] = await query("SELECT COUNT(*) AS users FROM users WHERE is_active = 1");
  const recent = await query(
    `SELECT p.id, p.lang, p.slug, p.title, p.status, p.updated_at, u.display_name AS editor
       FROM posts p LEFT JOIN users u ON u.id = p.updated_by
      WHERE p.deleted_at IS NULL ORDER BY p.updated_at DESC LIMIT 8`
  );
  const count = (status: string, lang?: string) =>
    byStatus.filter((r: any) => r.status === status && (!lang || r.lang === lang)).reduce((a: number, r: any) => a + Number(r.n), 0);
  return {
    posts: { published: count("published"), draft: count("draft"), en: count("published", "en") + count("draft", "en"), zh: count("published", "zh") + count("draft", "zh") },
    media: Number(media),
    categories: Number(categories),
    users: Number(users),
    recent: recent.map((r: any) => ({ id: r.id, lang: r.lang, slug: r.slug, title: r.title, status: r.status, updatedAt: r.updated_at, editor: r.editor })),
  };
}
