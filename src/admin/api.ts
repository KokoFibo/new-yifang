// Klien API admin: fetch same-origin + penanganan error terpusat.
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T = any>(method: string, path: string, body?: unknown, form?: FormData): Promise<T> {
  const init: RequestInit = { method, credentials: "same-origin", headers: {} };
  if (form) init.body = form;
  else if (body !== undefined) {
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(`/api/admin${path}`, init);
  } catch {
    throw new ApiError("Tidak bisa terhubung ke server.", 0);
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* bukan JSON */
  }
  if (res.status === 401 && !path.startsWith("/auth/")) {
    const next = encodeURIComponent(location.pathname);
    location.assign(`/admin/login/?next=${next}`);
    throw new ApiError("Sesi berakhir", 401);
  }
  if (!res.ok || data?.ok === false) throw new ApiError(data?.error ?? `Permintaan gagal (${res.status})`, res.status);
  return data as T;
}

export const get = <T = any>(path: string) => request<T>("GET", path);
export const post = <T = any>(path: string, body?: unknown) => request<T>("POST", path, body ?? {});
export const put = <T = any>(path: string, body?: unknown) => request<T>("PUT", path, body ?? {});
export const del = <T = any>(path: string) => request<T>("DELETE", path);
export const upload = <T = any>(path: string, form: FormData) => request<T>("POST", path, undefined, form);

export const qs = (params: Record<string, string | number | undefined | null>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
};
