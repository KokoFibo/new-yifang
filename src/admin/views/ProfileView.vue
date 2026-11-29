<script setup lang="ts">
import { reactive, ref } from "vue";
import { put } from "../api";
import { useAuth } from "../stores/auth";
import { useNotify } from "../composables/useNotify";

const auth = useAuth();
const notify = useNotify();

const profile = reactive({ name: auth.user?.name ?? "", email: auth.user?.email ?? "" });
const pw = reactive({ current: "", next: "", again: "" });
const savingProfile = ref(false);
const savingPw = ref(false);

async function saveProfile() {
  savingProfile.value = true;
  try {
    const r = await put("/auth/profile", profile);
    if (auth.user) Object.assign(auth.user, { name: r.user.name, email: r.user.email });
    notify.ok("Profil disimpan");
  } catch (e) {
    notify.err(e);
  } finally {
    savingProfile.value = false;
  }
}

async function savePassword() {
  if (pw.next !== pw.again) return notify.warn("Konfirmasi password tidak sama");
  savingPw.value = true;
  try {
    await put("/auth/password", { current: pw.current, next: pw.next });
    notify.ok("Password diganti. Silakan login ulang.");
    setTimeout(() => location.assign("/admin/login/"), 900);
  } catch (e) {
    notify.err(e);
  } finally {
    savingPw.value = false;
  }
}
</script>

<template>
  <div class="grid gap-6 lg:grid-cols-2 2xl:max-w-[1200px]">
    <section class="card card-pad">
      <h3 class="mb-4 text-sm font-bold text-slate-900">Profil</h3>
      <div class="space-y-4">
        <div><label class="field-label">Username</label><InputText :model-value="auth.user?.username" disabled class="w-full" /></div>
        <div><label class="field-label">Peran</label><InputText :model-value="auth.user?.roleName" disabled class="w-full" /></div>
        <div><label class="field-label">Nama lengkap</label><InputText v-model="profile.name" class="w-full" /></div>
        <div><label class="field-label">Email</label><InputText v-model="profile.email" type="email" class="w-full" /></div>
      </div>
      <Button label="Simpan profil" icon="pi pi-check" class="mt-5" :loading="savingProfile" @click="saveProfile" />
    </section>

    <section class="card card-pad">
      <h3 class="mb-4 text-sm font-bold text-slate-900">Ganti password</h3>
      <div class="space-y-4">
        <div><label class="field-label">Password saat ini</label><Password v-model="pw.current" :feedback="false" toggle-mask fluid /></div>
        <div><label class="field-label">Password baru</label><Password v-model="pw.next" toggle-mask fluid /></div>
        <div><label class="field-label">Ulangi password baru</label><Password v-model="pw.again" :feedback="false" toggle-mask fluid /></div>
        <p class="hint">Minimal 10 karakter, mengandung huruf dan angka. Setelah diganti, semua sesi login Anda keluar.</p>
      </div>
      <Button label="Ganti password" icon="pi pi-key" class="mt-5" severity="secondary" :loading="savingPw" @click="savePassword" />
    </section>
  </div>
</template>
