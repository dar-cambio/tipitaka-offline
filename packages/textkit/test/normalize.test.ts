import { expect, test } from 'vitest'
import { foldSpelling, normalizeExact } from '../src/index.ts'

// \u200d is the zero-width joiner that Sinhala keyboards add for rakaransaya and yansaya.
test('normalizeExact removes markup, joiners and punctuation', () => {
  expect(normalizeExact('**බ්\u200dරහ්මජාල** සූත්\u200dරය{1}.')).toBe('බ්රහ්මජාල සූත්රය')
  expect(normalizeExact('මෛත්\u200dරී')).toBe('මෛත්රී')
  expect(normalizeExact('Dhamma, 12!')).toBe('dhamma 12')
  expect(normalizeExact('  ')).toBe('')
})

test('foldSpelling makes chanting-book and BJT spellings equal', () => {
  expect(foldSpelling('නමෝ තස්ස භගවතෝ අරහතෝ')).toBe('නමො තස බගවතො අරහතො')
  expect(foldSpelling('නමො තස්ස භගවතො අරහතො')).toBe('නමො තස බගවතො අරහතො')
  expect(foldSpelling('ස්කන්ධය')).toBe(foldSpelling('ස්කන්දය'))
  expect(foldSpelling('නිර්වාණය')).toBe('නිර්වනය')
  expect(foldSpelling('සතිපට්ඨාන')).toBe('සතිපටන')
})

test('the nasal written as ඞ් or as ං folds to the same text', () => {
  expect(foldSpelling('සඞ්ඝ')).toBe(foldSpelling('සංඝ'))
  expect(foldSpelling('මඞ්ගලසුත්තං')).toBe(foldSpelling('මංගලසුත්තං'))
  expect(foldSpelling('අඞ්ගුලිමාල')).toBe(foldSpelling('අංගුලිමාල'))
  expect(foldSpelling('සඞ්ඛාරා')).toBe(foldSpelling('සංඛාරා'))
})
