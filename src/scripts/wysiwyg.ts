// Editor visual artikel (TipTap / ProseMirror): teks kaya, warna, tabel, gambar dengan posisi.
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import TextStyle from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import { cleanPastedHtml } from "./word-paste";

/** Gambar artikel: menyimpan posisi (class img-left/center/right), ukuran, dan srcset. */
const ArticleImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null },
      height: { default: null },
      srcset: { default: null },
      sizes: { default: null },
      loading: { default: "lazy" },
      decoding: { default: "async" },
      class: {
        default: "img-center",
        parseHTML: (el: HTMLElement) => (el.getAttribute("class") ?? "").match(/img-(left|center|right)/)?.[0] ?? "img-center",
        renderHTML: (attrs: Record<string, any>) => ({ class: attrs.class || "img-center" }),
      },
    };
  },
});

/** Warna latar sel tabel. */
const cellBackground = {
  backgroundColor: {
    default: null,
    parseHTML: (el: HTMLElement) => el.style.backgroundColor || null,
    renderHTML: (attrs: Record<string, any>) =>
      attrs.backgroundColor ? { style: `background-color: ${attrs.backgroundColor}` } : {},
  },
};
const Cell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellBackground };
  },
});
const HeaderCell = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellBackground };
  },
});

export interface ArticleEditorOptions {
  /** kosongkan bila editor dipasang lewat <EditorContent> (Vue) */
  element?: HTMLElement;
  content: string;
  /** dipanggil saat isi berubah */
  onChange: () => void;
  /** dipanggil saat pilihan/kursor berubah (untuk memperbarui toolbar) */
  onSelection: () => void;
  /** gambar yang ditempel/diseret ke editor */
  onImageFiles: (files: File[]) => void;
  onNotice: (message: string) => void;
}

export function createArticleEditor(opts: ArticleEditorOptions): Editor {
  return new Editor({
    ...(opts.element ? { element: opts.element } : {}),
    content: opts.content,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] } }),
      Underline,
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: "noopener noreferrer" } }),
      ArticleImage.configure({ inline: false, allowBase64: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      Table.configure({ resizable: false }),
      TableRow,
      HeaderCell,
      Cell,
    ],
    editorProps: {
      attributes: {
        class:
          "prose prose-slate max-w-none min-h-[560px] p-6 focus:outline-none prose-img:rounded-xl prose-a:text-primary prose-headings:scroll-mt-28",
        spellcheck: "true",
      },
      // Paste dari Word / Google Docs / web: bersihkan dulu
      transformPastedHTML: (html: string) => cleanPastedHtml(html, opts.onNotice),
      handlePaste: (_view, event) => {
        const data = event.clipboardData;
        if (!data) return false;
        // Word menaruh gambar render + HTML sekaligus: jika ada HTML, tempel sebagai teks biasa
        if (Array.from(data.types).includes("text/html")) return false;
        const files = Array.from(data.files).filter((f) => f.type.startsWith("image/"));
        if (!files.length) return false;
        event.preventDefault();
        opts.onImageFiles(files);
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (!files.length) return false;
        event.preventDefault();
        opts.onImageFiles(files);
        return true;
      },
    },
    onUpdate: opts.onChange,
    onSelectionUpdate: opts.onSelection,
    onTransaction: opts.onSelection,
  });
}

/** HTML yang lebih mudah dibaca di tab "HTML" (satu blok per baris). */
export function prettyHtml(html: string): string {
  return html
    .replace(/(<\/(?:p|h[2-4]|ul|ol|table|blockquote|li|tr|thead|tbody)>|<hr\s*\/?>)/gi, "$1\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}
