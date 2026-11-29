<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { EditorContent } from "@tiptap/vue-3";
import type { Editor } from "@tiptap/core";
import Popover from "primevue/popover";
import { createArticleEditor, prettyHtml } from "../../scripts/wysiwyg";

const props = defineProps<{ modelValue: string }>();
const emit = defineEmits<{
  (e: "update:modelValue", v: string): void;
  (e: "request-image"): void;
  (e: "image-files", files: File[]): void;
  (e: "notice", message: string): void;
}>();

const editor = shallowRef<Editor>();
const tick = ref(0); // naik setiap kursor/pilihan berubah -> toolbar dihitung ulang
const htmlMode = ref(false);
const htmlText = ref("");

onMounted(() => {
  editor.value = createArticleEditor({
    content: props.modelValue,
    onChange: () => emit("update:modelValue", editor.value!.getHTML()),
    onSelection: () => tick.value++,
    onImageFiles: (files) => emit("image-files", files),
    onNotice: (m) => emit("notice", m),
  });
});
onBeforeUnmount(() => editor.value?.destroy());

// Perubahan dari luar (memuat artikel, hasil terjemahan)
watch(
  () => props.modelValue,
  (v) => {
    if (editor.value && v !== editor.value.getHTML()) editor.value.commands.setContent(v, false);
  }
);

const is = (name: string | Record<string, unknown>, attrs?: Record<string, unknown>) => {
  tick.value;
  return editor.value?.isActive(name as any, attrs) ?? false;
};
const run = (fn: (c: ReturnType<Editor["chain"]>) => any) => editor.value && fn(editor.value.chain().focus()).run();

const blockValue = computed(() => {
  tick.value;
  const e = editor.value;
  if (!e) return "p";
  return e.isActive("heading", { level: 2 }) ? "2" : e.isActive("heading", { level: 3 }) ? "3" : e.isActive("heading", { level: 4 }) ? "4" : "p";
});
const blocks = [
  { label: "Paragraf", value: "p" },
  { label: "Judul 2", value: "2" },
  { label: "Judul 3", value: "3" },
  { label: "Judul 4", value: "4" },
];
function setBlock(v: string) {
  run((c) => (v === "p" ? c.setParagraph() : c.setHeading({ level: Number(v) as 2 | 3 | 4 })));
}

const marks = [
  { name: "bold", label: "B", title: "Tebal (Ctrl+B)", cls: "font-extrabold", fn: (c: any) => c.toggleBold() },
  { name: "italic", label: "I", title: "Miring (Ctrl+I)", cls: "italic font-semibold", fn: (c: any) => c.toggleItalic() },
  { name: "underline", label: "U", title: "Garis bawah (Ctrl+U)", cls: "underline font-semibold", fn: (c: any) => c.toggleUnderline() },
  { name: "strike", label: "S", title: "Coret", cls: "line-through font-semibold", fn: (c: any) => c.toggleStrike() },
];
const aligns = [
  { v: "left", icon: "pi-align-left", title: "Rata kiri" },
  { v: "center", icon: "pi-align-center", title: "Tengah" },
  { v: "right", icon: "pi-align-right", title: "Rata kanan" },
  { v: "justify", icon: "pi-align-justify", title: "Rata kiri-kanan" },
];

// ---- Warna ----
const SWATCHES = [
  "#000000", "#374151", "#6B7280", "#C62A27", "#DC2626", "#EA580C", "#CA8A04", "#16A34A",
  "#0891B2", "#2563EB", "#7C3AED", "#DB2777", "#FEF08A", "#BBF7D0", "#BFDBFE", "#FBCFE8",
];
type ColorMode = "text" | "highlight" | "cell";
const colorPop = ref();
const colorMode = ref<ColorMode>("text");
const custom = ref("#c62a27");
const colorTitle = computed(() => ({ text: "Warna teks", highlight: "Warna stabilo", cell: "Warna latar sel" })[colorMode.value]);

function openColor(e: Event, mode: ColorMode) {
  colorMode.value = mode;
  colorPop.value.toggle(e);
}
function applyColor(color: string | null) {
  const mode = colorMode.value;
  run((c: any) => {
    if (mode === "text") return color ? c.setColor(color) : c.unsetColor();
    if (mode === "highlight") return color ? c.setHighlight({ color }) : c.unsetHighlight();
    return c.setCellAttribute("backgroundColor", color);
  });
  colorPop.value.hide();
}

// ---- Tabel ----
const tablePop = ref();
const tbl = ref({ rows: 3, cols: 3, header: true });
function insertTable() {
  run((c) => c.insertTable({ rows: Math.min(30, Math.max(1, tbl.value.rows)), cols: Math.min(10, Math.max(1, tbl.value.cols)), withHeaderRow: tbl.value.header }));
  tablePop.value.hide();
}
const tableCmds = [
  { cmd: "addRowBefore", label: "+ Baris atas" },
  { cmd: "addRowAfter", label: "+ Baris bawah" },
  { cmd: "deleteRow", label: "− Baris" },
  { cmd: "addColumnBefore", label: "+ Kolom kiri" },
  { cmd: "addColumnAfter", label: "+ Kolom kanan" },
  { cmd: "deleteColumn", label: "− Kolom" },
  { cmd: "mergeCells", label: "Gabung sel" },
  { cmd: "splitCell", label: "Pecah sel" },
  { cmd: "toggleHeaderRow", label: "Baris judul" },
];
const inTable = computed(() => is("table"));
const inImage = computed(() => is("image"));
const imageAlt = computed({
  get: () => {
    tick.value;
    return (editor.value?.getAttributes("image").alt as string) ?? "";
  },
  set: (v: string) => editor.value?.commands.updateAttributes("image", { alt: v }),
});

// ---- Link ----
function setLink() {
  const prev = editor.value?.getAttributes("link").href as string | undefined;
  const url = prompt("Alamat tautan (https://… atau /halaman). Kosongkan untuk menghapus.", prev ?? "https://");
  if (url === null) return;
  if (!url.trim() || url.trim() === "https://") run((c) => c.extendMarkRange("link").unsetLink());
  else run((c) => c.extendMarkRange("link").setLink({ href: url.trim() }));
}

// ---- Mode HTML ----
function setMode(mode: "visual" | "html") {
  if ((mode === "html") === htmlMode.value) return;
  if (mode === "html") htmlText.value = prettyHtml(editor.value!.getHTML());
  else editor.value!.commands.setContent(htmlText.value, true);
  htmlMode.value = mode === "html";
}

defineExpose({
  insertImage(attrs: Record<string, unknown>) {
    editor.value?.chain().focus().insertContent({ type: "image", attrs }).run();
  },
  getText: () => editor.value?.getText({ blockSeparator: "\n\n" }) ?? "",
  getHTML: () => {
    if (htmlMode.value) setMode("visual");
    return editor.value?.getHTML() ?? "";
  },
  syncFromHtml() {
    if (htmlMode.value) setMode("visual");
  },
});
</script>

<template>
  <div class="card relative">
    <!-- Toolbar -->
    <div class="sticky top-[6.75rem] z-20 rounded-t-[0.9rem] border-b border-slate-100 bg-white/95 backdrop-blur">
      <div class="flex flex-wrap items-center gap-0.5 px-2 py-1.5">
        <Button icon="pi pi-undo" text severity="secondary" size="small" v-tooltip.top="'Urungkan'" @click="run((c) => c.undo())" />
        <Button icon="pi pi-refresh" text severity="secondary" size="small" v-tooltip.top="'Ulangi'" class="[&_.pi]:scale-x-[-1]" @click="run((c) => c.redo())" />
        <span class="mx-1 h-5 w-px bg-slate-200" />
        <Select :model-value="blockValue" :options="blocks" option-label="label" option-value="value" class="w-[7.5rem] [&_.p-select-label]:!py-1" @update:model-value="setBlock" />
        <span class="mx-1 h-5 w-px bg-slate-200" />
        <Button
          v-for="m in marks"
          :key="m.name"
          text
          size="small"
          :severity="is(m.name) ? 'primary' : 'secondary'"
          :class="is(m.name) && '!bg-[var(--p-primary-50)]'"
          v-tooltip.top="m.title"
          @click="run(m.fn)"
        >
          <span :class="m.cls" class="px-0.5 text-[13px]">{{ m.label }}</span>
        </Button>
        <Button text size="small" severity="secondary" v-tooltip.top="'Warna teks'" @click="(e) => openColor(e, 'text')">
          <span class="border-b-[3px] border-brand px-0.5 text-[13px] font-bold leading-none">A</span>
          <i class="pi pi-angle-down text-[10px]" />
        </Button>
        <Button text size="small" severity="secondary" v-tooltip.top="'Stabilo'" @click="(e) => openColor(e, 'highlight')">
          <span class="rounded bg-yellow-200 px-1 text-[11px] font-bold">ab</span>
          <i class="pi pi-angle-down text-[10px]" />
        </Button>
        <span class="mx-1 h-5 w-px bg-slate-200" />
        <Button
          v-for="a in aligns"
          :key="a.v"
          :icon="`pi ${a.icon}`"
          text
          size="small"
          :severity="is({ textAlign: a.v }) ? 'primary' : 'secondary'"
          v-tooltip.top="a.title"
          @click="run((c) => c.setTextAlign(a.v))"
        />
        <span class="mx-1 h-5 w-px bg-slate-200" />
        <Button icon="pi pi-list" text size="small" :severity="is('bulletList') ? 'primary' : 'secondary'" v-tooltip.top="'Daftar poin'" @click="run((c) => c.toggleBulletList())" />
        <Button text size="small" :severity="is('orderedList') ? 'primary' : 'secondary'" v-tooltip.top="'Daftar nomor'" @click="run((c) => c.toggleOrderedList())"><span class="text-[12px] font-bold">1.</span></Button>
        <Button text size="small" :severity="is('blockquote') ? 'primary' : 'secondary'" v-tooltip.top="'Kutipan'" @click="run((c) => c.toggleBlockquote())"><span class="text-base font-bold leading-none">“</span></Button>
        <Button text size="small" severity="secondary" v-tooltip.top="'Garis pemisah'" @click="run((c) => c.setHorizontalRule())"><span class="text-base leading-none">―</span></Button>
        <span class="mx-1 h-5 w-px bg-slate-200" />
        <Button icon="pi pi-link" text size="small" :severity="is('link') ? 'primary' : 'secondary'" v-tooltip.top="'Tautan'" @click="setLink" />
        <Button icon="pi pi-image" label="Gambar" text size="small" severity="secondary" @click="emit('request-image')" />
        <Button icon="pi pi-table" label="Tabel" text size="small" severity="secondary" @click="(e) => tablePop.toggle(e)" />
        <Button icon="pi pi-eraser" text size="small" severity="secondary" v-tooltip.top="'Hapus format'" @click="run((c) => c.unsetAllMarks().clearNodes())" />
        <div class="ml-auto">
          <SelectButton
            :model-value="htmlMode ? 'html' : 'visual'"
            :options="[{ label: 'Visual', value: 'visual' }, { label: 'HTML', value: 'html' }]"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            size="small"
            @update:model-value="setMode"
          />
        </div>
      </div>

      <!-- Bar kontekstual: tabel -->
      <div v-if="inTable && !htmlMode" class="flex flex-wrap items-center gap-1.5 border-t border-slate-100 bg-slate-50 px-3 py-1.5">
        <span class="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Tabel</span>
        <Button v-for="c in tableCmds" :key="c.cmd" :label="c.label" size="small" severity="secondary" outlined class="!py-0.5 !text-[11px]" @click="run((ch: any) => ch[c.cmd]())" />
        <Button label="Warna sel" icon="pi pi-palette" size="small" severity="secondary" outlined class="!py-0.5 !text-[11px]" @click="(e) => openColor(e, 'cell')" />
        <Button label="Hapus tabel" size="small" severity="danger" text class="!py-0.5 !text-[11px]" @click="run((ch) => ch.deleteTable())" />
      </div>

      <!-- Bar kontekstual: gambar -->
      <div v-if="inImage && !htmlMode" class="flex flex-wrap items-center gap-1.5 border-t border-slate-100 bg-slate-50 px-3 py-1.5">
        <span class="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Gambar</span>
        <Button label="◧ Kiri" size="small" severity="secondary" outlined class="!py-0.5 !text-[11px]" @click="run((c) => c.updateAttributes('image', { class: 'img-left' }))" />
        <Button label="▣ Tengah" size="small" severity="secondary" outlined class="!py-0.5 !text-[11px]" @click="run((c) => c.updateAttributes('image', { class: 'img-center' }))" />
        <Button label="◨ Kanan" size="small" severity="secondary" outlined class="!py-0.5 !text-[11px]" @click="run((c) => c.updateAttributes('image', { class: 'img-right' }))" />
        <InputText v-model="imageAlt" class="min-w-[220px] flex-1 !py-1 !text-[11px]" placeholder="Alt text gambar" maxlength="200" />
        <Button label="Hapus" size="small" severity="danger" text class="!py-0.5 !text-[11px]" @click="run((c) => c.deleteSelection())" />
      </div>
    </div>

    <!-- Popover warna -->
    <Popover ref="colorPop">
      <div class="w-64">
        <p class="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">{{ colorTitle }}</p>
        <div class="mb-3 grid grid-cols-8 gap-1.5">
          <button
            v-for="c in SWATCHES"
            :key="c"
            class="h-6 w-6 cursor-pointer rounded-md border border-black/10 transition hover:scale-110"
            :style="{ background: c }"
            :title="c"
            @click="applyColor(c)"
          />
        </div>
        <div class="flex items-center gap-2">
          <input v-model="custom" type="color" class="h-8 w-10 cursor-pointer rounded border border-slate-200" />
          <Button label="Pakai" size="small" @click="applyColor(custom)" />
          <Button label="Hapus warna" size="small" severity="secondary" outlined @click="applyColor(null)" />
        </div>
      </div>
    </Popover>

    <!-- Popover tabel -->
    <Popover ref="tablePop">
      <div class="w-56 space-y-3">
        <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Sisipkan tabel</p>
        <div class="grid grid-cols-2 gap-3">
          <label class="text-xs font-semibold text-slate-600">Baris<InputText v-model.number="tbl.rows" type="number" min="1" max="30" class="mt-1 w-full" /></label>
          <label class="text-xs font-semibold text-slate-600">Kolom<InputText v-model.number="tbl.cols" type="number" min="1" max="10" class="mt-1 w-full" /></label>
        </div>
        <label class="flex items-center gap-2 text-[13px] text-slate-600"><Checkbox v-model="tbl.header" binary /> Baris pertama sebagai judul</label>
        <Button label="Sisipkan" class="w-full" size="small" @click="insertTable" />
      </div>
    </Popover>

    <!-- Area tulis -->
    <div v-show="!htmlMode">
      <EditorContent v-if="editor" :editor="editor" />
    </div>
    <Textarea v-show="htmlMode" v-model="htmlText" spellcheck="false" class="!min-h-[560px] w-full !rounded-none !border-0 !font-mono !text-xs" />
  </div>
</template>
