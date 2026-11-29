// Fungsi teks murni (tanpa Node/Astro) untuk SEO: slug & meta description otomatis.
// Dipakai oleh editor admin (browser) dan server, jadi hasilnya selalu sama.

const STOPWORDS = new Set(
  (
    // Indonesia
    "yang dan di ke dari untuk dengan pada dalam ini itu adalah atau agar bagi serta oleh akan sebagai " +
    "bahwa juga para sebuah suatu per lebih sangat apa bagaimana mengapa kenapa saat ketika " +
    // Inggris
    "the a an and of to in for on with at by from is are be as or"
  ).split(" ")
);

/** Slug dasar: huruf kecil, tanpa aksen, hanya a-z0-9 dan tanda hubung. */
export function slugify(input: string, maxLen = 100): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " dan ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/g, "");
}

/**
 * Slug ramah SEO dari judul: membuang kata sambung, maksimal ~60 karakter, dipotong di batas kata.
 * Judul non-Latin (mis. Mandarin) menghasilkan string kosong (slug mengikuti versi Indonesia).
 */
export function seoSlug(title: string, maxLen = 60): string {
  const words = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "";

  const meaningful = words.filter((w) => !STOPWORDS.has(w));
  const pick = meaningful.length >= 3 ? meaningful : words;

  let out = "";
  for (const w of pick) {
    const next = out ? `${out}-${w}` : w;
    if (next.length > maxLen) break;
    out = next;
  }
  out = out || pick[0].slice(0, maxLen);
  // Judul yang hampir seluruhnya non-Latin (mis. Mandarin) tidak menghasilkan slug yang berarti
  return out.length < 3 ? "" : out;
}

/** Bersihkan Markdown/HTML menjadi paragraf teks polos. */
export function markdownToParagraphs(md: string): string[] {
  const cleaned = md
    .replace(/\r\n/g, "\n")
    .replace(/```[\s\S]*?```/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<img[^>]*>/gi, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");

  return cleaned
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split("\n")
        .filter((l) => !/^\s*(#{1,6}\s|>|\||[-*_]{3,}\s*$|\d+\.\s|[-*+]\s)/.test(l))
        // baris pendek tanpa tanda baca akhir = judul/subjudul tebal, bukan kalimat isi
        .filter((l) => {
          const t = l.replace(/[*_`~]+/g, "").trim();
          return t.length >= 70 || /[.!?。！？:：”"')）]$/.test(t);
        })
        .join(" ")
        .replace(/[*_`~]+/g, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean);
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Meta description otomatis dari isi artikel: kalimat pembuka yang utuh,
 * panjang ideal 120–155 karakter (Mandarin 60–110).
 */
export function autoDescription(body: string, title = "", lang: "en" | "zh" = "en"): string {
  const [min, max] = lang === "zh" ? [60, 110] : [120, 155];
  const t = norm(title);

  const paragraphs = markdownToParagraphs(body).filter((p) => {
    if (p.length < 30) return false;
    const n = norm(p);
    return !(t && (n === t || (n.length < t.length + 12 && n.startsWith(t))));
  });
  if (paragraphs.length === 0) return "";

  const sentences = paragraphs
    .slice(0, 3)
    .join(" ")
    .split(/(?<=[.!?。！？])\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  let out = "";
  for (const s of sentences) {
    const next = out ? `${out} ${s}` : s;
    if (next.length > max) break;
    out = next;
    if (out.length >= min) break;
  }

  if (out.length >= min) return out;

  // Kalimat pertama terlalu pendek/panjang: potong di batas kata
  const flat = (out ? `${out} ${sentences.slice(out ? 1 : 0).join(" ")}` : sentences.join(" ")).trim();
  if (flat.length <= max) return flat;
  const cut = lang === "zh" ? flat.slice(0, max - 1) : flat.slice(0, max - 1).replace(/\s+\S*$/, "");
  return `${cut.replace(/[,;:，；：\s]+$/, "")}…`;
}

/** Nama file gambar: mengikuti slug judul (+ alt text untuk gambar di isi artikel). */
export function imageBaseName(slug: string, kind: "cover" | "inline" | "og", alt = ""): string {
  const base = slugify(slug, 70) || "gambar";
  if (kind === "cover") return base;
  if (kind === "og") return `${base}-og-image`;
  const altPart = seoSlug(alt, 40);
  return altPart ? `${base}-${altPart}` : `${base}-gambar`;
}

const HAN = "\\p{Script=Han}";

/** Slug Mandarin: karakter Han + huruf/angka Latin, dipisah tanda hubung. */
export function slugifyHan(input: string, maxChars = 24): string {
  const out = input
    .normalize("NFKC")
    .toLowerCase()
    // spasi di sebelah huruf Han dihapus ("个 汉语" -> "个汉语") agar tidak jadi tanda hubung
    .replace(new RegExp(`\\s+(?=[${HAN}])|(?<=[${HAN}])\\s+`, "gu"), "")
    .replace(new RegExp(`[^${HAN}a-z0-9]+`, "gu"), "-")
    .replace(/^-+|-+$/g, "");
  return Array.from(out).slice(0, maxChars).join("").replace(/-+$/g, "");
}

/**
 * Slug Mandarin otomatis dari judul: ambil bagian sebelum tanda baca pertama
 * (biasanya inti topik), maksimal ~20 karakter.
 */
export function zhSlug(title: string, maxChars = 20): string {
  const head = title.split(/[：:，,。！？!?、|—\-–（）()【】\[\]]/)[0] ?? title;
  return slugifyHan(head.length >= 4 ? head : title, maxChars);
}

/** Slug yang sesuai bahasa artikel. */
export function slugForLang(title: string, lang: "en" | "zh"): string {
  return lang === "zh" ? zhSlug(title) : seoSlug(title);
}
