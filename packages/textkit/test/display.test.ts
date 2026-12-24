import { expect, test } from 'vitest'
import { displayPali, findRanges, wordsWithOffsets } from '../src/index.ts'

test('displayPali joins ra and ya', () => {
  expect(displayPali('බ්රහ්මජාලසුත්තං')).toBe('බ්\u200dරහ්මජාලසුත්තං')
  expect(displayPali('අය්යො')).toBe('අය්\u200dයො')
  expect(displayPali('ධම්මං')).toBe('ධම්මං')
})

test('displayPali does not add a second joiner', () => {
  expect(displayPali('බ්\u200dරහ්ම')).toBe('බ්\u200dරහ්ම')
})

test('wordsWithOffsets keeps raw positions through markup', () => {
  const raw = 'එකල **උදායී** තෙම'
  const w = wordsWithOffsets(raw)
  expect(w.map((x) => x.word)).toEqual(['එකල', 'උදායී', 'තෙම'])
  expect(raw.slice(w[1]!.start, w[1]!.end)).toBe('උදායී')
})

test('wordsWithOffsets: joiners stay inside the word, footnote pointers and $$ stay outside', () => {
  const raw = 'ශ්\u200dරී ධම්මො{12} $$ච$$ __යථා__'
  const w = wordsWithOffsets(raw)
  expect(w.map((x) => x.word)).toEqual(['ශ්රී', 'ධම්මො', 'ච', 'යථා'])
  expect(raw.slice(w[0]!.start, w[0]!.end)).toBe('ශ්\u200dරී')
  expect(raw.slice(w[1]!.start, w[1]!.end)).toBe('ධම්මො')
  expect(raw.slice(w[3]!.start, w[3]!.end)).toBe('යථා')
})

test('wordsWithOffsets of text with no words', () => {
  expect(wordsWithOffsets('')).toEqual([])
  expect(wordsWithOffsets(' ** {1} . ')).toEqual([])
})

test('findRanges: exact, prefix and folded', () => {
  const raw = 'නමො තස්ස භගවතො'
  expect(findRanges(raw, ['තස්ස'], { fold: false, prefix: false })).toEqual([[4, 8]])
  expect(findRanges(raw, ['භග'], { fold: false, prefix: true })).toEqual([[9, 14]])
  expect(findRanges(raw, ['බගවතො'], { fold: true, prefix: false })).toEqual([[9, 14]])
  expect(findRanges(raw, ['බුද්ධ'], { fold: false, prefix: false })).toEqual([])
})

test('findRanges: several terms, every occurrence, empty terms ignored', () => {
  const raw = 'ධම්මං සරණං ධම්මං'
  expect(findRanges(raw, ['ධම්මං', '', 'සරණං'], { fold: false, prefix: false })).toEqual([[0, 5], [6, 10], [11, 16]])
  expect(findRanges(raw, [], { fold: false, prefix: true })).toEqual([])
  expect(findRanges(raw, [''], { fold: false, prefix: true })).toEqual([])
})
