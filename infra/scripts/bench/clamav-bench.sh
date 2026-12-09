#!/usr/bin/env bash
# ClamAV benchmark (002 T176, research R2-09 / FQ-5). Synthetic files only; nothing generated is committed.
#
#   infra/scripts/bench/clamav-bench.sh clamd <mem-limit> <concurrency> [phases]   # e.g. clamd 2g 1 idle,sizes,burst
#   infra/scripts/bench/clamav-bench.sh startup <mem-limit>                        # load time + peak RAM at start only
#   infra/scripts/bench/clamav-bench.sh clamscan <mem-limit>                       # batch mode (no daemon)
#
# Uses the image's bundled signature DB when freshclam cannot reach database.clamav.net. The container gets
# --memory-swap equal to --memory (no swap), so pressure shows as OOM, not as hidden swapping. Assumes cgroup v1
# (reads /sys/fs/cgroup/memory/docker/<id>). For API latency set BENCH_API_URL/BENCH_API_LOGIN/BENCH_API_PASSWORD
# (a running API on synthetic seed data). CLAMD_DOCKER_ARGS adds docker run flags (e.g. clamd.conf overrides through
# the image's CLAMD_CONF_<Option>=<value> variables).
set -euo pipefail
MODE=${1:?mode}
MEM=${2:-2g}
CONC=${3:-1}
PHASES=${4:-idle,sizes,burst,eicar}
IMAGE=clamav/clamav:1.4.3
NAME=bench-clamav
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
WORK=${BENCH_WORKDIR:-/tmp/clamav-bench}
mkdir -p "$WORK"

cg_mem() { echo "/sys/fs/cgroup/memory/docker/$(docker inspect -f '{{.Id}}' "$1")"; }
ping_clamd() { (exec 3<>/dev/tcp/127.0.0.1/3310 && printf 'zPING\0' >&3 && timeout 2 head -c 4 <&3) 2>/dev/null; }

start_clamd() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  # shellcheck disable=SC2086 # CLAMD_DOCKER_ARGS: extra flags, e.g. "-e CLAMD_CONF_ConcurrentDatabaseReload=no"
  docker run -d --name "$NAME" --memory "$MEM" --memory-swap "$MEM" ${CLAMD_DOCKER_ARGS:-} -p 127.0.0.1:3310:3310 "$IMAGE" >/dev/null
  local t0 peak=0 cur
  t0=$(date +%s.%N)
  local mem; mem=$(cg_mem "$NAME")
  until [ "$(ping_clamd)" = "PONG" ]; do
    if [ "$(docker inspect -f '{{.State.Running}}' "$NAME")" != "true" ]; then
      echo "startup: container exited (OOMKilled=$(docker inspect -f '{{.State.OOMKilled}}' "$NAME"))"; return 1
    fi
    if (( $(echo "$(date +%s.%N) - $t0 > 300" | bc) )); then echo "startup: no PONG after 300 s"; return 1; fi
    sleep 0.5
  done
  local t1; t1=$(date +%s.%N)
  sleep 10
  echo "startup: limit=$MEM pong_after_s=$(echo "$t1 - $t0" | bc) peak_mb=$(( $(cat "$mem/memory.max_usage_in_bytes") / 1048576 ))" \
    "rss_after_10s_mb=$(( $(awk '$1=="total_rss"{print $2}' "$mem/memory.stat") / 1048576 ))" \
    "failcnt=$(cat "$mem/memory.failcnt") oomkilled=$(docker inspect -f '{{.State.OOMKilled}}' "$NAME")"
}

case "$MODE" in
  startup)
    start_clamd || true
    docker logs "$NAME" 2>&1 | grep -iE "freshclam|database|error|warning" | head -5 || true
    docker rm -f "$NAME" >/dev/null
    ;;
  clamd)
    start_clamd
    (cd "$ROOT/apps/api" && BENCH_CONTAINER=$NAME BENCH_CONCURRENCY=$CONC BENCH_PHASES=$PHASES BENCH_WORKDIR=$WORK \
      BENCH_OUT="$WORK/result-clamd-$MEM-c$CONC-$(date +%s).json" CLAMD_HOST=127.0.0.1 CLAMD_PORT=3310 \
      npx tsx ../../infra/scripts/bench/clamav-bench.mts)
    ;;
  clamscan)
    # Batch mode: one clamscan process per batch loads the whole DB, scans, exits. Needs files from a clamd run.
    ls "$WORK"/*.pdf >/dev/null
    docker rm -f "$NAME-batch" >/dev/null 2>&1 || true
    docker run -d --name "$NAME-batch" --memory "$MEM" --memory-swap "$MEM" -v "$WORK:/scan:ro" \
      --entrypoint sleep "$IMAGE" infinity >/dev/null
    mem=$(cg_mem "$NAME-batch")
    for batch in "text.pdf images-small.pdf" "text.pdf images-small.pdf images-large.pdf photo.jpg photo-large.jpg photo.png photo-large.png import-5000.xlsx rand-10MB.bin rand-20MB.bin"; do
      echo 0 > "$mem/memory.max_usage_in_bytes" 2>/dev/null || true
      args=(); for f in $batch; do args+=("/scan/$f"); done
      t0=$(date +%s.%N)
      rc=0; docker exec "$NAME-batch" clamscan --no-summary "${args[@]}" >/dev/null 2>&1 || rc=$?
      t1=$(date +%s.%N)
      echo "clamscan: limit=$MEM files=${#args[@]} wall_s=$(echo "$t1 - $t0" | bc) exit=$rc" \
        "peak_mb=$(( $(cat "$mem/memory.max_usage_in_bytes") / 1048576 )) failcnt=$(cat "$mem/memory.failcnt")"
    done
    docker rm -f "$NAME-batch" >/dev/null
    ;;
  *) echo "unknown mode $MODE" >&2; exit 2 ;;
esac
