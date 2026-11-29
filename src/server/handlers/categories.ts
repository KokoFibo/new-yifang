import { ok, readJson, toInt } from "../http";
import { route } from "../router";
import { audit } from "../repo/audit";
import { createCategory, deleteCategory, listCategories, updateCategory } from "../repo/categories";

route("GET", "/categories", {}, async () => ok({ categories: await listCategories() }));

// Menambah kategori boleh dilakukan penulis saat menulis; mengubah/menghapus butuh izin kelola
route("POST", "/categories", { perm: ["categories.manage", "posts.create"] }, async (c) => {
  const category = await createCategory(await readJson(c.request, 10_000));
  await audit(c.user, "category_create", "category", category.id, category.nameEn ?? category.nameZh ?? "");
  return ok({ category });
});

route("PUT", "/categories/:id", { perm: "categories.manage" }, async (c) => {
  const category = await updateCategory(toInt(c.params.id, 0, 0, 2_000_000_000), await readJson(c.request, 10_000));
  await audit(c.user, "category_update", "category", category.id);
  return ok({ category });
});

route("DELETE", "/categories/:id", { perm: "categories.manage" }, async (c) => {
  await deleteCategory(toInt(c.params.id, 0, 0, 2_000_000_000));
  await audit(c.user, "category_delete", "category", c.params.id);
  return ok();
});
