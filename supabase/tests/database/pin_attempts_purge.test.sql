-- pin_attempts no junta filas para siempre: cada intento purga las de más de un día de cualquier
-- clave (20261222010000). El piso de un día cuida el tope diario, que usa la ventana más larga.
-- Una ventana de más de un día no sirve de tope sin subir el piso: el intento de otra clave la purga.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(12);

insert into public.pin_attempts (ip_hash, attempted_at) values
  ('vieja', now() - interval '2 days'),
  ('vieja', now() - interval '30 days'),
  ('reciente', now() - interval '2 hours'),
  ('semanal', now() - interval '3 days');
insert into public.pin_attempts (ip_hash, attempted_at)
select 'global-day:pin', now() - interval '20 hours' from generate_series(1, 40);

set local role service_role;
-- La clave que intenta conserva lo que entra en su propia ventana, aunque pase del día.
select is(public.register_pin_attempt('semanal', 1, interval '7 days'), false, 'una ventana de 7 días cuenta el intento de hace 3');
select is(public.register_pin_attempt('nueva'), true, 'un intento de otra clave entra');
select is((select count(*)::int from public.pin_attempts where ip_hash = 'vieja'), 0, 'purga las filas de más de un día de otras claves');
select is((select count(*)::int from public.pin_attempts where ip_hash = 'reciente'), 1, 'no toca las filas de menos de un día de otras claves');
select is((select count(*)::int from public.pin_attempts where ip_hash = 'global-day:pin'), 40, 'no toca la ventana diaria');
select is(public.register_pin_attempt('global-day:pin', 40, interval '1 day'), false, 'el tope diario sigue cortando');

-- Un intento rechazado también purga: si no, frenar un ataque dejaría crecer la tabla.
reset role;
insert into public.pin_attempts (ip_hash, attempted_at) values ('vieja', now() - interval '2 days');
set local role service_role;
select is(public.register_pin_attempt('global-day:pin', 40, interval '1 day'), false, 'el intento pasado de tope se rechaza');
select is((select count(*)::int from public.pin_attempts where ip_hash = 'vieja'), 0, 'un intento rechazado también purga');
reset role;

-- El límite conocido: con una ventana más larga que el piso, otra clave borra lo que contaba.
insert into public.pin_attempts (ip_hash, attempted_at) values ('larga', now() - interval '3 days');
set local role service_role;
select is(public.register_pin_attempt('otra'), true, 'entra una clave con la ventana por defecto');
select is((select count(*)::int from public.pin_attempts where ip_hash = 'larga'), 0, 'el piso no cuida una ventana de más de un día');
reset role;

-- Ningún login carga con una limpieza grande: cada intento purga 1000 filas, primero las más viejas.
insert into public.pin_attempts (ip_hash, attempted_at)
select 'tanda', now() - interval '2 days' - make_interval(secs => n) from generate_series(1, 1001) n;
set local role service_role;
select public.register_pin_attempt('otra');
select results_eq(
  $$select attempted_at from public.pin_attempts where ip_hash = 'tanda'$$,
  $$select now() - interval '2 days' - interval '1 second'$$,
  'cada intento purga hasta 1000 filas y deja la más nueva');
reset role;

-- pgTAP corre en una sola sesión y no puede probar la concurrencia: cuida que no se pierda la cláusula.
select matches(
  pg_get_functiondef('public.register_pin_attempt(text, integer, interval)'::regprocedure),
  '(?i)for update skip locked', 'dos claves que purgan a la vez no se esperan');

select * from finish();
rollback;
