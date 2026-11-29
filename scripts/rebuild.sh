#!/usr/bin/env bash
# Build ulang situs ke folder release baru, lalu ganti symlink "current" secara atomik.
# Dipanggil dari panel admin (tombol Terbitkan / Build ulang) atau manual: bash scripts/rebuild.sh
set -uo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
DATA_DIR="$APP_DIR/.admin-data"
# Release harus berada di dalam folder proyek agar node_modules ikut ter-resolve oleh server SSR
RELEASES_DIR="${RELEASES_DIR:-$APP_DIR/releases}"
KEEP_RELEASES="${KEEP_RELEASES:-3}"
RESTART_CMD="${RESTART_CMD-pm2 reload yifang-admin}"
STATUS="$DATA_DIR/build-status.json"
QUEUE="$DATA_DIR/rebuild.queued"
LOG="$DATA_DIR/last-build.log"

mkdir -p "$DATA_DIR" "$RELEASES_DIR"
cd "$APP_DIR"

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
write_status() { # state started finished message
  printf '{"state":"%s","startedAt":"%s","finishedAt":"%s","message":"%s"}\n' "$1" "$2" "$3" "$4" >"$STATUS.tmp" \
    && mv "$STATUS.tmp" "$STATUS"
}

# Windows (Git Bash / MSYS2): tidak ada flock & symlink atomik. Cukup build biasa ke ./dist untuk tes lokal.
case "$(uname -s 2>/dev/null)" in
  MINGW*|MSYS*|CYGWIN*)
    echo "[rebuild] Terdeteksi Windows: menjalankan 'npm run build' ke ./dist (mode release/symlink hanya untuk server Linux)."
    exec npm run build
    ;;
esac

# Hanya satu build pada satu waktu; permintaan lain diantrekan
if command -v flock >/dev/null 2>&1; then
  exec 9>"$DATA_DIR/rebuild.lock"
  if ! flock -n 9; then
    touch "$QUEUE"
    exit 0
  fi
else
  # Fallback tanpa flock: kunci berbasis folder (dianggap basi setelah 30 menit)
  LOCKDIR="$DATA_DIR/rebuild.lock.d"
  if ! mkdir "$LOCKDIR" 2>/dev/null; then
    if [ -n "$(find "$LOCKDIR" -maxdepth 0 -mmin +30 2>/dev/null)" ]; then
      rmdir "$LOCKDIR" 2>/dev/null; mkdir "$LOCKDIR" 2>/dev/null || exit 0
    else
      touch "$QUEUE"
      exit 0
    fi
  fi
  trap 'rmdir "$LOCKDIR" 2>/dev/null' EXIT
fi

OK=0
while true; do
  rm -f "$QUEUE"
  START="$(now)"
  write_status building "$START" "" "Sedang membangun situs…"
  OUT="$RELEASES_DIR/$(date +%Y%m%d%H%M%S)"

  if BUILD_OUT_DIR="$OUT" npm run build >"$LOG" 2>&1; then
    ln -sfn "$OUT" "$RELEASES_DIR/current.tmp"
    mv -Tf "$RELEASES_DIR/current.tmp" "$RELEASES_DIR/current"
    # simpan beberapa release terakhir saja
    ls -1dt "$RELEASES_DIR"/20* 2>/dev/null | tail -n +$((KEEP_RELEASES + 1)) | xargs -r rm -rf
    write_status done "$START" "$(now)" "Situs berhasil diperbarui"
    OK=1
  else
    rm -rf "$OUT"
    write_status error "$START" "$(now)" "Build gagal - lihat .admin-data/last-build.log"
    OK=0
  fi

  [ -f "$QUEUE" ] || break
done

# Muat ulang server admin agar memakai release terbaru (aset /_astro berganti hash).
# Dijalankan terakhir: PM2 boleh menghentikan skrip ini setelah perintah dikirim.
if [ "$OK" = 1 ] && [ -n "$RESTART_CMD" ]; then
  eval "$RESTART_CMD" >>"$LOG" 2>&1 || true
fi
