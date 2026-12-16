-- RLS de public.episodes: service_role entra, anon y authenticated no.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.episodes'::regclass),
  'episodes tiene RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'episodes'),
  0,
  'episodes no tiene políticas: solo entra la service role'
);

set local role service_role;
select lives_ok($$ insert into public.episodes (publish_date, title, daily_phrase, script_json) values ('2026-12-21', 't', 'f', '{}') $$, 'service_role inserta en episodes');
select ok((select count(*) from public.episodes) >= 1, 'service_role lee episodes');
reset role;

set local role anon;
select throws_ok('select * from public.episodes', '42501', null, 'anon no lee episodes');
select throws_ok($$ insert into public.episodes (publish_date, title, daily_phrase, script_json) values ('2026-12-21', 't', 'f', '{}') $$, '42501', null, 'anon no escribe en episodes');
reset role;

set local role authenticated;
select throws_ok('select * from public.episodes', '42501', null, 'authenticated no lee episodes');
reset role;

select * from finish();
rollback;
