import { createMemoryHistory, createRouter, createWebHistory } from "vue-router";
import { useAuth } from "./stores/auth";

declare module "vue-router" {
  interface RouteMeta {
    title?: string;
    perm?: string | string[];
    public?: boolean;
    bare?: boolean;
  }
}

const router = createRouter({
  // Modul ini ikut dimuat di server (Astro memuat konfigurasi Vue); di sana `window` tidak ada
  history: typeof window === "undefined" ? createMemoryHistory("/admin/") : createWebHistory("/admin/"),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: "/login", name: "login", component: () => import("./views/LoginView.vue"), meta: { public: true, bare: true, title: "Masuk" } },
    { path: "/", name: "dashboard", component: () => import("./views/DashboardView.vue"), meta: { title: "Dashboard" } },
    { path: "/posts", name: "posts", component: () => import("./views/PostsView.vue"), meta: { title: "Artikel" } },
    { path: "/posts/new", name: "post-new", component: () => import("./views/PostEditorView.vue"), meta: { title: "Artikel baru", perm: "posts.create" } },
    { path: "/posts/:id(\\d+)", name: "post-edit", component: () => import("./views/PostEditorView.vue"), meta: { title: "Edit artikel" } },
    { path: "/categories", name: "categories", component: () => import("./views/CategoriesView.vue"), meta: { title: "Kategori", perm: ["categories.manage"] } },
    { path: "/media", name: "media", component: () => import("./views/MediaView.vue"), meta: { title: "Media", perm: ["media.upload", "media.manage"] } },
    { path: "/users", name: "users", component: () => import("./views/UsersView.vue"), meta: { title: "Pengguna", perm: "users.manage" } },
    { path: "/roles", name: "roles", component: () => import("./views/RolesView.vue"), meta: { title: "Peran & izin", perm: ["roles.manage", "users.manage"] } },
    { path: "/activity", name: "activity", component: () => import("./views/ActivityView.vue"), meta: { title: "Log aktivitas", perm: "audit.view" } },
    { path: "/profile", name: "profile", component: () => import("./views/ProfileView.vue"), meta: { title: "Profil saya" } },
    { path: "/:rest(.*)*", redirect: "/" },
  ],
});

router.beforeEach(async (to) => {
  const auth = useAuth();
  await auth.init();
  if (!to.meta.public && !auth.user) return { name: "login", query: to.fullPath !== "/" ? { next: to.fullPath } : {} };
  if (to.name === "login" && auth.user) return { name: "dashboard" };
  if (to.meta.perm && !auth.can(to.meta.perm)) return { name: "dashboard" };
  return true;
});

router.afterEach((to) => {
  document.title = `${to.meta.title ?? "Admin"} · Yifang Admin`;
});

export default router;
