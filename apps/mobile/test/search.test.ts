import { expect, test } from 'vitest'
import { editDistance, search } from '../src/core/search.ts'
import { FIX, fixtureDb } from './helpers.ts'

const db = fixtureDb()

test('exact word', async () => {
  const r = await search(db, FIX.wordInDn1)
  expect(r.stage).toBe('exact')
  expect(r.hits[0]!.nodeKey).toBe('dn-1#2')
  expect(r.hits[0]!.snippet.slice(...r.hits[0]!.ranges[0]!)).toContain(FIX.wordInDn1)
})

test('a hit says where it is and how to highlight it in the reader', async () => {
  const hit = (await search(db, FIX.wordInDn1)).hits[0]!
  expect(hit).toMatchObject({
    nodeId: 7, nodeKey: 'dn-1#2', titlePali: 'බ්රහ්මජාලසුත්තං', titleSinh: 'බ්‍රහ්මජාල සූත්‍රය', collection: 'dn',
    pos: 'dn-1:1:0', column: 'pali', hitsInNode: 1, terms: [FIX.wordInDn1], fold: false,
  })
})

test('chanting-book spelling is found by the forgiving stage', async () => {
  const r = await search(db, FIX.longVowelPhrase, { phrase: true })
  expect(r.stage).toBe('forgiving')
  expect(r.hits).toHaveLength(1)
  expect(r.hits[0]).toMatchObject({ nodeKey: 'dn-1#2', pos: 'dn-1:1:1', fold: true })
  expect(r.hits[0]!.ranges.length).toBe(4) // all four words are marked although their spelling differs
})

test('a common name comes first', async () => {
  const r = await search(db, 'බ්‍රහ්මජාල සූත්‍රය')
  expect(r.stage).toBe('name')
  expect(r.hits[0]!.nodeKey).toBe('dn-1#2')
  expect(r.hits.filter((h) => h.nodeKey === 'dn-1#2')).toHaveLength(1) // the same sutta is not listed twice
})

test('a name typed in Latin letters, in part, or in another spelling', async () => {
  expect((await search(db, 'brahmajala')).hits[0]).toMatchObject({ nodeKey: 'dn-1#2', pos: 'dn-1:0:1', snippet: '', ranges: [] })
  expect((await search(db, 'Brahmajala Sutta')).stage).toBe('name')
  expect((await search(db, 'බ්‍රහ්මජාල')).stage).toBe('name')
  expect((await search(db, 'බ්‍රහ්මජල සුත්‍රය')).stage).toBe('name') // short vowels
  expect((await search(db, 'br')).stage).toBe('none')                // too short to be a name
})

test('Singlish goes through the candidates', async () => {
  const r = await search(db, 'brahmajalasuttam', { singlish: async () => ['බ්රහ්මජාලසුත්තං', 'නැතිවචනය'] })
  expect(r.understoodAs).toEqual(['බ්රහ්මජාලසුත්තං'])
  expect(r.hits.length).toBeGreaterThan(0)
  expect(r.stage).toBe('exact')
})

test('Singlish with two words needs both; a word with no known candidate is left out', async () => {
  const words: Record<string, string[]> = { bhagava: ['භගවා', 'බගවා'], amantesi: ['ආමන්තෙසි'], verani: ['වෙරානි'], xyz: ['නැතිවචනය'] }
  const singlish = async (latin: string) => words[latin] ?? []
  const both = await search(db, 'bhagava amantesi', { singlish })
  expect(both.understoodAs).toEqual(['භගවා', 'ආමන්තෙසි'])
  expect(both.hits.map((h) => h.pos)).toEqual(['dn-1:1:0'])
  expect((await search(db, 'bhagava verani', { singlish })).hits).toEqual([]) // never in one paragraph
  expect((await search(db, 'bhagava xyz', { singlish })).understoodAs).toEqual(['භගවා'])
  expect((await search(db, 'xyz', { singlish })).stage).toBe('none')
  expect((await search(db, 'bhagava')).stage).toBe('none') // no converter given
})

test('Singlish: "ai" is also tried as "ei", the way the converter writes that vowel', async () => {
  const asked: string[] = []
  const singlish = async (latin: string) => (asked.push(latin), latin === 'sammanteidha' ? ['සම්මන්තීධ'] : [])
  const r = await search(db, 'sammantaidha', { singlish })
  expect(asked).toEqual(['sammantaidha', 'sammanteidha'])
  expect(r.hits.map((h) => h.nodeKey)).toEqual(['kn-dhp#2'])
})

test('Singlish: when no candidate is spelled as in the text, sound-alike spellings are tried', async () => {
  const r = await search(db, 'bagava', { singlish: async () => ['බගවා', 'බගව'] }) // the text has භගවා
  expect(r.textStage).toBe('forgiving')
  expect(r.understoodAs).toEqual(['බගවා', 'බගව'])
  expect(r.hits[0]).toMatchObject({ nodeKey: 'dn-1#2', fold: true })
  expect(r.hits[0]!.ranges.length).toBeGreaterThan(0)
})

test('with hardly any result, more common look-alike words are offered too', async () => {
  const r = await search(db, 'භගවතා') // not in the text; sound-alike finds one paragraph
  expect(r.hits.length).toBe(1)
  expect(r.suggestions).toContain('භගවා')
})

test('several paragraphs of one sutta are one result with a count', async () => {
  // Two paragraphs hold භගවා. That is fewer than three, so sound-alike spellings are added: භගවතො in a third paragraph.
  const r = await search(db, 'භගවා')
  expect(r.stage).toBe('exact')
  expect(r.totalEntries).toBe(3)
  expect(r.hits).toHaveLength(1)
  expect(r.hits[0]).toMatchObject({ nodeKey: 'dn-1#2', hitsInNode: 3, fold: false })
})

test('a question finds paragraphs that hold any of its words', async () => {
  const r = await search(db, 'භගවා වෙරානි කෙසේද සම්මන්ති')
  expect(r.stage).toBe('question')
  expect(r.hits.map((h) => h.nodeKey).sort()).toEqual(['dn-1#2', 'kn-dhp#2'])
})

test('a typing slip gives suggestions, not an error', async () => {
  const r = await search(db, FIX.wordWithSlip)
  expect(r.stage).toBe('none')
  expect(r.suggestions).toContain(FIX.wordInDn1)
  expect(r.hits).toEqual([])
})

test('collections filter and odd input', async () => {
  expect((await search(db, FIX.wordInDn1, { collections: ['kn'] })).hits).toEqual([])
  expect((await search(db, FIX.wordInDn1, { collections: ['dn', 'kn'] })).hits).toHaveLength(1)
  expect((await search(db, 'බ්‍රහ්මජාල සූත්‍රය', { collections: ['kn'] })).hits).toEqual([])
  expect((await search(db, FIX.wordInDn1, { collections: ["x') OR 1=1 --"] })).hits).toEqual([])
  for (const s of ['', '"', '*', 'AND', '(((', 'ක']) expect((await search(db, s)).stage).toBe('none')
})

test('the text filter searches only the chosen texts and shows the snippet from them', async () => {
  expect((await search(db, FIX.wordInDn1, { columns: ['apz', 'sinh'] })).hits).toEqual([])
  const r = await search(db, 'අසන', { columns: ['sinh'] })
  expect(r.hits[0]).toMatchObject({ nodeKey: 'dn-1#2', column: 'sinh' })
  expect((await search(db, 'අසන')).hits[0]!.column).toBe('apz') // simple Sinhala is shown first when it has the word
})

test('a snippet is short, shows joined Pali letters, and its ranges lie inside it', async () => {
  const r = await search(db, 'තත්ර')
  const hit = r.hits[0]!
  expect(hit.snippet).toContain('තත්\u200dර')
  expect(hit.snippet.length).toBeLessThanOrEqual(170)
  for (const [start, end] of hit.ranges) {
    expect(start).toBeGreaterThanOrEqual(0)
    expect(end).toBeLessThanOrEqual(hit.snippet.length)
  }
  expect(hit.snippet.slice(...hit.ranges[0]!)).toBe('තත්\u200dර')
})

test('edit distance with a limit', () => {
  expect(editDistance('abc', 'abc', 2)).toBe(0)
  expect(editDistance('abc', 'abd', 2)).toBe(1)
  expect(editDistance('abc', 'bca', 2)).toBe(2)
  expect(editDistance('abc', 'xyz', 2)).toBeGreaterThan(2)
  expect(editDistance('abc', 'abcdefg', 2)).toBeGreaterThan(2)
  expect(editDistance('', 'ab', 2)).toBe(2)
})
