import { expect, test, vi } from 'vitest'
import { getEntries, getNodeByKey, getReaderEntries } from '../src/core/library.ts'
import { PlaceSaver, itemIndexOfPos, libraryHref, topEntryKey, nextMode, pageNumbers, parseLibraryKey, parseReaderParams, readerHref, readerItems } from '../src/core/reader.ts'
import { richPieces } from '../src/core/rich.ts'
import { fixtureDb } from './helpers.ts'

const NONE = { pali: false, terms: [], fold: false }

test('plain text is one piece', () => {
  expect(richPieces('එවං මෙ සුතං', NONE)).toEqual([{ text: 'එවං මෙ සුතං', bold: false, underline: false, mark: false }])
})

test('bold, underline and footnote pointers come through in order', () => {
  const pieces = richPieces('**එවං** මෙ{1} __සුතං__ $$', NONE)
  expect(pieces).toEqual([
    { text: 'එවං', bold: true, underline: false, mark: false },
    { text: ' මෙ', bold: false, underline: false, mark: false },
    { text: '', bold: false, underline: false, mark: false, footnote: '1' },
    { text: ' ', bold: false, underline: false, mark: false },
    { text: 'සුතං', bold: false, underline: true, mark: false },
    { text: ' ', bold: false, underline: false, mark: false },
  ])
})

test('found words are marked as whole words', () => {
  const pieces = richPieces('තත්ර ඛො භගවා භික්ඛූ', { pali: false, terms: ['භගවා'], fold: false })
  expect(pieces.map((p) => [p.text, p.mark])).toEqual([['තත්ර ඛො ', false], ['භගවා', true], [' භික්ඛූ', false]])
})

test('Pali gets joined letters, and marking still covers the whole word', () => {
  const pieces = richPieces('තත්ර ඛො', { pali: true, terms: ['තත්ර'], fold: false })
  expect(pieces.map((p) => [p.text, p.mark])).toEqual([['තත්\u200dර', true], [' ඛො', false]])
  expect(richPieces('තත්ර', { pali: false, terms: [], fold: false })[0]!.text).toBe('තත්ර')
})

test('sound-alike marking, and a word beginning', () => {
  const fold = richPieces('නමො තස්ස භගවතො', { pali: false, terms: ['බගවතෝ'], fold: true })
  expect(fold.filter((p) => p.mark).map((p) => p.text)).toEqual(['භගවතො'])
  const prefix = richPieces('භගවතො', { pali: false, terms: ['භගව'], fold: false })
  expect(prefix.filter((p) => p.mark).map((p) => p.text)).toEqual(['භගවතො'])
})

test('no character is lost or added, and line breaks stay', () => {
  const raw = 'නමො තස්ස **භගවතො** අරහතො{2}\nසම්මාසම්බුද්ධස්ස'
  const text = richPieces(raw, { pali: false, terms: ['අරහතො', 'නමො'], fold: false }).map((p) => p.text).join('')
  expect(text).toBe('නමො තස්ස භගවතො අරහතො\nසම්මාසම්බුද්ධස්ස')
  expect(richPieces('', NONE)).toEqual([])
})

test('the mode button goes round all six modes', () => {
  const seen = ['apz']
  for (let i = 0; i < 6; i++) seen.push(nextMode(seen.at(-1) as 'apz'))
  expect(new Set(seen).size).toBe(6)
  expect(seen[6]).toBe('apz')
})

test('printed page numbers: Pali page, and the facing page for the formal Sinhala', () => {
  expect(pageNumbers('pali', 4)).toEqual([4])
  expect(pageNumbers('sinh', 4)).toEqual([5])
  expect(pageNumbers('pali+sinh', 4)).toEqual([4, 5])
  expect(pageNumbers('apz', 4)).toEqual([4])        // the simple text has no printed page; the Pali page is the reference
  expect(pageNumbers('pali+apz', 4)).toEqual([4])
  expect(pageNumbers('apz+sinh', 4)).toEqual([5])
  expect(pageNumbers('pali', 0)).toEqual([])
})

test('the reader list: a page line whenever the printed page changes, then the paragraphs', async () => {
  const db = fixtureDb()
  const node = (await getNodeByKey(db, 'dn-1#2'))!
  const entries = await getEntries(db, node)
  const items = readerItems(entries, 'pali')
  expect(items.filter((i) => i.kind === 'entry')).toHaveLength(entries.length)
  expect(items[0]!.kind).toBe('page')
  const pages = items.filter((i) => i.kind === 'page')
  expect(pages).toHaveLength(new Set(entries.map((e) => `${e.file}:${e.pageNum}`)).size)
  expect(new Set(items.map((i) => i.key)).size).toBe(items.length)
  for (const item of items) if (item.kind === 'entry') expect(item.texts.length).toBeGreaterThan(0)

  expect(itemIndexOfPos(items, 'dn-1:1:0')).toBe(items.findIndex((i) => i.kind === 'entry' && i.entry.pageIdx === 1 && i.entry.entryIdx === 0))
  expect(itemIndexOfPos(items, 'dn-1:9:9')).toBe(0)
  expect(itemIndexOfPos(items, undefined)).toBe(0)
  expect(itemIndexOfPos([], 'dn-1:1:0')).toBe(0)
})

test('reader links carry the place and the words to mark, and come back unchanged', () => {
  const href = readerHref('dn-1#2', { pos: 'dn-1:1:0', terms: ['භගවා', 'තත්ර'], fold: true })
  expect(href.pathname).toBe('/read/[nodeKey]')
  expect(parseReaderParams(href.params)).toEqual({ nodeKey: 'dn-1#2', pos: 'dn-1:1:0', terms: ['භගවා', 'තත්ර'], fold: true })
  expect(parseReaderParams(readerHref('kn-dhp#2').params)).toEqual({ nodeKey: 'kn-dhp#2', pos: undefined, terms: [], fold: false })
})

test('reader link values that someone typed or damaged do no harm', () => {
  expect(parseReaderParams({ nodeKey: ['a', 'b'], pos: 'not a place', terms: ',,', fold: 'yes' })).toEqual({ nodeKey: 'a', pos: undefined, terms: [], fold: false })
  expect(parseReaderParams({})).toEqual({ nodeKey: '', pos: undefined, terms: [], fold: false })
  expect(parseReaderParams({ nodeKey: 'x', terms: Array(50).fill('ක').join(',') }).terms.length).toBeLessThanOrEqual(20)
})

test('links never carry a # sign, which an address would cut off', () => {
  expect(readerHref('dn-1#2').params.nodeKey).toBe('dn-1~2')
  expect(libraryHref('kn-dhp#1')).toEqual({ pathname: '/library/[nodeKey]', params: { nodeKey: 'kn-dhp~1' } })
  expect(parseLibraryKey('kn-dhp~1')).toBe('kn-dhp#1')
  expect(parseLibraryKey(['dn', 'x'])).toBe('dn')
  expect(parseLibraryKey(undefined)).toBe('')
  expect(parseReaderParams({ nodeKey: 'dn-1#2' }).nodeKey).toBe('dn-1#2') // an old link with # still works
})

test('a node that is too large to read in one piece opens with its own text only', async () => {
  const db = fixtureDb()
  const book = (await getNodeByKey(db, 'dn-1#1'))!            // 8 paragraphs with everything under it
  const all = await getReaderEntries(db, book)
  expect(all.whole).toBe(true)
  expect(all.entries).toHaveLength(8)

  const own = await getReaderEntries(db, book, 3)              // pretend the limit is 3 paragraphs
  expect(own.whole).toBe(false)
  expect(own.entries.length).toBeGreaterThan(0)
  expect(own.entries.every((entry) => entry.nodeId === book.id)).toBe(true)

  const sutta = (await getNodeByKey(db, 'dn-1#2'))!            // no parts under it: always whole, whatever the size
  expect((await getReaderEntries(db, sutta, 1)).whole).toBe(true)
  expect((await getReaderEntries(db, sutta, 1)).entries).toHaveLength((await getEntries(db, sutta)).length)
})

test('the saved place follows the reader to where the scrolling stops', () => {
  vi.useFakeTimers()
  try {
    const saved: string[] = []
    const saver = new PlaceSaver((pos) => saved.push(pos), 1000)
    saver.note('a:0:1')
    saver.note('a:0:2')
    saver.note('a:0:9')                                        // a fast scroll passes many paragraphs
    expect(saved).toEqual([])
    vi.advanceTimersByTime(1000)
    expect(saved).toEqual(['a:0:9'])                           // the last one, once
    vi.advanceTimersByTime(5000)
    expect(saved).toEqual(['a:0:9'])
    saver.note('a:0:9')                                        // the same place is not written again
    vi.advanceTimersByTime(1000)
    expect(saved).toEqual(['a:0:9'])
    saver.note('a:1:0')
    saver.flush()                                              // leaving the screen writes at once
    expect(saved).toEqual(['a:0:9', 'a:1:0'])
    vi.advanceTimersByTime(5000)
    expect(saved).toEqual(['a:0:9', 'a:1:0'])
    saver.flush()
    expect(saved).toEqual(['a:0:9', 'a:1:0'])
  } finally {
    vi.useRealTimers()
  }
})

test('the paragraph at the top of the screen, from what the list reports', async () => {
  const db = fixtureDb()
  const items = readerItems(await getEntries(db, (await getNodeByKey(db, 'dn-1#2'))!), 'pali')
  const tokens = items.map((item, index) => ({ item, index }))
  expect(items[0]!.kind).toBe('page')
  expect(topEntryKey([tokens[3]!, tokens[0]!, tokens[1]!, tokens[2]!])).toBe(items[1]!.key) // lowest paragraph wins, page lines do not count
  expect(topEntryKey([tokens[0]!])).toBeNull()
  expect(topEntryKey([])).toBeNull()
  expect(topEntryKey([{ item: undefined, index: 7 }, { item: null, index: null }])).toBeNull() // a late report for a row that is gone
})
