// Format tampilan umum untuk admin.
const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-11-25" / "2026-11-25 10:30:00" (UTC dari database) -> "25 Nov 2026" */
export function fmtDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value.length <= 10 ? `${value}T00:00:00Z` : `${value.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: value.length <= 10 ? "UTC" : undefined });
}

export function fmtDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(`${value.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return value;
  return `${d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" })} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function timeAgo(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(`${value.replace(" ", "T")}Z`).getTime();
  if (Number.isNaN(d)) return value;
  const s = Math.max(0, Math.round((Date.now() - d) / 1000));
  if (s < 60) return "baru saja";
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} hari lalu`;
  return fmtDate(value);
}

export function bytes(n?: number | null): string {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const todayISO = () => new Date().toISOString().slice(0, 10);

export const actionLabel: Record<string, string> = {
  login: "Login",
  post_create: "Membuat artikel",
  post_update: "Mengubah artikel",
  post_publish: "Menerbitkan artikel",
  post_unpublish: "Membatalkan terbit",
  post_delete: "Menghapus artikel",
  category_create: "Menambah kategori",
  category_update: "Mengubah kategori",
  category_delete: "Menghapus kategori",
  media_upload: "Mengunggah gambar",
  media_delete: "Menghapus gambar",
  user_create: "Menambah pengguna",
  user_update: "Mengubah pengguna",
  user_delete: "Menghapus pengguna",
  user_password_reset: "Reset password pengguna",
  password_change: "Mengganti password",
  role_create: "Menambah peran",
  role_update: "Mengubah peran",
  role_delete: "Menghapus peran",
  site_rebuild: "Build ulang situs",
  ai_translate: "Terjemahan AI",
};

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'" };

/** HTML artikel -> teks polos dengan paragraf dipisah baris kosong (untuk hitung kata & deskripsi otomatis). */
export function htmlToText(html: string): string {
  return html
    .replace(/<\/(p|h[1-6]|li|tr|blockquote|ul|ol|table)>/gi, "$&\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_m, e: string) => ENT[e] ?? "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const isAscii = (s: string) => /^[A-Za-z0-9-]+$/.test(s);
