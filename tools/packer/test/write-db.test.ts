import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { buildQuery } from '@tipitaka/textkit'
import { buildFixturePack } from '../src/testing.ts'
import { FIXTURES } from './paths.ts'

const db = new DatabaseSync(buildFixturePack()) // readSource -> buildNodes -> writePack into a temp file
const one = <T>(sql: string, ...params: (string | number)[]) => db.prepare(sql).get(...params) as T
const count = (q: ReturnType<typeof buildQuery>) =>
  one<{ c: number }>(`SELECT count(*) c FROM ${q!.table} WHERE ${q!.table} MATCH ?`, q!.match).c

const dn1 = JSON.parse(readFileSync(join(FIXTURES, 'public/static/text/dn-1.json'), 'utf8'))
const dn1Apz = JSON.parse(readFileSync(join(FIXTURES, 'public/static/text-apz/dn-1.json'), 'utf8'))
const FIXTURE_ENTRY_COUNT = 12
const FIXTURE_LONG_VOWEL_PHRASE = 'නමෝ තස්ස භගවතෝ අරහතෝ' // the fixture has නමො තස්ස භගවතො අරහතො

test('source text is stored unchanged', () => {
  const row = one<{ pali: string; sinh: string; apz: string }>(
    "SELECT pali, sinh, apz FROM entry WHERE file='dn-1' AND page_idx=0 AND entry_idx=2")
  expect(row.pali).toBe(dn1.pages[0].pali.entries[2].text)
  expect(row.sinh).toBe(dn1.pages[0].sinh.entries[2].text)
  expect(row.apz).toBe(dn1Apz.pages[0].entries[2])
  expect(row.pali).toContain('**රාජගහං**')
  expect(row.sinh).toContain('\u200d')
})

test('exact search finds a word typed with or without the joiner', () => {
  expect(count(buildQuery('බ්\u200dරහ්මජාල', 'exact', { prefix: true }))).toBeGreaterThan(0)
  expect(count(buildQuery('බ්රහ්මජාල', 'exact', { prefix: true }))).toBeGreaterThan(0)
})

test('forgiving search finds a long-vowel spelling that exact search misses', () => {
  expect(count(buildQuery(FIXTURE_LONG_VOWEL_PHRASE, 'exact', { phrase: true }))).toBe(0)
  expect(count(buildQuery(FIXTURE_LONG_VOWEL_PHRASE, 'forgiving', { phrase: true }))).toBe(1)
})

test('a search hit leads back to its paragraph', () => {
  const q = buildQuery(FIXTURE_LONG_VOWEL_PHRASE, 'forgiving', { phrase: true })!
  const hit = one<{ file: string; page_idx: number; entry_idx: number }>(
    'SELECT e.file, e.page_idx, e.entry_idx FROM fts_fold f JOIN entry e ON e.id = f.rowid WHERE fts_fold MATCH ?', q.match)
  expect(hit).toMatchObject({ file: 'dn-1', page_idx: 1, entry_idx: 1 })
})

test('a column filter searches only that text', () => {
  expect(count(buildQuery('නමස්කාර', 'exact', { columns: ['apz'] }))).toBe(1)
  expect(count(buildQuery('නමස්කාර', 'exact', { columns: ['pali'] }))).toBe(0)
})

test('a node carries the simple-Sinhala title of its heading, cleaned like the other titles', () => {
  const titles = one<{ title_sinh: string; title_apz: string }>("SELECT title_sinh, title_apz FROM node WHERE key = 'dn-1#2'")
  expect(titles.title_apz).toBe('බ්\u200dරහ්මජාල සූත්\u200dරය')
  expect(one<{ title_apz: string }>("SELECT title_apz FROM node WHERE key = 'dn'").title_apz).toBe('දීඝ නිකාය')
})

test('meta and counts', () => {
  const meta = (key: string) => one<{ value: string }>('SELECT value FROM meta WHERE key = ?', key).value
  expect(meta('schema_version')).toBe('1')
  expect(meta('source_commit')).toBe('fixture')
  expect(meta('scope')).toBe('sutta')
  expect(one("SELECT value FROM meta WHERE key = 'built_at'")).toBeUndefined() // the build time would make every build a new file
  expect(meta('entry_count')).toBe(String(FIXTURE_ENTRY_COUNT))
  expect(meta('attribution')).toBe(
    'Text: Buddha Jayanthi Tripitaka and Sinhala translations from tipitaka.lk and pitaka.lk (CC BY-ND 4.0). Unmodified.')
  expect(one<{ c: number }>('SELECT count(*) c FROM entry').c).toBe(FIXTURE_ENTRY_COUNT)
  expect(one<{ c: number }>('SELECT count(*) c FROM node').c).toBe(10)
  expect(one<{ c: number }>('SELECT count(*) c FROM footnote').c).toBe(1)
  expect(one("SELECT term FROM fts_vocab WHERE term='බ්රහ්මජාලසුත්තං'")).toBeTruthy()
})

test('each entry keeps its place, both types and its printed page', () => {
  expect(one("SELECT id, node_id, book_id, page_num, type, type_sinh, level FROM entry WHERE file='dn-1' AND page_idx=1 AND entry_idx=1"))
    .toEqual({ id: 5, node_id: one<{ id: number }>("SELECT id FROM node WHERE key='dn-1#2'").id, book_id: 10, page_num: 4, type: 'gatha', type_sinh: 'paragraph', level: 1 })
  expect(one("SELECT id FROM entry WHERE file='kn-dhp' AND page_idx=1 AND entry_idx=0")).toEqual({ id: 12 })
})

test('node ranges: own text, and everything below', () => {
  const range = (key: string) => one('SELECT first_entry, last_entry, subtree_last FROM node WHERE key = ?', key)
  expect(range('dn-1#1')).toEqual({ first_entry: 1, last_entry: 1, subtree_last: 8 })
  expect(range('dn-1#2')).toEqual({ first_entry: 2, last_entry: 5, subtree_last: 5 })
  expect(range('dn-1-3#1')).toEqual({ first_entry: 6, last_entry: 8, subtree_last: 8 }) // starts at the line before its heading
  expect(range('kn-dhp#1')).toEqual({ first_entry: 9, last_entry: 9, subtree_last: 12 })
  expect(range('kn-dhp#2')).toEqual({ first_entry: 10, last_entry: 12, subtree_last: 12 })
  expect(range('dn')).toEqual({ first_entry: null, last_entry: null, subtree_last: 8 })
  expect(range('mn')).toEqual({ first_entry: null, last_entry: null, subtree_last: null })
})

test('footnotes are stored per page and language', () => {
  expect(one("SELECT file, page_idx, lang, seq, text FROM footnote")).toEqual(
    { file: 'dn-1', page_idx: 0, lang: 'pali', seq: 0, text: dn1.pages[0].pali.footnotes[0].text })
})
