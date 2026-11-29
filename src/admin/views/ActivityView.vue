<script setup lang="ts">
import { onMounted, ref } from "vue";
import { get } from "../api";
import { useNotify } from "../composables/useNotify";
import { actionLabel, fmtDateTime } from "../utils";

const notify = useNotify();
const items = ref<any[]>([]);
const loading = ref(true);

onMounted(async () => {
  try {
    items.value = (await get("/audit")).items;
  } catch (e) {
    notify.err(e);
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="card overflow-hidden">
    <DataTable :value="items" :loading="loading" paginator :rows="25" data-key="id" row-hover>
      <template #empty><div class="py-10 text-center text-slate-400">Belum ada aktivitas.</div></template>
      <Column header="Waktu" style="width: 10rem"><template #body="{ data }"><span class="text-slate-500">{{ fmtDateTime(data.createdAt) }}</span></template></Column>
      <Column header="Pengguna" style="width: 11rem"><template #body="{ data }"><b class="font-semibold">{{ data.username ?? "sistem" }}</b></template></Column>
      <Column header="Aksi" style="width: 15rem"><template #body="{ data }"><Tag :value="actionLabel[data.action] ?? data.action" severity="secondary" /></template></Column>
      <Column header="Keterangan"><template #body="{ data }"><span class="text-slate-600">{{ data.summary }}</span></template></Column>
    </DataTable>
  </div>
</template>
