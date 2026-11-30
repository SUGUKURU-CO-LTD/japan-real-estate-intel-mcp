import { createRequire } from 'node:module';

export interface SqliteRunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface SqliteStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): SqliteRunResult;
}

export interface SqliteDatabase {
  pragma(pragma: string): unknown;
  exec(sql: string): unknown;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

interface BuiltinSqliteStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}

interface BuiltinSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): BuiltinSqliteStatement;
  close(): void;
}

function normalizeParams(params: unknown[]): unknown[] {
  return params.map((p) => (p === undefined ? null : p));
}

function toPlainObject(row: unknown): unknown {
  if (row && typeof row === 'object' && !Array.isArray(row)) {
    return { ...(row as Record<string, unknown>) };
  }
  return row;
}

function openWithBuiltinNodeSqlite(dbPath: string): SqliteDatabase {
  const getBuiltinModule = (
    process as unknown as {
      getBuiltinModule?: (id: string) => { DatabaseSync?: new (p: string) => BuiltinSqliteDatabase };
    }
  ).getBuiltinModule;
  const mod = getBuiltinModule?.('node:sqlite');
  if (!mod?.DatabaseSync) {
    throw new Error('Neither better-sqlite3 nor node:sqlite is available in this runtime.');
  }
  const rawDb = new mod.DatabaseSync(dbPath);
  return {
    pragma(pragma: string) {
      rawDb.exec(`PRAGMA ${pragma}`);
    },
    exec(sql: string) {
      rawDb.exec(sql);
    },
    prepare(sql: string): SqliteStatement {
      const stmt = rawDb.prepare(sql);
      return {
        get(...params: unknown[]) {
          const row = stmt.get(...normalizeParams(params));
          return row === undefined ? undefined : toPlainObject(row);
        },
        all(...params: unknown[]) {
          return stmt.all(...normalizeParams(params)).map(toPlainObject);
        },
        run(...params: unknown[]): SqliteRunResult {
          const res = stmt.run(...normalizeParams(params));
          return {
            changes: Number(res.changes),
            lastInsertRowid: Number(res.lastInsertRowid),
          };
        },
      };
    },
    close() {
      rawDb.close();
    },
  };
}

/**
 * Opens a SQLite database using `better-sqlite3` when its native binding is
 * available, falling back to Node's built-in `node:sqlite` (`DatabaseSync`)
 * on Node >= 22.5 when native compilation is unavailable.
 */
export function openSqliteDatabase(dbPath: string): SqliteDatabase {
  try {
    const req = createRequire(import.meta.url);
    const BetterSqlite3 = req('better-sqlite3') as new (path: string) => SqliteDatabase;
    return new BetterSqlite3(dbPath);
  } catch {
    return openWithBuiltinNodeSqlite(dbPath);
  }
}
