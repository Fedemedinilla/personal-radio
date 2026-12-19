#!/usr/bin/env bash
# Corre las migraciones y los tests pgTAP contra un Postgres local y descartable.
# No toca ninguna base real. Necesita postgresql-16, postgresql-16-pgtap y pg_prove.
# Con el CLI de Supabase también sirve: `supabase test db`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG_BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
WORK="$(mktemp -d)"
PORT="${PGTEST_PORT:-54329}"
# Copia de migraciones y tests: el usuario postgres no siempre puede leer el checkout.
mkdir -p "$WORK/migrations" "$WORK/tests"
cp "$ROOT"/supabase/migrations/*.sql "$WORK/migrations/"
cp "$ROOT"/supabase/tests/database/*.test.sql "$WORK/tests/"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  chown -R postgres "$WORK"
  RUN_AS=(runuser -u postgres --)
fi

cleanup() {
  "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" stop -m fast >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "[1/4] Levantando Postgres temporal..."
"${RUN_AS[@]}" "$PG_BIN/initdb" -D "$WORK/data" -U postgres --auth=trust >/dev/null
"${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" start >/dev/null

PSQL=("${RUN_AS[@]}" psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)

echo "[2/4] Creando los roles de Supabase..."
"${PSQL[@]}" <<'SQL'
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create schema extensions;
-- Como en Supabase: los roles de la API reciben permisos por defecto en public.
grant usage on schema public to anon, authenticated, service_role;
grant usage on schema extensions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
-- Lo mínimo de Supabase Storage para las migraciones que crean buckets: la tabla y sus columnas.
create schema storage;
create table storage.buckets (
  id text primary key,
  name text not null unique,
  owner uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  public boolean default false,
  avif_autodetection boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  owner_id text
);
SQL

echo "[3/4] Aplicando migraciones..."
for f in "$WORK"/migrations/*.sql; do
  echo "  - $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done

echo "[4/4] Corriendo pgTAP..."
"${RUN_AS[@]}" pg_prove -h "$WORK" -p "$PORT" -U postgres -d postgres "$WORK"/tests/*.test.sql
