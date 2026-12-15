-- RLS de public.recommendations: service_role entra, anon y authenticated no.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.recommendations'::regclass),
  'recommendations tiene RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'recommendations'),
  0,
  'recommendations no tiene políticas: solo entra la service role'
);

set local role service_role;
select lives_ok($$ insert into public.recommendations (kind, title) values ('book', 'un libro') $$, 'service_role inserta en recommendations');
select ok((select count(*) from public.recommendations) >= 1, 'service_role lee recommendations');
reset role;

set local role anon;
select throws_ok('select * from public.recommendations', '42501', null, 'anon no lee recommendations');
select throws_ok($$ insert into public.recommendations (kind, title) values ('book', 'un libro') $$, '42501', null, 'anon no escribe en recommendations');
reset role;

set local role authenticated;
select throws_ok('select * from public.recommendations', '42501', null, 'authenticated no lee recommendations');
reset role;

select * from finish();
rollback;
