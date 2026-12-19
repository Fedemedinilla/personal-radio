-- episodes.audio_path guarda la ruta dentro del bucket privado episodes-audio, no una dirección:
-- la app la firma al mostrarla. Reemplaza a audio_url (Federico, 19/12/2026).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(4);

select has_column('public', 'episodes', 'audio_path', 'episodes tiene audio_path');
select hasnt_column('public', 'episodes', 'audio_url', 'episodes ya no tiene audio_url');
select col_type_is('public', 'episodes', 'audio_path', 'text', 'audio_path es text');
select throws_ok(
  $$ insert into public.episodes (publish_date, title, daily_phrase, script_json, audio_path) values ('2027-01-18', 't', 'f', '{}', 'https://x.invalid/a.mp3') $$,
  '23514', null, 'audio_path no acepta una dirección: solo episodes/YYYY-MM-DD.mp3'
);

select * from finish();
rollback;
