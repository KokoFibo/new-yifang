import type { APIRoute } from "astro";
import { INDEXABLE } from "../lib/seo";

export const prerender = true;

const AGENTS = ["*", "OAI-SearchBot", "PerplexityBot", "ClaudeBot", "Applebot"];

const production = (sitemapURL: URL) =>
  AGENTS.map(
    (ua) => `User-agent: ${ua}\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n`
  ).join("\n") + `\nSitemap: ${sitemapURL.href}\n`;

// Domain sementara: larang semua crawler
const staging = `User-agent: *\nDisallow: /\n`;

export const GET: APIRoute = ({ site }) => {
  const body = INDEXABLE ? production(new URL("sitemap-index.xml", site)) : staging;
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
