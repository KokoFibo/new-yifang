<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { get } from "../api";
import { useAuth } from "../stores/auth";
import { useBuild } from "../composables/useBuild";
import { useNotify } from "../composables/useNotify";
import { actionLabel, fmtDateTime, timeAgo } from "../utils";

const auth = useAuth();
const router = useRouter();
const notify = useNotify();
const { status, building, trigger, refresh } = useBuild();

const loading = ref(true);
const data = ref<any>(null);

onMounted(async () => {
  try {
    data.value = await get("/dashboard");
    await refresh();
  } catch (e) {
    notify.err(e);
  } finally {
    loading.value = false;
  }
});

const stats = computed(() => {
  const s = data.value?.stats;
  if (!s) return [];
  return [
    { label: "Artikel terbit", value: s.posts.published, icon: "pi-check-circle", tone: "emerald" },
    { label: "Draft", value: s.posts.draft, icon: "pi-pencil", tone: "amber" },
    { label: "Kategori", value: s.categories, icon: "pi-tags", tone: "sky" },
    { label: "Gambar", value: s.media, icon: "pi-images", tone: "violet" },
    { label: "Pengguna aktif", value: s.users, icon: "pi-users", tone: "rose" },
  ];
});
const tones: Record<string, string> = {
  emerald: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  sky: "bg-sky-50 text-sky-600",
  violet: "bg-violet-50 text-violet-600",
  rose: "bg-rose-50 text-rose-600",
};

const buildTone = computed(() =>
  status.value.state === "error" ? "text-red-600" : status.value.state === "building" ? "text-amber-600" : "text-emerald-600"
);
const buildText = computed(() =>
  ({ idle: "Siap", building: "Sedang membangun…", done: "Terakhir berhasil", error: "Build gagal" } as Record<string, string>)[status.value.state]
);

async function rebuild() {
  try {
    notify.info(await trigger(), "Build situs");
  } catch (e) {
    notify.err(e);
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 class="text-xl font-bold tracking-tight text-slate-900">Halo, {{ auth.user?.name?.split(" ")[0] }} 👋</h2>
        <p class="mt-0.5 text-[13px] text-slate-500">Ringkasan konten dan aktivitas terbaru.</p>
      </div>
      <Button v-if="auth.can('posts.create')" label="Artikel baru" icon="pi pi-plus" @click="router.push('/posts/new')" />
    </div>

    <!-- Statistik -->
    <div class="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
      <template v-if="loading">
        <Skeleton v-for="n in 5" :key="n" height="5.2rem" border-radius="0.9rem" />
      </template>
      <div v-for="s in stats" v-else :key="s.label" class="card card-pad flex items-center gap-4">
        <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" :class="tones[s.tone]"><i class="pi text-lg" :class="s.icon" /></span>
        <div>
          <p class="text-2xl font-extrabold leading-none tracking-tight text-slate-900">{{ s.value }}</p>
          <p class="mt-1.5 text-xs font-medium text-slate-500">{{ s.label }}</p>
        </div>
      </div>
    </div>

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <!-- Artikel terbaru -->
      <section class="card overflow-hidden">
        <div class="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h3 class="text-sm font-bold text-slate-900">Terakhir diubah</h3>
          <Button label="Semua artikel" text size="small" icon="pi pi-arrow-right" icon-pos="right" @click="router.push('/posts')" />
        </div>
        <ul v-if="data" class="divide-y divide-slate-100">
          <li
            v-for="p in data.stats.recent"
            :key="p.id"
            class="flex cursor-pointer items-center gap-4 px-5 py-3 transition-colors hover:bg-slate-50"
            @click="router.push(`/posts/${p.id}`)"
          >
            <span class="flex h-7 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[10px] font-extrabold uppercase text-slate-500">{{ p.lang }}</span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-[13px] font-semibold text-slate-800">{{ p.title }}</p>
              <p class="truncate text-xs text-slate-400">{{ p.editor ?? "—" }} · {{ timeAgo(p.updatedAt) }}</p>
            </div>
            <Tag :value="p.status === 'published' ? 'Terbit' : 'Draft'" :severity="p.status === 'published' ? 'success' : 'warn'" />
          </li>
          <li v-if="!data.stats.recent.length" class="px-5 py-10 text-center text-sm text-slate-400">Belum ada artikel.</li>
        </ul>
        <div v-else class="space-y-3 p-5"><Skeleton v-for="n in 5" :key="n" height="2.4rem" /></div>
      </section>

      <div class="space-y-6">
        <!-- Status situs -->
        <section class="card card-pad">
          <h3 class="mb-3 text-sm font-bold text-slate-900">Publikasi situs</h3>
          <div class="flex items-center gap-3">
            <i class="pi text-lg" :class="[buildTone, building ? 'pi-spin pi-spinner' : status.state === 'error' ? 'pi-exclamation-triangle' : 'pi-check-circle']" />
            <div class="text-[13px] leading-tight">
              <p class="font-semibold" :class="buildTone">{{ buildText }}</p>
              <p class="mt-0.5 text-xs text-slate-400">{{ status.message ?? "Perubahan tampil di situs setelah build selesai (±1–2 menit)." }}</p>
            </div>
          </div>
          <Button v-if="auth.can('site.rebuild') && data?.rebuildEnabled" class="mt-4 w-full" label="Bangun ulang situs" icon="pi pi-cloud-upload" outlined :disabled="building" @click="rebuild" />
        </section>

        <!-- Sistem -->
        <section class="card card-pad">
          <h3 class="mb-3 text-sm font-bold text-slate-900">Sistem</h3>
          <ul class="space-y-2.5 text-[13px]">
            <li class="flex items-center justify-between"><span class="text-slate-500">Penyimpanan gambar</span>
              <Tag :value="data?.storage.driver === 's3' ? 'AWS S3' : 'Lokal (dev)'" :severity="data?.storage.driver === 's3' ? 'success' : 'warn'" /></li>
            <li class="flex items-center justify-between"><span class="text-slate-500">Terjemahan & AI</span>
              <Tag :value="data?.ai ? 'Aktif' : 'Belum diatur'" :severity="data?.ai ? 'success' : 'secondary'" /></li>
            <li class="flex items-center justify-between"><span class="text-slate-500">Artikel EN / ZH</span>
              <span class="font-semibold text-slate-700">{{ data?.stats.posts.en ?? 0 }} / {{ data?.stats.posts.zh ?? 0 }}</span></li>
          </ul>
          <Message v-if="data && data.storage.driver !== 's3'" severity="warn" :closable="false" class="mt-4"><span class="text-xs">Gambar masih disimpan lokal. Isi S3_BUCKET di .env untuk memakai AWS S3.</span></Message>
        </section>

        <!-- Aktivitas -->
        <section v-if="data?.activity?.length" class="card card-pad">
          <h3 class="mb-3 text-sm font-bold text-slate-900">Aktivitas terbaru</h3>
          <ul class="space-y-3">
            <li v-for="a in data.activity" :key="a.id" class="flex gap-3 text-[13px]">
              <span class="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" />
              <div class="min-w-0">
                <p class="truncate text-slate-700"><b class="font-semibold">{{ a.username ?? "sistem" }}</b> · {{ actionLabel[a.action] ?? a.action }}</p>
                <p class="truncate text-xs text-slate-400">{{ a.summary }} <span v-if="a.summary">·</span> {{ fmtDateTime(a.createdAt) }}</p>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>
