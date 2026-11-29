import { ref, computed } from "vue";
import { get, post } from "../api";

export interface BuildStatus {
  state: "idle" | "building" | "done" | "error";
  startedAt?: string;
  finishedAt?: string;
  message?: string;
}

// Status build dipakai bersama (topbar + dashboard)
const status = ref<BuildStatus>({ state: "idle" });
const enabled = ref(true);
let timer: number | undefined;

async function refresh() {
  try {
    const r = await get("/rebuild");
    status.value = r.status;
    enabled.value = r.enabled;
    if (r.status.state === "building") schedule();
  } catch {
    /* abaikan */
  }
}

function schedule() {
  window.clearTimeout(timer);
  timer = window.setTimeout(refresh, 3000);
}

export function useBuild() {
  const building = computed(() => status.value.state === "building");
  async function trigger() {
    const r = await post("/rebuild");
    status.value = r.status;
    if (r.status.state === "building") schedule();
    return r.message as string;
  }
  return { status, enabled, building, refresh, trigger };
}
