<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuth } from "../stores/auth";
import { useBuild } from "../composables/useBuild";
import { useNotify } from "../composables/useNotify";

const auth = useAuth();
const route = useRoute();
const router = useRouter();
const notify = useNotify();
const { status, enabled, building, refresh, trigger } = useBuild();

const collapsed = ref(localStorage.getItem("yf-admin-collapsed") === "1");
const mobileOpen = ref(false);
const userMenu = ref();

function toggle() {
  collapsed.value = !collapsed.value;
  localStorage.setItem("yf-admin-collapsed", collapsed.value ? "1" : "0");
}

interface NavItem {
  to: string;
  label: string;
  icon: string;
  perm?: string | string[];
  match?: string;
}
const groups = computed(() =>
  [
    {
      label: "Utama",
      items: [
        { to: "/", label: "Dashboard", icon: "pi-home", match: "dashboard" },
        { to: "/posts", label: "Artikel", icon: "pi-file-edit", match: "post" },
      ] as NavItem[],
    },
    {
      label: "Konten",
      items: [
        { to: "/categories", label: "Kategori", icon: "pi-tags", perm: "categories.manage", match: "categories" },
        { to: "/media", label: "Media", icon: "pi-images", perm: ["media.upload", "media.manage"], match: "media" },
      ] as NavItem[],
    },
    {
      label: "Administrasi",
      items: [
        { to: "/users", label: "Pengguna", icon: "pi-users", perm: "users.manage", match: "users" },
        { to: "/roles", label: "Peran & izin", icon: "pi-shield", perm: ["roles.manage", "users.manage"], match: "roles" },
        { to: "/activity", label: "Log aktivitas", icon: "pi-history", perm: "audit.view", match: "activity" },
      ] as NavItem[],
    },
  ]
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || auth.can(i.perm)) }))
    .filter((g) => g.items.length)
);

const isActive = (i: NavItem) => String(route.name ?? "").startsWith(i.match ?? "~");

const menuItems = computed(() => [
  { label: auth.user?.name, disabled: true, class: "font-semibold" },
  { label: auth.user?.roleName, disabled: true },
  { separator: true },
  { label: "Profil saya", icon: "pi pi-user", command: () => router.push("/profile") },
  {
    label: "Keluar",
    icon: "pi pi-sign-out",
    command: async () => {
      await auth.logout();
      location.assign("/admin/login/");
    },
  },
]);

async function rebuild() {
  try {
    notify.info(await trigger(), "Build situs");
  } catch (e) {
    notify.err(e);
  }
}

const buildLabel = computed(() =>
  status.value.state === "building" ? "Membangun…" : status.value.state === "error" ? "Build gagal" : "Terbitkan ke situs"
);

onMounted(refresh);
</script>

<template>
  <div class="min-h-screen">
    <!-- Overlay mobile -->
    <div v-if="mobileOpen" class="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" @click="mobileOpen = false" />

    <!-- Sidebar -->
    <aside
      class="fixed inset-y-0 left-0 z-50 flex flex-col bg-[#0f172a] text-slate-300 transition-all duration-200"
      :class="[collapsed ? 'lg:w-[68px]' : 'lg:w-[248px]', mobileOpen ? 'w-[248px] translate-x-0' : '-translate-x-full lg:translate-x-0']"
    >
      <div class="flex h-14 shrink-0 items-center gap-3 border-b border-white/10 px-4">
        <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-sm font-extrabold text-white">Y</span>
        <div v-show="!collapsed || mobileOpen" class="leading-tight">
          <p class="text-sm font-bold text-white">Yifang Admin</p>
          <p class="text-[10px] uppercase tracking-[0.18em] text-slate-500">Content Studio</p>
        </div>
      </div>

      <nav class="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        <div v-for="g in groups" :key="g.label">
          <p v-show="!collapsed || mobileOpen" class="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">{{ g.label }}</p>
          <RouterLink
            v-for="i in g.items"
            :key="i.to"
            :to="i.to"
            v-tooltip.right="collapsed && !mobileOpen ? i.label : undefined"
            class="group relative mb-0.5 flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors"
            :class="isActive(i) ? 'bg-white/10 text-white' : 'hover:bg-white/5 hover:text-white'"
            @click="mobileOpen = false"
          >
            <span v-if="isActive(i)" class="absolute -left-3 top-1.5 h-6 w-1 rounded-r bg-brand" />
            <i class="pi text-[15px]" :class="i.icon" />
            <span v-show="!collapsed || mobileOpen">{{ i.label }}</span>
          </RouterLink>
        </div>
      </nav>

      <div class="shrink-0 border-t border-white/10 p-3">
        <a
          href="/en/blogs/"
          target="_blank"
          rel="noopener"
          class="flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium hover:bg-white/5 hover:text-white"
        >
          <i class="pi pi-external-link text-[15px]" />
          <span v-show="!collapsed || mobileOpen">Lihat blog</span>
        </a>
        <button
          class="mt-1 hidden w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium hover:bg-white/5 hover:text-white lg:flex"
          @click="toggle"
        >
          <i class="pi text-[15px]" :class="collapsed ? 'pi-angle-double-right' : 'pi-angle-double-left'" />
          <span v-show="!collapsed">Ciutkan menu</span>
        </button>
      </div>
    </aside>

    <!-- Konten -->
    <div class="transition-all duration-200" :class="collapsed ? 'lg:pl-[68px]' : 'lg:pl-[248px]'">
      <header class="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur lg:px-8 2xl:px-12">
        <div class="flex min-w-0 items-center gap-3">
          <Button icon="pi pi-bars" text rounded severity="secondary" class="lg:!hidden" aria-label="Menu" @click="mobileOpen = true" />
          <h1 class="truncate text-[15px] font-bold tracking-tight text-slate-900">{{ route.meta.title }}</h1>
        </div>

        <div class="flex items-center gap-2">
          <Button
            v-if="auth.can('site.rebuild') && enabled"
            :label="buildLabel"
            :icon="building ? 'pi pi-spin pi-spinner' : status.state === 'error' ? 'pi pi-exclamation-triangle' : 'pi pi-cloud-upload'"
            :severity="status.state === 'error' ? 'danger' : 'secondary'"
            :disabled="building"
            size="small"
            outlined
            @click="rebuild"
          />
          <button
            class="flex cursor-pointer items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-slate-100"
            aria-haspopup="true"
            @click="(e) => userMenu.toggle(e)"
          >
            <Avatar :label="auth.initials" shape="circle" class="!h-8 !w-8 !bg-brand !text-[11px] !font-bold !text-white" />
            <span class="hidden text-left leading-tight sm:block">
              <span class="block text-[13px] font-semibold text-slate-800">{{ auth.user?.name }}</span>
              <span class="block text-[11px] text-slate-500">{{ auth.user?.roleName }}</span>
            </span>
            <i class="pi pi-angle-down text-xs text-slate-400" />
          </button>
          <Menu ref="userMenu" :model="menuItems" popup />
        </div>
      </header>

      <main class="px-4 py-6 lg:px-8 2xl:px-12">
        <slot />
      </main>
    </div>
  </div>
</template>
