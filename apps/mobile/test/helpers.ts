// Test doubles for the phone's databases, running on Node's own SQLite.
import { DatabaseSync } from 'node:sqlite'
import { buildFixturePack } from '@tipitaka/packer/testing'
import type { Db, UserDb } from '../src/core/db.ts'

type Param = string | number | null

function wrap(db: DatabaseSync): UserDb {
  const rows = <T>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as Param[])).map((row) => ({ ...row })) as T[]
  return {
    all: async <T>(sql: string, params?: unknown[]) => rows<T>(sql, params),
    get: async <T>(sql: string, params?: unknown[]) => rows<T>(sql, params)[0] ?? null,
    run: async (sql: string, params: unknown[] = []) => {
      db.prepare(sql).run(...(params as Param[]))
    },
  }
}

let pack: Db | undefined
/** The fixture pack of plan 1, with the small names and topics files loaded. */
export function fixtureDb(): Db {
  pack ??= wrap(new DatabaseSync(buildFixturePack({ extras: true }), { readOnly: true }))
  return pack
}

/** A new, empty user database in memory. */
export function memoryUserDb(): UserDb {
  return wrap(new DatabaseSync(':memory:'))
}

/** Words and keys that exist in the fixture pack. */
export const FIX = {
  /** Stands in dn-1#2 only, in the Pali text. */
  wordInDn1: 'ආමන්තෙසි',
  /** One letter of wordInDn1 changed, so that no text holds it. */
  wordWithSlip: 'ආමන්තෙසු',
  /** The fixture has "නමො තස්ස භගවතො අරහතො"; chanting books print long vowels. */
  longVowelPhrase: 'නමෝ තස්ස භගවතෝ අරහතෝ',
  topicSlug: 'views',
  topicCount: 1,
  topicNodeKeys: ['dn-1#2'],
}
