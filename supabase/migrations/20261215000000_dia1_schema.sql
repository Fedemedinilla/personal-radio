-- Día 1 (SPEC §4): todas las tablas del MVP.
-- Todo el acceso pasa por las rutas de la API con la service role.
-- Cada tabla lleva RLS sin políticas: anon y authenticated no ven nada,
-- y además se les quitan los permisos de tabla.

create extension if not exists pgcrypto;

-- updated_at automático
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- episodes
create table public.episodes (
  id uuid primary key default gen_random_uuid(),
  publish_date date not null unique,
  title text not null,
  daily_phrase text not null check (char_length(daily_phrase) <= 110),
  audio_url text,
  duration_sec integer check (duration_sec is null or duration_sec >= 0),
  summary_md text not null default '',
  script_json jsonb not null,
  created_at timestamptz not null default now()
);

-- notes
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  content text not null check (char_length(btrim(content)) between 1 and 500),
  color text not null default 'butter'
    check (color in ('butter', 'blush', 'sage', 'sky', 'lavender')),
  author text not null check (author in ('ella', 'fede')),
  status text not null default 'pending'
    check (status in ('pending', 'included', 'done')),
  episode_id uuid references public.episodes (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index notes_author_status_idx on public.notes (author, status);

create trigger notes_set_updated_at
before update on public.notes
for each row execute function public.set_updated_at();

-- push_subscriptions
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

-- topics: se rotan por last_used_at (primero el más viejo, nulls primero)
create table public.topics (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (char_length(btrim(topic)) > 0),
  last_used_at timestamptz
);

create index topics_last_used_idx on public.topics (last_used_at asc nulls first);

-- recommendations
create table public.recommendations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('song', 'book', 'film', 'place')),
  title text not null check (char_length(btrim(title)) > 0),
  note text,
  used_at timestamptz
);

-- settings: una sola fila
create table public.settings (
  id boolean primary key default true check (id),
  use_calendar boolean not null default false,
  calendar_id text,
  context_md text not null default ''
);

insert into public.settings (id) values (true);

-- pin_attempts: límite de intentos del PIN de /fede (D6)
create table public.pin_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  attempted_at timestamptz not null default now()
);

create index pin_attempts_ip_time_idx on public.pin_attempts (ip_hash, attempted_at);

-- Registra un intento y dice si entra en el límite.
-- Atómico por ip_hash (advisory lock), así dos pedidos simultáneos no pasan los dos.
create or replace function public.register_pin_attempt(
  p_ip_hash text,
  p_max integer default 5,
  p_window interval default interval '1 hour'
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  recent integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));

  delete from public.pin_attempts
  where ip_hash = p_ip_hash and attempted_at < now() - p_window;

  select count(*) into recent
  from public.pin_attempts
  where ip_hash = p_ip_hash;

  if recent >= p_max then
    return false;
  end if;

  insert into public.pin_attempts (ip_hash) values (p_ip_hash);
  return true;
end;
$$;

-- Tras un PIN correcto se limpian los intentos de esa IP.
create or replace function public.clear_pin_attempts(p_ip_hash text)
returns void
language sql
set search_path = ''
as $$
  delete from public.pin_attempts where ip_hash = p_ip_hash;
$$;

-- RLS y permisos
do $$
declare
  t text;
begin
  foreach t in array array[
    'episodes', 'notes', 'push_subscriptions', 'topics',
    'recommendations', 'settings', 'pin_attempts'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end;
$$;

grant usage, select on sequence public.pin_attempts_id_seq to service_role;
revoke usage, select on sequence public.pin_attempts_id_seq from public, anon, authenticated;

revoke execute on function public.register_pin_attempt(text, integer, interval) from public, anon, authenticated;
revoke execute on function public.clear_pin_attempts(text) from public, anon, authenticated;
grant execute on function public.register_pin_attempt(text, integer, interval) to service_role;
grant execute on function public.clear_pin_attempts(text) to service_role;
