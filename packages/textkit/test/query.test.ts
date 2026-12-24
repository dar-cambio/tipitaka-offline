import { expect, test } from 'vitest'
import { buildQuery, stem } from '../src/index.ts'

test('exact: words are quoted and joined by AND', () => {
  expect(buildQuery('සතර සතිපට්ඨාන', 'exact')).toEqual(
    { table: 'fts', match: '"සතර" "සතිපට්ඨාන"', terms: ['සතර', 'සතිපට්ඨාන'] })
})

test('exact options', () => {
  expect(buildQuery('සතර සතිපට්ඨාන', 'exact', { phrase: true })!.match).toBe('"සතර සතිපට්ඨාන"')
  expect(buildQuery('මෛත්\u200dරි', 'exact', { prefix: true })!.match).toBe('"මෛත්රි"*')
  expect(buildQuery('ක්\u200dරෝධ ඉවසීම', 'exact', { near: 10 })!.match).toBe('NEAR("ක්රෝධ" "ඉවසීම", 10)')
  expect(buildQuery('මෛත්\u200dරී', 'exact', { columns: ['apz'] })!.match).toBe('{apz} : ("මෛත්රී")')
})

test('forgiving uses the folded table and folded words', () => {
  expect(buildQuery('නමෝ තස්ස භගවතෝ', 'forgiving', { phrase: true })).toEqual(
    { table: 'fts_fold', match: '"නමො තස බගවතො"', terms: ['නමො', 'තස', 'බගවතො'] })
})

test('question drops filler words, trims endings, joins by OR with prefix', () => {
  expect(buildQuery('කෝපය පාලනය කරගන්නේ කෙසේද', 'question')!.match).toBe('"කෝප"* OR "පාලන"*')
  expect(stem('මරණයට')).toBe('මරණ')
  expect(stem('දන්')).toBe('දන්') // never shorter than 3 characters
})

test('question does not repeat a word that two inputs stem to', () => {
  expect(buildQuery('මරණය මරණයට බිය', 'question')!.terms).toEqual(['මරණ', 'බිය'])
})

test('nothing to search for gives null', () => {
  for (const s of ['', '   ', 'ක', '"*()-'])
    for (const m of ['exact', 'forgiving', 'question'] as const) expect(buildQuery(s, m)).toBeNull()
  expect(buildQuery('ද ගැන සහ', 'question')).toBeNull() // only filler words
})

test('FTS syntax in the input is treated as plain text', () => {
  expect(buildQuery('"ධම්ම" AND (සංඝ) NEAR -බුද්ධ*', 'exact')!.match)
    .toBe('"ධම්ම" "and" "සංඝ" "near" "බුද්ධ"')
})

test('near and phrase with one word fall back to the plain word', () => {
  expect(buildQuery('ධම්ම', 'exact', { near: 5 })!.match).toBe('"ධම්ම"')
  expect(buildQuery('ධම්ම', 'exact', { phrase: true })!.match).toBe('"ධම්ම"')
})
