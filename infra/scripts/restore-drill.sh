#!/usr/bin/env bash
# Backup/restore drill (T104, TC-13, TC-55, SC-008) with SYNTHETIC data, entirely in local containers.
# Mechanism drilled: base backup + continuous WAL archiving (archive_timeout=60s) + point-in-time replay.
# Production uses pgBackRest for the same mechanism plus repository encryption and off-site storage
# (infra/pgbackrest/*); this local drill uses PostgreSQL's built-in pg_basebackup because the sandbox
# cannot install pgBackRest. Steps: write data → base backup → more writes (only in WAL) → destroy the
# database volume → restore into an empty volume → replay WAL → verify nothing is lost → report RTO.
set -euo pipefail
IMG=postgres:16-alpine
log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
cleanup() {
  docker rm -f sea-drill-pg >/dev/null 2>&1 || true
  docker volume rm sea-drill-data sea-drill-archive sea-drill-base >/dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup
for v in sea-drill-data sea-drill-archive sea-drill-base; do docker volume create $v >/dev/null; done
docker run --rm -v sea-drill-archive:/archive -v sea-drill-base:/base $IMG sh -c "chown postgres:postgres /archive /base"

start_pg() {
  docker run -d --name sea-drill-pg -e POSTGRES_PASSWORD=drill -v sea-drill-data:/var/lib/postgresql/data \
    -v sea-drill-archive:/archive -v sea-drill-base:/base $IMG postgres \
    -c wal_level=replica -c archive_mode=on -c archive_timeout=60 \
    -c "archive_command=test ! -f /archive/%f && cp %p /archive/%f" -c "restore_command=cp /archive/%f %p" >/dev/null
  for _ in $(seq 1 60); do docker exec sea-drill-pg pg_isready -U postgres >/dev/null 2>&1 && return; sleep 1; done
  echo "postgres did not start"; exit 1
}
psqlc() { docker exec sea-drill-pg psql -U postgres -tAc "$1"; }

log "Khởi tạo PostgreSQL với lưu trữ WAL liên tục (archive_timeout=60s)"
start_pg
sleep 2
psqlc "create table drill(id serial primary key, note text not null, created_at timestamptz default now())"
psqlc "insert into drill(note) select 'dữ liệu giả lập ' || g from generate_series(1, 5000) g"
log "Sao lưu nền (base backup)"
docker exec -u postgres sea-drill-pg pg_basebackup -D /base/latest -X none -c fast
psqlc "insert into drill(note) select 'ghi sau sao lưu ' || g from generate_series(1, 1234) g"
psqlc "select pg_switch_wal()" >/dev/null
sleep 3
EXPECTED=$(psqlc "select count(*) from drill")
log "Số dòng trước sự cố: $EXPECTED (5000 trong bản sao lưu + 1234 chỉ có trong WAL)"

log "Mô phỏng sự cố: xóa toàn bộ thư mục dữ liệu"
docker rm -f sea-drill-pg >/dev/null
docker volume rm sea-drill-data >/dev/null
T0=$(date +%s)
docker volume create sea-drill-data >/dev/null
docker run --rm -v sea-drill-data:/var/lib/postgresql/data -v sea-drill-base:/base $IMG sh -c \
  "cp -a /base/latest/. /var/lib/postgresql/data/ && touch /var/lib/postgresql/data/recovery.signal && chown -R postgres:postgres /var/lib/postgresql/data && chmod 700 /var/lib/postgresql/data"
start_pg
for _ in $(seq 1 120); do [ "$(psqlc 'select pg_is_in_recovery()' 2>/dev/null)" = "f" ] && break; sleep 1; done
ACTUAL=$(psqlc "select count(*) from drill")
T1=$(date +%s)
log "Khôi phục xong trong $((T1 - T0)) giây. Số dòng sau khôi phục: $ACTUAL"
if [ "$ACTUAL" != "$EXPECTED" ]; then echo "THẤT BẠI: mất dữ liệu ($ACTUAL/$EXPECTED)"; exit 1; fi
echo "ĐẠT: không mất dòng nào (kể cả dữ liệu chỉ có trong WAL sau bản sao lưu); RTO đo được $((T1 - T0)) giây với dữ liệu nhỏ."
