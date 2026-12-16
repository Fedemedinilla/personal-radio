-- Reglas de datos: checks, defaults, updated_at y el límite de intentos del PIN.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(16);

-- notes
select throws_ok(
  $$ insert into public.notes (content, author, color) values ('x', 'ella', 'rojo') $$,
  '23514', null, 'notes rechaza un color fuera de la paleta'
);
select throws_ok(
  $$ insert into public.notes (content, author) values ('x', 'otro') $$,
  '23514', null, 'notes rechaza un autor que no es ella ni fede'
);
select throws_ok(
  $$ insert into public.notes (content, author) values ('   ', 'ella') $$,
  '23514', null, 'notes rechaza una nota vacía'
);
select throws_ok(
  $$ insert into public.notes (content, author, status) values ('x', 'ella', 'archivada') $$,
  '23514', null, 'notes rechaza un estado desconocido'
);

insert into public.notes (id, content, author, updated_at)
values ('00000000-0000-0000-0000-000000000001', 'regar plantas', 'ella', now() - interval '1 day');
select is(
  (select color || '/' || status from public.notes where id = '00000000-0000-0000-0000-000000000001'),
  'butter/pending',
  'notes arranca en butter y pending'
);
update public.notes set status = 'done' where id = '00000000-0000-0000-0000-000000000001';
select ok(
  (select updated_at > now() - interval '1 minute' from public.notes where id = '00000000-0000-0000-0000-000000000001'),
  'notes actualiza updated_at al editar'
);

-- episodes
select throws_ok(
  $$ insert into public.episodes (publish_date, title, daily_phrase, script_json)
     values ('2026-12-21', 't', repeat('a', 111), '{}') $$,
  '23514', null, 'episodes rechaza una frase del día de más de 110 caracteres'
);
insert into public.episodes (publish_date, title, daily_phrase, script_json)
values ('2026-12-21', 't', 'f', '{}');
select throws_ok(
  $$ insert into public.episodes (publish_date, title, daily_phrase, script_json)
     values ('2026-12-21', 't2', 'f2', '{}') $$,
  '23505', null, 'episodes no repite publish_date'
);

-- settings
select is((select count(*)::int from public.settings), 1, 'settings tiene una sola fila');
select is((select use_calendar from public.settings), false, 'el calendario arranca apagado (D7)');
select throws_ok(
  $$ insert into public.settings (id) values (false) $$,
  '23514', null, 'settings no acepta una segunda fila'
);

-- register_pin_attempt
set local role service_role;
select is(
  (select bool_and(public.register_pin_attempt('ip-test')) from generate_series(1, 5)),
  true,
  'los primeros 5 intentos entran'
);
select is(public.register_pin_attempt('ip-test'), false, 'el sexto intento de la hora se rechaza');
select is(public.register_pin_attempt('otra-ip'), true, 'otra IP tiene su propio límite');
select public.clear_pin_attempts('ip-test');
select is(public.register_pin_attempt('ip-test'), true, 'tras un PIN correcto se limpian los intentos');
reset role;

set local role anon;
select throws_ok(
  $$ select public.register_pin_attempt('ip-anon') $$,
  '42501', null, 'anon no puede llamar a register_pin_attempt'
);
reset role;

select * from finish();
rollback;
