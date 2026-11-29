#!/usr/bin/env node
// Memindahkan artikel lama (src/content/blog/**/*.md) dan gambarnya (public/images/blogs) ke MySQL + S3.
//   npm run db:import -- --dry-run          (hanya laporan, tidak menulis apa pun)
//   npm run db:import                       (impor sungguhan; aman diulang: artikel dengan lang+slug sama diperbarui)
//   opsi: --skip-images  (biarkan path gambar lama)   --only=en|zh   --limit=N
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { appRoot } from "../db/env.mjs";

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const SKIP_IMAGES = args.includes("--skip-images");
const ONLY = args.find((a) => a.startsWith("--only="))?.split("=")[1];
const LIMIT = Number(args.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? 0) || Infinity;

const root = appRoot();
const blogDir = path.join(root, "src", "content", "blog");
const publicDir = path.join(root, "public");

const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const slugify = (s, max = 60) =>
  String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max);
const categorySlug = (name, taken) => {
  let base = slugify(name) || `cat-${crypto.createHash("sha1").update(name).digest("hex").slice(0, 6)}`;
  let s = base;
  for (let i = 2; taken.has(s); i++) s = `${base}-${i}`;
  taken.add(s);
  return s;
};
const toDate = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").slice(0, 10));

// ---------- 1. baca artikel ----------
function readPosts() {
  const posts = [];
  for (const lang of ["en", "zh"]) {
    if (ONLY && ONLY !== lang) continue;
    const dir = path.join(blogDir, lang);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
      const raw = fs.readFileSync(path.join(dir, file), "utf8");
      const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
      if (!m) {
        console.warn(`  ! dilewati (tanpa frontmatter): ${lang}/${file}`);
        continue;
      }
      const fm = YAML.parse(m[1]) ?? {};
      const slug = file.replace(/\.md$/, "");
      posts.push({
        lang,
        slug,
        key: fm.translationKey ? String(fm.translationKey) : slug,
        title: String(fm.title ?? slug),
        description: String(fm.description ?? ""),
        body: m[2].replace(/^\s+/, ""),
        format: fm.format === "html" ? "html" : "md",
        draft: fm.draft === true,
        pubDate: toDate(fm.pubDate) || new Date().toISOString().slice(0, 10),
        updatedDate: fm.updatedDate ? toDate(fm.updatedDate) : null,
        author: String(fm.author ?? "Yifang Admin"),
        image: fm.image ? String(fm.image) : null,
        imageAlt: fm.imageAlt ? String(fm.imageAlt) : null,
        ogImage: fm.ogImage ? String(fm.ogImage) : null,
        tags: Array.isArray(fm.tags) ? fm.tags.map(String) : [],
        contentLang: fm.contentLang ? String(fm.contentLang) : null,
      });
    }
  }
  return posts.slice(0, LIMIT);
}

// ---------- 2. kategori (pasangan EN/ZH) ----------
function buildCategories(posts) {
  const list = [];
  const taken = new Set();
  const registryFile = path.join(root, "src", "data", "blog-categories.json");
  if (fs.existsSync(registryFile)) {
    for (const c of JSON.parse(fs.readFileSync(registryFile, "utf8"))) {
      const name = c.names?.en ?? c.names?.zh;
      if (!name) continue;
      taken.add(c.key);
      list.push({ slug: c.key, en: c.names?.en ?? null, zh: c.names?.zh ?? null });
    }
  }
  const find = (lang, name) => list.find((c) => c[lang] && same(c[lang], name));

  // pasangkan tag artikel EN/ZH berkunci sama menurut urutan tag
  const byKey = new Map();
  for (const p of posts) byKey.set(p.key, { ...(byKey.get(p.key) ?? {}), [p.lang]: p });
  for (const pair of byKey.values()) {
    const n = Math.max(pair.en?.tags.length ?? 0, pair.zh?.tags.length ?? 0);
    for (let i = 0; i < n; i++) {
      const e = pair.en?.tags[i]?.trim() ?? "";
      const z = pair.zh?.tags[i]?.trim() ?? "";
      const hit = (e && find("en", e)) || (z && find("zh", z));
      if (hit) {
        if (e && !hit.en) hit.en = e;
        if (z && !hit.zh) hit.zh = z;
        if (z && hit.zh && !same(hit.zh, z) && !find("zh", z)) list.push({ slug: categorySlug(z, taken), en: null, zh: z });
        if (e && hit.en && !same(hit.en, e) && !find("en", e)) list.push({ slug: categorySlug(e, taken), en: e, zh: null });
      } else if (e || z) {
        list.push({ slug: categorySlug(e || z, taken), en: e || null, zh: z || null });
      }
    }
  }
  // tag yang belum tercatat
  for (const p of posts) {
    for (const t of p.tags) {
      if (!find(p.lang, t)) list.push({ slug: categorySlug(t, taken), en: p.lang === "en" ? t : null, zh: p.lang === "zh" ? t : null });
    }
  }
  return list;
}

// ---------- 3. gambar ----------
const IMG_RE = /\/images\/blogs\/[^\s"')<>?#]+/g;
const MIME = { ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".avif": "image/avif" };

function imagePaths(posts) {
  const set = new Set();
  for (const p of posts) {
    [p.image, p.ogImage].forEach((x) => x && x.startsWith("/images/blogs/") && set.add(x));
    for (const m of p.body.matchAll(IMG_RE)) set.add(m[0]);
  }
  return [...set];
}

function resolveLocal(p) {
  for (const candidate of [p, safeDecode(p)]) {
    const file = path.join(publicDir, candidate);
    if (fs.existsSync(file)) return file;
  }
  return null;
}
const safeDecode = (s) => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};
const safeFileName = (name) => name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-");

// ---------- jalankan ----------
const posts = readPosts();
const categories = buildCategories(posts);
const paths = SKIP_IMAGES ? [] : imagePaths(posts);
const found = paths.map((p) => [p, resolveLocal(p)]);
const missing = found.filter(([, f]) => !f).map(([p]) => p);

console.log(`\nArtikel   : ${posts.length} (${posts.filter((p) => p.lang === "en").length} EN, ${posts.filter((p) => p.lang === "zh").length} ZH)`);
console.log(`Kategori  : ${categories.length}`);
console.log(`Gambar    : ${found.length - missing.length} file ditemukan${missing.length ? `, ${missing.length} tidak ditemukan` : ""}${SKIP_IMAGES ? " (dilewati)" : ""}`);
missing.forEach((p) => console.warn(`  ! file tidak ada di public/: ${p}`));

if (DRY) {
  console.log("\n--dry-run: tidak ada yang ditulis ke database/S3.\n");
  process.exit(0);
}

const { closePool, dbConfigured, exec, query, tx } = await import("../db/lib.mjs");
const storage = await import("../db/storage.mjs");

if (!dbConfigured()) {
  console.error("\nDatabase belum dikonfigurasi (.env).");
  process.exit(1);
}

try {
  console.log(`Penyimpanan gambar: ${storage.storageDriver() === "s3" ? "AWS S3" : "lokal (public/uploads)"}  →  ${storage.publicBase()}\n`);

  // gambar -> storage
  const urlMap = new Map();
  for (const [p, file] of found) {
    if (!file) continue;
    const ext = path.extname(file).toLowerCase();
    const key = `${storage.storagePrefix()}/legacy/${safeFileName(path.basename(file))}`;
    const buf = fs.readFileSync(file);
    const url = await storage.putObject(key, buf, MIME[ext] ?? "application/octet-stream");
    await exec(
      `INSERT INTO media (storage_key, url, kind, bytes_stored) VALUES (?, ?, 'inline', ?)
       ON DUPLICATE KEY UPDATE url = VALUES(url), bytes_stored = VALUES(bytes_stored), deleted_at = NULL`,
      [key, url, buf.length]
    );
    urlMap.set(p, url);
  }
  console.log(`  ✓ ${urlMap.size} gambar diunggah`);
  const rewrite = (text) => {
    let out = text;
    for (const [from, to] of urlMap) out = out.split(from).join(to);
    return out;
  };

  // kategori
  const catId = new Map();
  for (const c of categories) {
    await exec(
      `INSERT INTO categories (slug, name_en, name_zh) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE name_en = COALESCE(name_en, VALUES(name_en)), name_zh = COALESCE(name_zh, VALUES(name_zh))`,
      [c.slug, c.en, c.zh]
    );
    const [row] = await query("SELECT id FROM categories WHERE slug = ?", [c.slug]);
    catId.set(c.slug, row.id);
  }
  console.log(`  ✓ ${categories.length} kategori`);
  const findCat = (lang, name) => categories.find((c) => c[lang] && same(c[lang], name));

  // artikel
  let n = 0;
  for (const p of posts) {
    await tx(async (t) => {
      await t.exec(
        `INSERT INTO posts (lang, slug, translation_key, title, description, body, format, content_lang, status, pub_date, updated_date,
                            author_name, cover_url, cover_alt, og_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE translation_key = VALUES(translation_key), title = VALUES(title), description = VALUES(description),
           body = VALUES(body), format = VALUES(format), content_lang = VALUES(content_lang), status = VALUES(status),
           pub_date = VALUES(pub_date), updated_date = VALUES(updated_date), author_name = VALUES(author_name),
           cover_url = VALUES(cover_url), cover_alt = VALUES(cover_alt), og_url = VALUES(og_url), deleted_at = NULL`,
        [
          p.lang, p.slug, p.key, p.title, p.description, rewrite(p.body), p.format, p.contentLang,
          p.draft ? "draft" : "published", p.pubDate, p.updatedDate, p.author,
          p.image ? rewrite(p.image) : null, p.imageAlt, p.ogImage ? rewrite(p.ogImage) : null,
        ]
      );
      const [row] = await t.query("SELECT id FROM posts WHERE lang = ? AND slug = ?", [p.lang, p.slug]);
      await t.exec("DELETE FROM post_categories WHERE post_id = ?", [row.id]);
      let pos = 0;
      for (const tag of p.tags) {
        const c = findCat(p.lang, tag);
        if (c) await t.exec("INSERT IGNORE INTO post_categories (post_id, category_id, position) VALUES (?, ?, ?)", [row.id, catId.get(c.slug), pos++]);
      }
    });
    n++;
  }
  console.log(`  ✓ ${n} artikel\n`);
  console.log("Impor selesai. Jalankan build situs (npm run build): artikel kini dibaca dari MySQL.\n");
} catch (err) {
  console.error("\nImpor gagal:", err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
