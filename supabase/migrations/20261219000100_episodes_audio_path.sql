-- episodes.audio_url pasa a audio_path (Federico, 19/12/2026): el bucket episodes-audio es privado,
-- así que la columna guarda la ruta dentro del bucket y la app firma una dirección al mostrarla.
-- Solo como archivo: nadie lo aplica a la base real sin el pedido de Federico. Todavía no hay
-- episodios con audio, así que no hay datos que convertir.
alter table public.episodes rename column audio_url to audio_path;
alter table public.episodes
  add constraint episodes_audio_path_format
  check (audio_path is null or audio_path ~ '^episodes/\d{4}-\d{2}-\d{2}\.mp3$');
