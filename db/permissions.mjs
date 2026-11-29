// Daftar izin (permission) dan peran bawaan. Dipakai oleh migrasi, server admin, dan antarmuka admin.

export const PERMISSIONS = [
  { key: "posts.view_all", group: "Artikel", label: "Melihat semua artikel (bukan hanya milik sendiri)" },
  { key: "posts.create", group: "Artikel", label: "Membuat artikel" },
  { key: "posts.edit_own", group: "Artikel", label: "Mengedit artikel milik sendiri" },
  { key: "posts.edit_all", group: "Artikel", label: "Mengedit artikel siapa saja" },
  { key: "posts.publish", group: "Artikel", label: "Menerbitkan / membatalkan terbit" },
  { key: "posts.delete", group: "Artikel", label: "Menghapus artikel" },
  { key: "categories.manage", group: "Konten", label: "Mengelola kategori" },
  { key: "media.upload", group: "Konten", label: "Mengunggah gambar" },
  { key: "media.manage", group: "Konten", label: "Menghapus gambar di perpustakaan media" },
  { key: "ai.use", group: "Konten", label: "Memakai fitur AI (terjemahan, deskripsi)" },
  { key: "site.rebuild", group: "Situs", label: "Membangun ulang situs" },
  { key: "audit.view", group: "Situs", label: "Melihat log aktivitas" },
  { key: "users.manage", group: "Pengguna", label: "Mengelola pengguna" },
  { key: "roles.manage", group: "Pengguna", label: "Mengelola peran dan izin" },
];

export const ALL_PERMISSIONS = PERMISSIONS.map((p) => p.key);

const without = (...keys) => ALL_PERMISSIONS.filter((k) => !keys.includes(k));

/** Peran bawaan. superadmin selalu memiliki semua izin dan tidak bisa diubah. */
export const SYSTEM_ROLES = [
  {
    slug: "superadmin",
    name: "Super Admin",
    description: "Akses penuh, termasuk pengguna dan peran.",
    permissions: ALL_PERMISSIONS,
  },
  {
    slug: "admin",
    name: "Admin",
    description: "Mengelola konten dan pengguna, tanpa mengubah peran.",
    permissions: without("roles.manage"),
  },
  {
    slug: "editor",
    name: "Editor",
    description: "Mengedit dan menerbitkan semua artikel, kategori, dan media.",
    permissions: [
      "posts.view_all", "posts.create", "posts.edit_own", "posts.edit_all", "posts.publish", "posts.delete",
      "categories.manage", "media.upload", "media.manage", "ai.use", "site.rebuild",
    ],
  },
  {
    slug: "author",
    name: "Penulis",
    description: "Menulis dan mengedit artikel miliknya sendiri; terbit menunggu persetujuan editor.",
    permissions: ["posts.create", "posts.edit_own", "media.upload", "ai.use"],
  },
];

export function sanitizePermissions(list) {
  return [...new Set((Array.isArray(list) ? list : []).filter((k) => ALL_PERMISSIONS.includes(k)))];
}
