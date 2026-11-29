export { PERMISSIONS, ALL_PERMISSIONS, SYSTEM_ROLES, sanitizePermissions } from "../../db/permissions.mjs";

export interface SessionUser {
  id: number;
  username: string;
  name: string;
  email: string | null;
  roleId: number;
  roleSlug: string;
  roleName: string;
  permissions: string[];
}

export const isSuperadmin = (u?: SessionUser) => u?.roleSlug === "superadmin";

/** Super admin selalu lolos; peran lain dicek dari daftar izinnya. */
export function can(user: SessionUser | undefined, permission: string): boolean {
  if (!user) return false;
  return user.roleSlug === "superadmin" || user.permissions.includes(permission);
}
