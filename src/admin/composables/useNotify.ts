import { useToast } from "primevue/usetoast";

/** Notifikasi singkat (toast) yang seragam di seluruh admin. */
export function useNotify() {
  const toast = useToast();
  return {
    ok: (detail: string, summary = "Berhasil") => toast.add({ severity: "success", summary, detail, life: 3200 }),
    info: (detail: string, summary = "Info") => toast.add({ severity: "info", summary, detail, life: 4500 }),
    warn: (detail: string, summary = "Perhatian") => toast.add({ severity: "warn", summary, detail, life: 6000 }),
    err: (e: unknown, summary = "Gagal") =>
      toast.add({ severity: "error", summary, detail: e instanceof Error ? e.message : String(e), life: 6500 }),
  };
}
