<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useConfirm } from "primevue/useconfirm";
import { del, get, post, put } from "../api";
import { useAuth } from "../stores/auth";
import { useNotify } from "../composables/useNotify";
import { fmtDateTime } from "../utils";

const auth = useAuth();
const notify = useNotify();
const confirm = useConfirm();

const users = ref<any[]>([]);
const roles = ref<any[]>([]);
const loading = ref(true);

const dialog = ref(false);
const saving = ref(false);
const form = reactive({ id: null as number | null, username: "", name: "", email: "", roleId: null as number | null, isActive: true, password: "" });

const pwDialog = ref(false);
const pwTarget = ref<any>(null);
const pwValue = ref("");

const roleOptions = computed(() => roles.value.filter((r) => r.slug !== "superadmin" || auth.user?.roleSlug === "superadmin"));

async function load() {
  loading.value = true;
  try {
    [users.value, roles.value] = await Promise.all([get("/users").then((r) => r.users), get("/roles").then((r) => r.roles)]);
  } catch (e) {
    notify.err(e);
  } finally {
    loading.value = false;
  }
}
onMounted(load);

function genPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("") + "7a";
}

function openNew() {
  Object.assign(form, { id: null, username: "", name: "", email: "", roleId: roles.value.find((r) => r.slug === "author")?.id ?? null, isActive: true, password: genPassword() });
  dialog.value = true;
}
function openEdit(u: any) {
  Object.assign(form, { id: u.id, username: u.username, name: u.name, email: u.email ?? "", roleId: u.roleId, isActive: u.isActive, password: "" });
  dialog.value = true;
}

async function save() {
  saving.value = true;
  try {
    if (form.id) await put(`/users/${form.id}`, { name: form.name, email: form.email, roleId: form.roleId, isActive: form.isActive });
    else await post("/users", { username: form.username, name: form.name, email: form.email, roleId: form.roleId, password: form.password });
    notify.ok(form.id ? "Pengguna diperbarui" : "Pengguna dibuat. Berikan password awal kepadanya secara aman.");
    dialog.value = false;
    load();
  } catch (e) {
    notify.err(e);
  } finally {
    saving.value = false;
  }
}

function openPw(u: any) {
  pwTarget.value = u;
  pwValue.value = genPassword();
  pwDialog.value = true;
}
async function savePw() {
  try {
    await post(`/users/${pwTarget.value.id}/password`, { password: pwValue.value });
    notify.ok("Password diganti. Pengguna itu harus login ulang.");
    pwDialog.value = false;
  } catch (e) {
    notify.err(e);
  }
}

function remove(u: any) {
  confirm.require({
    header: "Hapus pengguna",
    message: `Hapus "${u.name}" (${u.username})? Artikelnya tetap ada. Untuk menutup akses sementara, nonaktifkan saja.`,
    icon: "pi pi-trash",
    acceptProps: { label: "Hapus", severity: "danger", size: "small" },
    rejectProps: { label: "Batal", severity: "secondary", outlined: true, size: "small" },
    accept: async () => {
      try {
        await del(`/users/${u.id}`);
        notify.ok("Pengguna dihapus");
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
      <p class="text-[13px] text-slate-500">Kelola akun redaksi. Peran menentukan apa yang boleh dilakukan.</p>
      <Button label="Tambah pengguna" icon="pi pi-user-plus" @click="openNew" />
    </div>

    <div class="card overflow-hidden">
      <DataTable :value="users" :loading="loading" data-key="id" row-hover>
        <Column header="Pengguna" style="min-width: 16rem">
          <template #body="{ data }">
            <div class="flex items-center gap-3">
              <Avatar :label="data.name.slice(0, 1).toUpperCase()" shape="circle" class="!bg-slate-100 !font-bold !text-slate-600" />
              <div class="leading-tight">
                <p class="font-semibold text-slate-800">{{ data.name }} <span v-if="data.id === auth.user?.id" class="ml-1 text-[11px] font-medium text-slate-400">(Anda)</span></p>
                <p class="text-xs text-slate-400">@{{ data.username }}<span v-if="data.email"> · {{ data.email }}</span></p>
              </div>
            </div>
          </template>
        </Column>
        <Column header="Peran" style="width: 10rem"><template #body="{ data }"><Tag :value="data.roleName" :severity="data.roleSlug === 'superadmin' ? 'danger' : 'info'" /></template></Column>
        <Column header="Status" style="width: 8rem"><template #body="{ data }"><Tag :value="data.isActive ? 'Aktif' : 'Nonaktif'" :severity="data.isActive ? 'success' : 'secondary'" /></template></Column>
        <Column header="Login terakhir" style="width: 10rem"><template #body="{ data }"><span class="text-slate-500">{{ fmtDateTime(data.lastLoginAt) }}</span></template></Column>
        <Column header="" style="width: 9rem">
          <template #body="{ data }">
            <div class="flex justify-end gap-1">
              <Button icon="pi pi-pencil" text rounded severity="secondary" aria-label="Edit" @click="openEdit(data)" />
              <Button icon="pi pi-key" text rounded severity="secondary" aria-label="Reset password" @click="openPw(data)" />
              <Button v-if="data.id !== auth.user?.id" icon="pi pi-trash" text rounded severity="danger" aria-label="Hapus" @click="remove(data)" />
            </div>
          </template>
        </Column>
      </DataTable>
    </div>

    <Dialog v-model:visible="dialog" modal :header="form.id ? 'Edit pengguna' : 'Tambah pengguna'" :style="{ width: '28rem' }">
      <div class="space-y-4">
        <div v-if="!form.id"><label class="field-label">Username</label><InputText v-model="form.username" class="w-full" placeholder="mis. budi.santoso" autocomplete="off" /></div>
        <div><label class="field-label">Nama lengkap</label><InputText v-model="form.name" class="w-full" /></div>
        <div><label class="field-label">Email (opsional)</label><InputText v-model="form.email" class="w-full" type="email" /></div>
        <div><label class="field-label">Peran</label><Select v-model="form.roleId" :options="roleOptions" option-label="name" option-value="id" class="w-full" /></div>
        <div v-if="!form.id">
          <label class="field-label">Password awal</label>
          <div class="flex gap-1.5"><InputText v-model="form.password" class="min-w-0 flex-1 !font-mono" /><Button icon="pi pi-refresh" severity="secondary" outlined aria-label="Buat acak" @click="form.password = genPassword()" /></div>
          <p class="hint mt-1">Min. 10 karakter, huruf dan angka. Sarankan pengguna menggantinya di menu Profil.</p>
        </div>
        <label v-else class="flex items-center gap-3 text-[13px]"><ToggleSwitch v-model="form.isActive" /> Akun aktif</label>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="dialog = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="save" />
      </template>
    </Dialog>

    <Dialog v-model:visible="pwDialog" modal header="Atur ulang password" :style="{ width: '26rem' }">
      <p class="mb-4 text-[13px] text-slate-600">Password baru untuk <b>{{ pwTarget?.name }}</b>. Semua sesi login-nya otomatis keluar.</p>
      <div class="flex gap-1.5"><InputText v-model="pwValue" class="min-w-0 flex-1 !font-mono" /><Button icon="pi pi-refresh" severity="secondary" outlined aria-label="Buat acak" @click="pwValue = genPassword()" /></div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="pwDialog = false" />
        <Button label="Ganti password" icon="pi pi-key" @click="savePw" />
      </template>
    </Dialog>
  </div>
</template>
