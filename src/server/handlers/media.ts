import { HttpError, ok, readJson, toInt } from "../http";
import { MAX_UPLOAD_BYTES, processUpload } from "../images";
import { route } from "../router";
import { audit } from "../repo/audit";
import { deleteMedia, listMedia, updateMediaAlt } from "../repo/media";
import { imageBaseName } from "../../lib/seo-text";

route("GET", "/media", { perm: ["media.upload", "media.manage"] }, async (c) => {
  const q = c.url.searchParams;
  return ok(await listMedia({ kind: q.get("kind") ?? undefined, q: (q.get("q") ?? "").trim().slice(0, 100) || undefined, page: toInt(q.get("page"), 1), pageSize: toInt(q.get("pageSize"), 24, 6, 100) }));
});

// Unggah: multipart (file, kind, slug, alt)
route("POST", "/media", { perm: "media.upload" }, async (c) => {
  const length = Number(c.request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 512 * 1024) throw new HttpError(413, "Ukuran file maksimal 12 MB");
  let form: FormData;
  try {
    form = await c.request.formData();
  } catch {
    throw new HttpError(400, "Form upload tidak valid");
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new HttpError(400, "File tidak ditemukan");
  const rawKind = form.get("kind");
  const kind = rawKind === "cover" ? "cover" : rawKind === "og" ? "og" : "inline";
  const slug = String(form.get("slug") ?? "").slice(0, 120);
  const alt = String(form.get("alt") ?? "").slice(0, 250);
  if (!slug) throw new HttpError(422, "Isi judul/slug artikel dulu agar nama file gambar sesuai judul");

  const result = await processUpload(Buffer.from(await file.arrayBuffer()), imageBaseName(slug, kind, alt), kind, alt, c.user);
  await audit(c.user, "media_upload", "media", result.id, result.url);
  return ok({ media: result });
});

route("PUT", "/media/:id", { perm: "media.manage" }, async (c) => {
  const b = await readJson(c.request, 10_000);
  await updateMediaAlt(toInt(c.params.id, 0, 0, 2_000_000_000), String(b.alt ?? ""));
  return ok();
});

route("DELETE", "/media/:id", { perm: "media.manage" }, async (c) => {
  await deleteMedia(toInt(c.params.id, 0, 0, 2_000_000_000), c.url.searchParams.get("force") === "1");
  await audit(c.user, "media_delete", "media", c.params.id);
  return ok();
});
