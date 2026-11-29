<script setup lang="ts">
import { onMounted, reactive, ref, watch } from "vue";
import { useConfirm } from "primevue/useconfirm";
import { ApiError, del, get, put, qs, upload } from "../api";
import { useAuth } from "../stores/auth";
import { useNotify } from "../composables/useNotify";
import { slugify } from "../../lib/seo-text";
import { bytes, fmtDate } from "../utils";

const auth = useAuth();
const notify = useNotify();
const confirm = useConfirm();

const items = ref<any[]>([]);
const total = ref(0);
const loading = ref(true);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement>();
const f = reactive({ q: "", page: 1, pageSize: 24 });

const detail = ref<any>(null);
const detailOpen = ref(false);
const altDraft = ref("");

async function load() {
  loading.value = true;
  try {
    const r = await get(`/media${qs({ ...f })}`);
    items.value = r.items;
    total.value = r.total;
  } catch (e) {
    notify.err(e);
  } finally {
    loading.value = false;
  }
}
let t: number | undefined;
watch(() => f.q, () => {
  window.clearTimeout(t);
  t = window.setTimeout(() => ((f.page = 1), load()), 300);
});
onMounted(load);

async function onFiles(e: Event) {
  const files = Array.from((e.target as HTMLInputElement).files ?? []);
  if (!files.length) return;
  uploading.value = true;
  let okCount = 0;
  for (const file of files) {
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "inline");
      fd.append("slug", slugify(file.name.replace(/\.[^.]+$/, "")) || "gambar");
      fd.append("alt", "");
      await upload("/media", fd);
      okCount++;
    } catch (err) {
      notify.err(err, file.name);
    }
  }
  uploading.value = false;
  (e.target as HTMLInputElement).value = "";
  if (okCount) {
    notify.ok(`${okCount} gambar diunggah dan dioptimasi ke WebP`);
    f.page = 1;
    load();
  }
}

function open(m: any) {
  detail.value = m;
  altDraft.value = m.alt ?? "";
  detailOpen.value = true;
}

async function copyUrl() {
  await navigator.clipboard.writeText(detail.value.url);
  notify.ok("URL disalin");
}
async function saveAlt() {
  try {
    await put(`/media/${detail.value.id}`, { alt: altDraft.value });
    detail.value.alt = altDraft.value;
    notify.ok("Alt text disimpan");
    load();
  } catch (e) {
    notify.err(e);
  }
}

function remove(force = false) {
  const m = detail.value;
  confirm.require({
    header: force ? "Gambar masih dipakai" : "Hapus gambar",
    message: force ? "Gambar ini dipakai di artikel. Hapus tetap? Gambar akan rusak di artikel tersebut." : "Hapus gambar ini dari penyimpanan?",
    icon: "pi pi-trash",
    acceptProps: { label: "Hapus", severity: "danger", size: "small" },
    rejectProps: { label: "Batal", severity: "secondary", outlined: true, size: "small" },
    accept: async () => {
      try {
        await del(`/media/${m.id}${force ? "?force=1" : ""}`);
        notify.ok("Gambar dihapus");
        detailOpen.value = false;
        load();
      } catch (e) {
        if (e instanceof ApiError && e.status === 409 && !force) remove(true);
        else notify.err(e);
      }
    },
  });
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <IconField>
        <InputIcon class="pi pi-search" />
        <InputText v-model="f.q" placeholder="Cari nama file atau alt…" class="w-72" />
      </IconField>
      <div class="flex items-center gap-3">
        <span class="hint">{{ total }} gambar</span>
        <Button v-if="auth.can('media.upload')" label="Unggah gambar" icon="pi pi-upload" :loading="uploading" @click="fileInput?.click()" />
        <input ref="fileInput" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif" class="hidden" @change="onFiles" />
      </div>
    </div>

    <div v-if="loading" class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-6">
      <Skeleton v-for="n in 12" :key="n" height="11rem" border-radius="0.9rem" />
    </div>
    <div v-else-if="!items.length" class="card py-16 text-center text-slate-400">
      <i class="pi pi-images mb-3 text-3xl" />
      <p>Belum ada gambar.</p>
    </div>
    <div v-else class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-6">
      <button
        v-for="m in items"
        :key="m.id"
        class="card group cursor-pointer overflow-hidden text-left transition hover:-translate-y-0.5 hover:shadow-lg"
        @click="open(m)"
      >
        <div class="aspect-[4/3] overflow-hidden bg-slate-100">
          <img :src="m.url" :alt="m.alt ?? ''" loading="lazy" class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
        </div>
        <div class="px-3 py-2.5">
          <p class="truncate text-xs font-semibold text-slate-700">{{ m.url.split("/").pop() }}</p>
          <p class="mt-0.5 text-[11px] text-slate-400">{{ m.width ?? "?" }}×{{ m.height ?? "?" }} · {{ bytes(m.bytesStored) }}</p>
        </div>
      </button>
    </div>

    <div v-if="total > f.pageSize" class="flex justify-center gap-2 pt-2">
      <Button icon="pi pi-angle-left" text severity="secondary" :disabled="f.page <= 1" @click="(f.page--, load())" />
      <span class="self-center text-[13px] text-slate-500">Halaman {{ f.page }} / {{ Math.ceil(total / f.pageSize) }}</span>
      <Button icon="pi pi-angle-right" text severity="secondary" :disabled="f.page >= Math.ceil(total / f.pageSize)" @click="(f.page++, load())" />
    </div>

    <Dialog v-model:visible="detailOpen" modal header="Detail gambar" :style="{ width: '44rem', maxWidth: '95vw' }">
      <div v-if="detail" class="grid gap-5 md:grid-cols-[1fr_16rem]">
        <img :src="detail.url" :alt="detail.alt ?? ''" class="max-h-[22rem] w-full rounded-xl bg-slate-100 object-contain ring-1 ring-slate-200" />
        <div class="space-y-3 text-[13px]">
          <div><p class="field-label">Ukuran</p><p>{{ detail.width }}×{{ detail.height }} px · {{ bytes(detail.bytesStored) }} <span v-if="detail.bytesOriginal" class="text-slate-400">(asli {{ bytes(detail.bytesOriginal) }})</span></p></div>
          <div><p class="field-label">Diunggah</p><p>{{ fmtDate(detail.createdAt) }}</p></div>
          <div>
            <p class="field-label">URL</p>
            <div class="flex gap-1.5"><InputText :model-value="detail.url" readonly class="min-w-0 flex-1 !text-[11px]" /><Button icon="pi pi-copy" severity="secondary" outlined aria-label="Salin" @click="copyUrl" /></div>
          </div>
          <div v-if="auth.can('media.manage')">
            <p class="field-label">Alt text</p>
            <div class="flex gap-1.5"><InputText v-model="altDraft" class="min-w-0 flex-1" maxlength="250" /><Button icon="pi pi-check" aria-label="Simpan alt" @click="saveAlt" /></div>
          </div>
        </div>
      </div>
      <template #footer>
        <Button v-if="auth.can('media.manage')" label="Hapus" icon="pi pi-trash" severity="danger" text @click="remove()" />
        <Button label="Tutup" severity="secondary" outlined @click="detailOpen = false" />
      </template>
    </Dialog>
  </div>
</template>
