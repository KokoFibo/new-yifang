// Memicu rebuild situs statis (scripts/rebuild.sh) dan membaca statusnya.
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { APP_ROOT, DATA_DIR } from "./paths";
import { getEnv } from "./env";

export interface BuildStatus {
  state: "idle" | "building" | "done" | "error";
  startedAt?: string;
  finishedAt?: string;
  message?: string;
}

const STATUS_FILE = path.join(DATA_DIR, "build-status.json");
const STALE_MS = 30 * 60 * 1000;

export const rebuildEnabled = () =>
  getEnv("REBUILD_ENABLED") !== "false" && !import.meta.env.DEV;

export async function readBuildStatus(): Promise<BuildStatus> {
  try {
    const status = JSON.parse(await fs.readFile(STATUS_FILE, "utf8")) as BuildStatus;
    // Status "building" yang terlalu lama dianggap macet (proses mati)
    if (status.state === "building" && status.startedAt) {
      if (Date.now() - Date.parse(status.startedAt) > STALE_MS) {
        return { ...status, state: "error", message: "Build tidak selesai (timeout)" };
      }
    }
    return status;
  } catch {
    return { state: "idle" };
  }
}

async function writeStatus(status: BuildStatus) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(STATUS_FILE, JSON.stringify(status), "utf8");
}

export async function triggerRebuild(): Promise<{ ok: boolean; queued?: boolean; message: string }> {
  if (!rebuildEnabled()) {
    return { ok: false, message: "Rebuild otomatis nonaktif (mode dev atau REBUILD_ENABLED=false)." };
  }
  const script = getEnv("REBUILD_SCRIPT") ?? path.join(APP_ROOT, "scripts", "rebuild.sh");

  const current = await readBuildStatus();
  if (current.state === "building") {
    // Skrip rebuild sendiri akan mengulang build jika file antrean ada
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(path.join(DATA_DIR, "rebuild.queued"), "1");
    return { ok: true, queued: true, message: "Build sedang berjalan; perubahan terbaru diantrekan." };
  }

  await writeStatus({ state: "building", startedAt: new Date().toISOString(), message: "Memulai build…" });
  const child = spawn("bash", [script], {
    cwd: APP_ROOT,
    detached: true,
    stdio: "ignore",
    env: process.env,
  });
  child.on("error", (err) => {
    void writeStatus({ state: "error", finishedAt: new Date().toISOString(), message: `Gagal menjalankan build: ${err.message}` });
  });
  child.unref();
  return { ok: true, message: "Build dimulai. Situs akan diperbarui dalam beberapa saat." };
}
