-- Buzón «Para Fede» (SPEC §5.1): public.notes suma el destinatario.
-- service_role escribe y lee; anon y authenticated no entran.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(14);

select has_column('public', 'notes', 'recipient', 'notes tiene la columna recipient');
select col_not_null('public', 'notes', 'recipient', 'recipient no admite null');
select col_default_is('public', 'notes', 'recipient', 'board', 'recipient es board por defecto');
select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.notes'::regclass),
  'notes sigue con RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'notes'),
  0,
  'notes sigue sin políticas: solo entra la service role'
);

set local role service_role;
select lives_ok(
  $$ insert into public.notes (content, author) values ('una del tablero', 'ella') $$,
  'service_role inserta una nota del tablero sin decir el destinatario'
);
select is(
  (select recipient from public.notes where content = 'una del tablero'),
  'board',
  'sin destinatario, la nota va al tablero'
);
select lives_ok(
  $$ insert into public.notes (content, author, recipient) values ('una para fede', 'ella', 'fede') $$,
  'service_role manda una nota al buzón de fede'
);
select ok(
  (select count(*) = 1 from public.notes where recipient = 'fede' and author = 'ella'),
  'service_role lee el buzón'
);
select throws_ok(
  $$ insert into public.notes (content, author, recipient) values ('x', 'ella', 'otro') $$,
  '23514', null, 'recipient solo acepta board o fede'
);
select throws_ok(
  $$ insert into public.notes (content, author, recipient) values ('x', 'fede', 'fede') $$,
  '23514', null, 'al buzón de fede solo le escribe ella'
);
select throws_ok(
  $$ insert into public.notes (content, author, recipient, status) values ('x', 'ella', 'fede', 'included') $$,
  '23514', null, 'una nota del buzón nunca entra a un episodio'
);
reset role;

set local role anon;
select throws_ok('select recipient from public.notes', '42501', null, 'anon no lee el buzón');
reset role;

set local role authenticated;
select throws_ok(
  $$ insert into public.notes (content, author, recipient) values ('x', 'ella', 'fede') $$,
  '42501', null, 'authenticated no escribe en el buzón'
);
reset role;

select * from finish();
rollback;
