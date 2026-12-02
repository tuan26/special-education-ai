# PostgreSQL 16 with pgBackRest for encrypted backups and WAL archiving (T103, R-18).
FROM postgres:16.6-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends pgbackrest ca-certificates && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /var/log/pgbackrest /var/lib/pgbackrest /etc/pgbackrest && chown -R postgres:postgres /var/log/pgbackrest /var/lib/pgbackrest /etc/pgbackrest
COPY infra/pgbackrest/postgresql.backup.conf /etc/postgresql/backup.conf
