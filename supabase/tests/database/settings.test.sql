-- RLS de public.settings: service_role entra, anon y authenticated no.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.settings'::regclass),
  'settings tiene RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'settings'),
  0,
  'settings no tiene políticas: solo entra la service role'
);

set local role service_role;
select lives_ok($$ update public.settings set use_calendar = false $$, 'service_role inserta en settings');
select ok((select count(*) from public.settings) >= 1, 'service_role lee settings');
reset role;

set local role anon;
select throws_ok('select * from public.settings', '42501', null, 'anon no lee settings');
select throws_ok($$ update public.settings set use_calendar = false $$, '42501', null, 'anon no escribe en settings');
reset role;

set local role authenticated;
select throws_ok('select * from public.settings', '42501', null, 'authenticated no lee settings');
reset role;

select * from finish();
rollback;
