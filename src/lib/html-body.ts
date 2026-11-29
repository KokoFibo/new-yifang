// Pemrosesan isi artikel berformat HTML (dari editor visual) untuk halaman publik:
// id pada sub-judul, daftar isi, tabel yang bisa digulir, atribut gambar. Fungsi murni (tanpa DOM).

export interface Heading {
  depth: number;
  slug: string;
  text: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function stripTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function headingId(text: string, used: Set<string>): string {
  let base = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  if (!base) base = "bagian";
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  used.add(id);
  return id;
}

export function processHtmlBody(html: string): { html: string; headings: Heading[] } {
  const used = new Set<string>();
  const headings: Heading[] = [];

  let out = html.replace(/<h([2-4])([^>]*)>([\s\S]*?)<\/h\1>/gi, (_m, level: string, attrs: string, inner: string) => {
    const text = stripTags(inner);
    const existing = attrs.match(/\sid="([^"]+)"/i)?.[1];
    const slug = existing ?? headingId(text, used);
    if (existing) used.add(existing);
    headings.push({ depth: Number(level), slug, text });
    const cleanAttrs = existing ? attrs : `${attrs} id="${slug}"`;
    return `<h${level}${cleanAttrs}>${inner}</h${level}>`;
  });

  // Tabel dibungkus agar bisa digulir ke samping di layar kecil
  out = out.replace(/<table\b/gi, '<div class="table-wrap"><table').replace(/<\/table>/gi, "</table></div>");

  // Gambar: pastikan lazy loading
  out = out.replace(/<img\b([^>]*?)(\/?)>/gi, (m, attrs: string, slash: string) => {
    let a = attrs;
    if (!/\sloading=/i.test(a)) a += ' loading="lazy"';
    if (!/\sdecoding=/i.test(a)) a += ' decoding="async"';
    return `<img${a}${slash}>`;
  });

  return { html: out, headings };
}
