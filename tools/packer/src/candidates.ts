import type { DatabaseSync } from 'node:sqlite'
import { buildQuery, foldSpelling } from '@tipitaka/textkit'

export interface Candidate {
  key: string
  titlePali: string
  titleSinh: string
  /** Title of the node one step up, to tell same-named suttas apart. */
  parentTitle: string
  /** How many paragraphs of the node hold the words. 0 for a title match. */
  hits: number
}

interface NodeTitles { id: number; key: string; title_pali: string; title_sinh: string; parent_title: string | null }
const NODE_SQL = `SELECT n.id, n.key, n.title_pali, n.title_sinh, p.title_sinh AS parent_title
  FROM node n LEFT JOIN node p ON p.id = n.parent_id`
const toCandidate = (node: NodeTitles, hits: number): Candidate => ({
  key: node.key, titlePali: node.title_pali, titleSinh: node.title_sinh, parentTitle: node.parent_title ?? '', hits,
})

/** Nodes whose text best answers a question-style search. Helps a person fill the topic file. */
export function findCandidates(db: DatabaseSync, words: string, limit: number): Candidate[] {
  const query = buildQuery(words, 'question')
  if (!query) return []
  const rows = db.prepare(
    `SELECT e.node_id AS nodeId, s.score FROM (SELECT rowid, bm25(fts) AS score FROM fts WHERE fts MATCH ? ORDER BY score LIMIT 500) s
     JOIN entry e ON e.id = s.rowid`).all(query.match) as { nodeId: number; score: number }[]
  const byNode = new Map<number, { hits: number; best: number }>()
  for (const row of rows) {
    const seen = byNode.get(row.nodeId) ?? { hits: 0, best: Infinity }
    byNode.set(row.nodeId, { hits: seen.hits + 1, best: Math.min(seen.best, row.score) })
  }
  const best = [...byNode.entries()].sort((a, b) => b[1].hits - a[1].hits || a[1].best - b[1].best).slice(0, limit)
  const findNode = db.prepare(`${NODE_SQL} WHERE n.id = ?`)
  return best.map(([nodeId, { hits }]) => toCandidate(findNode.get(nodeId) as unknown as NodeTitles, hits))
}

/** Nodes whose Pali or Sinhala title holds the text, in any common spelling. */
export function findByTitle(db: DatabaseSync, text: string): Candidate[] {
  const wanted = foldSpelling(text).replaceAll(' ', '')
  if (wanted === '') return []
  const nodes = db.prepare(`${NODE_SQL} ORDER BY n.id`).all() as unknown as NodeTitles[]
  return nodes
    .filter((node) => [node.title_pali, node.title_sinh].some((title) => foldSpelling(title).replaceAll(' ', '').includes(wanted)))
    .map((node) => toCandidate(node, 0))
}
