<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuth } from "../stores/auth";

const auth = useAuth();
const route = useRoute();
const router = useRouter();

const username = ref("");
const password = ref("");
const loading = ref(false);
const error = ref("");

async function submit() {
  if (!username.value || !password.value) return;
  loading.value = true;
  error.value = "";
  try {
    await auth.login(username.value, password.value);
    const next = typeof route.query.next === "string" && route.query.next.startsWith("/") ? route.query.next : "/";
    await router.replace(next);
  } catch (e) {
    error.value = e instanceof Error ? e.message : "Login gagal";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
    <!-- Panel merek -->
    <section class="relative hidden overflow-hidden bg-[#0f172a] p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <div class="absolute inset-0 bg-[radial-gradient(70%_60%_at_85%_0%,rgba(198,42,39,0.55),transparent_60%),radial-gradient(50%_50%_at_0%_100%,rgba(198,42,39,0.25),transparent_60%)]" />
      <div class="absolute inset-0 opacity-[0.07] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:26px_26px]" />
      <div class="relative flex items-center gap-3">
        <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-lg font-extrabold">Y</span>
        <div class="leading-tight">
          <p class="text-base font-bold">Yifang Admin</p>
          <p class="text-[10px] uppercase tracking-[0.2em] text-white/50">Content Studio</p>
        </div>
      </div>
      <div class="relative max-w-lg">
        <h2 class="text-balance text-4xl font-bold leading-[1.15] tracking-tight">Kelola artikel blog dua bahasa dalam satu tempat.</h2>
        <p class="mt-5 text-[15px] leading-relaxed text-white/65">
          Editor visual, terjemahan Indonesia–Mandarin, optimasi SEO, dan gambar otomatis menjadi WebP di cloud.
        </p>
        <ul class="mt-8 space-y-3 text-sm text-white/80">
          <li class="flex items-center gap-3"><i class="pi pi-check-circle text-brand" /> Slug &amp; meta description otomatis</li>
          <li class="flex items-center gap-3"><i class="pi pi-check-circle text-brand" /> Peran dan izin untuk tim redaksi</li>
          <li class="flex items-center gap-3"><i class="pi pi-check-circle text-brand" /> Publikasi statis yang cepat dan ramah SEO</li>
        </ul>
      </div>
      <p class="relative text-xs text-white/40">© Yifang Group</p>
    </section>

    <!-- Form -->
    <section class="flex items-center justify-center bg-white px-6 py-12">
      <form class="w-full max-w-[380px]" @submit.prevent="submit">
        <div class="mb-8 lg:hidden">
          <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-lg font-extrabold text-white">Y</span>
        </div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">Selamat datang</h1>
        <p class="mt-1.5 text-sm text-slate-500">Masuk untuk melanjutkan ke panel admin.</p>

        <Message v-if="error" severity="error" :closable="false" class="mt-6"><span class="text-[13px]">{{ error }}</span></Message>

        <div class="mt-7 space-y-4">
          <div>
            <label for="username" class="field-label">Username</label>
            <InputText id="username" v-model="username" class="w-full" autocomplete="username" autofocus />
          </div>
          <div>
            <label for="password" class="field-label">Password</label>
            <Password
              v-model="password"
              input-id="password"
              :feedback="false"
              toggle-mask
              fluid
              autocomplete="current-password"
              :input-props="{ autocomplete: 'current-password' }"
            />
          </div>
        </div>

        <Button type="submit" label="Masuk" icon="pi pi-sign-in" :loading="loading" class="mt-7 w-full" />
        <p class="mt-6 text-center text-xs text-slate-400">Lupa password? Hubungi Super Admin, atau jalankan <code class="rounded bg-slate-100 px-1">npm run user:reset</code> di server.</p>
      </form>
    </section>
  </div>
</template>
