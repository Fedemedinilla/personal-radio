-- Recorre el catálogo entero de public: una tabla o vista nueva queda cubierta sin sumarla a mano.
-- Cuando falla, is_empty lista las filas culpables con su nombre.
-- No mira lo que crean las extensiones (pg_depend, deptype 'e'), estén en el esquema que estén.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(18);

create temp view relaciones as
select c.oid, c.relname::text as nombre, c.relkind, c.relrowsecurity, c.relforcerowsecurity
from pg_catalog.pg_class c
where c.relnamespace = 'public'::regnamespace
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and not exists (
    select 1 from pg_catalog.pg_depend d
    where d.classid = 'pg_catalog.pg_class'::regclass and d.objid = c.oid and d.deptype = 'e'
  );

-- Tablas sin RLS activado y forzado.
create temp view sin_rls as
select nombre from relaciones where relkind in ('r', 'p') and not (relrowsecurity and relforcerowsecurity);

-- Todos los permisos de tabla que conoce esta versión de Postgres (MAINTAIN aparece en la 17).
create temp view permisos as
select distinct privilege_type as permiso from aclexplode(acldefault('r', 10));

-- Lo que pueden anon y authenticated, directo o por PUBLIC, sobre la tabla o sobre una columna suelta.
create temp view de_mas as
select r.nombre, rol.rol, p.permiso
from relaciones r cross join (values ('anon'), ('authenticated')) rol(rol) cross join permisos p
where has_table_privilege(rol.rol, r.oid, p.permiso)
union
select r.nombre, rol.rol, p.permiso || ' de columna'
from relaciones r cross join (values ('anon'), ('authenticated')) rol(rol)
  cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) p(permiso)
where has_any_column_privilege(rol.rol, r.oid, p.permiso) and not has_table_privilege(rol.rol, r.oid, p.permiso);

-- service_role puede todo en las tablas de la app. Las excepciones van acá, con sus permisos exactos.
create temp view service_role_distinto as
select r.nombre, p.permiso, has_table_privilege('service_role', r.oid, p.permiso) as lo_tiene
from relaciones r cross join permisos p
left join (values
  ('llm_usage', array['SELECT', 'INSERT']),
  ('model_prices', array['SELECT']),
  ('llm_global_caps', array['SELECT']),
  ('llm_task_config', array['SELECT']),
  ('llm_account_caps', array['SELECT'])
) e(nombre, permitidos) on e.nombre = r.nombre
where r.relkind in ('r', 'p')
  and has_table_privilege('service_role', r.oid, p.permiso) <> (e.nombre is null or p.permiso = any (e.permitidos));

select ok((select count(*) from relaciones) >= 13, 'el recorrido ve las tablas de public');
select is_empty('select * from sin_rls', 'todas las tablas de public tienen RLS activado y forzado');
select is_empty(
  $$ select tablename, policyname from pg_policies where schemaname = 'public' $$,
  'ninguna tabla de public tiene políticas: solo entra la service role'
);
select is_empty('select * from de_mas', 'anon y authenticated no tienen permisos en ninguna tabla ni vista de public');
select is_empty('select * from service_role_distinto', 'service_role tiene los permisos justos en cada tabla');

-- El caso permitido y el denegado que faltaban en las tablas de configuración del ledger.
set local role service_role;
select lives_ok('select * from public.model_prices', 'service_role lee model_prices');
select lives_ok('select * from public.llm_global_caps', 'service_role lee llm_global_caps');
select lives_ok('select * from public.llm_task_config', 'service_role lee llm_task_config');
select lives_ok('select * from public.llm_account_caps', 'service_role lee llm_account_caps');
reset role;
set local role anon;
select throws_ok('select * from public.model_prices', '42501', null, 'anon no lee model_prices');
select throws_ok('select * from public.llm_task_config', '42501', null, 'anon no lee llm_task_config');
reset role;
set local role authenticated;
select throws_ok('select * from public.llm_usage', '42501', null, 'authenticated no lee llm_usage');
select throws_ok('select * from public.llm_global_caps', '42501', null, 'authenticated no lee llm_global_caps');
select throws_ok('select * from public.llm_account_caps', '42501', null, 'authenticated no lee llm_account_caps');
reset role;

-- Las consultas detectan de verdad: se rompe algo a propósito y tiene que aparecer con su nombre.
create table public.canario_tabla (id integer);
grant select on public.canario_tabla to anon;
revoke all on public.canario_tabla from service_role;
create view public.canario_vista as select id from public.canario_tabla;
grant select on public.canario_vista to authenticated;
grant select (content) on public.notes to anon;
select ok('canario_tabla' in (select nombre from sin_rls), 'una tabla nueva sin RLS aparece por su nombre');
select ok(
  ('canario_tabla', 'anon', 'SELECT') in (select nombre, rol, permiso from de_mas)
    and ('canario_vista', 'authenticated', 'SELECT') in (select nombre, rol, permiso from de_mas),
  'un permiso de más en una tabla o en una vista aparece por su nombre'
);
select ok(
  ('notes', 'anon', 'SELECT de columna') in (select nombre, rol, permiso from de_mas),
  'un permiso de más sobre una sola columna también aparece'
);
select ok(
  ('canario_tabla', 'DELETE', false) in (select nombre, permiso, lo_tiene from service_role_distinto),
  'un permiso que le falta a service_role aparece por su nombre'
);

select * from finish();
rollback;
