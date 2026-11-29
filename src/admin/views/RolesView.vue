<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useConfirm } from "primevue/useconfirm";
import { del, get, post, put } from "../api";
import { useAuth } from "../stores/auth";
import { useNotify } from "../composables/useNotify";

const auth = useAuth();
const notify = useNotify();
const confirm = useConfirm();

const roles = ref<any[]>([]);
const perms = ref<{ key: string; group: string; label: string }[]>([]);
const loading = ref(true);
const dialog = ref(false);
const saving = ref(false);
const form = reactive({ id: null as number | null, name: "", description: "", permissions: [] as string[], locked: false });

const canEdit = computed(() => auth.can("roles.manage"));
const groups = computed(() => {
  const g = new Map<string, typeof perms.value>();
  for (const p of perms.value) g.set(p.group, [...(g.get(p.group) ?? []), p]);
  return [...g.entries()];
});

async function load() {
  loading.value = true;
  try {
    const [r, p] = await Promise.all([get("/roles"), get("/permissions")]);
    roles.value = r.roles;
    perms.value = p.permissions;
  } catch (e) {
    notify.err(e);
  } finally {
    loading.value = false;
  }
}
onMounted(load);

function openNew() {
  Object.assign(form, { id: null, name: "", description: "", permissions: ["posts.create", "posts.edit_own", "media.upload"], locked: false });
  dialog.value = true;
}
function openEdit(r: any) {
  Object.assign(form, { id: r.id, name: r.name, description: r.description, permissions: [...r.permissions], locked: r.slug === "superadmin" || !canEdit.value });
  dialog.value = true;
}
function toggleGroup(items: { key: string }[], on: boolean) {
  const keys = items.map((i) => i.key);
  form.permissions = on ? [...new Set([...form.permissions, ...keys])] : form.permissions.filter((k) => !keys.includes(k));
}

async function save() {
  saving.value = true;
  try {
    const body = { name: form.name, description: form.description, permissions: form.permissions };
    if (form.id) await put(`/roles/${form.id}`, body);
    else await post("/roles", body);
    notify.ok("Peran disimpan");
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
    header: "Hapus peran",
    message: `Hapus peran "${r.name}"?`,
    icon: "pi pi-trash",
    acceptProps: { label: "Hapus", severity: "danger", size: "small" },
    rejectProps: { label: "Batal", severity: "secondary", outlined: true, size: "small" },
    accept: async () => {
      try {
        await del(`/roles/${r.id}`);
        notify.ok("Peran dihapus");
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
      <p class="text-[13px] text-slate-500">Peran adalah kumpulan izin. Super Admin selalu memiliki semua izin.</p>
      <Button v-if="canEdit" label="Peran baru" icon="pi pi-plus" @click="openNew" />
    </div>

    <div v-if="loading" class="grid gap-4 md:grid-cols-2 xl:grid-cols-4"><Skeleton v-for="n in 4" :key="n" height="11rem" border-radius="0.9rem" /></div>
    <div v-else class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <div v-for="r in roles" :key="r.id" class="card card-pad flex flex-col">
        <div class="mb-2 flex items-start justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-slate-900">{{ r.name }}</h3>
            <p class="font-mono text-[11px] text-slate-400">{{ r.slug }}</p>
          </div>
          <Tag :value="r.isSystem ? 'Bawaan' : 'Kustom'" :severity="r.isSystem ? 'secondary' : 'info'" />
        </div>
        <p class="mb-3 flex-1 text-[13px] leading-snug text-slate-500">{{ r.description || "—" }}</p>
        <div class="mb-3 flex items-center gap-4 text-xs text-slate-500">
          <span><b class="text-slate-800">{{ r.permissions.length }}</b> izin</span>
          <span><b class="text-slate-800">{{ r.userCount }}</b> pengguna</span>
        </div>
        <div class="flex gap-1.5">
          <Button :label="canEdit && r.slug !== 'superadmin' ? 'Atur izin' : 'Lihat izin'" size="small" severity="secondary" outlined class="flex-1" @click="openEdit(r)" />
          <Button v-if="canEdit && !r.isSystem" icon="pi pi-trash" severity="danger" text aria-label="Hapus" @click="remove(r)" />
        </div>
      </div>
    </div>

    <Dialog v-model:visible="dialog" modal :header="form.id ? 'Izin peran' : 'Peran baru'" :style="{ width: '44rem', maxWidth: '95vw' }">
      <div class="space-y-5">
        <div class="grid gap-4 sm:grid-cols-2">
          <div><label class="field-label">Nama peran</label><InputText v-model="form.name" class="w-full" :disabled="form.locked" maxlength="80" /></div>
          <div><label class="field-label">Deskripsi</label><InputText v-model="form.description" class="w-full" :disabled="form.locked" maxlength="250" /></div>
        </div>
        <Message v-if="form.locked" severity="info" :closable="false"><span class="text-xs">Peran ini hanya bisa dilihat.</span></Message>
        <div class="grid gap-4 md:grid-cols-2">
          <div v-for="[group, items] in groups" :key="group" class="rounded-xl border border-slate-200 p-4">
            <div class="mb-3 flex items-center justify-between">
              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">{{ group }}</h4>
              <button v-if="!form.locked" class="cursor-pointer text-[11px] font-semibold text-brand hover:underline" @click="toggleGroup(items, !items.every((i) => form.permissions.includes(i.key)))">
                {{ items.every((i) => form.permissions.includes(i.key)) ? "Kosongkan" : "Pilih semua" }}
              </button>
            </div>
            <div class="space-y-2.5">
              <label v-for="p in items" :key="p.key" class="flex cursor-pointer items-start gap-2.5 text-[13px] text-slate-700">
                <Checkbox v-model="form.permissions" :value="p.key" :disabled="form.locked" class="mt-0.5" />
                <span>{{ p.label }}</span>
              </label>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Tutup" severity="secondary" outlined @click="dialog = false" />
        <Button v-if="!form.locked" label="Simpan" icon="pi pi-check" :loading="saving" @click="save" />
      </template>
    </Dialog>
  </div>
</template>
