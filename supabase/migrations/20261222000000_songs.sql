-- «Tus canciones» (radio-8): las canciones que Federico hizo y sube desde /fede, para la playlist
-- de la pestaña Radio. Solo como archivo: nadie lo aplica a la base real sin el pedido de Federico.
-- - El audio vive en el bucket privado songs-audio. La fila guarda la ruta, no una dirección: la
--   app la firma al mostrarla, como con los episodios.
-- - Se sube en dos pasos: la fila nace pendiente, el navegador sube el MP3 directo a Storage con
--   una dirección firmada y después la fila pasa a lista. Ella solo ve las listas.
-- - Sin políticas: anon y authenticated no leen ni escriben; entra solo la service role.
create table public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  note text check (note is null or char_length(note) <= 200),
  audio_path text not null unique check (audio_path ~ '^songs/[0-9a-f-]{36}\.mp3$'),
  duration_sec integer check (duration_sec is null or duration_sec between 1 and 1800),
  position integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'ready')),
  created_at timestamptz not null default now()
);

create index songs_status_position_idx on public.songs (status, position, created_at);

alter table public.songs enable row level security;
alter table public.songs force row level security;
revoke all on table public.songs from public, anon, authenticated;
grant all on table public.songs to service_role;

-- El bucket, privado, solo MP3 y hasta 20 MB: una canción de 4 minutos a 192 kbps pesa unos 5,8 MB.
-- Si el esquema storage no existe (PGlite en los tests de la app), no hace nada.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage.buckets no existe: se saltea el bucket songs-audio';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('songs-audio', 'songs-audio', false, 20971520, array['audio/mpeg'])
  on conflict (id) do update
    set public = excluded.public,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
end
$$;
