import { exec, query } from "../../../db/lib.mjs";
import { deleteObject, keyFromUrl } from "../../../db/storage.mjs";
import { HttpError, parseJsonColumn } from "../http";

export interface MediaDto {
  id: number;
  url: string;
  kind: "cover" | "inline" | "og";
  alt: string | null;
  width: number | null;
  height: number | null;
  bytesStored: number | null;
  bytesOriginal: number | null;
  srcset: string | null;
  ogUrl: string | null;
  createdAt: string;
}

interface Variant {
  key: string;
  url: string;
  width: number;
}

const dto = (r: any): MediaDto => ({
  id: r.id,
  url: r.url,
  kind: r.kind,
  alt: r.alt,
  width: r.width,
  height: r.height,
  bytesStored: r.bytes_stored,
  bytesOriginal: r.bytes_original,
  srcset: r.srcset,
  ogUrl: r.og_url,
  createdAt: r.created_at,
});

export interface NewMedia {
  storageKey: string;
  url: string;
  kind: "cover" | "inline" | "og";
  alt?: string | null;
  width?: number | null;
  height?: number | null;
  bytesOriginal?: number | null;
  bytesStored?: number | null;
  srcset?: string | null;
  ogUrl?: string | null;
  variants?: Variant[];
  userId?: number | null;
}

export async function insertMedia(m: NewMedia): Promise<MediaDto> {
  const res = await exec(
    `INSERT INTO media (storage_key, url, kind, alt, width, height, bytes_original, bytes_stored, srcset, og_url, variants, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      m.storageKey, m.url, m.kind, m.alt ?? null, m.width ?? null, m.height ?? null, m.bytesOriginal ?? null,
      m.bytesStored ?? null, m.srcset ?? null, m.ogUrl ?? null, JSON.stringify(m.variants ?? []), m.userId ?? null,
    ]
  );
  const [row] = await query("SELECT * FROM media WHERE id = ?", [res.insertId]);
  return dto(row);
}

export async function storageKeyTaken(key: string): Promise<boolean> {
  return (await query("SELECT id FROM media WHERE storage_key = ?", [key])).length > 0;
}

export async function listMedia(opts: { q?: string; kind?: string; page: number; pageSize: number }) {
  const where = ["deleted_at IS NULL"];
  const params: any[] = [];
  if (opts.kind === "og" || opts.kind === "cover" || opts.kind === "inline") {
    where.push("kind = ?");
    params.push(opts.kind);
  }
  if (opts.q) {
    where.push("(alt LIKE ? OR storage_key LIKE ?)");
    params.push(`%${opts.q}%`, `%${opts.q}%`);
  }
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM media WHERE ${where.join(" AND ")}`, params);
  const rows = await query(
    `SELECT * FROM media WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, opts.pageSize, (opts.page - 1) * opts.pageSize]
  );
  return { items: rows.map(dto), total: Number(total) };
}

export async function mediaUsage(url: string): Promise<number> {
  const [{ n }] = await query(
    `SELECT COUNT(*) AS n FROM posts WHERE deleted_at IS NULL
        AND (cover_url = ? OR og_url = ? OR cover_og_url = ? OR body LIKE CONCAT('%', ?, '%'))`,
    [url, url, url, url]
  );
  return Number(n);
}

export async function updateMediaAlt(id: number, alt: string) {
  const res = await exec("UPDATE media SET alt = ? WHERE id = ? AND deleted_at IS NULL", [alt.trim().slice(0, 255) || null, id]);
  if (!res.affectedRows) throw new HttpError(404, "Gambar tidak ditemukan");
}

export async function deleteMedia(id: number, force = false) {
  const [row] = await query("SELECT * FROM media WHERE id = ? AND deleted_at IS NULL", [id]);
  if (!row) throw new HttpError(404, "Gambar tidak ditemukan");
  const used = await mediaUsage(row.url);
  if (used > 0 && !force) throw new HttpError(409, `Gambar dipakai di ${used} artikel. Lepas dulu dari artikel tersebut.`);

  const keys = new Set<string>([row.storage_key]);
  for (const v of parseJsonColumn<Variant[]>(row.variants, [])) keys.add(v.key);
  const og = keyFromUrl(row.og_url ?? "");
  if (og) keys.add(og);
  for (const key of keys) {
    try {
      await deleteObject(key);
    } catch (err) {
      console.error("[media] gagal menghapus objek", key, (err as Error).message);
    }
  }
  await exec("UPDATE media SET deleted_at = UTC_TIMESTAMP() WHERE id = ?", [id]);
}
