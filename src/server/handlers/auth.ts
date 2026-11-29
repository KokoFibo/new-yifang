import { SESSION_COOKIE, clientIp, cookieOptions, loginLockedFor, loginWithPassword, recordLoginFailure, recordLoginSuccess } from "../auth";
import { HttpError, ok, readJson } from "../http";
import { route } from "../router";
import { changeOwnPassword, updateOwnProfile } from "../repo/users";
import { audit } from "../repo/audit";

const publicUser = (u: any) => ({ id: u.id, username: u.username, name: u.name, email: u.email, roleSlug: u.roleSlug, roleName: u.roleName, permissions: u.permissions });

route("POST", "/auth/login", { public: true }, async (c) => {
  const body = await readJson(c.request, 10_000);
  const username = String(body.username ?? "").trim().toLowerCase().slice(0, 60);
  const password = String(body.password ?? "").slice(0, 200);
  const ip = clientIp(c.request, c.clientAddress);
  const keys = [`ip:${ip}`, `user:${username}`];

  const locked = Math.max(...keys.map(loginLockedFor));
  if (locked) throw new HttpError(429, `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(locked / 60)} menit.`);

  const result = username && password ? await loginWithPassword(username, password) : null;
  if (!result) {
    keys.forEach(recordLoginFailure);
    await new Promise((r) => setTimeout(r, 500)); // memperlambat tebakan beruntun
    throw new HttpError(401, "Username atau password salah, atau akun dinonaktifkan.");
  }
  keys.forEach(recordLoginSuccess);
  c.cookies.set(SESSION_COOKIE, result.token, cookieOptions());
  await audit(result.user, "login", "user", result.user.id);
  return ok({ user: publicUser(result.user) });
});

route("POST", "/auth/logout", {}, async (c) => {
  c.cookies.delete(SESSION_COOKIE, { path: "/" });
  return ok();
});

route("GET", "/auth/me", {}, async (c) => ok({ user: publicUser(c.user) }));

route("PUT", "/auth/password", {}, async (c) => {
  const b = await readJson(c.request, 10_000);
  await changeOwnPassword(c.user.id, String(b.current ?? ""), String(b.next ?? ""));
  // token_version naik: sesi lama (termasuk ini) tidak berlaku lagi -> login ulang
  c.cookies.delete(SESSION_COOKIE, { path: "/" });
  await audit(c.user, "password_change", "user", c.user.id);
  return ok({ relogin: true });
});

route("PUT", "/auth/profile", {}, async (c) => {
  const user = await updateOwnProfile(c.user.id, await readJson(c.request, 10_000));
  return ok({ user });
});
