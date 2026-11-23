import type { SupabaseClient } from '@supabase/supabase-js';
import { vi } from 'vitest';

/**
 * A fake Supabase client for unit tests (step 23): no network, ever. It implements the few calls the
 * app makes (`auth.getSession`, `auth.signInAnonymously`, `auth.signOut`, and `from(table)` with
 * `insert`, `upsert`, `select`, `delete`, `eq`, `in`, `limit`, `maybeSingle`; step 25: `rpc(fn, args)`,
 * answered by the `rpc` option, refused without a session like the real grant) over an in-memory
 * "server": rows per table, owned by the session's user like the real tables' `user_id` default and
 * row level security. `respond(call)` can answer a call instead (an error, a status) to script
 * failures. Every call is recorded in `calls`. Step 24: `from(table).update`, `auth.linkIdentity`,
 * `signInWithOAuth`, `exchangeCodeForSession` and `setSession` (the `exchange` option decides the user a
 * sign-in return becomes; by default the session's, no longer anonymous), `setSession(user)`.
 */
export interface FakeCall {
  table: string;
  op: 'insert' | 'upsert' | 'select' | 'delete' | 'update' | 'rpc';
  /** An rpc's named arguments (`table` is the function's name). */
  args?: Record<string, unknown>;
  rows?: Record<string, unknown>[];
  options?: { onConflict?: string; ignoreDuplicates?: boolean };
  columns?: string;
  filters: { kind: 'eq' | 'in'; column: string; value: unknown }[];
  single?: boolean;
  /** The session user when the call was made. */
  user: string | null;
}

export interface FakeResponse {
  data?: unknown;
  error?: { message: string; code?: string } | null;
  status?: number;
}

export interface FakeUser {
  id: string;
  anonymous: boolean;
  /** Step 24: the full name Google gave (the user's metadata). */
  name?: string;
}

export interface FakeSupabaseOptions {
  /** A session already stored on the device. */
  session?: FakeUser | null;
  /** Answers a call instead of the in-memory server; return undefined to let the server answer. */
  respond?: (call: FakeCall) => FakeResponse | undefined;
  /** Rows already on the server, per table. */
  tables?: Record<string, Record<string, unknown>[]>;
  /** Step 25: answers `rpc(fn, args)` for a signed-in user (undefined: the function does not exist). */
  rpc?: (fn: string, args: Record<string, unknown>, user: string) => FakeResponse | undefined;
  /**
   * Step 24: the user a sign-in return becomes (`exchangeCodeForSession`, `setSession`), or an error.
   * By default the session's user, no longer anonymous (Google linked to it).
   */
  exchange?: (code: string, current: FakeUser | null) => FakeUser | { error: { message: string; code?: string } };
}

export interface FakeSupabase {
  client: SupabaseClient;
  calls: FakeCall[];
  tables: Map<string, Record<string, unknown>[]>;
  auth: {
    getSession: ReturnType<typeof vi.fn>;
    signInAnonymously: ReturnType<typeof vi.fn>;
    signOut: ReturnType<typeof vi.fn>;
    /** Step 24. */
    linkIdentity: ReturnType<typeof vi.fn>;
    signInWithOAuth: ReturnType<typeof vi.fn>;
    exchangeCodeForSession: ReturnType<typeof vi.fn>;
    setSession: ReturnType<typeof vi.fn>;
  };
  /** Step 24: makes `user` the session (another device's sign-in, a test's setup). */
  setSession(user: FakeUser | null): void;
  /** The session user now. */
  session(): FakeUser | null;
  setRespond(respond: FakeSupabaseOptions['respond']): void;
  /** The calls to one table (and op). */
  callsTo(table: string, op?: FakeCall['op']): FakeCall[];
}

/** The key column(s) a table conflicts on. */
const KEYS: Record<string, string[]> = { events: ['id'], reports: ['id'], profiles: ['id'], likes: ['user_id', 'game'], saves: ['user_id', 'game'], follows: ['user_id', 'creator'], play_history: ['user_id', 'game'], challenges: ['user_id', 'kind', 'id'] };
/** The column a table fills with the session user. */
const OWNER: Record<string, string> = { events: 'user_id', likes: 'user_id', saves: 'user_id', follows: 'user_id', reports: 'reporter', play_history: 'user_id', challenges: 'user_id' };
const OWNED_READ: Record<string, string> = { ...OWNER, profiles: 'id' };

export function fakeSupabase(options: FakeSupabaseOptions = {}): FakeSupabase {
  let current: FakeUser | null = options.session ?? null;
  let respond = options.respond;
  let made = 0;
  const calls: FakeCall[] = [];
  const tables = new Map<string, Record<string, unknown>[]>(Object.entries(options.tables ?? {}).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]));
  const rowsOf = (table: string) => {
    let rows = tables.get(table);
    if (!rows) tables.set(table, (rows = []));
    return rows;
  };
  const matches = (row: Record<string, unknown>, call: FakeCall) =>
    call.filters.every((f) => (f.kind === 'eq' ? row[f.column] === f.value : Array.isArray(f.value) && f.value.includes(row[f.column])));
  const sameKey = (table: string, a: Record<string, unknown>, b: Record<string, unknown>) => (KEYS[table] ?? ['id']).every((k) => a[k] === b[k]);

  const serve = (call: FakeCall): FakeResponse => {
    const scripted = respond?.(call);
    if (scripted) return scripted;
    if (call.op === 'rpc') {
      if (!call.user) return { error: { message: 'permission denied for function', code: '42501' }, status: 401 };
      return options.rpc?.(call.table, call.args ?? {}, call.user) ?? { error: { message: `function ${call.table} not found`, code: 'PGRST202' }, status: 404 };
    }
    const rows = rowsOf(call.table);
    const owner = OWNER[call.table];
    const readOwner = OWNED_READ[call.table];
    if (call.op === 'insert' || call.op === 'upsert') {
      if (!call.user) return { error: { message: 'permission denied', code: '42501' }, status: 401 };
      for (const input of call.rows ?? []) {
        const row = { ...input, ...(owner ? { [owner]: call.user } : {}) };
        const existing = rows.find((r) => sameKey(call.table, r, row));
        if (existing) {
          if (call.op === 'upsert' && call.options?.ignoreDuplicates) continue;
          return { error: { message: 'duplicate key value violates unique constraint', code: '23505' }, status: 409 };
        }
        rows.push(row);
      }
      return { status: 201 };
    }
    const visible = rows.filter((r) => !readOwner || r[readOwner] === call.user);
    if (call.op === 'select') {
      const found = visible.filter((r) => matches(r, call));
      return { data: call.single ? (found[0] ?? null) : found, status: 200 };
    }
    if (call.op === 'update') {
      if (!call.user) return { error: { message: 'permission denied', code: '42501' }, status: 401 };
      for (const row of visible.filter((r) => matches(r, call))) Object.assign(row, call.rows?.[0] ?? {});
      return { status: 204 };
    }
    // delete
    for (const row of visible.filter((r) => matches(r, call))) rows.splice(rows.indexOf(row), 1);
    return { status: 204 };
  };

  const builder = (call: FakeCall) => {
    calls.push(call);
    const chain = {
      eq(column: string, value: unknown) {
        call.filters.push({ kind: 'eq', column, value });
        return chain;
      },
      in(column: string, value: unknown) {
        call.filters.push({ kind: 'in', column, value });
        return chain;
      },
      limit() {
        return chain;
      },
      // v1.1 step 6: the comments' newest-first read (the fake keeps insertion order).
      order() {
        return chain;
      },
      maybeSingle() {
        call.single = true;
        return chain;
      },
      then<A, B>(resolve: (value: { data: unknown; error: FakeResponse['error']; status: number }) => A, reject?: (reason: unknown) => B) {
        return Promise.resolve()
          .then(() => serve(call))
          .then((r) => ({ data: r.data ?? null, error: r.error ?? null, status: r.status ?? (r.error ? 400 : 200) }))
          .then(resolve, reject);
      },
    };
    return chain;
  };

  const start = (table: string, op: FakeCall['op'], extra: Partial<FakeCall> = {}) => builder({ table, op, filters: [], user: current?.id ?? null, ...extra });
  const asRows = (rows: unknown) => (Array.isArray(rows) ? rows : [rows]).map((row) => ({ ...(row as Record<string, unknown>) }));

  const userOf = (user: FakeUser) => ({ id: user.id, is_anonymous: user.anonymous, user_metadata: user.name ? { full_name: user.name, name: user.name } : {}, identities: [] });
  /** A sign-in return: the user it becomes (the session's, no longer anonymous, by default). */
  const signInReturn = (code: string) => {
    const next = options.exchange?.(code, current) ?? (current ? { ...current, anonymous: false } : { error: { message: 'No session to link', code: 'session_not_found' } });
    if ('error' in next) return { data: { session: null, user: null }, error: next.error };
    current = next;
    const user = userOf(next);
    return { data: { session: { user }, user }, error: null };
  };
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: current ? { user: userOf(current), access_token: `token-${current.id}` } : null }, error: null })),
    linkIdentity: vi.fn(async (credentials: { provider: string; options?: { redirectTo?: string } }) => {
      if (!current) return { data: { provider: credentials.provider, url: null }, error: { message: 'Auth session missing!', code: 'session_not_found' } };
      return { data: { provider: credentials.provider, url: `https://auth.test/user/identities/authorize?provider=${credentials.provider}&redirect_to=${encodeURIComponent(credentials.options?.redirectTo ?? '')}` }, error: null };
    }),
    signInWithOAuth: vi.fn(async (credentials: { provider: string; options?: { redirectTo?: string } }) => ({
      data: { provider: credentials.provider, url: `https://auth.test/authorize?provider=${credentials.provider}&redirect_to=${encodeURIComponent(credentials.options?.redirectTo ?? '')}` },
      error: null,
    })),
    exchangeCodeForSession: vi.fn(async (code: string) => signInReturn(code)),
    setSession: vi.fn(async (tokens: { access_token: string }) => signInReturn(tokens.access_token)),
    signInAnonymously: vi.fn(async () => {
      made += 1;
      current = { id: `user-${made}`, anonymous: true };
      return { data: { user: { id: current.id, is_anonymous: true }, session: {} }, error: null };
    }),
    signOut: vi.fn(async () => {
      current = null;
      return { error: null };
    }),
  };

  const client = {
    auth,
    rpc: (fn: string, args?: Record<string, unknown>) => start(fn, 'rpc', { args: { ...(args ?? {}) } }),
    from: (table: string) => ({
      insert: (rows: unknown, opts?: FakeCall['options']) => start(table, 'insert', { rows: asRows(rows), ...(opts ? { options: opts } : {}) }),
      upsert: (rows: unknown, opts?: FakeCall['options']) => start(table, 'upsert', { rows: asRows(rows), ...(opts ? { options: opts } : {}) }),
      select: (columns?: string) => start(table, 'select', columns ? { columns } : {}),
      delete: () => start(table, 'delete'),
      update: (values: unknown) => start(table, 'update', { rows: asRows(values) }),
    }),
  };

  return {
    client: client as unknown as SupabaseClient,
    calls,
    tables,
    auth,
    session: () => current,
    setSession(user) {
      current = user;
    },
    setRespond(next) {
      respond = next;
    },
    callsTo: (table, op) => calls.filter((c) => c.table === table && (op === undefined || c.op === op)),
  };
}

/** A key-value store in memory (the `KeyValueStore` shape). */
export function memoryKeyValue(): { getItem(key: string): string | null; setItem(key: string, value: string): void; map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => void map.set(key, value) };
}
