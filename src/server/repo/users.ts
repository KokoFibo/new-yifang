import { exec, query } from "../../../db/lib.mjs";
import { checkPasswordStrength, hashPassword, invalidateUserCache, verifyPassword } from "../auth";
import { HttpError } from "../http";
import { isSuperadmin, type SessionUser } from "../permissions";

const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface UserDto {
  id: number;
  username: string;
  name: string;
  email: string | null;
  roleId: number;
  roleSlug: string;
  roleName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

const SELECT = `SELECT u.id, u.username, u.display_name, u.email, u.is_active, u.last_login_at, u.created_at,
                       u.role_id, r.slug AS role_slug, r.name AS role_name
                  FROM users u JOIN roles r ON r.id = u.role_id`;

const dto = (r: any): UserDto => ({
  id: r.id,
  username: r.username,
  name: r.display_name,
  email: r.email,
  roleId: r.role_id,
  roleSlug: r.role_slug,
  roleName: r.role_name,
  isActive: Boolean(r.is_active),
  lastLoginAt: r.last_login_at,
  createdAt: r.created_at,
});

export async function listUsers(): Promise<UserDto[]> {
  return (await query(`${SELECT} ORDER BY u.is_active DESC, u.display_name`)).map(dto);
}

export async function getUser(id: number): Promise<UserDto | null> {
  const [row] = await query(`${SELECT} WHERE u.id = ?`, [id]);
  return row ? dto(row) : null;
}

async function activeSuperadmins(exceptId: number): Promise<number> {
  const [{ n }] = await query(
    `SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.slug = 'superadmin' AND u.is_active = 1 AND u.id <> ?`,
    [exceptId]
  );
  return Number(n);
}

async function roleBySlugOrId(roleId: number) {
  const [role] = await query("SELECT id, slug FROM roles WHERE id = ?", [roleId]);
  if (!role) throw new HttpError(422, "Peran tidak ditemukan");
  return role as { id: number; slug: string };
}

function validateProfile(input: any, partial = false) {
  const out: { name?: string; email?: string | null } = {};
  if (!partial || input.name !== undefined) {
    const name = String(input.name ?? "").trim();
    if (name.length < 2 || name.length > 120) throw new HttpError(422, "Nama lengkap 2–120 karakter");
    out.name = name;
  }
  if (!partial || input.email !== undefined) {
    const email = String(input.email ?? "").trim();
    if (email && (!EMAIL_RE.test(email) || email.length > 190)) throw new HttpError(422, "Format email tidak valid");
    out.email = email || null;
  }
  return out;
}

export async function createUser(input: any, actor: SessionUser): Promise<UserDto> {
  const username = String(input.username ?? "").trim().toLowerCase();
  if (!USERNAME_RE.test(username)) throw new HttpError(422, "Username 3–40 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung");
  const profile = validateProfile(input);
  const pwError = checkPasswordStrength(String(input.password ?? ""));
  if (pwError) throw new HttpError(422, pwError);
  const role = await roleBySlugOrId(Number(input.roleId));
  if (role.slug === "superadmin" && !isSuperadmin(actor)) throw new HttpError(403, "Hanya Super Admin yang boleh membuat Super Admin");

  const [exists] = await query("SELECT id FROM users WHERE username = ?", [username]);
  if (exists) throw new HttpError(409, "Username sudah dipakai");

  const res = await exec(
    "INSERT INTO users (username, display_name, email, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, ?, 1)",
    [username, profile.name, profile.email, await hashPassword(String(input.password)), role.id]
  );
  return (await getUser(res.insertId))!;
}

export async function updateUser(id: number, input: any, actor: SessionUser): Promise<UserDto> {
  const target = await getUser(id);
  if (!target) throw new HttpError(404, "Pengguna tidak ditemukan");
  const profile = validateProfile(input, true);
  const roleId = input.roleId !== undefined ? Number(input.roleId) : target.roleId;
  const isActive = input.isActive !== undefined ? Boolean(input.isActive) : target.isActive;
  const role = await roleBySlugOrId(roleId);

  const changesRole = role.id !== target.roleId;
  const deactivates = target.isActive && !isActive;
  if (actor.id === id && (changesRole || deactivates)) throw new HttpError(422, "Anda tidak bisa mengubah peran atau menonaktifkan akun sendiri");
  if ((role.slug === "superadmin" || target.roleSlug === "superadmin") && !isSuperadmin(actor)) {
    throw new HttpError(403, "Hanya Super Admin yang boleh mengubah akun Super Admin");
  }
  if (target.roleSlug === "superadmin" && (role.slug !== "superadmin" || !isActive) && (await activeSuperadmins(id)) === 0) {
    throw new HttpError(422, "Harus tersisa minimal satu Super Admin aktif");
  }

  await exec(
    "UPDATE users SET display_name = ?, email = ?, role_id = ?, is_active = ? WHERE id = ?",
    [profile.name ?? target.name, profile.email !== undefined ? profile.email : target.email, role.id, isActive ? 1 : 0, id]
  );
  if (deactivates || changesRole) await exec("UPDATE users SET token_version = token_version + 1 WHERE id = ?", [id]);
  invalidateUserCache(id);
  return (await getUser(id))!;
}

/** Atur ulang password pengguna lain (oleh admin). Semua sesi pengguna itu otomatis keluar. */
export async function resetPassword(id: number, password: string, actor: SessionUser) {
  const target = await getUser(id);
  if (!target) throw new HttpError(404, "Pengguna tidak ditemukan");
  if (target.roleSlug === "superadmin" && !isSuperadmin(actor)) throw new HttpError(403, "Hanya Super Admin yang boleh mengatur ulang password Super Admin");
  const err = checkPasswordStrength(password);
  if (err) throw new HttpError(422, err);
  await exec("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?", [await hashPassword(password), id]);
  invalidateUserCache(id);
}

export async function changeOwnPassword(userId: number, current: string, next: string) {
  const [row] = await query("SELECT password_hash FROM users WHERE id = ?", [userId]);
  if (!row || !(await verifyPassword(current, row.password_hash))) throw new HttpError(422, "Password saat ini salah");
  const err = checkPasswordStrength(next);
  if (err) throw new HttpError(422, err);
  await exec("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?", [await hashPassword(next), userId]);
  invalidateUserCache(userId);
}

export async function updateOwnProfile(userId: number, input: any): Promise<UserDto> {
  const profile = validateProfile(input);
  await exec("UPDATE users SET display_name = ?, email = ? WHERE id = ?", [profile.name, profile.email, userId]);
  invalidateUserCache(userId);
  return (await getUser(userId))!;
}

export async function deleteUser(id: number, actor: SessionUser) {
  const target = await getUser(id);
  if (!target) throw new HttpError(404, "Pengguna tidak ditemukan");
  if (actor.id === id) throw new HttpError(422, "Anda tidak bisa menghapus akun sendiri");
  if (target.roleSlug === "superadmin") {
    if (!isSuperadmin(actor)) throw new HttpError(403, "Hanya Super Admin yang boleh menghapus Super Admin");
    if ((await activeSuperadmins(id)) === 0) throw new HttpError(422, "Harus tersisa minimal satu Super Admin aktif");
  }
  await exec("DELETE FROM users WHERE id = ?", [id]);
  invalidateUserCache(id);
}
