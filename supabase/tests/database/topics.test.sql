-- RLS de public.topics: service_role entra, anon y authenticated no.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.topics'::regclass),
  'topics tiene RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'topics'),
  0,
  'topics no tiene políticas: solo entra la service role'
);

set local role service_role;
select lives_ok($$ insert into public.topics (topic) values ('astronomía') $$, 'service_role inserta en topics');
select ok((select count(*) from public.topics) >= 1, 'service_role lee topics');
reset role;

set local role anon;
select throws_ok('select * from public.topics', '42501', null, 'anon no lee topics');
select throws_ok($$ insert into public.topics (topic) values ('astronomía') $$, '42501', null, 'anon no escribe en topics');
reset role;

set local role authenticated;
select throws_ok('select * from public.topics', '42501', null, 'authenticated no lee topics');
reset role;

select * from finish();
rollback;
