// Pembuat JSON-LD (schema.org) untuk halaman blog.
import { SITE_URL, SITE_NAME, abs, LOCALE_META, type Lang } from "./seo";
import type { BlogPost } from "./blog";

export interface Crumb {
  name: string;
  url: string; // path atau URL absolut
}

export function breadcrumbList(items: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: abs(c.url),
    })),
  };
}

export function collectionPage(opts: {
  name: string;
  description: string;
  url: string;
  lang: Lang;
  posts: BlogPost[];
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: opts.name,
    description: opts.description,
    url: abs(opts.url),
    inLanguage: LOCALE_META[opts.lang].html,
    isPartOf: { "@id": `${SITE_URL}/#website` },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: opts.posts.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: abs(p.url),
        name: p.title,
      })),
    },
  };
}

export function blogPosting(post: BlogPost, imageUrls: string[] = []) {
  const inLanguage =
    post.contentLang === "zh" ? "zh-CN" : post.contentLang === "id" ? "id" : "en";
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${abs(post.url)}#article`,
    mainEntityOfPage: { "@type": "WebPage", "@id": abs(post.url) },
    headline: post.title.slice(0, 110),
    description: post.description,
    image: imageUrls.length ? imageUrls.map(abs) : undefined,
    datePublished: post.pubDate.toISOString(),
    dateModified: (post.updatedDate ?? post.pubDate).toISOString(),
    author: { "@type": "Organization", name: post.author || SITE_NAME, url: SITE_URL },
    publisher: { "@id": `${SITE_URL}/#organization` },
    inLanguage,
    articleSection: post.category || undefined,
    keywords: post.tags.join(", "),
  };
}
