-- El bucket del audio de los episodios (SPEC D5). Solo como archivo: nadie lo aplica a la base
-- real sin el pedido de Federico.
-- - Privado: la app firma una dirección por unas horas para el <audio>. Sin políticas sobre
--   storage.objects, anon y authenticated no leen ni escriben; entra solo la service role.
-- - Solo MP3 y hasta 20 MB: un episodio de 5 minutos a 96 kbps pesa unos 3,6 MB.
-- - Si el esquema storage no existe (PGlite en los tests de la app), no hace nada.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage.buckets no existe: se saltea el bucket episodes-audio';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('episodes-audio', 'episodes-audio', false, 20971520, array['audio/mpeg'])
  on conflict (id) do update
    set public = excluded.public,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
end
$$;
