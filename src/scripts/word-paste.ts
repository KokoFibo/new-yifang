// Membersihkan HTML hasil paste dari Microsoft Word / Google Docs / web sebelum masuk ke editor:
//  - membuang sampah Word (komentar kondisional, <o:p>, class Mso*, gaya mso-*, <style>, dst.)
//  - mengubah "daftar palsu" Word (paragraf ber-bullet) menjadi <ul>/<ol> bertingkat
//  - menjaga warna teks, warna latar (stabilo), rata teks, tebal/miring/garis bawah
//  - membuang gambar lokal (file:/blob:/data:) yang tidak bisa dimuat
// Dijalankan di browser (memakai DOMParser). Jika gagal, HTML asli dikembalikan.

const NAMED_SKIP = /^(windowtext|window|inherit|initial|auto|transparent|currentcolor|black|white)$/i;
const HEX = /^#[0-9a-f]{3,8}$/i;
const RGB = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\)$/i;
const NAMED = /^[a-z]{3,20}$/i;

function goodColor(v: string, isBackground: boolean): boolean {
  const c = v.trim();
  if (NAMED_SKIP.test(c)) return false;
  if (isBackground && /^(#fff(fff)?|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))$/i.test(c)) return false;
  if (!isBackground && /^(#000(000)?|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))$/i.test(c)) return false;
  return HEX.test(c) || RGB.test(c) || NAMED.test(c);
}

/** Sisakan hanya gaya yang berarti; semua gaya mso-* dan font-* dibuang. */
export function cleanStyle(style: string): string {
  const out: string[] = [];
  for (const decl of style.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    let prop = decl.slice(0, i).trim().toLowerCase();
    const val = decl.slice(i + 1).trim().replace(/\s*!important$/i, "");
    if (prop === "background") prop = "background-color";
    if (prop === "color" && goodColor(val, false)) out.push(`color: ${val}`);
    else if (prop === "background-color" && goodColor(val, true)) out.push(`background-color: ${val}`);
    else if (prop === "text-align" && /^(left|right|center|justify)$/i.test(val)) out.push(`text-align: ${val.toLowerCase()}`);
    else if (prop === "font-weight" && /^(bold|bolder|[6-9]00)$/i.test(val)) out.push("font-weight: 700");
    else if (prop === "font-style" && /italic/i.test(val)) out.push("font-style: italic");
    else if (prop === "text-decoration" || prop === "text-decoration-line") {
      if (/underline/i.test(val)) out.push("text-decoration: underline");
      else if (/line-through/i.test(val)) out.push("text-decoration: line-through");
    }
  }
  return out.join("; ");
}

function unwrap(el: Element) {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  parent.removeChild(el);
}

function rename(el: Element, tag: string): Element {
  const doc = el.ownerDocument;
  const next = doc.createElement(tag);
  for (const a of Array.from(el.attributes)) next.setAttribute(a.name, a.value);
  while (el.firstChild) next.appendChild(el.firstChild);
  el.replaceWith(next);
  return next;
}

function removeComments(root: Node) {
  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, 128 /* NodeFilter.SHOW_COMMENT */);
  const found: Node[] = [];
  while (walker.nextNode()) found.push(walker.currentNode);
  found.forEach((n) => n.parentNode?.removeChild(n));
}

// ---------- Daftar Word ----------

const BULLET_ONLY = /^[\s\u00a0]*([·•○●◦▪■□–—\-o§Øü·]|\(?[0-9a-zA-Z]{1,3}[.)])[\s\u00a0]*$/;

function isWordListPara(p: Element): boolean {
  const style = p.getAttribute("style") ?? "";
  const cls = p.getAttribute("class") ?? "";
  return /mso-list\s*:\s*l\d+/i.test(style) || /MsoList(Bullet|Number)/i.test(cls);
}

function buildList(doc: Document, run: Element[]) {
  const first = run[0];
  const parent = first.parentNode;
  if (!parent) return;

  const root = doc.createElement("div");
  const stack: { level: number; el: Element }[] = [];

  for (const p of run) {
    const style = p.getAttribute("style") ?? "";
    const level = Number(style.match(/level(\d+)/i)?.[1] ?? 1);

    // penanda bullet/nomor: <span style="mso-list:Ignore">·</span>
    let marker = "";
    const ignored = Array.from(p.querySelectorAll("span")).find((s) => /mso-list\s*:\s*ignore/i.test(s.getAttribute("style") ?? ""));
    const candidate = ignored ?? Array.from(p.children).find((c) => c.tagName === "SPAN" && BULLET_ONLY.test(c.textContent ?? ""));
    if (candidate) {
      marker = (candidate.textContent ?? "").replace(/[\s\u00a0]+/g, "");
      candidate.remove();
    }
    const ordered = /^\(?[0-9a-zA-Z]{1,3}[.)]$/.test(marker);

    const li = doc.createElement("li");
    li.innerHTML = p.innerHTML.trim();

    while (stack.length && stack[stack.length - 1].level > level) stack.pop();
    if (!stack.length || stack[stack.length - 1].level < level) {
      const list = doc.createElement(ordered ? "ol" : "ul");
      if (!stack.length) root.appendChild(list);
      else {
        const top = stack[stack.length - 1].el;
        (top.lastElementChild ?? top).appendChild(list);
      }
      stack.push({ level, el: list });
    }
    stack[stack.length - 1].el.appendChild(li);
  }

  while (root.firstChild) parent.insertBefore(root.firstChild, first);
  run.forEach((p) => p.remove());
}

function convertWordLists(doc: Document, body: HTMLElement) {
  const done = new Set<Element>();
  for (const p of Array.from(body.querySelectorAll("p")).filter(isWordListPara)) {
    if (done.has(p)) continue;
    const run: Element[] = [];
    let cur: Element | null = p;
    while (cur && cur.tagName === "P" && isWordListPara(cur) && !done.has(cur)) {
      run.push(cur);
      done.add(cur);
      cur = cur.nextElementSibling;
    }
    buildList(doc, run);
  }
}

// ---------- Utama ----------

const KEEP_ATTR: Record<string, string[]> = {
  a: ["href", "title"],
  img: ["src", "alt", "title", "width", "height", "class"],
  td: ["colspan", "rowspan"],
  th: ["colspan", "rowspan"],
  ol: ["start"],
};

export function cleanPastedHtml(html: string, onNotice?: (message: string) => void): string {
  try {
    if (!/<[a-z]/i.test(html)) return html;
    const frag = html.match(/<!--StartFragment-->([\s\S]*?)<!--EndFragment-->/i);
    const doc = new DOMParser().parseFromString(frag ? frag[1] : html, "text/html");
    const body = doc.body;

    body.querySelectorAll("style, script, meta, link, xml, title, head, noscript").forEach((n) => n.remove());
    for (const el of Array.from(body.querySelectorAll("*"))) {
      if (el.tagName.includes(":")) {
        if (/^O:P$/i.test(el.tagName)) el.remove();
        else unwrap(el);
      }
    }
    removeComments(body);
    body.querySelectorAll('b[id^="docs-internal-guid"]').forEach(unwrap); // pembungkus Google Docs

    convertWordLists(doc, body);

    // <font color="..."> -> <span style="color: ...">
    body.querySelectorAll("font").forEach((f) => {
      const span = rename(f, "span");
      const color = span.getAttribute("color");
      if (color) span.setAttribute("style", `color: ${color}`);
    });

    // tingkat judul yang didukung editor: H2-H4
    body.querySelectorAll("h1").forEach((h) => rename(h, "h2"));
    body.querySelectorAll("h5, h6").forEach((h) => rename(h, "h4"));

    // gambar yang tidak bisa dimuat (lokal Word / data URI)
    let dropped = 0;
    body.querySelectorAll("img").forEach((img) => {
      const src = img.getAttribute("src") ?? "";
      if (!src || /^(file|blob|cid|data):/i.test(src)) {
        img.remove();
        dropped++;
      }
    });

    // atribut & gaya
    for (const el of Array.from(body.querySelectorAll("*"))) {
      const tag = el.tagName.toLowerCase();
      const keep = KEEP_ATTR[tag] ?? [];
      const bg = el.getAttribute("bgcolor");
      const align = el.getAttribute("align");
      let style = cleanStyle(el.getAttribute("style") ?? "");
      if (bg && /^(td|th)$/.test(tag) && goodColor(bg.startsWith("#") || !/^[0-9a-f]{6}$/i.test(bg) ? bg : `#${bg}`, true)) {
        style = [style, `background-color: ${bg.startsWith("#") || !/^[0-9a-f]{6}$/i.test(bg) ? bg : `#${bg}`}`].filter(Boolean).join("; ");
      }
      if (align && /^(left|right|center|justify)$/i.test(align) && /^(p|h[2-4]|td|th)$/.test(tag)) {
        style = [style, `text-align: ${align.toLowerCase()}`].filter(Boolean).join("; ");
      }
      const cls = tag === "img" ? (el.getAttribute("class") ?? "").match(/img-(left|center|right)/)?.[0] : undefined;
      for (const a of Array.from(el.attributes)) {
        if (!keep.includes(a.name)) el.removeAttribute(a.name);
      }
      if (style) el.setAttribute("style", style);
      if (cls) el.setAttribute("class", cls);
    }

    // span tanpa atribut tidak berguna
    body.querySelectorAll("span").forEach((s) => {
      if (!s.attributes.length) unwrap(s);
    });

    if (dropped) {
      onNotice?.(
        `${dropped} gambar dari dokumen tidak ikut tertempel (gambar di dalam Word tidak bisa dimuat langsung). Sisipkan lewat tombol Gambar atau seret filenya.`
      );
    }
    return body.innerHTML;
  } catch {
    return html;
  }
}
