<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { get, qs, upload } from "../api";
import { useNotify } from "../composables/useNotify";
import { bytes } from "../utils";

export interface PickedImage {
  id: number;
  url: string;
  alt: string;
  align: "left" | "center" | "right";
  /** untuk gambar di dalam artikel */
  inlineUrl: string;
  inlineWidth: number;
  inlineHeight: number;
  inlineSrcset: string | null;
  /** untuk sampul */
  srcset: string | null;
  ogUrl: string | null;
}

const props = defineProps<{
  visible: boolean;
  mode: "inline" | "cover" | "og";
  /** nama dasar file (ASCII) dari slug artikel; kosong = belum bisa mengunggah */
  baseSlug: string;
  defaultAlt?: string;
  /** file yang ditempel/diseret ke editor (membuka dialog langsung di tab unggah) */
  initialFile?: File | null;
}>();
const emit = defineEmits<{ (e: "update:visible", v: boolean): void; (e: "pick", img: PickedImage): void }>();

const notify = useNotify();
const tab = ref("0");
const file = ref<File | null>(null);
const preview = ref("");
const alt = ref("");
const align = ref<"left" | "center" | "right">("center");
const busy = ref(false);
const fileInput = ref<HTMLInputElement>();

const library = ref<any[]>([]);
const loadingLib = ref(false);
const q = ref("");
const selected = ref<any>(null);

const titles = { inline: "Sisipkan gambar", cover: "Gambar sampul", og: "Gambar OG (media sosial)" };
const needsAlt = computed(() => props.mode !== "og");

watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    tab.value = "0";
    file.value = null;
    preview.value = "";
    selected.value = null;
    alt.value = props.defaultAlt ?? "";
    align.value = "center";
    if (props.initialFile) setFile(props.initialFile);
  }
);

function setFile(f: File) {
  if (!f.type.startsWith("image/")) return notify.warn("File harus berupa gambar");
  file.value = f;
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = URL.createObjectURL(f);
}
function onPick(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) setFile(f);
  (e.target as HTMLInputElement).value = "";
}
function onDrop(e: DragEvent) {
  const f = e.dataTransfer?.files?.[0];
  if (f) setFile(f);
}

async function loadLibrary() {
  loadingLib.value = true;
  try {
    library.value = (await get(`/media${qs({ q: q.value, pageSize: 36, kind: props.mode === "og" ? "og" : undefined })}`)).items;
  } catch (e) {
    notify.err(e);
  } finally {
    loadingLib.value = false;
  }
}
watch(tab, (t) => t === "1" && !library.value.length && loadLibrary());
let timer: number | undefined;
watch(q, () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(loadLibrary, 300);
});

/** Pilih varian <=1200px dari srcset untuk gambar di dalam artikel. */
function inlineFrom(m: any) {
  const parts = String(m.srcset ?? "")
    .split(/,\s*/)
    .map((p) => p.trim().split(" "))
    .filter((p) => p.length === 2)
    .map(([url, w]) => ({ url, w: parseInt(w, 10) }));
  const width = m.width ?? 0;
  const v1200 = width > 1200 ? parts.find((p) => p.w === 1200) : undefined;
  const inlineWidth = v1200 ? 1200 : width;
  const set = parts.filter((p) => p.w <= inlineWidth && (v1200 || p.url !== m.url));
  if (!v1200 && m.url) set.push({ url: m.url, w: width });
  return {
    inlineUrl: v1200 ? v1200.url : m.url,
    inlineWidth,
    inlineHeight: m.height && width ? Math.round((inlineWidth * m.height) / width) : 0,
    inlineSrcset: set.length > 1 ? set.map((p) => `${p.url} ${p.w}w`).join(", ") : null,
  };
}

function finish(m: any, inline?: Partial<PickedImage>) {
  emit("pick", {
    id: m.id,
    url: m.url,
    alt: alt.value.trim(),
    align: align.value,
    inlineUrl: inline?.inlineUrl ?? m.url,
    inlineWidth: inline?.inlineWidth ?? m.width ?? 0,
    inlineHeight: inline?.inlineHeight ?? m.height ?? 0,
    inlineSrcset: inline?.inlineSrcset ?? null,
    srcset: m.srcset ?? null,
    ogUrl: m.ogUrl ?? null,
  });
  emit("update:visible", false);
}

async function doUpload() {
  if (!file.value) return;
  if (!props.baseSlug) return notify.warn("Isi judul artikel dulu agar nama file gambar sesuai judul.");
  if (needsAlt.value && !alt.value.trim()) return notify.warn("Isi alt text (deskripsi gambar) untuk SEO.");
  busy.value = true;
  try {
    const fd = new FormData();
    fd.append("file", file.value);
    fd.append("kind", props.mode);
    fd.append("slug", props.baseSlug);
    fd.append("alt", alt.value);
    const m = (await upload("/media", fd)).media;
    const saved = Math.max(0, Math.round((1 - m.bytesOut / m.bytesIn) * 100));
    notify.ok(`${bytes(m.bytesIn)} → ${bytes(m.bytesOut)} WebP (hemat ${saved}%)`, "Gambar diunggah");
    finish(m, { inlineUrl: m.inlineUrl, inlineWidth: m.inlineWidth, inlineHeight: m.inlineHeight, inlineSrcset: m.inlineSrcset });
  } catch (e) {
    notify.err(e);
  } finally {
    busy.value = false;
  }
}

function useSelected() {
  const m = selected.value;
  if (!m) return;
  if (needsAlt.value && !alt.value.trim()) alt.value = m.alt ?? "";
  if (needsAlt.value && !alt.value.trim()) return notify.warn("Isi alt text (deskripsi gambar) untuk SEO.");
  finish(m, props.mode === "inline" ? inlineFrom(m) : undefined);
}
</script>

<template>
  <Dialog :visible="visible" modal :header="titles[mode]" :style="{ width: '54rem', maxWidth: '96vw' }" @update:visible="(v) => emit('update:visible', v)">
    <Tabs v-model:value="tab">
      <TabList>
        <Tab value="0"><i class="pi pi-upload mr-2" />Unggah baru</Tab>
        <Tab value="1"><i class="pi pi-images mr-2" />Perpustakaan</Tab>
      </TabList>
      <TabPanels class="!px-0 !pb-0">
        <TabPanel value="0">
          <Message v-if="!baseSlug" severity="warn" :closable="false" class="mb-4"><span class="text-xs">Isi judul artikel dulu: nama file gambar mengikuti judul.</span></Message>
          <div
            class="flex min-h-[12rem] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-4 text-center transition hover:border-brand/50"
            @click="fileInput?.click()"
            @dragover.prevent
            @drop.prevent="onDrop"
          >
            <img v-if="preview" :src="preview" alt="" class="max-h-48 rounded-lg" />
            <template v-else>
              <i class="pi pi-cloud-upload mb-2 text-3xl text-slate-300" />
              <p class="text-[13px] font-semibold text-slate-600">Klik atau seret gambar ke sini</p>
              <p class="hint mt-1">JPG, PNG, WebP, GIF, AVIF · maks 12 MB · otomatis jadi WebP</p>
            </template>
          </div>
          <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" class="hidden" @change="onPick" />

          <div class="mt-4 space-y-4">
            <div v-if="needsAlt">
              <label class="field-label">Alt text (deskripsi gambar, juga untuk nama file)</label>
              <InputText v-model="alt" class="w-full" maxlength="200" placeholder="mis. Diagram posisi lidah untuk bunyi Zh Ch Sh" />
            </div>
            <div v-if="mode === 'inline'">
              <label class="field-label">Posisi</label>
              <SelectButton v-model="align" :options="[{ l: '◧ Kiri', v: 'left' }, { l: '▣ Tengah', v: 'center' }, { l: '◨ Kanan', v: 'right' }]" option-label="l" option-value="v" :allow-empty="false" />
            </div>
            <p v-if="mode === 'og'" class="hint">Gambar dipotong otomatis ke 1200×630 px (rasio kartu media sosial).</p>
          </div>
          <div class="mt-5 flex justify-end"><Button :label="mode === 'inline' ? 'Unggah & sisipkan' : 'Unggah & pakai'" icon="pi pi-check" :disabled="!file" :loading="busy" @click="doUpload" /></div>
        </TabPanel>

        <TabPanel value="1">
          <div class="mb-3 flex items-center justify-between gap-3">
            <IconField><InputIcon class="pi pi-search" /><InputText v-model="q" placeholder="Cari…" class="w-64" /></IconField>
            <span v-if="mode === 'og'" class="hint">Menampilkan gambar OG yang pernah diunggah.</span>
          </div>
          <div v-if="loadingLib" class="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6"><Skeleton v-for="n in 12" :key="n" height="5.5rem" /></div>
          <p v-else-if="!library.length" class="py-10 text-center text-slate-400">Belum ada gambar.</p>
          <div v-else class="grid max-h-[22rem] grid-cols-3 gap-3 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-6">
            <button
              v-for="m in library"
              :key="m.id"
              class="aspect-[4/3] cursor-pointer overflow-hidden rounded-lg ring-2 transition"
              :class="selected?.id === m.id ? 'ring-brand' : 'ring-transparent hover:ring-slate-300'"
              @click="(selected = m), (alt = alt || m.alt || '')"
            >
              <img :src="m.url" :alt="m.alt ?? ''" loading="lazy" class="h-full w-full object-cover" />
            </button>
          </div>
          <div v-if="selected" class="mt-4 space-y-4 border-t border-slate-100 pt-4">
            <div v-if="needsAlt">
              <label class="field-label">Alt text</label>
              <InputText v-model="alt" class="w-full" maxlength="200" />
            </div>
            <div v-if="mode === 'inline'">
              <label class="field-label">Posisi</label>
              <SelectButton v-model="align" :options="[{ l: '◧ Kiri', v: 'left' }, { l: '▣ Tengah', v: 'center' }, { l: '◨ Kanan', v: 'right' }]" option-label="l" option-value="v" :allow-empty="false" />
            </div>
          </div>
          <div class="mt-5 flex justify-end"><Button label="Pakai gambar ini" icon="pi pi-check" :disabled="!selected" @click="useSelected" /></div>
        </TabPanel>
      </TabPanels>
    </Tabs>
  </Dialog>
</template>
