import { query, exec } from "../../../db/lib.mjs";
import { readBuildStatus, rebuildEnabled, triggerRebuild } from "../../lib/admin/build";
import { AiError, aiConfigured, suggestDescription, translateToMandarin } from "../../lib/admin/translate";
import { slugifyHan, zhSlug } from "../../lib/seo-text";
import { storageDriver, publicBase } from "../../../db/storage.mjs";
import { HttpError, ok, readJson } from "../http";
import { route } from "../router";
import { audit, recentAudit } from "../repo/audit";
import { dashboardStats } from "../repo/posts";

route("GET", "/dashboard", {}, async (c) =>
  ok({
    stats: await dashboardStats(),
    build: await readBuildStatus(),
    rebuildEnabled: rebuildEnabled(),
    storage: { driver: storageDriver(), base: publicBase() },
    ai: aiConfigured(),
    activity: c.user.permissions.includes("audit.view") || c.user.roleSlug === "superadmin" ? await recentAudit(12) : [],
  })
);

route("GET", "/audit", { perm: "audit.view" }, async () => ok({ items: await recentAudit(100) }));

// ---- Build ulang situs ----
route("GET", "/rebuild", {}, async () => ok({ enabled: rebuildEnabled(), status: await readBuildStatus() }));
route("POST", "/rebuild", { perm: "site.rebuild" }, async (c) => {
  const result = await triggerRebuild();
  await audit(c.user, "site_rebuild", "site", undefined, result.message);
  return ok({ ...result, status: await readBuildStatus() });
});

// ---- AI: terjemahan Indonesia -> Mandarin & saran meta description ----
const MAX_BODY = 150_000;

route("POST", "/ai", { perm: "ai.use" }, async (c) => {
  const p = await readJson(c.request, 1_000_000);
  const title = String(p?.title ?? "").slice(0, 300);
  const body = String(p?.body ?? "");
  if (body.length > MAX_BODY) throw new HttpError(413, "Isi artikel terlalu panjang untuk fitur AI");
  try {
    if (p.task === "description") {
      if (body.trim().length < 50) throw new HttpError(422, "Isi artikel masih terlalu pendek");
      const description = await suggestDescription({ title, body, lang: p.lang === "zh" ? "zh" : "en", category: String(p.category ?? "").slice(0, 60) });
      return ok({ description });
    }

    if (p.task === "translate") {
      if (!title.trim() || body.trim().length < 50) throw new HttpError(422, "Isi judul dan isi artikel dulu sebelum diterjemahkan");
      const sourceTags: string[] = (Array.isArray(p.tags) ? p.tags : []).map(String).slice(0, 8);

      // kategori yang sudah punya nama Mandarin dipakai langsung; sisanya ikut diterjemahkan
      const known = new Map<string, { id: number; zh: string | null }>();
      if (sourceTags.length) {
        for (const r of await query("SELECT id, name_en, name_zh FROM categories WHERE name_en IN (?)", [sourceTags])) {
          known.set(String(r.name_en).toLowerCase(), { id: r.id, zh: r.name_zh });
        }
      }
      const missing = sourceTags.filter((t) => !known.get(t.toLowerCase())?.zh);

      const out = await translateToMandarin({
        title,
        description: String(p.description ?? "").slice(0, 400),
        body,
        imageAlt: String(p.imageAlt ?? "").slice(0, 250),
        categories: missing,
      });

      let k = 0;
      const tags: string[] = [];
      for (const t of sourceTags) {
        const hit = known.get(t.toLowerCase());
        if (hit?.zh) {
          tags.push(hit.zh);
          continue;
        }
        const zh = out.categories[k++] || t;
        tags.push(zh);
        if (hit && out.categories.length) await exec("UPDATE categories SET name_zh = ? WHERE id = ? AND name_zh IS NULL", [zh.slice(0, 60), hit.id]);
      }
      await audit(c.user, "ai_translate", "post", undefined, title.slice(0, 120));
      return ok({
        title: out.title,
        slug: slugifyHan(out.slug, 24) || zhSlug(out.title),
        description: out.description,
        body: out.body,
        imageAlt: out.imageAlt,
        tags,
      });
    }
    throw new HttpError(400, "Task tidak dikenal");
  } catch (err) {
    if (err instanceof AiError) throw new HttpError(err.status, err.message);
    throw err;
  }
});
