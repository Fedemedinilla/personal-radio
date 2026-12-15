-- RLS de public.push_subscriptions: service_role entra, anon y authenticated no.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.push_subscriptions'::regclass),
  'push_subscriptions tiene RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'push_subscriptions'),
  0,
  'push_subscriptions no tiene políticas: solo entra la service role'
);

set local role service_role;
select lives_ok($$ insert into public.push_subscriptions (endpoint, subscription) values ('https://push.example/1', '{}') $$, 'service_role inserta en push_subscriptions');
select ok((select count(*) from public.push_subscriptions) >= 1, 'service_role lee push_subscriptions');
reset role;

set local role anon;
select throws_ok('select * from public.push_subscriptions', '42501', null, 'anon no lee push_subscriptions');
select throws_ok($$ insert into public.push_subscriptions (endpoint, subscription) values ('https://push.example/1', '{}') $$, '42501', null, 'anon no escribe en push_subscriptions');
reset role;

set local role authenticated;
select throws_ok('select * from public.push_subscriptions', '42501', null, 'authenticated no lee push_subscriptions');
reset role;

select * from finish();
rollback;
