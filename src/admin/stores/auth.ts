import { defineStore } from "pinia";
import { get, post } from "../api";

export interface Me {
  id: number;
  username: string;
  name: string;
  email: string | null;
  roleSlug: string;
  roleName: string;
  permissions: string[];
}

export const useAuth = defineStore("auth", {
  state: () => ({ user: null as Me | null, loaded: false }),
  getters: {
    initials: (s) =>
      (s.user?.name ?? "?")
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join(""),
  },
  actions: {
    can(permission: string | string[]): boolean {
      const u = this.user;
      if (!u) return false;
      if (u.roleSlug === "superadmin") return true;
      const list = Array.isArray(permission) ? permission : [permission];
      return list.some((p) => u.permissions.includes(p));
    },
    async init() {
      if (this.loaded) return;
      try {
        this.user = (await get("/auth/me")).user;
      } catch {
        this.user = null;
      }
      this.loaded = true;
    },
    async login(username: string, password: string) {
      this.user = (await post("/auth/login", { username, password })).user;
      this.loaded = true;
    },
    async logout() {
      try {
        await post("/auth/logout");
      } finally {
        this.user = null;
      }
    },
  },
});
