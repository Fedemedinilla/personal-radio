import type { PGlite } from '@electric-sql/pglite';
import {
  CapError,
  GlobalCaps,
  PriceRow,
  TaskConfig,
  UsageTotals,
  createClaudeClient,
  createGateway,
  systemClock,
  type UsageRow,
} from '@fedemedinilla/claude-gateway';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createLedgerStores } from '@/lib/ledger';
import { openLedgerDb, supabaseOverPglite } from './support/pglite-supabase';

let db: PGlite;
beforeAll(async () => {
  db = await openLedgerDb();
});
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.exec('truncate public.llm_usage');
  await db.exec('update public.llm_global_caps set per_job_usd = 1.00, monthly_usd = 10.00');
});

const hourAgo = () => new Date(Date.now() - 3_600_000);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function reservation(n: number, partial: Partial<UsageRow> = {}): UsageRow {
  return {
    id: id(n),
    reservation: true,
    replaces: null,
    userId: null,
    task: 'episode-script',
    jobId: null,
    effort: 'medium',
    promptVersion: 'episode@1',
    modelRequested: 'claude-sonnet-5-5',
    modelResponded: null,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 0,
    thinkingTokens: null,
    costUsd: null,
    stopReason: null,
    refusalCategory: null,
    attempts: null,
    requestId: null,
    durationMs: null,
    maxTokens: 8000,
    incomplete: true,
    estimatedInputTokens: 3000,
    errorCode: null,
    ...partial,
  };
}

describe('stores del ledger sobre supabase-js', () => {
  it('lee la tarea, los topes y los precios de la migración con la forma que valida el gateway', async () => {
    const { config, prices } = createLedgerStores(supabaseOverPglite(db).client);
    expect(TaskConfig.parse(await config.taskConfig('episode-script'))).toEqual({
      task: 'episode-script',
      model: 'claude-sonnet-5-5',
      effort: 'medium',
      hardCaseEffort: null,
    });
    expect(await config.taskConfig('otra')).toBeNull();
    expect(GlobalCaps.parse(await config.globalCaps())).toEqual({ perJobUsd: 1, dailyPerUserUsd: 1, monthlyUsd: 10 });
    expect(await config.accountCaps(id(99))).toBeNull();
    const rows = z.array(PriceRow).parse(await prices.pricesFor(['claude-sonnet-5-5'], new Date()));
    expect(rows).toMatchObject([{ model: 'claude-sonnet-5-5', input: 2, output: 10, cacheRead: 0.1, cacheWrite5m: 2.5, cacheWrite1h: 4 }]);
    expect(await prices.pricesFor(['claude-sonnet-5-5'], new Date('2026-01-01T00:00:00Z'))).toEqual([]);
  });

  it('record agrega una fila y repetir el mismo id no duplica ni falla', async () => {
    const { usage } = createLedgerStores(supabaseOverPglite(db).client);
    await usage.record(reservation(1));
    await usage.record(reservation(1));
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.llm_usage');
    expect(rows[0]?.n).toBe(1);
  });

  it('una segunda fila que cierra la misma reserva falla: el ledger no se reescribe', async () => {
    const { usage } = createLedgerStores(supabaseOverPglite(db).client);
    await usage.record(reservation(1));
    const close = (n: number) =>
      reservation(n, { reservation: false, replaces: id(1), incomplete: true, errorCode: 'timeout', estimatedInputTokens: 3000 });
    await usage.record(close(2));
    await expect(usage.record(close(3))).rejects.toThrow();
  });

  it('los totales salen de usage_for_caps, con excludeId y job', async () => {
    const { usage } = createLedgerStores(supabaseOverPglite(db).client);
    const job = id(50);
    await usage.record(reservation(1, { jobId: job }));
    const all = UsageTotals.parse(await usage.totalsForCaps({ dayStart: hourAgo(), monthStart: hourAgo(), userId: null, jobId: job }));
    // 3000 x 20 + 8000 x 50 por millón, al precio más caro de los cuatro modelos (fable-5-1).
    expect(all).toMatchObject({ monthUsd: 0, monthBoundUsd: 0.46, jobUsd: 0, jobBoundUsd: 0.46, userDayUsd: null });
    const without = UsageTotals.parse(
      await usage.totalsForCaps({ dayStart: hourAgo(), monthStart: hourAgo(), userId: null, jobId: job, excludeId: id(1) }),
    );
    expect(without.monthBoundUsd).toBe(0);
  });

  it('una lectura con la señal ya cortada falla', async () => {
    const { config, usage } = createLedgerStores(supabaseOverPglite(db).client);
    const signal = AbortSignal.abort();
    await expect(config.globalCaps(signal)).rejects.toThrow();
    await expect(usage.totalsForCaps({ dayStart: hourAgo(), monthStart: hourAgo(), userId: null, jobId: null }, signal)).rejects.toThrow();
  });
});

// --- Gateway real sobre el ledger, con un Claude falso -------------------------------------------

const Payload = z.object({ ok: z.boolean() });

function message(outputTokens: number) {
  return {
    id: 'msg_fake',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [{ type: 'text', text: '{"ok":true}', citations: null }],
    stop_reason: 'end_turn',
    stop_details: null,
    stop_sequence: null,
    container: null,
    context_management: null,
    diagnostics: null,
    usage: {
      input_tokens: 10_000,
      output_tokens: outputTokens,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      cache_creation: null,
      server_tool_use: null,
      service_tier: 'standard',
      inference_geo: null,
      iterations: null,
      output_tokens_details: null,
      fallback_credit: null,
      speed: null,
    },
  };
}

type Responder = () => Response;
const ok = (outputTokens: number): Responder => () =>
  new Response(JSON.stringify(message(outputTokens)), { status: 200, headers: { 'content-type': 'application/json', 'request-id': 'req_1' } });
/** La respuesta empieza y el cuerpo se corta: la llamada se cobró, pero no se sabe cuánto. */
const cut: Responder = () =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"id":"msg_fake",'));
        controller.error(new Error('socket hang up'));
      },
    }),
    { status: 200, headers: { 'content-type': 'application/json', 'request-id': 'req_2' } },
  );

function gatewayWith(responders: Responder[]) {
  const sent: string[] = [];
  const fetchFake = async (url: string | URL | Request) => {
    sent.push(String(url));
    const next = responders.shift();
    if (!next) throw new Error('Claude falso: no esperaba otra llamada');
    return next();
  };
  const stores = createLedgerStores(supabaseOverPglite(db).client);
  const quiet = { log: () => {} };
  const gateway = createGateway({
    client: createClaudeClient({ apiKey: 'test-key', timeoutMs: 5_000, baseURL: 'http://claude.invalid', fetch: fetchFake as typeof fetch }),
    clock: systemClock,
    ...stores,
    notices: quiet,
    failures: quiet,
    timeZone: 'America/Argentina/Buenos_Aires',
    timeoutMs: 10_000,
  });
  return { gateway, sent };
}

const call = (jobId: string) => ({
  task: 'episode-script',
  userId: null,
  jobId,
  promptVersion: 'episode@1',
  maxTokens: 8000,
  system: ['Sos el guionista de una radio.'],
  messages: [{ role: 'user' as const, content: 'Armá el guion.' }] as const,
});

describe('tope mensual con el gateway real', () => {
  it('corta aunque los runs anteriores hayan fallado después de llamar a Claude', async () => {
    await db.exec('update public.llm_global_caps set monthly_usd = 0.50');
    // Run 1: Claude responde (10 000 de entrada y 30 000 de salida a precio de sonnet: US$0,32)
    // y después el pipeline se cae, sin guardar episodio. El gasto quedó en el ledger igual.
    // Run 2: la respuesta se corta a mitad del cuerpo. El gateway no sabe cuánto se cobró y deja la
    // reserva abierta, que cuenta a su peor caso: la entrada estimada y 8 000 de salida al precio más caro.
    const { gateway, sent } = gatewayWith([ok(30_000), cut]);
    const first = await gateway.structured(Payload, call(id(101)));
    expect(first.meta.costUsd).toBeCloseTo(0.32, 6);
    await expect(gateway.structured(Payload, call(id(102)))).rejects.toThrow('socket hang up');
    expect(sent).toHaveLength(2);

    // Run 3: el gasto del mes ya pasa los US$0,50 y la llamada no sale.
    const third = gateway.structured(Payload, call(id(103)));
    await expect(third).rejects.toBeInstanceOf(CapError);
    await expect(third).rejects.toMatchObject({ code: 'cap_monthly_global' });
    expect(sent).toHaveLength(2);

    const { rows } = await db.query<{ open: number }>(
      'select count(*)::int as open from public.llm_usage u where u.reservation and not exists (select 1 from public.llm_usage r where r.replaces = u.id)',
    );
    // La única reserva abierta es la del run cortado: el run 3 no llegó a reservar.
    expect(rows[0]?.open).toBe(1);
  });

  it('el tope por episodio corta dentro del mismo run', async () => {
    await db.exec('update public.llm_global_caps set per_job_usd = 0.30');
    const { gateway, sent } = gatewayWith([ok(30_000)]);
    await gateway.structured(Payload, call(id(201)));
    await expect(gateway.structured(Payload, call(id(201)))).rejects.toMatchObject({ code: 'cap_per_job' });
    expect(sent).toHaveLength(1);
  });
});
