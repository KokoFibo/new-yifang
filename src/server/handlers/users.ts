import { ok, readJson, toInt } from "../http";
import { route } from "../router";
import { ALL_PERMISSIONS, PERMISSIONS } from "../permissions";
import { audit } from "../repo/audit";
import { createRole, deleteRole, listRoles, updateRole } from "../repo/roles";
import { createUser, deleteUser, listUsers, resetPassword, updateUser } from "../repo/users";

const id = (v: string) => toInt(v, 0, 0, 2_000_000_000);

// ---- Pengguna ----
route("GET", "/users", { perm: "users.manage" }, async () => ok({ users: await listUsers() }));

route("POST", "/users", { perm: "users.manage" }, async (c) => {
  const user = await createUser(await readJson(c.request, 20_000), c.user);
  await audit(c.user, "user_create", "user", user.id, `${user.username} (${user.roleName})`);
  return ok({ user });
});

route("PUT", "/users/:id", { perm: "users.manage" }, async (c) => {
  const user = await updateUser(id(c.params.id), await readJson(c.request, 20_000), c.user);
  await audit(c.user, "user_update", "user", user.id, `${user.username} (${user.roleName}${user.isActive ? "" : ", nonaktif"})`);
  return ok({ user });
});

route("POST", "/users/:id/password", { perm: "users.manage" }, async (c) => {
  const b = await readJson(c.request, 10_000);
  await resetPassword(id(c.params.id), String(b.password ?? ""), c.user);
  await audit(c.user, "user_password_reset", "user", c.params.id);
  return ok();
});

route("DELETE", "/users/:id", { perm: "users.manage" }, async (c) => {
  await deleteUser(id(c.params.id), c.user);
  await audit(c.user, "user_delete", "user", c.params.id);
  return ok();
});

// ---- Peran ----
// Daftar peran dibutuhkan untuk mengisi pilihan peran saat membuat pengguna
route("GET", "/roles", { perm: ["users.manage", "roles.manage"] }, async () => ok({ roles: await listRoles() }));
route("GET", "/permissions", {}, async () => ok({ permissions: PERMISSIONS, all: ALL_PERMISSIONS }));

route("POST", "/roles", { perm: "roles.manage" }, async (c) => {
  const role = await createRole(await readJson(c.request, 20_000));
  await audit(c.user, "role_create", "role", role.id, role.name);
  return ok({ role });
});

route("PUT", "/roles/:id", { perm: "roles.manage" }, async (c) => {
  const role = await updateRole(id(c.params.id), await readJson(c.request, 20_000));
  await audit(c.user, "role_update", "role", role.id, role.name);
  return ok({ role });
});

route("DELETE", "/roles/:id", { perm: "roles.manage" }, async (c) => {
  await deleteRole(id(c.params.id));
  await audit(c.user, "role_delete", "role", c.params.id);
  return ok();
});
