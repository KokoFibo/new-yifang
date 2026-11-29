// Penyaring HTML isi artikel (hasil editor visual / paste dari Word) sebelum disimpan.
// Hanya tag, atribut, dan gaya yang diizinkan yang lolos. Skrip, event handler, iframe, dll dibuang.
import sanitizeHtml from "sanitize-html";

const COLOR = [
  /^#[0-9a-f]{3,8}$/i,
  /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\)$/i,
  /^[a-z]{3,20}$/i, // nama warna (red, navy, ...)
];

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "br", "h2", "h3", "h4", "strong", "em", "u", "s", "mark", "span", "a",
    "ul", "ol", "li", "blockquote", "hr", "img", "sub", "sup", "code", "pre",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "class", "loading", "decoding", "srcset", "sizes"],
    span: ["style"],
    mark: ["style", "data-color"],
    p: ["style"],
    h2: ["style", "id"],
    h3: ["style", "id"],
    h4: ["style", "id"],
    li: ["style"],
    blockquote: ["style"],
    ol: ["start"],
    table: [],
    th: ["colspan", "rowspan", "style", "colwidth"],
    td: ["colspan", "rowspan", "style", "colwidth"],
    col: ["style", "span"],
  },
  allowedStyles: {
    "*": {
      color: COLOR,
      "background-color": COLOR,
      "text-align": [/^(left|right|center|justify)$/],
    },
    col: { width: [/^\d{1,4}(px|%)$/] },
  },
  allowedClasses: { img: ["img-left", "img-center", "img-right"] },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesAppliedToAttributes: ["href", "src"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  transformTags: {
    b: "strong",
    i: "em",
    strike: "s",
    del: "s",
    a: (tagName, attribs) => {
      const href = attribs.href ?? "";
      const external = /^https?:\/\//i.test(href);
      const out: Record<string, string> = { ...attribs };
      if (external) {
        out.target = "_blank";
        out.rel = "noopener noreferrer";
      } else {
        delete out.target;
        delete out.rel;
      }
      return { tagName, attribs: out };
    },
    img: (tagName, attribs) => ({
      tagName,
      attribs: { loading: "lazy", decoding: "async", ...attribs },
    }),
  },
};

/** Bersihkan HTML isi artikel. Hasil berupa HTML aman tanpa baris kosong ganda. */
export function sanitizeBodyHtml(dirty: string): string {
  const clean = sanitizeHtml(dirty, OPTIONS)
    .replace(/<p>(\s|&nbsp;|<br\s*\/?>)*<\/p>/gi, "") // paragraf kosong
    .replace(/\u00a0/g, " ")
    .replace(/(<\/(?:p|h[2-4]|ul|ol|table|blockquote|li|tr|thead|tbody)>|<hr\s*\/?>)/gi, "$1\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return clean;
}
