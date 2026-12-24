import { expect, test } from 'vitest'
import { parseMarkup } from '../src/index.ts'

test('parseMarkup splits bold runs and footnote pointers', () => {
  expect(parseMarkup('එකල **උදායී** තෙම{1} කීය')).toEqual([
    { text: 'එකල ', bold: false }, { text: 'උදායී', bold: true },
    { text: ' තෙම', bold: false }, { text: '', bold: false, footnote: '1' }, { text: ' කීය', bold: false },
  ])
})

test('parseMarkup marks underlined runs and hides the dollar markers', () => {
  expect(parseMarkup('ථුසහොමං __කණහොමං__ තණ්ඩුල')).toEqual([
    { text: 'ථුසහොමං ', bold: false }, { text: 'කණහොමං', bold: false, underline: true }, { text: ' තණ්ඩුල', bold: false },
  ])
  expect(parseMarkup('1. පඨමභූමි $$ - අරියසච්ච$$')).toEqual([{ text: '1. පඨමභූමි  - අරියසච්ච', bold: false }])
})

test('parseMarkup keeps plain text and a star footnote pointer', () => {
  expect(parseMarkup('')).toEqual([])
  expect(parseMarkup('වග්ගො පඨමො.{*}')).toEqual([
    { text: 'වග්ගො පඨමො.', bold: false }, { text: '', bold: false, footnote: '*' },
  ])
})
