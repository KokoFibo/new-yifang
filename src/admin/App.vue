<script setup lang="ts">
import { ref } from "vue";
import Toast from "primevue/toast";
import ConfirmDialog from "primevue/confirmdialog";
import router from "./router";
import { useRoute } from "vue-router";
import AppLayout from "./components/AppLayout.vue";

const route = useRoute();
const ready = ref(false);
router.isReady().then(() => (ready.value = true));
</script>

<template>
  <Toast position="top-right" />
  <ConfirmDialog />
  <div v-if="!ready" class="flex min-h-screen items-center justify-center text-slate-400">
    <i class="pi pi-spin pi-spinner text-xl" />
  </div>
  <RouterView v-else-if="route.meta.bare" />
  <AppLayout v-else>
    <RouterView />
  </AppLayout>
</template>
