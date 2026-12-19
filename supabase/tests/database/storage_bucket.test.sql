-- El bucket del audio (SPEC D5): privado, solo MP3 y con tope de tamaño.
-- En el Postgres local, scripts/test-db.sh crea un storage.buckets mínimo con las columnas de
-- Supabase. Que storage.objects no tenga políticas para anon ni authenticated se revisa en
-- Supabase, no acá: ese esquema no existe en local.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(4);

select is((select count(*)::int from storage.buckets where id = 'episodes-audio'), 1, 'existe el bucket episodes-audio');
select is((select public from storage.buckets where id = 'episodes-audio'), false, 'el bucket es privado: el audio sale con direcciones firmadas');
select is((select allowed_mime_types from storage.buckets where id = 'episodes-audio'), array['audio/mpeg'], 'el bucket solo acepta MP3');
select is((select file_size_limit from storage.buckets where id = 'episodes-audio'), 20971520::bigint, 'el bucket corta en 20 MB');

select * from finish();
rollback;
