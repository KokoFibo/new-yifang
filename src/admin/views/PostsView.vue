<script setup lang="ts">
import { onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useConfirm } from "primevue/useconfirm";
import { del, get, qs } from "../api";
import { useAuth } from "../stores/auth";
import { useNotify } from "../composables/useNotify";
import { fmtDate } from "../utils";

const router = useRouter();
const auth = useAuth();
const notify = useNotify();
const confirm = useConfirm();

const rows = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const f = reactive({ q: "", lang: "", status: "", page: 1, pageSize: 20, sort: "pubDate", order: "desc" });

const langs = [{ label: "Semua bahasa", value: "" }, { label: "English / Indonesia (EN)", value: "en" }, { label: "Mandarin (ZH)", value: "zh" }];
const statuses = [{ label: "Semua status", value: "" }, { label: "Terbit", value: "published" }, { label: "Draft", value: "draft" }];

async function load() {
  loading.value = true;
  try {
    const r = await get(`/posts${qs({ ...f })}`);
    rows.value = r.items;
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
watch(() => [f.lang, f.status], () => ((f.page = 1), load()));
onMounted(load);

function onPage(e: any) {
  f.page = e.page + 1;
  f.pageSize = e.rows;
  load();
}
function onSort(e: any) {
  f.sort = e.sortField;
  f.order = e.sortOrder === 1 ? "asc" : "desc";
  f.page = 1;
  load();
}

function remove(row: any) {
  confirm.require({
    header: "Hapus artikel",
    message: `Hapus "${row.title}"? Artikel hilang dari situs setelah build berikutnya. Data tetap tersimpan di database.`,
    icon: "pi pi-trash",
    acceptProps: { label: "Hapus", severity: "danger", size: "small" },
    rejectProps: { label: "Batal", severity: "secondary", outlined: true, size: "small" },
    accept: async () => {
      try {
        await del(`/posts/${row.id}`);
        notify.ok("Artikel dihapus");
        load();
      } catch (e) {
        notify.err(e);
      }
    },
  });
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <IconField>
          <InputIcon class="pi pi-search" />
          <InputText v-model="f.q" placeholder="Cari judul atau slug…" class="w-64" />
        </IconField>
        <Select v-model="f.lang" :options="langs" option-label="label" option-value="value" class="w-52" />
        <Select v-model="f.status" :options="statuses" option-label="label" option-value="value" class="w-40" />
      </div>
      <Button v-if="auth.can('posts.create')" label="Artikel baru" icon="pi pi-plus" @click="router.push('/posts/new')" />
    </div>

    <div class="card overflow-hidden">
      <DataTable
        :value="rows"
        :loading="loading"
        lazy
        paginator
        :rows="f.pageSize"
        :rows-per-page-options="[10, 20, 50]"
        :total-records="total"
        :first="(f.page - 1) * f.pageSize"
        sort-mode="single"
        :sort-field="f.sort"
        :sort-order="f.order === 'asc' ? 1 : -1"
        data-key="id"
        row-hover
        @page="onPage"
        @sort="onSort"
        @row-click="(e) => router.push(`/posts/${e.data.id}`)"
      >
        <template #empty><div class="py-10 text-center text-slate-400">Tidak ada artikel yang cocok.</div></template>

        <Column header="Artikel" sortable field="title" style="min-width: 22rem">
          <template #body="{ data }">
            <div class="flex items-center gap-3">
              <img v-if="data.coverUrl" :src="data.coverUrl" alt="" class="h-10 w-[60px] shrink-0 rounded-md object-cover ring-1 ring-slate-200" loading="lazy" />
              <span v-else class="flex h-10 w-[60px] shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-300"><i class="pi pi-image" /></span>
              <div class="min-w-0">
                <p class="line-clamp-1 font-semibold text-slate-800">{{ data.title }}</p>
                <p class="line-clamp-1 font-mono text-[11px] text-slate-400">/{{ data.lang }}/blogs/{{ data.slug }}/</p>
              </div>
            </div>
          </template>
        </Column>
        <Column header="Bahasa" style="width: 7rem">
          <template #body="{ data }">
            <span class="inline-flex items-center gap-1.5">
              <Tag :value="data.lang.toUpperCase()" severity="secondary" />
              <i v-if="data.hasSibling" v-tooltip.top="'Punya terjemahan'" class="pi pi-link text-xs text-slate-400" />
            </span>
          </template>
        </Column>
        <Column header="Kategori" field="category" style="min-width: 9rem">
          <template #body="{ data }"><span class="text-slate-600">{{ data.category ?? "—" }}</span></template>
        </Column>
        <Column header="Status" field="status" sortable style="width: 7rem">
          <template #body="{ data }"><Tag :value="data.status === 'published' ? 'Terbit' : 'Draft'" :severity="data.status === 'published' ? 'success' : 'warn'" /></template>
        </Column>
        <Column header="Tanggal" field="pubDate" sortable style="width: 9rem">
          <template #body="{ data }"><span class="text-slate-600">{{ fmtDate(data.pubDate) }}</span></template>
        </Column>
        <Column header="Penulis" style="min-width: 8rem">
          <template #body="{ data }"><span class="text-slate-600">{{ data.createdByName ?? data.author }}</span></template>
        </Column>
        <Column header="" style="width: 6.5rem">
          <template #body="{ data }">
            <div class="flex justify-end gap-1" @click.stop>
              <Button icon="pi pi-pencil" text rounded severity="secondary" aria-label="Edit" @click="router.push(`/posts/${data.id}`)" />
              <Button v-if="auth.can('posts.delete')" icon="pi pi-trash" text rounded severity="danger" aria-label="Hapus" @click="remove(data)" />
            </div>
          </template>
        </Column>
      </DataTable>
    </div>
  </div>
</template>
