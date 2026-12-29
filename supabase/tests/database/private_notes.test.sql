-- Notas cifradas (SPEC D12): RLS, forma de lo guardado y borrado junto con la clave.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(16);

select ok(
  (select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
   where oid in ('public.note_vault'::regclass, 'public.private_notes'::regclass)),
  'las dos tablas tienen RLS activado y forzado'
);

-- Rol permitido
set local role service_role;
select lives_ok(
  $$ insert into public.note_vault (id, key_check) values ('00000000-0000-4000-8000-000000000001', repeat('A', 60)) $$,
  'service_role crea la clave'
);
select lives_ok(
  $$ insert into public.private_notes (id, vault_id, payload)
     values ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-000000000001', repeat('B', 380)) $$,
  'service_role guarda una nota cifrada'
);
select lives_ok(
  $$ update public.private_notes set payload = repeat('C', 380) where id = '00000000-0000-4000-8000-00000000000a' $$,
  'service_role la cambia'
);
select throws_ok(
  $$ insert into public.note_vault (id, key_check) values ('00000000-0000-4000-8000-000000000002', repeat('A', 60)) $$,
  '23505', null, 'hay una sola clave'
);
select throws_ok(
  $$ insert into public.private_notes (id, vault_id, payload)
     values ('00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-000000000002', repeat('B', 380)) $$,
  '23503', null, 'una nota de otra clave no entra'
);
select throws_ok(
  $$ insert into public.private_notes (id, vault_id, payload)
     values ('00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-000000000001', 'Comprar hilo verde para el pulpo que estoy tejiendo') $$,
  '23514', null, 'un texto con espacios no entra: no está cifrado'
);
select throws_ok(
  $$ insert into public.private_notes (id, vault_id, payload)
     values ('00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-000000000001', repeat('B', 6001)) $$,
  '23514', null, 'hay un tope de tamaño'
);
reset role;

-- Roles denegados
set local role anon;
select throws_ok('select * from public.private_notes', '42501', null, 'anon no lee private_notes');
select throws_ok('select * from public.note_vault', '42501', null, 'anon no lee note_vault');
select throws_ok('delete from public.note_vault', '42501', null, 'anon no borra la clave');
reset role;
set local role authenticated;
select throws_ok('select * from public.private_notes', '42501', null, 'authenticated no lee private_notes');
select throws_ok('select * from public.note_vault', '42501', null, 'authenticated no lee note_vault');
reset role;

set local role service_role;
select is((select count(*)::int from public.private_notes), 1, 'queda la única nota válida');
select lives_ok('delete from public.note_vault', 'service_role borra la clave para empezar de nuevo');
select is((select count(*)::int from public.private_notes), 0, 'al borrar la clave se van sus notas');
reset role;

select * from finish();
rollback;
