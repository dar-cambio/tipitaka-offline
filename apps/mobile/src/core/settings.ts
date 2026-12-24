// The user's own choices and places, kept in user.db. Pack updates never touch this file.
import type { UserDb } from './db.ts'
import { READ_MODES } from './library.ts'
import type { ReadMode, TextColumn } from './library.ts'

export interface Settings {
  uiLanguage: 'si' | 'en'
  readMode: ReadMode
  fontScale: number
  theme: 'light' | 'sepia' | 'dark'
  font: 'sans' | 'serif'
  elderMode: boolean
  searchColumns: TextColumn[]
}

export const FONT_SCALE_MIN = 0.85
export const FONT_SCALE_MAX = 2.0
export const ELDER_FONT_SCALE = 1.6
const ALL_COLUMNS: readonly TextColumn[] = ['apz', 'sinh', 'pali']
const THEMES = ['light', 'sepia', 'dark'] as const
const FONTS = ['sans', 'serif'] as const
const RECENT_LIMIT = 20

export const DEFAULT_SETTINGS: Settings = {
  uiLanguage: 'en', readMode: 'apz', fontScale: 1, theme: 'light', font: 'serif', elderMode: false, searchColumns: [...ALL_COLUMNS],
}

/** The defaults for a phone set to this language: Sinhala interface for a Sinhala phone, English for any other. */
export function defaultSettings(phoneLanguage: string | null | undefined): Settings {
  return { ...DEFAULT_SETTINGS, uiLanguage: phoneLanguage?.toLowerCase().startsWith('si') ? 'si' : 'en', searchColumns: [...ALL_COLUMNS] }
}

/** Create the table if this is a new phone. Safe to call at every start. */
export async function openUserStore(db: UserDb): Promise<void> {
  await db.run('CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL)')
}

export async function readJson<T = unknown>(db: UserDb, key: string): Promise<T | null> {
  const row = await db.get<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key])
  if (!row) return null
  try {
    return JSON.parse(row.value) as T
  } catch {
    return null
  }
}

export async function writeJson(db: UserDb, key: string, value: unknown): Promise<void> {
  if (value === null || value === undefined) await db.run('DELETE FROM kv WHERE key = ?', [key])
  else await db.run('INSERT OR REPLACE INTO kv(key, value) VALUES (?, ?)', [key, JSON.stringify(value)])
}

const oneOf = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T =>
  (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback

/** Turn whatever was stored into valid settings. A wrong value becomes the default, one by one. */
function repair(stored: unknown, defaults: Settings): Settings {
  const raw: Record<string, unknown> = stored !== null && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {}
  const scale = typeof raw.fontScale === 'number' && Number.isFinite(raw.fontScale) ? raw.fontScale : defaults.fontScale
  const columns = Array.isArray(raw.searchColumns) ? ALL_COLUMNS.filter((column) => (raw.searchColumns as unknown[]).includes(column)) : []
  return {
    uiLanguage: oneOf(['si', 'en'] as const, raw.uiLanguage, defaults.uiLanguage),
    readMode: oneOf(READ_MODES, raw.readMode, defaults.readMode),
    fontScale: Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, scale)),
    theme: oneOf(THEMES, raw.theme, defaults.theme),
    font: oneOf(FONTS, raw.font, defaults.font),
    elderMode: typeof raw.elderMode === 'boolean' ? raw.elderMode : defaults.elderMode,
    searchColumns: columns.length > 0 ? columns : [...defaults.searchColumns],
  }
}

export async function loadSettings(db: UserDb, defaults: Settings = DEFAULT_SETTINGS): Promise<Settings> {
  return repair(await readJson(db, 'settings'), defaults)
}

export async function saveSettings(db: UserDb, patch: Partial<Settings>, defaults: Settings = DEFAULT_SETTINGS): Promise<Settings> {
  const before = await loadSettings(db, defaults)
  const next = repair({ ...before, ...patch }, defaults)
  // Elder mode means large text. Switching it on never makes text smaller; switching it off undoes only its own size.
  if (patch.elderMode === true && !before.elderMode) next.fontScale = Math.max(next.fontScale, ELDER_FONT_SCALE)
  if (patch.elderMode === false && before.elderMode && before.fontScale === ELDER_FONT_SCALE) next.fontScale = defaults.fontScale
  await writeJson(db, 'settings', next)
  return next
}

export interface LastRead {
  nodeKey: string
  /** `file:pageIdx:entryIdx`, never an entry id: ids change when the pack is rebuilt. */
  pos: string
  titleSinh: string
  at: string
}

export async function getLastRead(db: UserDb): Promise<LastRead | null> {
  const v = await readJson<Partial<LastRead>>(db, 'last-read')
  if (!v || typeof v.nodeKey !== 'string' || typeof v.pos !== 'string') return null
  return { nodeKey: v.nodeKey, pos: v.pos, titleSinh: typeof v.titleSinh === 'string' ? v.titleSinh : '', at: typeof v.at === 'string' ? v.at : '' }
}

export function setLastRead(db: UserDb, value: LastRead): Promise<void> {
  return writeJson(db, 'last-read', value)
}

export async function getRecentSearches(db: UserDb): Promise<string[]> {
  const stored = await readJson(db, 'recent-searches')
  return Array.isArray(stored) ? stored.filter((q): q is string => typeof q === 'string').slice(0, RECENT_LIMIT) : []
}

export async function addRecentSearch(db: UserDb, query: string): Promise<void> {
  const text = query.trim()
  if (!text) return
  const recent = (await getRecentSearches(db)).filter((q) => q !== text)
  await writeJson(db, 'recent-searches', [text, ...recent].slice(0, RECENT_LIMIT))
}
