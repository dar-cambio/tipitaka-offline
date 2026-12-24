// Opening the two databases on the phone.
import * as SQLite from 'expo-sqlite'

import { expoDb } from '@/core/db'
import type { Db, UserDb } from '@/core/db'
import { getPackInfo } from '@/core/library'
import type { PackInfo } from '@/core/library'
import { SUPPORTED_SCHEMA } from '@/core/pack'
import { openUserStore } from '@/core/settings'
import { PACK_DB_NAME } from './packIo'

/** The user's own small database: settings and places. Created on first start. */
export async function openUserDb(): Promise<UserDb> {
  const db = expoDb(await SQLite.openDatabaseAsync('user.db'))
  await openUserStore(db)
  return db
}

export interface OpenPack {
  db: Db
  info: PackInfo
}

/** Opens the installed pack for reading. Throws when the file is not a pack this app can read. */
export async function openPack(): Promise<OpenPack> {
  const handle = await SQLite.openDatabaseAsync(PACK_DB_NAME)
  try {
    await handle.execAsync('PRAGMA query_only = ON')
    const db = expoDb(handle)
    const info = await getPackInfo(db)
    if (info.schemaVersion !== SUPPORTED_SCHEMA) throw new Error(`pack schema ${info.schemaVersion}`)
    return { db, info }
  } catch (error) {
    await handle.closeAsync().catch(() => {})
    throw error
  }
}
