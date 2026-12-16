-- Buzón «Para Fede» (SPEC §5.1 y §6, etapa 3).
-- Una nota del tablero puede ir a Federico: no se ve en el tablero y le
-- aparece a él en /fede. Va como columna de notes, que ya tiene RLS forzado
-- y sin políticas (solo entra la service role), así que no hace falta otra.
-- Este archivo no se aplica a la base real sin el pedido de Federico.

alter table public.notes
  add column recipient text not null default 'board'
    check (recipient in ('board', 'fede'));

-- Al buzón solo le escribe ella, y una nota del buzón nunca entra a un episodio.
alter table public.notes
  add constraint notes_inbox_from_ella check (recipient = 'board' or author = 'ella'),
  add constraint notes_inbox_not_in_episode check (recipient = 'board' or (status <> 'included' and episode_id is null));

-- El tablero filtra por author y recipient; el panel lee el buzón por fecha.
create index notes_recipient_author_created_idx on public.notes (recipient, author, created_at desc);
