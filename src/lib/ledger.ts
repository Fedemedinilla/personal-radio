import {
  createModelRegistry,
  type ConfigStore,
  type PriceStore,
  type RegistryPriceRow,
  type UsageRow,
  type UsageStore,
  type UsageWindows,
} from '@fedemedinilla/claude-gateway';
import type { SupabaseClient } from '@supabase/supabase-js';

// Los stores del gateway sobre supabase-js, con la service role (opción C). Las tablas y
// usage_for_caps vienen de supabase/migrations/20261218000000_llm_ledger.sql, una copia del
// sql/schema.sql del gateway, así que las reglas del ledger y la suma de los topes viven en la base.
//
// No hay reserve(): la service role no puede ejecutar reserve_usage. El workflow del episodio
// corre de a uno (concurrency), así que nunca hay dos reservas compitiendo. El gateway hace
// record y después totalsForCaps con excludeId, que es su segundo chequeo de topes.
//
// Las lecturas devuelven unknown porque el gateway valida cada fila con zod.

export interface LedgerStores {
  readonly config: ConfigStore;
  readonly usage: UsageStore;
  readonly prices: PriceStore;
}

type PgError = { message: string; code?: string } | null;

function check<T>({ data, error }: { data: T; error: PgError }, what: string): T {
  if (error) throw new Error(`[ledger] ${what}: ${error.code ? `${error.code} ` : ''}${error.message}`);
  return data;
}

/** Los precios de lista del registro, como los lee usage_for_caps (p_list_prices). */
function listPricesParam(rows: readonly RegistryPriceRow[]) {
  return rows.map((r) => ({
    model: r.model,
    input: r.input,
    output: r.output,
    cache_read: r.cacheRead,
    cache_write_5m: r.cacheWrite5m,
    cache_write_1h: r.cacheWrite1h,
  }));
}

const BUILT_IN_LIST_PRICES = listPricesParam(createModelRegistry().priceRows());

type TotalsRow = Record<
  | 'user_day_usd'
  | 'user_day_unpriced'
  | 'user_day_bound_usd'
  | 'month_usd'
  | 'month_unpriced'
  | 'month_bound_usd'
  | 'job_usd'
  | 'job_unpriced'
  | 'job_bound_usd',
  unknown
>;

function usageRowToDb(row: UsageRow) {
  return {
    id: row.id,
    reservation: row.reservation,
    replaces: row.replaces,
    user_id: row.userId,
    task: row.task,
    job_id: row.jobId,
    effort: row.effort,
    prompt_version: row.promptVersion,
    model_requested: row.modelRequested,
    model_responded: row.modelResponded,
    input_tokens: row.inputTokens,
    output_tokens: row.outputTokens,
    cache_read_tokens: row.cacheReadTokens,
    cache_write_5m_tokens: row.cacheWrite5mTokens,
    cache_write_1h_tokens: row.cacheWrite1hTokens,
    thinking_tokens: row.thinkingTokens,
    cost_usd: row.costUsd,
    stop_reason: row.stopReason,
    refusal_category: row.refusalCategory,
    attempts: row.attempts,
    request_id: row.requestId,
    duration_ms: row.durationMs,
    max_tokens: row.maxTokens,
    incomplete: row.incomplete,
    estimated_input_tokens: row.estimatedInputTokens,
    error_code: row.errorCode,
  };
}

/** Con la señal, la lectura se corta; sin ella, corre igual. */
function withSignal<B extends { abortSignal(s: AbortSignal): B }>(builder: B, signal: AbortSignal | undefined): B {
  if (signal?.aborted) throw signal.reason ?? new Error('aborted');
  return signal ? builder.abortSignal(signal) : builder;
}

export function createLedgerStores(db: SupabaseClient): LedgerStores {
  const config: ConfigStore = {
    async taskConfig(task, signal) {
      const row = check(
        await withSignal(db.from('llm_task_config').select('task, model, effort, hard_case_effort').eq('task', task), signal).maybeSingle<{
          task: string;
          model: string;
          effort: string;
          hard_case_effort: string | null;
        }>(),
        'llm_task_config',
      );
      return row && { task: row.task, model: row.model, effort: row.effort, hardCaseEffort: row.hard_case_effort };
    },
    async globalCaps(signal) {
      const row = check(
        await withSignal(db.from('llm_global_caps').select('per_job_usd, daily_per_user_usd, monthly_usd'), signal).maybeSingle<{
          per_job_usd: unknown;
          daily_per_user_usd: unknown;
          monthly_usd: unknown;
        }>(),
        'llm_global_caps',
      );
      return row && { perJobUsd: row.per_job_usd, dailyPerUserUsd: row.daily_per_user_usd, monthlyUsd: row.monthly_usd };
    },
    async accountCaps(userId, signal) {
      const row = check(
        await withSignal(db.from('llm_account_caps').select('per_job_usd, daily_per_user_usd').eq('user_id', userId), signal).maybeSingle<{
          per_job_usd: unknown;
          daily_per_user_usd: unknown;
        }>(),
        'llm_account_caps',
      );
      return row && { perJobUsd: row.per_job_usd, dailyPerUserUsd: row.daily_per_user_usd };
    },
  };

  const usage: UsageStore = {
    async totalsForCaps(windows: UsageWindows, signal) {
      const rows = check(
        await withSignal(
          db.rpc('usage_for_caps', {
            p_day_start: windows.dayStart.toISOString(),
            p_month_start: windows.monthStart.toISOString(),
            p_user_id: windows.userId,
            p_job_id: windows.jobId,
            p_exclude_id: windows.excludeId ?? null,
            p_list_prices: windows.listPrices ? listPricesParam(windows.listPrices) : BUILT_IN_LIST_PRICES,
          }),
          signal,
        ),
        'usage_for_caps',
      ) as TotalsRow[] | null;
      const t = rows?.[0];
      if (!t) return null;
      return {
        userDayUsd: t.user_day_usd,
        userDayUnpriced: t.user_day_unpriced,
        userDayBoundUsd: t.user_day_bound_usd,
        monthUsd: t.month_usd,
        monthUnpriced: t.month_unpriced,
        monthBoundUsd: t.month_bound_usd,
        jobUsd: t.job_usd,
        jobUnpriced: t.job_unpriced,
        jobBoundUsd: t.job_bound_usd,
      };
    },
    // on conflict (id) do nothing, como pide schema.sql: el gateway reintenta con el mismo id.
    async record(row) {
      check(await db.from('llm_usage').upsert(usageRowToDb(row), { onConflict: 'id', ignoreDuplicates: true }), 'llm_usage');
    },
  };

  const prices: PriceStore = {
    async pricesFor(models, at) {
      const rows = check(
        await db
          .from('model_prices')
          .select('model, valid_from, input, output, cache_read, cache_write_5m, cache_write_1h')
          .in('model', [...models])
          .lte('valid_from', at.toISOString()),
        'model_prices',
      ) as Array<Record<string, unknown>> | null;
      return (rows ?? []).map((r) => ({
        model: r.model,
        validFrom: r.valid_from,
        input: r.input,
        output: r.output,
        cacheRead: r.cache_read,
        cacheWrite5m: r.cache_write_5m,
        cacheWrite1h: r.cache_write_1h,
      }));
    },
  };

  return { config, usage, prices };
}
