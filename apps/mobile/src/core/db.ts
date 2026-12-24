// The only way the core talks to a database. On the phone this is expo-sqlite;
// in tests it is Node's own SQLite. The core never imports a phone module.
import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite'

export interface Db {
  all<T>(sql: string, params?: unknown[]): Promise<T[]>
  get<T>(sql: string, params?: unknown[]): Promise<T | null>
}

/** The user's own database can also be written to. */
export interface UserDb extends Db {
  run(sql: string, params?: unknown[]): Promise<void>
}

export function expoDb(handle: SQLiteDatabase): UserDb {
  const bind = (params?: unknown[]) => (params ?? []) as SQLiteBindValue[]
  return {
    all: <T>(sql: string, params?: unknown[]) => handle.getAllAsync<T>(sql, bind(params)),
    get: <T>(sql: string, params?: unknown[]) => handle.getFirstAsync<T>(sql, bind(params)),
    run: async (sql: string, params?: unknown[]) => {
      await handle.runAsync(sql, bind(params))
    },
  }
}
