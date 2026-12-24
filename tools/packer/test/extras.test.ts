import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { foldSpelling } from '@tipitaka/textkit'
import { findCandidates, findByTitle } from '../src/candidates.ts'
import { loadExtras } from '../src/extras.ts'
import { buildFixturePack, FIXTURE_DATA } from '../src/testing.ts'

const db = new DatabaseSync(buildFixturePack())
const count = (sql: string, ...params: string[]) => (db.prepare(sql).get(...params) as { c: number }).c

/** A data folder. A file that the test does not give is an empty list, because both files must exist. */
function dataDir(given: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'pack-data-'))
  const files = { 'sutta-names.json': [], 'topics.json': [], ...given }
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), typeof body === 'string' ? body : JSON.stringify(body))
  return dir
}

test('a wrong title is reported with the entry', () => {
  const dir = dataDir({ 'topics.json': [{ slug: 't', title_si: 'ත', title_en: 'T', suttas: [{ node: 'dn-1#2', title: 'වෙනත්', note_si: '' }] }] })
  expect(loadExtras(db, dir)[0]).toMatch(/topics\.json: t: dn-1#2 title is "බ්රහ්මජාලසුත්තං", file says "වෙනත්"/)
  expect(count('SELECT count(*) c FROM topic')).toBe(0)
})

test('an unknown node is reported', () => {
  const dir = dataDir({ 'sutta-names.json': [{ node: 'zz#9', title: 'x', names: ['y'] }] })
  expect(loadExtras(db, dir)[0]).toMatch(/sutta-names\.json: unknown node zz#9/)
})

test('a title that differs only by footnote pointer or joiner still matches', () => {
  const dir = dataDir({ 'sutta-names.json': [{ node: 'kn-dhp#2', title: 'යමකවග්ගො', names: ['යමක වග්ගය'] }] })
  expect(loadExtras(db, dir)).toEqual([])
})

test('broken files are reported, not thrown', () => {
  expect(loadExtras(db, dataDir({ 'topics.json': '{ not json' }))[0]).toMatch(/topics\.json: not valid JSON/)
  expect(loadExtras(db, dataDir({ 'topics.json': { slug: 'x' } }))[0]).toMatch(/topics\.json: must be a list/)
  expect(loadExtras(db, dataDir({ 'sutta-names.json': [{ node: 'dn-1#2', title: 'බ්රහ්මජාලසුත්තං', names: [] }] }))[0])
    .toMatch(/sutta-names\.json: dn-1#2 has no names/)
  const twice = { slug: 'a', title_si: 'අ', title_en: 'A', suttas: [{ node: 'dn-1#2', title: 'බ්රහ්මජාලසුත්තං' }] }
  expect(loadExtras(db, dataDir({ 'topics.json': [twice, twice] }))[0]).toMatch(/topics\.json: slug a is used twice/)
})

test('good files fill the tables', () => {
  expect(loadExtras(db, FIXTURE_DATA)).toEqual([])
  expect(count('SELECT count(*) c FROM alias WHERE name_fold = ?', foldSpelling('බ්\u200dරහ්මජාල සූත්\u200dරය'))).toBe(1)
  expect(count("SELECT count(*) c FROM alias WHERE name_exact = 'brahmajala sutta' AND name = 'Brahmajala Sutta'")).toBe(1)
  expect(db.prepare('SELECT t.slug, t.title_si, t.title_en, t.seq, n.key, tn.note_si FROM topic t JOIN topic_node tn ON tn.topic_id = t.id JOIN node n ON n.id = tn.node_id').all())
    .toEqual([{ slug: 'views', title_si: 'දෘෂ්ටි', title_en: 'Views', seq: 0, key: 'dn-1#2', note_si: 'දෘෂ්ටි හැට දෙක' }])
})

test('loading twice does not double the rows', () => {
  expect(loadExtras(db, FIXTURE_DATA)).toEqual([])
  expect(count('SELECT count(*) c FROM alias')).toBe(3)
  expect(count('SELECT count(*) c FROM topic_node')).toBe(1)
})

test('an empty folder is a problem and clears nothing', () => {
  expect(loadExtras(db, mkdtempSync(join(tmpdir(), 'pack-data-')))).toEqual(['sutta-names.json: the file is missing', 'topics.json: the file is missing'])
  expect(count('SELECT count(*) c FROM alias')).toBe(3)
  expect(count('SELECT count(*) c FROM topic_node')).toBe(1)
})

test('buildFixturePack with extras holds the names and topics', () => {
  const withExtras = new DatabaseSync(buildFixturePack({ extras: true }))
  expect((withExtras.prepare('SELECT count(*) c FROM alias').get() as { c: number }).c).toBe(3)
  expect((withExtras.prepare('SELECT count(*) c FROM topic').get() as { c: number }).c).toBe(1)
})

test('candidates: suttas whose text holds the words, best first', () => {
  const found = findCandidates(db, 'නමස්කාර වේවා', 15)
  expect(found[0]).toMatchObject({ key: 'dn-1#2', titlePali: 'බ්රහ්මජාලසුත්තං', hits: 1 })
  expect(findCandidates(db, 'ද', 15)).toEqual([])
})

test('candidates by title: any spelling of the title finds the node', () => {
  expect(findByTitle(db, 'බ්\u200dරහ්මජාල').map((n) => n.key)).toEqual(['dn-1#2'])
  expect(findByTitle(db, 'ධම්මපද').map((n) => n.key)).toEqual(['kn-dhp#1'])
  expect(findByTitle(db, 'නැතිනම')).toEqual([])
})
