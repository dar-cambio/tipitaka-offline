import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { readSource } from '../src/source.ts'
import { FIXTURES, SUTTA_SCOPE } from './paths.ts'

const files = readSource(FIXTURES, SUTTA_SCOPE)

test('scope and order: collections in canon order, names with numbers compared as numbers', () => {
  expect(files.map((f) => f.name)).toEqual(['dn-1', 'dn-1-3', 'kn-dhp'])
  expect(files.map((f) => f.collection)).toEqual(['dn', 'dn', 'kn'])
})

test('entries keep the source text unchanged', () => {
  expect(files[0]!.entries[2]!.pali).toContain('**')
  expect(files[0]!.entries[2]!.sinh).toContain('\u200d')
  expect(files[0]!.entries[0]).toMatchObject({ pageIdx: 0, entryIdx: 0, pageNum: 2, type: 'heading', level: 5 })
  expect(files[0]!.entries[3]).toMatchObject({ pageIdx: 1, entryIdx: 0, pageNum: 4, type: 'paragraph', level: 0 })
})

test('a Pali verse translated as prose keeps both types', () => {
  expect(files[0]!.entries[4]).toMatchObject({ type: 'gatha', sinhType: 'paragraph', level: 1 })
})

test('a missing side is an empty string, not a shift', () => {
  const dhp = files[2]!
  const last = dhp.entries[dhp.entries.length - 1]!
  expect(last.pali).not.toBe('')
  expect(last.sinh).toBe('')
  expect(last.apz).toBe('')
  expect(files[1]!.entries.every((e) => e.apz === '')).toBe(true) // no apz file at all
})

test('footnotes are read per page and language', () => {
  expect(files[0]!.footnotes).toHaveLength(1)
  expect(files[0]!.footnotes[0]).toMatchObject({ pageIdx: 0, lang: 'pali', seq: 0 })
  expect(files[0]!.footnotes[0]!.text).toContain('මජසං')
})

function fakeSource(name: string, body: object): string {
  const root = mkdtempSync(join(tmpdir(), 'packer-src-'))
  mkdirSync(join(root, 'public/static/text'), { recursive: true })
  writeFileSync(join(root, 'public/static/text', `${name}.json`), JSON.stringify(body))
  return root
}

test('a file whose inner name differs from its file name is refused', () => {
  const root = fakeSource('dn-9', { filename: 'dn-8', bookId: 10, pages: [] })
  expect(() => readSource(root, SUTTA_SCOPE)).toThrow(/dn-9.*filename/)
})

test('a file without a bookId is refused', () => {
  const root = fakeSource('dn-9', { filename: 'dn-9', pages: [] })
  expect(() => readSource(root, SUTTA_SCOPE)).toThrow(/dn-9.*bookId/)
})

test('numbers in names sort as numbers', () => {
  const root = mkdtempSync(join(tmpdir(), 'packer-src-'))
  mkdirSync(join(root, 'public/static/text'), { recursive: true })
  for (const name of ['an-10', 'an-2', 'an-1-11', 'an-1-3', 'an-1'])
    writeFileSync(join(root, 'public/static/text', `${name}.json`), JSON.stringify({ filename: name, bookId: 22, pages: [] }))
  expect(readSource(root, SUTTA_SCOPE).map((f) => f.name)).toEqual(['an-1', 'an-1-3', 'an-1-11', 'an-2', 'an-10'])
})

function fakeFiles(names: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'packer-src-'))
  mkdirSync(join(root, 'public/static/text'), { recursive: true })
  for (const name of names)
    writeFileSync(join(root, 'public/static/text', `${name}.json`), JSON.stringify({ filename: name, bookId: 30, pages: [] }))
  return root
}

test('Khuddaka books come in the traditional order, not in name order', () => {
  const root = fakeFiles(['kn-dhp', 'kn-khp', 'kn-thig', 'kn-thag-11', 'kn-thag', 'kn-pv', 'kn-vv', 'an-11', 'dn-3'])
  expect(readSource(root, SUTTA_SCOPE).map((f) => f.name)).toEqual(
    ['dn-3', 'an-11', 'kn-khp', 'kn-dhp', 'kn-vv', 'kn-pv', 'kn-thag', 'kn-thag-11', 'kn-thig'])
})

test('an unknown Khuddaka book is refused instead of being put in a guessed place', () => {
  expect(() => readSource(fakeFiles(['kn-zzz']), SUTTA_SCOPE)).toThrow(/kn-zzz.*order/)
})

const side = (texts: string[]) => ({ entries: texts.map((text) => ({ type: 'paragraph', text })), footnotes: [] })
function alignedSource(pali: string[], sinh: string[], apzPages?: string[][]): string {
  const root = fakeSource('dn-9', { filename: 'dn-9', bookId: 10, pages: [{ pageNum: 1, pali: side(pali), sinh: side(sinh) }] })
  if (apzPages) {
    mkdirSync(join(root, 'public/static/text-apz'), { recursive: true })
    writeFileSync(join(root, 'public/static/text-apz/dn-9.json'), JSON.stringify({ pages: apzPages.map((entries) => ({ entries })) }))
  }
  return root
}

test('more Sinhala entries than Pali entries on a page stops the build and names the place', () => {
  expect(() => readSource(alignedSource(['p1', 'p2'], ['s1', 's2', 's3']), SUTTA_SCOPE)).toThrow(/dn-9.*page 0.*sinh.*3.*2/)
})

test('more simple-Sinhala entries or pages than the Pali side stops the build', () => {
  expect(() => readSource(alignedSource(['p1', 'p2'], ['s1', 's2'], [['a1', 'a2', 'a3']]), SUTTA_SCOPE)).toThrow(/dn-9.*page 0.*apz.*3.*2/)
  expect(() => readSource(alignedSource(['p1'], ['s1'], [['a1'], ['extra page']]), SUTTA_SCOPE)).toThrow(/dn-9.*apz.*2 pages.*1/)
})

test('a shorter side is reported and its missing entries are empty', () => {
  const warnings: string[] = []
  const files = readSource(alignedSource(['p1', 'p2', 'p3'], ['s1'], [['a1', 'a2']]), SUTTA_SCOPE, (w) => warnings.push(w))
  expect(files[0]!.entries.map((e) => [e.pali, e.sinh, e.apz])).toEqual([['p1', 's1', 'a1'], ['p2', '', 'a2'], ['p3', '', '']])
  expect(warnings).toEqual(['dn-9 page 0: sinh has 1 entries, pali has 3', 'dn-9 page 0: apz has 2 entries, pali has 3'])
})

test('the one short page of the fixture is reported, and nothing else', () => {
  const warnings: string[] = []
  readSource(FIXTURES, SUTTA_SCOPE, (w) => warnings.push(w))
  expect(warnings).toEqual(['kn-dhp page 1: sinh has 0 entries, pali has 1', 'kn-dhp page 1: apz has 0 entries, pali has 1'])
})
