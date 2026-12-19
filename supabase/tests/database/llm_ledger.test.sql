-- Ledger del gateway (20261218000000_llm_ledger.sql): RLS, permisos y el tope mensual.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(31);

-- RLS forzado y sin políticas en las cinco tablas.
select ok(
  (select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
    where oid in ('public.model_prices'::regclass, 'public.llm_global_caps'::regclass, 'public.llm_task_config'::regclass,
                  'public.llm_account_caps'::regclass, 'public.llm_usage'::regclass)),
  'las cinco tablas del ledger tienen RLS activado y forzado'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public'
    and tablename in ('model_prices', 'llm_global_caps', 'llm_task_config', 'llm_account_caps', 'llm_usage')),
  0,
  'ninguna tiene políticas: solo entra la service role'
);

-- Valores iniciales.
select is((select count(*)::int from public.model_prices), 4, 'están los precios de los cuatro modelos del gateway');
select is(
  (select row(per_job_usd, monthly_usd)::text from public.llm_global_caps),
  '(1.00,10.00)',
  'tope por episodio de US$1 y por mes de US$10'
);
select is(
  (select row(model, effort)::text from public.llm_task_config where task = 'episode-script'),
  '(claude-sonnet-5-5,medium)',
  'la tarea del guion usa claude-sonnet-5-5 con effort medium'
);

-- service_role: agrega al ledger y lee, pero no edita ni borra, ni toca precios, topes o tareas.
set local role service_role;
select lives_ok(
  $$ insert into public.llm_usage (id, reservation, task, effort, prompt_version, model_requested, max_tokens, incomplete, estimated_input_tokens)
     values ('00000000-0000-4000-8000-000000000001', true, 'episode-script', 'medium', 'episode@1', 'claude-sonnet-5-5', 8000, true, 3000) $$,
  'service_role agrega una reserva al ledger'
);
select lives_ok(
  $$ insert into public.llm_usage (id, reservation, task, effort, prompt_version, model_requested, max_tokens, incomplete, estimated_input_tokens)
     values ('00000000-0000-4000-8000-000000000001', true, 'episode-script', 'medium', 'episode@1', 'claude-sonnet-5-5', 8000, true, 3000)
     on conflict (id) do nothing $$,
  'repetir el insert con el mismo id no falla ni duplica'
);
select is((select count(*)::int from public.llm_usage), 1, 'service_role lee el ledger y hay una sola fila');
select throws_ok($$ update public.llm_usage set max_tokens = 1 $$, '42501', null, 'service_role no edita el ledger');
select throws_ok($$ delete from public.llm_usage $$, '42501', null, 'service_role no borra el ledger');
select throws_ok($$ truncate public.llm_usage $$, '42501', null, 'service_role no vacía el ledger con truncate');
select throws_ok($$ update public.model_prices set output = 0.0001 $$, '42501', null, 'service_role no baja un precio');
select throws_ok(
  $$ insert into public.model_prices (model, valid_from, input, output, cache_read, cache_write_5m, cache_write_1h, source)
     values ('claude-sonnet-5-5', now(), 0.0001, 0.0001, 0.0001, 0.0001, 0.0001, 'x') $$,
  '42501', null, 'service_role no carga un precio nuevo'
);
select throws_ok($$ update public.llm_global_caps set monthly_usd = 1000 $$, '42501', null, 'service_role no sube el tope mensual');
select throws_ok($$ update public.llm_task_config set model = 'claude-opus-5-5' $$, '42501', null, 'service_role no cambia el modelo de la tarea');
select lives_ok(
  $$ select * from public.usage_for_caps(date_trunc('day', now()), date_trunc('month', now())) $$,
  'service_role calcula los totales'
);
select throws_ok(
  $$ select * from public.reserve_usage('00000000-0000-4000-8000-000000000009', null, 'episode-script', null, 'medium', 'episode@1',
       'claude-sonnet-5-5', 8000, 3000, now(), now()) $$,
  '42501', null, 'service_role no usa reserve_usage: el workflow corre de a uno'
);
reset role;

-- anon y authenticated: nada.
set local role anon;
select throws_ok('select * from public.llm_usage', '42501', null, 'anon no lee el ledger');
select throws_ok('select * from public.llm_global_caps', '42501', null, 'anon no lee los topes');
select throws_ok('select * from public.llm_account_caps', '42501', null, 'anon no lee los topes por cuenta');
select throws_ok(
  $$ insert into public.llm_usage (id, task, prompt_version, model_requested, max_tokens) values (gen_random_uuid(), 'x', 'x', 'x', 1) $$,
  '42501', null, 'anon no escribe en el ledger'
);
select throws_ok(
  $$ select * from public.usage_for_caps(now(), now()) $$,
  '42501', null, 'anon no ejecuta usage_for_caps'
);
select throws_ok(
  $$ select * from public.reserve_usage('00000000-0000-4000-8000-000000000007', null, 'episode-script', null, 'medium', 'episode@1',
       'claude-sonnet-5-5', 8000, 3000, now(), now()) $$,
  '42501', null, 'anon no ejecuta reserve_usage'
);
reset role;

set local role authenticated;
select throws_ok('select * from public.model_prices', '42501', null, 'authenticated no lee precios');
select throws_ok('select * from public.llm_task_config', '42501', null, 'authenticated no lee la tarea');
select throws_ok(
  $$ select * from public.reserve_usage('00000000-0000-4000-8000-000000000008', null, 'episode-script', null, 'medium', 'episode@1',
       'claude-sonnet-5-5', 8000, 3000, now(), now()) $$,
  '42501', null, 'authenticated no ejecuta reserve_usage'
);
select throws_ok(
  $$ select * from public.usage_for_caps(now(), now()) $$,
  '42501', null, 'authenticated no ejecuta usage_for_caps'
);
reset role;

-- El tope mensual cuenta los runs que fallaron después de llamar a Claude.
-- Run 1: la llamada cerró con su costo y el pipeline se cayó después (no hay episodio).
-- Run 2: la llamada se cortó y quedó una fila incompleta, sin costo: cuenta a su peor caso.
-- La reserva del principio de este test sigue abierta (run 3, cortado antes de cerrar): también cuenta.
set local role service_role;
insert into public.llm_usage (id, reservation, task, effort, prompt_version, model_requested, max_tokens, incomplete, estimated_input_tokens)
values ('00000000-0000-4000-8000-000000000002', true, 'episode-script', 'medium', 'episode@1', 'claude-sonnet-5-5', 8000, true, 3000);
insert into public.llm_usage (id, reservation, replaces, task, effort, prompt_version, model_requested, model_responded,
  input_tokens, output_tokens, cost_usd, stop_reason, duration_ms, max_tokens)
values ('00000000-0000-4000-8000-000000000003', false, '00000000-0000-4000-8000-000000000002', 'episode-script', 'medium', 'episode@1',
  'claude-sonnet-5-5', 'claude-sonnet-5-5', 3000, 6000, 0.066, 'end_turn', 40000, 8000);
insert into public.llm_usage (id, reservation, task, effort, prompt_version, model_requested, max_tokens, incomplete, estimated_input_tokens)
values ('00000000-0000-4000-8000-000000000004', true, 'episode-script', 'medium', 'episode@1', 'claude-sonnet-5-5', 8000, true, 3000);
insert into public.llm_usage (id, reservation, replaces, task, effort, prompt_version, model_requested, max_tokens, incomplete,
  estimated_input_tokens, error_code)
values ('00000000-0000-4000-8000-000000000005', false, '00000000-0000-4000-8000-000000000004', 'episode-script', 'medium', 'episode@1',
  'claude-sonnet-5-5', 8000, true, 3000, 'timeout');
reset role;

select is(
  (select month_usd from public.usage_for_caps(date_trunc('day', now()), date_trunc('month', now()))),
  0.066::numeric,
  'el run que llamó y se cayó después cuenta con su costo'
);
select is(
  (select month_unpriced from public.usage_for_caps(date_trunc('day', now()), date_trunc('month', now()))),
  1,
  'el run cortado cuenta como una llamada sin precio'
);
-- Peor caso de cada fila sin costo, al precio más caro de los cuatro modelos (fable-5-1):
-- 3000 x 20 (la escritura de caché de 1 h) + 8000 x 50, por millón = 0.46. Son dos: la cortada y la reserva abierta.
select is(
  (select month_bound_usd from public.usage_for_caps(date_trunc('day', now()), date_trunc('month', now()))),
  0.92::numeric,
  'la fila cortada y la reserva abierta cuentan a su peor caso'
);
select ok(
  (select month_usd + month_bound_usd from public.usage_for_caps(date_trunc('day', now()), date_trunc('month', now()))) > 0.9,
  'el total que ve el tope mensual suma los tres runs fallidos'
);

select * from finish();
rollback;
