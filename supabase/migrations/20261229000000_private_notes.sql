-- Notas cifradas (SPEC D12). El teléfono cifra cada nota antes de mandarla, con una clave que no
-- sale de ahí: acá llega texto ilegible. La base ve cuántas notas hay, cuándo se crearon y su
-- tamaño redondeado. El color y si está hecha también van cifrados.
-- Solo suma tablas: se puede aplicar antes de publicar la versión de la app que las usa.
-- Este archivo no se aplica a la base real sin el pedido de Federico.

-- Una sola fila. key_check es un texto fijo cifrado con la clave: sirve para saber si la que se
-- pega en otro teléfono es la correcta, y no permite deducirla (son 120 bits al azar).
create table public.note_vault (
  id uuid primary key,
  singleton boolean not null default true unique check (singleton),
  key_check text not null check (key_check ~ '^[A-Za-z0-9_-]+$' and char_length(key_check) between 40 and 1000),
  created_at timestamptz not null default now()
);

-- Cada nota va atada a su clave: si se empieza de nuevo con otra, las viejas se borran juntas, y un
-- teléfono que quedó con la anterior no puede sumar notas que nadie podría abrir.
create table public.private_notes (
  id uuid primary key,
  vault_id uuid not null references public.note_vault (id) on delete cascade,
  payload text not null check (payload ~ '^[A-Za-z0-9_-]+$' and char_length(payload) between 40 and 6000),
  created_at timestamptz not null default now()
);

create index private_notes_vault_created_idx on public.private_notes (vault_id, created_at desc);

do $$
declare
  t text;
begin
  foreach t in array array['note_vault', 'private_notes']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end;
$$;
