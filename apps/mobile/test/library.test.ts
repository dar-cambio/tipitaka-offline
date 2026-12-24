import { expect, test } from 'vitest'
import { READER_LIMIT, displayTitle, findEntryByPos, getBreadcrumb, getChildren, getEntries, getFootnotes, getNeighbours, getNodeByKey, getPackInfo, getRoots, getTopicSuttas, getTopics, opensReader, posOf, textsFor } from '../src/core/library.ts'
import type { EntryRow, NodeRow } from '../src/core/library.ts'
import { FIX, fixtureDb } from './helpers.ts'

const db = fixtureDb()

test('tree', async () => {
  const roots = await getRoots(db)
  expect(roots.map((r) => r.key)).toEqual(['dn', 'mn', 'sn', 'an', 'kn'])
  const dn = roots[0]!
  const kids = await getChildren(db, dn.id)
  expect(kids[0]!.key).toBe('dn-1#1')
  const sutta = (await getNodeByKey(db, 'dn-1#2'))!
  expect((await getBreadcrumb(db, sutta.id)).map((n) => n.key)).toEqual(['dn', 'dn-1#1', 'dn-1#2'])
  expect((await getNeighbours(db, sutta)).next!.key).toBe('dn-1-3#1')
})

test('a node row has its titles, its range and the number of its children', async () => {
  const chapter = (await getNodeByKey(db, 'dn-1#1'))!
  expect(chapter).toEqual({
    id: 6, key: 'dn-1#1', parentId: 1, collection: 'dn', level: 5, titlePali: 'සීලක්ඛන්ධවග්ගො', titleSinh: 'සීලස්කන්ධ වර්ගය',
    titleApz: 'සීලක්ඛන්ධ වර්ගය', firstEntry: 1, subtreeLast: 8, childCount: 2,
  })
  expect((await getRoots(db))[1]).toMatchObject({ key: 'mn', firstEntry: null, subtreeLast: null, childCount: 0 })
  expect(await getNodeByKey(db, 'no-such-key')).toBeNull()
})

test('neighbours: none before the first sutta, none after the last, never from another collection', async () => {
  const first = (await getNodeByKey(db, 'dn-1#2'))!
  const last = (await getNodeByKey(db, 'dn-1-3#1'))!
  expect((await getNeighbours(db, first)).prev).toBeNull()
  expect(await getNeighbours(db, last)).toMatchObject({ prev: { key: 'dn-1#2' }, next: null })
})

test('entries of a sutta, in order, starting with its heading', async () => {
  const e = await getEntries(db, (await getNodeByKey(db, 'dn-1#2'))!)
  expect(e[0]!.type).toBe('heading')
  expect(e.map((x) => x.id)).toEqual([2, 3, 4, 5])
  expect(e[3]).toMatchObject({ file: 'dn-1', pageIdx: 1, entryIdx: 1, pageNum: 4, type: 'gatha', typeSinh: 'paragraph', level: 1, nodeId: 7 })
  expect(posOf(e[3]!)).toBe('dn-1:1:1')
})

test('entries of a chapter include the suttas below it; a collection with no text gives none', async () => {
  expect((await getEntries(db, (await getNodeByKey(db, 'dn-1#1'))!)).map((x) => x.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  expect(await getEntries(db, (await getNodeByKey(db, 'mn'))!)).toEqual([])
})

test('a saved position that no longer exists gives null', async () => {
  expect(await findEntryByPos(db, 'dn-1:0:2')).not.toBeNull()
  expect((await findEntryByPos(db, 'dn-1:0:2'))!.id).toBe(3)
  expect(await findEntryByPos(db, 'dn-1:99:0')).toBeNull()
  expect(await findEntryByPos(db, 'rubbish')).toBeNull()
  expect(await findEntryByPos(db, 'dn-1:0:2; DROP TABLE entry')).toBeNull()
})

test('textsFor falls back when a text is empty', () => {
  const e = { type: 'gatha', typeSinh: 'paragraph', pali: 'P', sinh: 'S', apz: '' } as EntryRow
  expect(textsFor(e, 'apz')).toEqual([{ column: 'sinh', text: 'S', type: 'paragraph', fallback: true }])
  expect(textsFor({ ...e, sinh: '' }, 'apz')).toEqual([{ column: 'pali', text: 'P', type: 'gatha', fallback: true }])
  expect(textsFor({ ...e, apz: 'A' }, 'pali+apz')).toEqual([
    { column: 'pali', text: 'P', type: 'gatha', fallback: false }, { column: 'apz', text: 'A', type: 'paragraph', fallback: false }])
  expect(textsFor({ ...e, pali: '', sinh: '' }, 'apz')).toEqual([])
})

test('textsFor: every mode, and two-text modes with a gap', () => {
  const e = { type: 'gatha', typeSinh: 'paragraph', pali: 'P', sinh: 'S', apz: 'A' } as EntryRow
  const columns = (entry: EntryRow, mode: Parameters<typeof textsFor>[1]) => textsFor(entry, mode).map((t) => t.column + (t.fallback ? '*' : ''))
  expect(columns(e, 'apz')).toEqual(['apz'])
  expect(columns(e, 'sinh')).toEqual(['sinh'])
  expect(columns(e, 'pali')).toEqual(['pali'])
  expect(columns(e, 'pali+sinh')).toEqual(['pali', 'sinh'])
  expect(columns(e, 'apz+sinh')).toEqual(['apz', 'sinh'])
  expect(columns({ ...e, sinh: '' }, 'sinh')).toEqual(['apz*'])
  expect(columns({ ...e, pali: '' }, 'pali')).toEqual(['sinh*'])
  expect(columns({ ...e, apz: '' }, 'pali+apz')).toEqual(['pali'])       // the empty one is left out
  expect(columns({ ...e, pali: '', apz: '' }, 'pali+apz')).toEqual(['sinh*']) // both empty: one fallback
  expect(columns({ ...e, apz: '  \n' }, 'apz')).toEqual(['sinh*'])        // only spaces counts as empty
})

test('footnotes of a page', async () => {
  expect(await getFootnotes(db, 'dn-1', 0, 'pali')).toEqual([{ seq: 0, text: '1. අද්ධානමග්ගප්පටිපන්නො - මජසං.' }])
  expect(await getFootnotes(db, 'dn-1', 0, 'sinh')).toEqual([])
})

test('a node opens the reader when it is small enough, otherwise its list of children', () => {
  const node = (over: Partial<NodeRow>) => ({ firstEntry: 1, subtreeLast: 10, childCount: 3, ...over }) as NodeRow
  expect(opensReader(node({}))).toBe(true)
  expect(opensReader(node({ subtreeLast: READER_LIMIT }))).toBe(true)
  expect(opensReader(node({ subtreeLast: READER_LIMIT + 1 }))).toBe(false)
  expect(opensReader(node({ subtreeLast: 100000, childCount: 0 }))).toBe(true) // nothing to list, so read it
  expect(opensReader(node({ firstEntry: null, subtreeLast: 8 }))).toBe(false)  // a collection
  expect(opensReader(node({ firstEntry: null, subtreeLast: null, childCount: 0 }))).toBe(false) // an empty collection
})

test('display title: Sinhala first; a title that is only a number takes the name from the simple-Sinhala heading', () => {
  const node = (titlePali: string, titleSinh: string, titleApz: string) => ({ titlePali, titleSinh, titleApz }) as NodeRow
  expect(displayTitle(node('බ්රහ්මජාලසුත්තං', 'බ්‍රහ්මජාල සූත්‍රය', 'බ්‍රහ්මජාල සූත්‍රය'))).toEqual({ main: 'බ්‍රහ්මජාල සූත්‍රය', pali: 'බ්‍රහ්මජාලසුත්තං' })
  expect(displayTitle(node('3. 2. 2. 5.', '3. 2. 2. 5.', '3. 2. 2. 5. කාලාම සූත්‍රය'))).toEqual({ main: '3. 2. 2. 5. කාලාම සූත්‍රය', pali: '' })
  expect(displayTitle(node('2. 1. 3. 5.', '2. 1. 3. 5.', '2. 1. 3. 5.'))).toEqual({ main: '2. 1. 3. 5.', pali: '' })
  expect(displayTitle(node('අම්බට්ඨසුත්තං', '', ''))).toEqual({ main: 'අම්බට්ඨසුත්තං', pali: '' })
})

test('topics', async () => {
  const topics = await getTopics(db); expect(topics[0]).toMatchObject({ slug: FIX.topicSlug, count: FIX.topicCount })
  expect((await getTopicSuttas(db, FIX.topicSlug)).map(n => n.key)).toEqual(FIX.topicNodeKeys)
  expect(await getTopicSuttas(db, 'no-such-topic')).toEqual([])
})

test('a topic has both titles, and its suttas carry their note', async () => {
  const [topic] = await getTopics(db)
  expect(topic).toEqual({ slug: 'views', titleSi: 'දෘෂ්ටි', titleEn: expect.any(String), count: 1 })
  const [sutta] = await getTopicSuttas(db, 'views')
  expect(sutta).toMatchObject({ key: 'dn-1#2', noteSi: 'දෘෂ්ටි හැට දෙක', collection: 'dn' })
  expect(sutta!.firstEntry).not.toBeNull()
})

test('what the pack says about itself', async () => {
  const info = await getPackInfo(db)
  expect(info.schemaVersion).toBe(1)
  expect(info.sourceCommit).toMatch(/\S/)
  expect(info.entryCount).toBeGreaterThan(0)
})
