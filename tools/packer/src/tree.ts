import type { Collection, SourceFile } from './source.ts'

export interface PackNode {
  id: number
  /** Stable name: a collection ("dn") or "<file>#<n>" for the n-th heading of a file. */
  key: string
  parentId: number | null
  collection: string
  file: string | null
  level: number
  /** Position among the children of the same parent, from 0. */
  seq: number
  titlePali: string
  titleSinh: string
  /** Title from the simple-Sinhala heading. Where the other two hold only a number, this one often has the name. */
  titleApz: string
}

export interface Placed {
  nodes: PackNode[]
  /** Key: `${file}:${pageIdx}:${entryIdx}`. Value: node id. */
  nodeOfEntry: Map<string, number>
}

const ROOT_LEVEL = 9
const ROOTS: { key: Collection; titlePali: string; titleSinh: string }[] = [
  { key: 'dn', titlePali: 'දීඝනිකායො', titleSinh: 'දීඝ නිකාය' },
  { key: 'mn', titlePali: 'මජ්ඣිමනිකායො', titleSinh: 'මජ්ඣිම නිකාය' },
  { key: 'sn', titlePali: 'සංයුත්තනිකායො', titleSinh: 'සංයුත්ත නිකාය' },
  { key: 'an', titlePali: 'අඞ්ගුත්තරනිකායො', titleSinh: 'අංගුත්තර නිකාය' },
  { key: 'kn', titlePali: 'ඛුද්දකනිකායො', titleSinh: 'ඛුද්දක නිකාය' },
]

const MARKUP = /\*\*|__|\$\$|\{[^}]{0,4}\}/g
/** A heading as a list label: markup signs and footnote pointers removed. */
const toTitle = (heading: string) => heading.replace(MARKUP, '').replace(/\s+/g, ' ').trim()

/**
 * Turn headings into a tree and say which node every entry belongs to.
 * A heading hangs under the nearest earlier heading of its collection with a higher level,
 * also across continuation files; with none, under the collection itself.
 */
export function buildNodes(files: SourceFile[]): Placed {
  const nodes: PackNode[] = []
  const nodeOfEntry = new Map<string, number>()
  const childCount = new Map<number, number>()
  const open = new Map<string, PackNode[]>() // per collection: the chain of open headings

  const add = (node: Omit<PackNode, 'id' | 'seq'>): PackNode => {
    const seq = node.parentId === null ? nodes.length : (childCount.get(node.parentId) ?? 0)
    if (node.parentId !== null) childCount.set(node.parentId, seq + 1)
    const created = { ...node, id: nodes.length + 1, seq }
    nodes.push(created)
    return created
  }

  for (const root of ROOTS) {
    open.set(root.key, [add({ ...root, titleApz: root.titleSinh, parentId: null, collection: root.key, file: null, level: ROOT_LEVEL })])
  }

  for (const file of files) {
    const chain = open.get(file.collection)
    if (!chain) throw new Error(`${file.name}: unknown collection "${file.collection}"`)
    // A file named <collection>-<book> opens a new top-level unit. Heading levels are not
    // consistent between books, so the open chain of the book before must not capture it.
    if (file.name.split('-').length === 2) chain.length = 1
    let headingCount = 0
    let current: PackNode | null = null
    const beforeFirstHeading: string[] = []

    for (const entry of file.entries) {
      const pos = `${file.name}:${entry.pageIdx}:${entry.entryIdx}`
      if (entry.type === 'heading') {
        while (chain.length > 1 && chain[chain.length - 1]!.level <= entry.level) chain.pop()
        headingCount += 1
        current = add({
          key: `${file.name}#${headingCount}`,
          parentId: chain[chain.length - 1]!.id,
          collection: file.collection,
          file: file.name,
          level: entry.level,
          titlePali: toTitle(entry.pali),
          titleSinh: toTitle(entry.sinh),
          titleApz: toTitle(entry.apz),
        })
        chain.push(current)
        for (const earlier of beforeFirstHeading.splice(0)) nodeOfEntry.set(earlier, current.id)
      }
      if (current) nodeOfEntry.set(pos, current.id)
      else beforeFirstHeading.push(pos)
    }
    if (headingCount === 0) throw new Error(`${file.name}: no heading in this file, its text cannot be placed`)
  }

  return { nodes, nodeOfEntry }
}
