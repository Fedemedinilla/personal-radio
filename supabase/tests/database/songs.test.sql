-- «Tus canciones» (radio-8): RLS de public.songs, sus reglas y el bucket privado songs-audio.
-- La service role entra; anon y authenticated no leen ni escriben.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(18);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.songs'::regclass),
  'songs tiene RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'songs'),
  0,
  'songs no tiene políticas: solo entra la service role'
);

-- Rol permitido
set local role service_role;
select lives_ok(
  $$ insert into public.songs (id, title, note, audio_path)
     values ('00000000-0000-4000-8000-000000000001', 'Canción del mate', 'la hice un domingo', 'songs/00000000-0000-4000-8000-000000000001.mp3') $$,
  'service_role inserta en songs'
);
select is(
  (select status || '/' || position from public.songs where id = '00000000-0000-4000-8000-000000000001'),
  'pending/0',
  'una canción arranca pendiente y en la posición 0'
);
select lives_ok(
  $$ update public.songs set status = 'ready', duration_sec = 185 where id = '00000000-0000-4000-8000-000000000001' $$,
  'service_role la marca lista'
);
select ok((select count(*) from public.songs) = 1, 'service_role lee songs');
reset role;

-- Roles denegados
set local role anon;
select throws_ok('select * from public.songs', '42501', null, 'anon no lee songs');
select throws_ok(
  $$ insert into public.songs (title, audio_path) values ('x', 'songs/00000000-0000-4000-8000-000000000002.mp3') $$,
  '42501', null, 'anon no escribe en songs'
);
reset role;

set local role authenticated;
select throws_ok('select * from public.songs', '42501', null, 'authenticated no lee songs');
select throws_ok('delete from public.songs', '42501', null, 'authenticated no borra songs');
reset role;

-- Reglas de datos
select throws_ok(
  $$ insert into public.songs (title, audio_path) values ('   ', 'songs/00000000-0000-4000-8000-000000000003.mp3') $$,
  '23514', null, 'songs rechaza un título vacío'
);
select throws_ok(
  $$ insert into public.songs (title, audio_path) values ('x', 'https://x.invalid/a.mp3') $$,
  '23514', null, 'audio_path no acepta una dirección: solo songs/<uuid>.mp3'
);
select throws_ok(
  $$ insert into public.songs (title, audio_path, status) values ('x', 'songs/00000000-0000-4000-8000-000000000004.mp3', 'publicada') $$,
  '23514', null, 'songs rechaza un estado desconocido'
);
select throws_ok(
  $$ insert into public.songs (title, audio_path, duration_sec) values ('x', 'songs/00000000-0000-4000-8000-000000000005.mp3', 0) $$,
  '23514', null, 'songs rechaza una duración de 0'
);

-- El bucket
select is((select count(*)::int from storage.buckets where id = 'songs-audio'), 1, 'existe el bucket songs-audio');
select is((select public from storage.buckets where id = 'songs-audio'), false, 'el bucket es privado: se escucha con direcciones firmadas');
select is((select allowed_mime_types from storage.buckets where id = 'songs-audio'), array['audio/mpeg'], 'el bucket solo acepta MP3');
select is((select file_size_limit from storage.buckets where id = 'songs-audio'), 20971520::bigint, 'el bucket corta en 20 MB');

select * from finish();
rollback;
