-- RLS de public.pin_attempts: service_role entra, anon y authenticated no.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.pin_attempts'::regclass),
  'pin_attempts tiene RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'pin_attempts'),
  0,
  'pin_attempts no tiene políticas: solo entra la service role'
);

set local role service_role;
select lives_ok($$ insert into public.pin_attempts (ip_hash) values ('abc') $$, 'service_role inserta en pin_attempts');
select ok((select count(*) from public.pin_attempts) >= 1, 'service_role lee pin_attempts');
reset role;

set local role anon;
select throws_ok('select * from public.pin_attempts', '42501', null, 'anon no lee pin_attempts');
select throws_ok($$ insert into public.pin_attempts (ip_hash) values ('abc') $$, '42501', null, 'anon no escribe en pin_attempts');
reset role;

set local role authenticated;
select throws_ok('select * from public.pin_attempts', '42501', null, 'authenticated no lee pin_attempts');
reset role;

select * from finish();
rollback;
