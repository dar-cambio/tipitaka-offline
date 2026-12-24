import { beforeEach, expect, test } from 'vitest'
import type { UserDb } from '../src/core/db.ts'
import {
  DEFAULT_SETTINGS, ELDER_FONT_SCALE, FONT_SCALE_MAX, FONT_SCALE_MIN, addRecentSearch, defaultSettings, getLastRead, getRecentSearches,
  loadSettings, openUserStore, readJson, saveSettings, setLastRead, writeJson,
} from '../src/core/settings.ts'
import { en, setLanguage, si, t, translator } from '../src/i18n/index.ts'
import { memoryUserDb } from './helpers.ts'

let db: UserDb
beforeEach(async () => {
  db = memoryUserDb()
  await openUserStore(db)
})

test('defaults, saving, and repair of bad stored values', async () => {
  expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS)
  expect((await saveSettings(db, { fontScale: 9 })).fontScale).toBe(FONT_SCALE_MAX)
  await db.run("INSERT OR REPLACE INTO kv VALUES('settings', ?)", ['{"theme":"pink","readMode":"apz+sinh"}'])
  const s = await loadSettings(db); expect(s.theme).toBe('light'); expect(s.readMode).toBe('apz+sinh')
  await db.run("INSERT OR REPLACE INTO kv VALUES('settings', 'not json')"); expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS)
})

test('the defaults are the ones the design names', () => {
  expect(DEFAULT_SETTINGS).toEqual({
    uiLanguage: 'en', readMode: 'apz', fontScale: 1, theme: 'light', font: 'serif', elderMode: false, searchColumns: ['apz', 'sinh', 'pali'],
  })
  expect(defaultSettings('si').uiLanguage).toBe('si')
  expect(defaultSettings('si-LK').uiLanguage).toBe('si')
  expect(defaultSettings('ta').uiLanguage).toBe('en')
  expect(defaultSettings(null).uiLanguage).toBe('en')
})

test('a saved change is still there after loading again, and other settings keep their values', async () => {
  await saveSettings(db, { theme: 'dark' })
  await saveSettings(db, { font: 'sans' })
  expect(await loadSettings(db)).toEqual({ ...DEFAULT_SETTINGS, theme: 'dark', font: 'sans' })
})

test('every stored value is checked, one by one', async () => {
  const stored = { uiLanguage: 'xx', readMode: 'both', fontScale: 'big', theme: 3, font: null, elderMode: 'yes', searchColumns: ['apz', 'vinaya', 'apz'] }
  await db.run("INSERT OR REPLACE INTO kv VALUES('settings', ?)", [JSON.stringify(stored)])
  expect(await loadSettings(db)).toEqual({ ...DEFAULT_SETTINGS, searchColumns: ['apz'] })
  expect((await saveSettings(db, { fontScale: 0.1 })).fontScale).toBe(FONT_SCALE_MIN)
  expect((await saveSettings(db, { fontScale: Number.NaN })).fontScale).toBe(1)
  expect((await saveSettings(db, { searchColumns: [] })).searchColumns).toEqual(['apz', 'sinh', 'pali'])
  for (const stored of ['[]', 'null', '7', '"text"']) {
    await db.run("INSERT OR REPLACE INTO kv VALUES('settings', ?)", [stored])
    expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS)
  }
})

test('elder mode turns the large text on, and turning it off puts the size back', async () => {
  await saveSettings(db, { fontScale: 1.2 })
  const on = await saveSettings(db, { elderMode: true })
  expect(on).toMatchObject({ elderMode: true, fontScale: ELDER_FONT_SCALE })
  expect(await saveSettings(db, { elderMode: false })).toMatchObject({ elderMode: false, fontScale: 1 })
  // Someone who already reads larger than the elder size keeps their size.
  await saveSettings(db, { fontScale: 2 })
  expect((await saveSettings(db, { elderMode: true })).fontScale).toBe(2)
})

test('last read position', async () => {
  expect(await getLastRead(db)).toBeNull()
  const v = { nodeKey: 'dn-1#2', pos: 'dn-1:1:0', titleSinh: 'බ්‍රහ්මජාල සූත්‍රය', at: '2026-12-25T10:00:00.000Z' }
  await setLastRead(db, v)
  expect(await getLastRead(db)).toEqual(v)
  await db.run("INSERT OR REPLACE INTO kv VALUES('last-read', '{\"nodeKey\":5}')")
  expect(await getLastRead(db)).toBeNull()
})

test('recent searches: newest first, no repeats, at most 20', async () => {
  expect(await getRecentSearches(db)).toEqual([])
  for (const q of ['a', 'b', ' a ', '', 'c']) await addRecentSearch(db, q)
  expect(await getRecentSearches(db)).toEqual(['c', 'a', 'b'])
  for (let i = 0; i < 30; i++) await addRecentSearch(db, `q${i}`)
  const recent = await getRecentSearches(db)
  expect(recent).toHaveLength(20)
  expect(recent[0]).toBe('q29')
})

test('small JSON values in the store', async () => {
  expect(await readJson(db, 'pack-installed')).toBeNull()
  await writeJson(db, 'pack-installed', { packVersion: 'v', dbSha256: 's' })
  expect(await readJson(db, 'pack-installed')).toEqual({ packVersion: 'v', dbSha256: 's' })
  await writeJson(db, 'pack-installed', null)
  expect(await readJson(db, 'pack-installed')).toBeNull()
})

test('opening the store twice keeps what is in it', async () => {
  await saveSettings(db, { theme: 'sepia' })
  await openUserStore(db)
  expect((await loadSettings(db)).theme).toBe('sepia')
})

test('every English string has a Sinhala string and the other way round', () => {
  expect(Object.keys(si).sort()).toEqual(Object.keys(en).sort())
  for (const [key, value] of [...Object.entries(si), ...Object.entries(en)]) expect(value, key).not.toBe('')
})

test('the same placeholders in both languages', () => {
  const holes = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort()
  for (const key of Object.keys(en) as (keyof typeof en)[]) expect(holes(si[key]), key).toEqual(holes(en[key]))
})

test('t fills placeholders and follows the chosen language', () => {
  setLanguage('en')
  expect(t('search.moreInSutta', { count: 3 })).toBe('+3 more in this sutta')
  setLanguage('si')
  expect(t('search.moreInSutta', { count: 3 })).toContain('3')
  expect(t('about.attribution')).toBe('Text: Buddha Jayanthi Tripitaka and Sinhala translations from tipitaka.lk and pitaka.lk (CC BY-ND 4.0). Unmodified.')
  setLanguage('en')
  expect(t('about.attribution')).toBe('Text: Buddha Jayanthi Tripitaka and Sinhala translations from tipitaka.lk and pitaka.lk (CC BY-ND 4.0). Unmodified.')
})

test('a translator is tied to its language, whatever the app language is at that moment', () => {
  setLanguage('en')
  const sinhala = translator('si')
  expect(sinhala('home.topics')).toBe('මාතෘකා')
  expect(translator('en')('home.topics')).toBe('Topics')
  expect(sinhala('topics.count', { count: 4 })).toContain('4')
  expect(t('settings.checkFailed')).not.toBe('settings.checkFailed')
})
