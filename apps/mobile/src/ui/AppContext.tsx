import { createContext, useContext } from 'react'

import type { Db, UserDb } from '@/core/db'
import type { PackInfo } from '@/core/library'
import type { PackManager, PackState } from '@/core/pack'
import type { Settings } from '@/core/settings'
import type { Translate } from '@/i18n'
import type { Theme } from './theme'

export interface AppValue {
  userDb: UserDb
  settings: Settings
  /** Saves a change and draws the app again with it. */
  update: (patch: Partial<Settings>) => Promise<void>
  theme: Theme
  t: Translate
  pack: PackManager
  packState: PackState
  /** The open text pack. null until one is installed. */
  db: Db | null
  packInfo: PackInfo | null
}

const AppContext = createContext<AppValue | null>(null)
export const AppProvider = AppContext.Provider

export function useApp(): AppValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp is used outside the app provider')
  return value
}

/** For screens behind the gate, where the pack is always open. */
export function usePackDb(): Db {
  const { db } = useApp()
  if (!db) throw new Error('the text pack is not open')
  return db
}
