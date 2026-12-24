import { expect, test } from 'vitest'
import { readSource } from '../src/source.ts'
import { buildNodes } from '../src/tree.ts'
import { FIXTURES, SUTTA_SCOPE } from './paths.ts'

const { nodes, nodeOfEntry } = buildNodes(readSource(FIXTURES, SUTTA_SCOPE))
const byKey = (k: string) => nodes.find((n) => n.key === k)!

test('roots, keys and parents', () => {
  expect(nodes.slice(0, 5).map((n) => n.key)).toEqual(['dn', 'mn', 'sn', 'an', 'kn'])
  expect(nodes.slice(0, 5).every((n) => n.parentId === null && n.level === 9 && n.file === null)).toBe(true)
  expect(byKey('dn')).toMatchObject({ titlePali: 'දීඝනිකායො', titleSinh: 'දීඝ නිකාය' })
  expect(byKey('dn-1#1').parentId).toBe(byKey('dn').id) // level 5 under the root
  expect(byKey('dn-1#2').parentId).toBe(byKey('dn-1#1').id) // level 3 under level 5
  expect(byKey('dn-1-3#1').parentId).toBe(byKey('dn-1#1').id) // parent found in the previous file
  expect(byKey('kn-dhp#1').parentId).toBe(byKey('kn').id) // never under a dn heading
  expect(byKey('kn-dhp#2').parentId).toBe(byKey('kn-dhp#1').id)
})

test('node ids are unique and follow reading order', () => {
  expect(nodes.map((n) => n.id)).toEqual(nodes.map((_, i) => i + 1))
  expect(nodes.map((n) => n.key).slice(5)).toEqual(['dn-1#1', 'dn-1#2', 'dn-1-3#1', 'kn-dhp#1', 'kn-dhp#2'])
})

test('seq counts siblings from 0', () => {
  expect(byKey('dn-1#2').seq).toBe(0)
  expect(byKey('dn-1-3#1').seq).toBe(1)
  expect(byKey('dn-1#1').seq).toBe(0)
  expect(byKey('kn-dhp#1').seq).toBe(0)
})

test('titles come from the heading without markup or footnote pointers', () => {
  expect(byKey('dn-1#2')).toMatchObject({ titlePali: 'බ්රහ්මජාලසුත්තං', titleSinh: 'බ්\u200dරහ්මජාල සූත්\u200dරය', level: 3, file: 'dn-1', collection: 'dn' })
  expect(byKey('kn-dhp#2').titlePali).toBe('යමකවග්ගො')
})

test('entries belong to the heading above them', () => {
  expect(nodeOfEntry.get('dn-1:0:0')).toBe(byKey('dn-1#1').id)
  expect(nodeOfEntry.get('dn-1:0:1')).toBe(byKey('dn-1#2').id)
  expect(nodeOfEntry.get('dn-1:0:2')).toBe(byKey('dn-1#2').id)
  expect(nodeOfEntry.get('dn-1:1:1')).toBe(byKey('dn-1#2').id)
})

test('text before the first heading of a file belongs to that first heading', () => {
  expect(nodeOfEntry.get('dn-1-3:0:0')).toBe(byKey('dn-1-3#1').id)
})

test('every entry has a node', () => {
  const files = readSource(FIXTURES, SUTTA_SCOPE)
  const total = files.reduce((sum, f) => sum + f.entries.length, 0)
  expect(nodeOfEntry.size).toBe(total)
})

test('a file with no heading at all is refused', () => {
  expect(() => buildNodes([{ name: 'dn-9', collection: 'dn', bookId: 10, footnotes: [], entries: [
    { pageIdx: 0, entryIdx: 0, pageNum: 2, type: 'paragraph', sinhType: 'paragraph', level: 0, pali: 'x', sinh: '', apz: '' },
  ] }])).toThrow(/dn-9.*no heading/)
})

function fileOf(name: string, headings: [level: number, title: string][]) {
  return {
    name, collection: name.slice(0, 2) as 'sn', bookId: 17, footnotes: [],
    entries: headings.map(([level, title], entryIdx) => ({
      pageIdx: 0, entryIdx, pageNum: 2, type: 'heading' as const, sinhType: 'heading' as const, level, pali: title, sinh: title, apz: title,
    })),
  }
}

test('a top-level file starts under its collection even when the book before used higher levels', () => {
  const placed = buildNodes([
    fileOf('sn-3', [[5, 'ඛන්ධකවග්ගො'], [4, '1. ඛන්ධසංයුත්තං']]),
    fileOf('sn-3-2', [[4, '2. රාධසංයුත්තං']]),
    fileOf('sn-4', [[4, 'සළායතනවග්ගො'], [3, '1. සළායතනසංයුත්තං']]),
  ])
  const key = (k: string) => placed.nodes.find((n) => n.key === k)!
  expect(key('sn-3-2#1').parentId).toBe(key('sn-3#1').id) // a continuation file keeps its parent
  expect(key('sn-4#1').parentId).toBe(key('sn').id) // not nested under ඛන්ධකවග්ගො
  expect(key('sn-4#2').parentId).toBe(key('sn-4#1').id)
  expect(key('sn-4#1').seq).toBe(1)
})
