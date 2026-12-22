-- pin_attempts no junta filas para siempre: cada intento purga las de más de un día de cualquier
-- clave (20261222010000). El piso de un día cuida el tope diario, que usa la ventana más larga.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(8);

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

select * from finish();
rollback;
