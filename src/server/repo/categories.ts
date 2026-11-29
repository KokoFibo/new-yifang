import { exec, query } from "../../../db/lib.mjs";
import { slugify } from "../../lib/seo-text";
import { HttpError } from "../http";

export interface CategoryDto {
  id: number;
  slug: string;
  nameEn: string | null;
  nameZh: string | null;
  postCount: number;
}

/** Antarmuka minimal yang sama untuk koneksi biasa maupun transaksi. */
export interface Q {
  query: (sql: string, params?: any[]) => Promise<any>;
  exec: (sql: string, params?: any[]) => Promise<any>;
}
const db: Q = { query, exec };

export function cleanName(raw: unknown): string {
  return String(raw ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

const dto = (r: any): CategoryDto => ({
  id: r.id,
  slug: r.slug,
  nameEn: r.name_en,
  nameZh: r.name_zh,
  postCount: Number(r.post_count ?? 0),
});

export async function listCategories(): Promise<CategoryDto[]> {
  const rows = await query(
    `SELECT c.*, COUNT(p.id) AS post_count
       FROM categories c
       LEFT JOIN post_categories pc ON pc.category_id = c.id
       LEFT JOIN posts p ON p.id = pc.post_id AND p.deleted_at IS NULL
      GROUP BY c.id ORDER BY COALESCE(c.name_en, c.name_zh)`
  );
  return rows.map(dto);
}

async function uniqueSlug(q: Q, name: string): Promise<string> {
  const base = slugify(name, 60) || `kategori-${Date.now().toString(36)}`;
  let slug = base;
  for (let i = 2; (await q.query("SELECT id FROM categories WHERE slug = ?", [slug])).length; i++) slug = `${base}-${i}`;
  return slug;
}

export async function createCategory(input: any, q: Q = db): Promise<CategoryDto> {
  const nameEn = cleanName(input.nameEn);
  const nameZh = cleanName(input.nameZh);
  if (!nameEn && !nameZh) throw new HttpError(422, "Isi minimal satu nama kategori");
  for (const [col, val] of [["name_en", nameEn], ["name_zh", nameZh]] as const) {
    if (val && (await q.query(`SELECT id FROM categories WHERE ${col} = ?`, [val])).length) {
      throw new HttpError(409, `Kategori "${val}" sudah ada`);
    }
  }
  const res = await q.exec("INSERT INTO categories (slug, name_en, name_zh) VALUES (?, ?, ?)", [
    await uniqueSlug(q, nameEn || nameZh), nameEn || null, nameZh || null,
  ]);
  const [row] = await q.query("SELECT * FROM categories WHERE id = ?", [res.insertId]);
  return dto(row);
}

export async function updateCategory(id: number, input: any): Promise<CategoryDto> {
  const nameEn = cleanName(input.nameEn);
  const nameZh = cleanName(input.nameZh);
  if (!nameEn && !nameZh) throw new HttpError(422, "Isi minimal satu nama kategori");
  for (const [col, val] of [["name_en", nameEn], ["name_zh", nameZh]] as const) {
    if (val && (await query(`SELECT id FROM categories WHERE ${col} = ? AND id <> ?`, [val, id])).length) {
      throw new HttpError(409, `Kategori "${val}" sudah ada`);
    }
  }
  const res = await exec("UPDATE categories SET name_en = ?, name_zh = ? WHERE id = ?", [nameEn || null, nameZh || null, id]);
  if (!res.affectedRows) throw new HttpError(404, "Kategori tidak ditemukan");
  const [row] = await query("SELECT *, 0 AS post_count FROM categories WHERE id = ?", [id]);
  return dto(row);
}

export async function deleteCategory(id: number) {
  const res = await exec("DELETE FROM categories WHERE id = ?", [id]);
  if (!res.affectedRows) throw new HttpError(404, "Kategori tidak ditemukan");
}

/** Nama kategori (bahasa artikel) -> id. Nama yang belum ada dibuat otomatis. Urutan dipertahankan. */
export async function resolveCategoryIds(q: Q, lang: "en" | "zh", names: string[]): Promise<number[]> {
  const col = lang === "zh" ? "name_zh" : "name_en";
  const ids: number[] = [];
  for (const raw of names) {
    const name = cleanName(raw);
    if (!name) continue;
    const [hit] = await q.query(`SELECT id FROM categories WHERE ${col} = ?`, [name]);
    let id: number;
    if (hit) id = hit.id;
    else {
      const res = await q.exec(`INSERT INTO categories (slug, ${col}) VALUES (?, ?)`, [await uniqueSlug(q, name), name]);
      id = res.insertId;
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}
