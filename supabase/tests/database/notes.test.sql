-- RLS de public.notes: service_role entra, anon y authenticated no.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.notes'::regclass),
  'notes tiene RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'notes'),
  0,
  'notes no tiene políticas: solo entra la service role'
);

set local role service_role;
select lives_ok($$ insert into public.notes (content, author) values ('comprar pan', 'ella') $$, 'service_role inserta en notes');
select ok((select count(*) from public.notes) >= 1, 'service_role lee notes');
reset role;

set local role anon;
select throws_ok('select * from public.notes', '42501', null, 'anon no lee notes');
select throws_ok($$ insert into public.notes (content, author) values ('comprar pan', 'ella') $$, '42501', null, 'anon no escribe en notes');
reset role;

set local role authenticated;
select throws_ok('select * from public.notes', '42501', null, 'authenticated no lee notes');
reset role;

select * from finish();
rollback;
