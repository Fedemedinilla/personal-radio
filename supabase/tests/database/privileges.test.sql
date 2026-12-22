-- Secuencias y funciones de public: anon y authenticated no pueden nada (20261222010000).
-- Recorre el catálogo, así una nueva queda cubierta sola, y saltea lo que crean las extensiones.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(13);

create temp view secuencias as
select c.relname::text as nombre, rol.rol, p.permiso
from pg_catalog.pg_class c
  cross join (values ('anon'), ('authenticated')) rol(rol)
  cross join unnest(array['USAGE', 'SELECT', 'UPDATE']) p(permiso)
where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
  and not exists (
    select 1 from pg_catalog.pg_depend d
    where d.classid = 'pg_catalog.pg_class'::regclass and d.objid = c.oid and d.deptype = 'e'
  )
  and has_sequence_privilege(rol.rol, c.oid, p.permiso);

create temp view funciones as
select f.oid::regprocedure::text as nombre, f.oid, f.prosecdef, f.proconfig
from pg_catalog.pg_proc f
where f.pronamespace = 'public'::regnamespace
  and not exists (
    select 1 from pg_catalog.pg_depend d
    where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = f.oid and d.deptype = 'e'
  );

select is_empty('select * from secuencias', 'anon y authenticated no tienen permisos en ninguna secuencia de public');
select is_empty(
  $$ select nombre, rol from funciones cross join (values ('anon'), ('authenticated')) r(rol)
     where has_function_privilege(rol, oid, 'EXECUTE') $$,
  'anon y authenticated no ejecutan ninguna función de public'
);
select is_empty(
  $$ select nombre from funciones where prosecdef or proconfig is null or not ('search_path=""' = any (proconfig)) $$,
  'las funciones de public corren con los permisos de quien llama y con search_path vacío'
);

-- Conducta, no solo catálogo.
set local role anon;
select throws_ok(
  $$ select setval('public.pin_attempts_id_seq', 1, false) $$, '42501', null, 'anon no retrocede la secuencia'
);
select throws_ok($$ select nextval('public.pin_attempts_id_seq') $$, '42501', null, 'anon no avanza la secuencia');
select throws_ok($$ select public.clear_pin_attempts('x') $$, '42501', null, 'anon no limpia los intentos del PIN');
reset role;
set local role authenticated;
select throws_ok(
  $$ select setval('public.pin_attempts_id_seq', 1, false) $$, '42501', null, 'authenticated no retrocede la secuencia'
);
select throws_ok($$ select nextval('public.pin_attempts_id_seq') $$, '42501', null, 'authenticated no avanza la secuencia');
select throws_ok($$ select public.clear_pin_attempts('x') $$, '42501', null, 'authenticated no limpia los intentos del PIN');
select throws_ok($$ select public.register_pin_attempt('x') $$, '42501', null, 'authenticated no registra intentos del PIN');
reset role;

-- Y la app sigue andando: la service role registra, limpia y dispara el trigger de updated_at.
insert into public.notes (id, content, author, updated_at)
values ('00000000-0000-0000-0000-0000000000aa', 'regar plantas', 'ella', now() - interval '1 day');
set local role service_role;
select is(public.register_pin_attempt('permisos'), true, 'service_role registra un intento');
select lives_ok($$ select public.clear_pin_attempts('permisos') $$, 'service_role limpia los intentos');
update public.notes set status = 'done' where id = '00000000-0000-0000-0000-0000000000aa';
select ok(
  (select updated_at > now() - interval '1 minute' from public.notes where id = '00000000-0000-0000-0000-0000000000aa'),
  'el trigger de updated_at anda con service_role'
);
reset role;

select * from finish();
rollback;
