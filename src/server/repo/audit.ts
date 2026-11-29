import { exec, query } from "../../../db/lib.mjs";
import type { SessionUser } from "../permissions";

/** Catat aksi admin. Kegagalan mencatat tidak boleh menggagalkan aksi utama. */
export async function audit(user: SessionUser | undefined, action: string, entity: string, entityId?: string | number, summary?: string) {
  try {
    await exec(
      "INSERT INTO audit_log (user_id, username, action, entity, entity_id, summary) VALUES (?, ?, ?, ?, ?, ?)",
      [user?.id ?? null, user?.username ?? null, action, entity, entityId != null ? String(entityId) : null, summary ? summary.slice(0, 250) : null]
    );
  } catch (err) {
    console.error("[audit]", (err as Error).message);
  }
}

export async function recentAudit(limit = 30) {
  const rows = await query(
    "SELECT id, username, action, entity, entity_id, summary, created_at FROM audit_log ORDER BY id DESC LIMIT ?",
    [Math.min(200, Math.max(1, limit))]
  );
  return rows.map((r: any) => ({
    id: r.id,
    username: r.username,
    action: r.action,
    entity: r.entity,
    entityId: r.entity_id,
    summary: r.summary,
    createdAt: r.created_at,
  }));
}
