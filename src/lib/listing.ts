// Logika daftar artikel (halaman utama blog, halaman 2+, dan halaman kategori).
import { getPosts, getCategories, paginate, slugifyTag, type BlogPost, type Category } from "./blog";
import type { Lang } from "./seo";

export const PER_PAGE = 9;

export interface Listing {
  all: BlogPost[];
  categories: Category[];
  active?: Category;
  featured?: BlogPost;
  items: BlogPost[];
  page: number;
  totalPages: number;
  scopedCount: number;
}

export async function buildListing(
  lang: Lang,
  categorySlug: string | undefined,
  page: number
): Promise<Listing> {
  const all = await getPosts(lang);
  const categories = getCategories(all);
  const active = categorySlug ? categories.find((c) => c.slug === categorySlug) : undefined;
  const scoped = active
    ? all.filter((p) => p.tags.some((t) => slugifyTag(t) === active.slug))
    : all;
  // Artikel terbaru jadi "unggulan" hanya di tampilan semua artikel
  const featured = !active && page === 1 ? scoped[0] : undefined;
  const list = active ? scoped : scoped.slice(1);
  const pg = paginate(list, page, PER_PAGE);
  return {
    all,
    categories,
    active,
    featured,
    items: pg.items,
    page: pg.page,
    totalPages: pg.totalPages,
    scopedCount: scoped.length,
  };
}
