import { exec, query } from "../../../db/lib.mjs";
import { HttpError, parseJsonColumn } from "../http";
import { invalidateUserCache } from "../auth";
import { ALL_PERMISSIONS, sanitizePermissions } from "../permissions";
import { slugify } from "../../lib/seo-text";

export interface RoleDto {
  id: number;
  slug: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem: boolean;
  userCount: number;
}

const dto = (r: any): RoleDto => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  description: r.description ?? "",
  permissions: r.slug === "superadmin" ? [...ALL_PERMISSIONS] : parseJsonColumn<string[]>(r.permissions, []),
  isSystem: Boolean(r.is_system),
  userCount: Number(r.user_count ?? 0),
});

const SELECT = `SELECT r.*, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count FROM roles r`;

export async function listRoles(): Promise<RoleDto[]> {
  return (await query(`${SELECT} ORDER BY r.is_system DESC, r.id`)).map(dto);
}

async function getRole(id: number): Promise<RoleDto | null> {
  const [row] = await query(`${SELECT} WHERE r.id = ?`, [id]);
  return row ? dto(row) : null;
}

function validate(input: any) {
  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) throw new HttpError(422, "Nama peran 2–80 karakter");
  const description = String(input.description ?? "").trim().slice(0, 250);
  return { name, description, permissions: sanitizePermissions(input.permissions) };
}

export async function createRole(input: any): Promise<RoleDto> {
  const v = validate(input);
  let base = slugify(v.name, 30) || "peran";
  let slug = base;
  for (let i = 2; (await query("SELECT id FROM roles WHERE slug = ?", [slug])).length; i++) slug = `${base}-${i}`;
  const res = await exec(
    "INSERT INTO roles (slug, name, description, permissions, is_system) VALUES (?, ?, ?, ?, 0)",
    [slug, v.name, v.description, JSON.stringify(v.permissions)]
  );
  return (await getRole(res.insertId))!;
}

export async function updateRole(id: number, input: any): Promise<RoleDto> {
  const role = await getRole(id);
  if (!role) throw new HttpError(404, "Peran tidak ditemukan");
  if (role.slug === "superadmin") throw new HttpError(422, "Peran Super Admin tidak bisa diubah");
  const v = validate(input);
  await exec("UPDATE roles SET name = ?, description = ?, permissions = ? WHERE id = ?", [v.name, v.description, JSON.stringify(v.permissions), id]);
  invalidateUserCache(); // izin berubah -> muat ulang untuk semua pengguna
  return (await getRole(id))!;
}

export async function deleteRole(id: number) {
  const role = await getRole(id);
  if (!role) throw new HttpError(404, "Peran tidak ditemukan");
  if (role.isSystem) throw new HttpError(422, "Peran bawaan tidak bisa dihapus");
  if (role.userCount > 0) throw new HttpError(422, `Masih ada ${role.userCount} pengguna dengan peran ini. Pindahkan dulu.`);
  await exec("DELETE FROM roles WHERE id = ?", [id]);
}
