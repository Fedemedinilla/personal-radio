-- Permisos que sobraban y purga de pin_attempts.
-- SIN APLICAR: es solo un archivo. Nadie lo aplica a la base real sin el pedido de Federico.
-- La app anda igual con y sin esta migración: no cambian tablas, columnas ni firmas.

-- La migración del día 1 sacó usage y select, pero Supabase da todo por defecto: quedaba update,
-- que habilita nextval y setval. Con la secuencia retrocedida, registrar un intento choca por
-- clave duplicada y nadie entra con el PIN.
revoke all on sequence public.pin_attempts_id_seq from public, anon, authenticated;

-- No era explotable, porque una función de trigger no se puede llamar suelta, pero así ninguna
-- función de public queda abierta. El trigger no necesita este permiso para dispararse.
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- register_pin_attempt solo borraba las filas viejas de la clave que volvía a intentar: las de las
-- demás IP quedaban para siempre. Ahora cada intento, entre o no, purga también las vencidas del
-- resto. Los topes, la firma y los permisos no cambian.
-- - Piso de un día: es la ventana más larga que usa la app (el tope global diario). Con p_window
--   sola, un intento de la ventana de una hora borraría lo que cuenta ese tope.
--   Ninguna ventana puede pasar de un día sin subir este piso: el intento de otra clave purgaría
--   filas que todavía cuentan y ese tope no cortaría.
-- - skip locked: el advisory lock es por clave, así que dos claves distintas purgan a la vez. Cada
--   una saltea lo que la otra ya está borrando y nunca se traban.
-- - De a 1000: ningún login espera una limpieza grande. Cada intento suma a lo sumo una fila, así
--   que igual se pone al día.
create index if not exists pin_attempts_attempted_at_idx on public.pin_attempts (attempted_at);

create or replace function public.register_pin_attempt(
  p_ip_hash text,
  p_max integer default 5,
  p_window interval default interval '1 hour'
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  recent integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));

  delete from public.pin_attempts
  where ip_hash = p_ip_hash and attempted_at < now() - p_window;

  delete from public.pin_attempts
  where id = any (array(
    select id from public.pin_attempts
    where ip_hash <> p_ip_hash and attempted_at < now() - greatest(p_window, interval '1 day')
    order by attempted_at
    limit 1000
    for update skip locked
  ));

  select count(*) into recent
  from public.pin_attempts
  where ip_hash = p_ip_hash;

  if recent >= p_max then
    return false;
  end if;

  insert into public.pin_attempts (ip_hash) values (p_ip_hash);
  return true;
end;
$$;

revoke execute on function public.register_pin_attempt(text, integer, interval) from public, anon, authenticated;
grant execute on function public.register_pin_attempt(text, integer, interval) to service_role;
