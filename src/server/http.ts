export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const ok = (body: Record<string, unknown> = {}) => json(200, { ok: true, ...body });

export async function readJson(request: Request, maxBytes = 2_000_000): Promise<any> {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw new HttpError(415, "Content-Type harus application/json");
  }
  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "Data terlalu besar");
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "JSON tidak valid");
  }
}

export const toInt = (v: unknown, fallback: number, min = 1, max = 1000) => {
  const n = Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function parseJsonColumn<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}
