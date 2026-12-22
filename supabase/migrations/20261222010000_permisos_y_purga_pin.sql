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
