<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { useConfirm } from "primevue/useconfirm";
import { del, get, post, put } from "../api";
import { useNotify } from "../composables/useNotify";

const notify = useNotify();
const confirm = useConfirm();

const rows = ref<any[]>([]);
const loading = ref(true);
const dialog = ref(false);
const saving = ref(false);
const form = reactive<{ id: number | null; nameEn: string; nameZh: string }>({ id: null, nameEn: "", nameZh: "" });

async function load() {
  loading.value = true;
  try {
    rows.value = (await get("/categories")).categories;
  } catch (e) {
    notify.err(e);
  } finally {
    loading.value = false;
  }
}
onMounted(load);

function openNew() {
  Object.assign(form, { id: null, nameEn: "", nameZh: "" });
  dialog.value = true;
}
function openEdit(r: any) {
  Object.assign(form, { id: r.id, nameEn: r.nameEn ?? "", nameZh: r.nameZh ?? "" });
  dialog.value = true;
}

async function save() {
  saving.value = true;
  try {
    const body = { nameEn: form.nameEn, nameZh: form.nameZh };
    if (form.id) await put(`/categories/${form.id}`, body);
    else await post("/categories", body);
    notify.ok("Kategori disimpan");
    dialog.value = false;
    load();
  } catch (e) {
    notify.err(e);
  } finally {
    saving.value = false;
  }
}

function remove(r: any) {
  confirm.require({
    header: "Hapus kategori",
    message: `Hapus "${r.nameEn ?? r.nameZh}"? Kategori ini dilepas dari ${r.postCount} artikel.`,
    icon: "pi pi-trash",
    acceptProps: { label: "Hapus", severity: "danger", size: "small" },
    rejectProps: { label: "Batal", severity: "secondary", outlined: true, size: "small" },
    accept: async () => {
      try {
        await del(`/categories/${r.id}`);
        notify.ok("Kategori dihapus");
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
    <div class="flex items-center justify-between">
      <p class="text-[13px] text-slate-500">Satu kategori punya nama dalam dua bahasa; dipakai di artikel EN dan ZH.</p>
      <Button label="Kategori baru" icon="pi pi-plus" @click="openNew" />
    </div>

    <div class="card overflow-hidden">
      <DataTable :value="rows" :loading="loading" data-key="id" row-hover>
        <template #empty><div class="py-10 text-center text-slate-400">Belum ada kategori.</div></template>
        <Column header="Nama (EN / Indonesia)" field="nameEn"><template #body="{ data }">{{ data.nameEn ?? "—" }}</template></Column>
        <Column header="Nama (Mandarin)" field="nameZh"><template #body="{ data }">{{ data.nameZh ?? "—" }}</template></Column>
        <Column header="Slug"><template #body="{ data }"><span class="font-mono text-xs text-slate-400">{{ data.slug }}</span></template></Column>
        <Column header="Artikel" style="width: 7rem"><template #body="{ data }"><Tag :value="String(data.postCount)" severity="secondary" /></template></Column>
        <Column header="" style="width: 6rem">
          <template #body="{ data }">
            <div class="flex justify-end gap-1">
              <Button icon="pi pi-pencil" text rounded severity="secondary" aria-label="Edit" @click="openEdit(data)" />
              <Button icon="pi pi-trash" text rounded severity="danger" aria-label="Hapus" @click="remove(data)" />
            </div>
          </template>
        </Column>
      </DataTable>
    </div>

    <Dialog v-model:visible="dialog" modal :header="form.id ? 'Edit kategori' : 'Kategori baru'" :style="{ width: '26rem' }">
      <div class="space-y-4">
        <div><label class="field-label">Nama (EN / Indonesia)</label><InputText v-model="form.nameEn" class="w-full" maxlength="40" placeholder="Tips & Tricks" /></div>
        <div><label class="field-label">Nama (Mandarin)</label><InputText v-model="form.nameZh" class="w-full" maxlength="40" placeholder="技巧与窍门" /></div>
        <p class="hint">Isi minimal satu nama. Nama bahasa lain boleh dikosongkan dan diisi nanti (atau otomatis lewat terjemahan AI).</p>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="dialog = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="save" />
      </template>
    </Dialog>
  </div>
</template>
