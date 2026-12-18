import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';

// Un Postgres en proceso (PGlite) con las migraciones reales, y un cliente que imita la parte de
// supabase-js que usa src/lib/ledger.ts: from().select().eq().in().lte().maybeSingle(),
// from().upsert(fila, { onConflict, ignoreDuplicates }) y rpc(). Traduce cada llamada al SQL que
// PostgREST arma para ella, así lo que se prueba es el SQL de la migración y no un doble.
//
// Como PostgREST, devuelve numeric como número y timestamptz como texto ISO.

const MIGRATION = new URL('../../supabase/migrations/20261218000000_llm_ledger.sql', import.meta.url);

export async function openLedgerDb(): Promise<PGlite> {
  const db = await PGlite.create({
    parsers: { 1700: (v: string) => Number(v), 1184: (v: string) => v },
  });
  // Los roles de Supabase y sus permisos por defecto en public, como en scripts/test-db.sh:
  // así un revoke que falte en la migración también se nota acá.
  await db.exec(`
    create role anon nologin noinherit;
    create role authenticated nologin noinherit;
    create role service_role nologin noinherit bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  await db.exec(readFileSync(MIGRATION, 'utf8'));
  return db;
}

type Result = { data: unknown; error: { message: string; code?: string } | null };
const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`identificador raro: ${name}`);
  return `"${name}"`;
};

/** Corre como service_role, con sus permisos reales: un update o un delete fallarían igual que en Supabase. */
async function run(db: PGlite, sql: string, params: unknown[]): Promise<Result> {
  try {
    const out = await db.transaction(async (tx) => {
      await tx.exec('set local role service_role');
      return tx.query(sql, params);
    });
    return { data: out.rows, error: null };
  } catch (e) {
    const err = e as { message?: string; code?: string };
    return { data: null, error: { message: err.message ?? 'error', code: err.code } };
  }
}

function aborted(signal: AbortSignal | undefined): Result | null {
  return signal?.aborted ? { data: null, error: { message: 'AbortError: aborted', code: '' } } : null;
}

class Select implements PromiseLike<Result> {
  private readonly where: string[] = [];
  private readonly params: unknown[] = [];
  private single = false;
  private signal: AbortSignal | undefined;
  constructor(
    private readonly db: PGlite,
    private readonly table: string,
    private readonly columns: string,
  ) {}
  private add(col: string, op: string, value: unknown) {
    this.params.push(value);
    this.where.push(`${ident(col)} ${op} $${this.params.length}`);
    return this;
  }
  eq(col: string, value: unknown) {
    return this.add(col, '=', value);
  }
  lte(col: string, value: unknown) {
    return this.add(col, '<=', value);
  }
  in(col: string, values: unknown[]) {
    this.params.push(values);
    this.where.push(`${ident(col)} = any($${this.params.length})`);
    return this;
  }
  abortSignal(signal: AbortSignal) {
    this.signal = signal;
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }
  private async exec(): Promise<Result> {
    const cut = aborted(this.signal);
    if (cut) return cut;
    const cols = this.columns.split(',').map((c) => ident(c.trim())).join(', ');
    const where = this.where.length ? ` where ${this.where.join(' and ')}` : '';
    const res = await run(this.db, `select ${cols} from public.${ident(this.table)}${where}`, this.params);
    if (res.error || !this.single) return res;
    const rows = res.data as unknown[];
    if (rows.length > 1) return { data: null, error: { message: 'más de una fila', code: 'PGRST116' } };
    return { data: rows[0] ?? null, error: null };
  }
  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.exec().then(ok, ko);
  }
}

class Rpc implements PromiseLike<Result> {
  private signal: AbortSignal | undefined;
  constructor(
    private readonly db: PGlite,
    private readonly fn: string,
    private readonly args: Record<string, unknown>,
  ) {}
  abortSignal(signal: AbortSignal) {
    this.signal = signal;
    return this;
  }
  private async exec(): Promise<Result> {
    const cut = aborted(this.signal);
    if (cut) return cut;
    const names = Object.keys(this.args);
    const call = names.map((n, i) => `${ident(n)} => $${i + 1}`).join(', ');
    // PostgREST manda cada argumento como JSON; un objeto o un array llega como jsonb.
    const params = names.map((n) => {
      const v = this.args[n];
      return v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
    });
    return run(this.db, `select * from public.${ident(this.fn)}(${call})`, params);
  }
  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.exec().then(ok, ko);
  }
}

export interface FakeSupabase {
  readonly client: SupabaseClient;
  /** Cuántas llamadas recibió, por tipo: para saber que algo no llegó a la base. */
  readonly calls: string[];
}

export function supabaseOverPglite(db: PGlite): FakeSupabase {
  const calls: string[] = [];
  const client = {
    from(table: string) {
      return {
        select(columns: string) {
          calls.push(`select ${table}`);
          return new Select(db, table, columns);
        },
        upsert(row: Record<string, unknown>, opts: { onConflict: string; ignoreDuplicates: boolean }) {
          calls.push(`upsert ${table}`);
          if (!opts.ignoreDuplicates) throw new Error('este doble solo arma on conflict do nothing');
          const cols = Object.keys(row);
          const values = cols.map((c) => {
            const v = row[c];
            return v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
          });
          const sql =
            `insert into public.${ident(table)} (${cols.map(ident).join(', ')}) ` +
            `values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) ` +
            `on conflict (${opts.onConflict.split(',').map((c) => ident(c.trim())).join(', ')}) do nothing`;
          return run(db, sql, values).then((r) => ({ data: null, error: r.error }));
        },
      };
    },
    rpc(fn: string, args: Record<string, unknown>) {
      calls.push(`rpc ${fn}`);
      return new Rpc(db, fn, args);
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}
