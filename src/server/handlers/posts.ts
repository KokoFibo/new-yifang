import { HttpError, ok, readJson, toInt } from "../http";
import { route } from "../router";
import { can } from "../permissions";
import { audit } from "../repo/audit";
import { createPost, deletePost, getPost, isLang, isSlug, listPosts, suggestSlug, updatePost } from "../repo/posts";

route("GET", "/posts", {}, async (c) => {
  const q = c.url.searchParams;
  const result = await listPosts({
    lang: q.get("lang") ?? undefined,
    status: q.get("status") ?? undefined,
    q: (q.get("q") ?? "").trim().slice(0, 100) || undefined,
    page: toInt(q.get("page"), 1),
    pageSize: toInt(q.get("pageSize"), 20, 5, 100),
    sort: q.get("sort") ?? undefined,
    order: q.get("order") ?? undefined,
    onlyUserId: can(c.user, "posts.view_all") ? undefined : c.user.id,
  });
  return ok(result);
});

// Saran slug yang masih kosong: ?lang=en&slug=judul&exceptId=12
route("GET", "/posts/slug", {}, async (c) => {
  const lang = c.url.searchParams.get("lang");
  const slug = c.url.searchParams.get("slug") ?? "";
  if (!isLang(lang) || !isSlug(slug, lang)) throw new HttpError(400, "Parameter tidak valid");
  const except = toInt(c.url.searchParams.get("exceptId"), 0, 0, 2_000_000_000);
  return ok(await suggestSlug(lang, slug, except || undefined));
});

// Cari artikel pasangan terjemahan berdasarkan kunci: ?key=slug-id&lang=zh -> artikel di bahasa itu
route("GET", "/posts/pair", {}, async (c) => {
  const key = c.url.searchParams.get("key") ?? "";
  const lang = c.url.searchParams.get("lang");
  if (!isLang(lang) || !key) throw new HttpError(400, "Parameter tidak valid");
  const { query } = await import("../../../db/lib.mjs");
  const [row] = await query("SELECT id FROM posts WHERE translation_key = ? AND lang = ? AND deleted_at IS NULL LIMIT 1", [key, lang]);
  return ok({ post: row ? await getPost(row.id) : null });
});

route("GET", "/posts/:id", {}, async (c) => {
  const post = await getPost(toInt(c.params.id, 0, 0, 2_000_000_000));
  if (!post) throw new HttpError(404, "Artikel tidak ditemukan");
  if (!can(c.user, "posts.view_all") && post.createdBy !== c.user.id) throw new HttpError(403, "Anda tidak boleh membuka artikel ini");
  return ok({ post });
});

route("POST", "/posts", { perm: "posts.create" }, async (c) => {
  const post = await createPost(await readJson(c.request, 3_000_000), c.user);
  await audit(c.user, post.status === "published" ? "post_publish" : "post_create", "post", post.id, `${post.lang}/${post.slug}`);
  return ok({ post });
});

route("PUT", "/posts/:id", {}, async (c) => {
  const id = toInt(c.params.id, 0, 0, 2_000_000_000);
  const before = await getPost(id);
  const post = await updatePost(id, await readJson(c.request, 3_000_000), c.user);
  const action = before?.status !== post.status ? (post.status === "published" ? "post_publish" : "post_unpublish") : "post_update";
  await audit(c.user, action, "post", post.id, `${post.lang}/${post.slug}`);
  return ok({ post });
});

route("DELETE", "/posts/:id", { perm: "posts.delete" }, async (c) => {
  const id = toInt(c.params.id, 0, 0, 2_000_000_000);
  const before = await getPost(id);
  await deletePost(id);
  await audit(c.user, "post_delete", "post", id, before ? `${before.lang}/${before.slug}` : undefined);
  return ok();
});
