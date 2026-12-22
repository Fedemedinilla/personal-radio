import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import type { SupabaseClient } from '@supabase/supabase-js';

// Un Postgres en proceso (PGlite) con todas las migraciones reales, y un cliente que imita la
// parte de supabase-js que usan src/lib/ledger.ts y el pipeline del episodio. Traduce cada llamada
// al SQL que PostgREST arma para ella y la corre como service_role, con sus permisos reales. Así
// lo que se prueba es el SQL de las migraciones (checks, RLS, grants) y no un doble.
//
// Como PostgREST, devuelve numeric como número y timestamptz como texto ISO.
//
// Cubre: select con eq, neq, in, is, lte, order, limit, maybeSingle y single; insert, update y
// upsert (con ignoreDuplicates o con merge), con select y single; delete con filtros; rpc; abortSignal.

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url);

export async function openSupabaseDb(): Promise<PGlite> {
  const db = await PGlite.create({
    extensions: { pgcrypto },
    parsers: { 1700: (v: string) => Number(v), 1184: (v: string) => v, 1082: (v: string) => v },
  });
  // Los roles de Supabase y sus permisos por defecto en public, como en scripts/test-db.sh:
  // así un revoke que falte en una migración también se nota acá.
  await db.exec(`
    create role anon nologin noinherit;
    create role authenticated nologin noinherit;
    create role service_role nologin noinherit bypassrls;
    create schema extensions;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  `);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
  }
  return db;
}

/** El nombre de antes: el ledger vive en la misma base. */
export const openLedgerDb = openSupabaseDb;

type PgError = { message: string; code?: string };
type Result = { data: unknown; error: PgError | null };

const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`identificador raro: ${name}`);
  return `"${name}"`;
};
const colList = (cols: string) =>
  cols
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean)
    .map((c) => (c === '*' ? '*' : ident(c)))
    .join(', ');
/** PostgREST manda los objetos y arrays como JSON: llegan a jsonb. */
const param = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v);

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

type Kind =
  | { op: 'select'; columns: string }
  | { op: 'insert'; rows: Record<string, unknown>[] }
  | { op: 'update'; values: Record<string, unknown> }
  | { op: 'upsert'; rows: Record<string, unknown>[]; onConflict: string; ignore: boolean }
  | { op: 'delete' }
  | { op: 'rpc'; fn: string; args: Record<string, unknown> };

class Query implements PromiseLike<Result> {
  private readonly where: string[] = [];
  private readonly params: unknown[] = [];
  private orderBy: string[] = [];
  private limitN: number | null = null;
  private returning: string | null = null;
  private one: 'maybe' | 'single' | null = null;
  private signal: AbortSignal | undefined;

  constructor(
    private readonly db: PGlite,
    private readonly table: string,
    private readonly kind: Kind,
    private readonly calls: string[],
  ) {}

  private p(v: unknown) {
    this.params.push(v);
    return `$${this.params.length}`;
  }
  eq(col: string, v: unknown) {
    this.where.push(`${ident(col)} = ${this.p(v)}`);
    return this;
  }
  neq(col: string, v: unknown) {
    this.where.push(`${ident(col)} <> ${this.p(v)}`);
    return this;
  }
  lte(col: string, v: unknown) {
    this.where.push(`${ident(col)} <= ${this.p(v)}`);
    return this;
  }
  in(col: string, vs: unknown[]) {
    this.where.push(`${ident(col)} = any(${this.p(vs)})`);
    return this;
  }
  is(col: string, v: null | boolean) {
    this.where.push(`${ident(col)} is ${v === null ? 'null' : v ? 'true' : 'false'}`);
    return this;
  }
  order(col: string, opts: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    const dir = opts.ascending === false ? 'desc' : 'asc';
    const nulls = opts.nullsFirst === undefined ? '' : opts.nullsFirst ? ' nulls first' : ' nulls last';
    this.orderBy.push(`${ident(col)} ${dir}${nulls}`);
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  select(columns = '*') {
    this.returning = columns;
    return this;
  }
  maybeSingle() {
    this.one = 'maybe';
    return this;
  }
  single() {
    this.one = 'single';
    return this;
  }
  abortSignal(signal: AbortSignal) {
    this.signal = signal;
    return this;
  }

  private sql(): string {
    const t = this.kind.op === 'rpc' ? '' : `public.${ident(this.table)}`;
    const where = this.where.length ? ` where ${this.where.join(' and ')}` : '';
    const ret = this.returning ? ` returning ${colList(this.returning)}` : '';
    const k = this.kind;
    switch (k.op) {
      case 'select': {
        const order = this.orderBy.length ? ` order by ${this.orderBy.join(', ')}` : '';
        const limit = this.limitN === null ? '' : ` limit ${Number(this.limitN)}`;
        return `select ${colList(k.columns)} from ${t}${where}${order}${limit}`;
      }
      case 'insert':
      case 'upsert': {
        const cols = Object.keys(k.rows[0] ?? {});
        const values = k.rows.map((r) => `(${cols.map((c) => this.p(param(r[c]))).join(', ')})`).join(', ');
        let conflict = '';
        if (k.op === 'upsert') {
          const target = k.onConflict.split(',').map((c) => ident(c.trim()));
          conflict = k.ignore
            ? ` on conflict (${target.join(', ')}) do nothing`
            : ` on conflict (${target.join(', ')}) do update set ${cols.map((c) => `${ident(c)} = excluded.${ident(c)}`).join(', ')}`;
        }
        return `insert into ${t} (${cols.map(ident).join(', ')}) values ${values}${conflict}${ret}`;
      }
      case 'update': {
        const sets = Object.entries(k.values).map(([c, v]) => `${ident(c)} = ${this.p(param(v))}`);
        // Las condiciones ya se numeraron antes: se arman de nuevo con los sets primero.
        return `update ${t} set ${sets.join(', ')}${where}${ret}`;
      }
      case 'delete':
        return `delete from ${t}${where}${ret}`;
      case 'rpc': {
        const names = Object.keys(k.args);
        return `select * from public.${ident(k.fn)}(${names.map((n) => `${ident(n)} => ${this.p(param(k.args[n]))}`).join(', ')})`;
      }
    }
  }

  private async exec(): Promise<Result> {
    if (this.signal?.aborted) return { data: null, error: { message: 'AbortError: aborted', code: '' } };
    if ((this.kind.op === 'update' || this.kind.op === 'delete') && this.where.length === 0) {
      return { data: null, error: { message: 'UPDATE requires a WHERE clause', code: '21000' } };
    }
    let sql: string;
    if (this.kind.op === 'update') {
      // Los parámetros de los filtros se cargaron antes que los del set: se renumeran.
      const filters = [...this.params];
      this.params.length = 0;
      const sets = Object.entries(this.kind.values).map(([c, v]) => `${ident(c)} = ${this.p(param(v))}`);
      const offset = this.params.length;
      const where = this.where.map((w) => w.replace(/\$(\d+)/g, (_, n: string) => `$${Number(n) + offset}`));
      this.params.push(...filters);
      const ret = this.returning ? ` returning ${colList(this.returning)}` : '';
      sql = `update public.${ident(this.table)} set ${sets.join(', ')} where ${where.join(' and ')}${ret}`;
    } else {
      sql = this.sql();
    }
    this.calls.push(`${this.kind.op} ${this.table}`);
    const res = await run(this.db, sql, this.params);
    if (res.error) return res;
    const rows = (res.data as unknown[]) ?? [];
    const wantsRows = this.kind.op === 'select' || this.kind.op === 'rpc' || this.returning !== null;
    if (!wantsRows) return { data: null, error: null };
    if (this.one === null) return { data: rows, error: null };
    if (rows.length > 1) return { data: null, error: { message: 'más de una fila', code: 'PGRST116' } };
    if (rows.length === 0 && this.one === 'single') return { data: null, error: { message: 'ninguna fila', code: 'PGRST116' } };
    return { data: rows[0] ?? null, error: null };
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.exec().then(ok, ko);
  }
}

export interface FakeSupabase {
  readonly client: SupabaseClient;
  /** Cada operación que llegó a la base, como «select notes» o «update topics». */
  readonly calls: string[];
}

export function supabaseOverPglite(db: PGlite): FakeSupabase {
  const calls: string[] = [];
  const rows = (r: Record<string, unknown> | Record<string, unknown>[]) => (Array.isArray(r) ? r : [r]);
  const client = {
    from(table: string) {
      return {
        select: (columns = '*') => new Query(db, table, { op: 'select', columns }, calls),
        insert: (r: Record<string, unknown> | Record<string, unknown>[]) => new Query(db, table, { op: 'insert', rows: rows(r) }, calls),
        update: (values: Record<string, unknown>) => new Query(db, table, { op: 'update', values }, calls),
        delete: () => new Query(db, table, { op: 'delete' }, calls),
        upsert: (r: Record<string, unknown> | Record<string, unknown>[], opts: { onConflict: string; ignoreDuplicates?: boolean }) =>
          new Query(db, table, { op: 'upsert', rows: rows(r), onConflict: opts.onConflict, ignore: opts.ignoreDuplicates ?? false }, calls),
      };
    },
    rpc: (fn: string, args: Record<string, unknown>) => new Query(db, '', { op: 'rpc', fn, args }, calls),
  };
  return { client: client as unknown as SupabaseClient, calls };
}
