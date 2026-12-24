// Reading the pack: the tree of collections and suttas, and the text of a sutta.
import { displayPali } from '@tipitaka/textkit'
import type { Db } from './db.ts'

export type EntryType = 'heading' | 'paragraph' | 'gatha' | 'centered' | 'unindented'
export type TextColumn = 'pali' | 'sinh' | 'apz'
export type ReadMode = 'apz' | 'sinh' | 'pali' | 'pali+apz' | 'pali+sinh' | 'apz+sinh'
export const READ_MODES: readonly ReadMode[] = ['apz', 'sinh', 'pali', 'pali+apz', 'pali+sinh', 'apz+sinh']

/** A node with more entries than this opens as a list of its children, not as one long page. */
export const READER_LIMIT = 600

export interface NodeRow {
  id: number
  key: string
  parentId: number | null
  collection: string
  level: number
  titlePali: string
  titleSinh: string
  /** Title from the simple-Sinhala heading; may be empty. */
  titleApz: string
  /** First entry of the node's own text. null for a collection. */
  firstEntry: number | null
  /** Last entry of the node or of anything below it. null for a collection with no text. */
  subtreeLast: number | null
  childCount: number
}

export interface EntryRow {
  id: number
  nodeId: number
  file: string
  pageIdx: number
  entryIdx: number
  bookId: number
  pageNum: number
  /** How the Pali side is laid out. */
  type: EntryType
  /** How the two Sinhala sides are laid out. Many Pali verses are plain paragraphs in Sinhala. */
  typeSinh: EntryType
  level: number
  pali: string
  sinh: string
  apz: string
}

const NODE = `SELECT n.id, n.key, n.parent_id AS parentId, n.collection, n.level, n.title_pali AS titlePali,
  n.title_sinh AS titleSinh, n.title_apz AS titleApz, n.first_entry AS firstEntry, n.subtree_last AS subtreeLast,
  (SELECT count(*) FROM node c WHERE c.parent_id = n.id) AS childCount FROM node n`
const ENTRY = `SELECT id, node_id AS nodeId, file, page_idx AS pageIdx, entry_idx AS entryIdx, book_id AS bookId,
  page_num AS pageNum, type, type_sinh AS typeSinh, level, pali, sinh, apz FROM entry`

export function getRoots(db: Db): Promise<NodeRow[]> {
  return db.all<NodeRow>(`${NODE} WHERE n.parent_id IS NULL ORDER BY n.id`)
}

export function getChildren(db: Db, nodeId: number): Promise<NodeRow[]> {
  return db.all<NodeRow>(`${NODE} WHERE n.parent_id = ? ORDER BY n.seq`, [nodeId])
}

export function getNodeByKey(db: Db, key: string): Promise<NodeRow | null> {
  return db.get<NodeRow>(`${NODE} WHERE n.key = ?`, [key])
}

/** The path to a node: its collection first, the node itself last. */
export async function getBreadcrumb(db: Db, nodeId: number): Promise<NodeRow[]> {
  const path: NodeRow[] = []
  let next: number | null = nodeId
  // The tree is at most a few levels deep; the limit only guards against a broken pack.
  for (let depth = 0; next !== null && depth < 20; depth++) {
    const node: NodeRow | null = await db.get<NodeRow>(`${NODE} WHERE n.id = ?`, [next])
    if (!node) break
    path.unshift(node)
    next = node.parentId
  }
  return path
}

/** Every entry of the node and of everything below it, in reading order. */
export function getEntries(db: Db, node: NodeRow): Promise<EntryRow[]> {
  if (node.firstEntry === null || node.subtreeLast === null) return Promise.resolve([])
  return db.all<EntryRow>(`${ENTRY} WHERE id BETWEEN ? AND ? ORDER BY id`, [node.firstEntry, node.subtreeLast])
}

/**
 * What the reader loads for a node. A node small enough is loaded with everything under it.
 * A larger one (a whole book can have 9,000 paragraphs) is loaded with its own text only; its parts
 * are then opened from the list. `whole` says which of the two happened.
 */
export async function getReaderEntries(db: Db, node: NodeRow, limit: number = READER_LIMIT): Promise<{ entries: EntryRow[]; whole: boolean }> {
  if (node.firstEntry === null || node.subtreeLast === null) return { entries: [], whole: true }
  if (node.childCount === 0 || node.subtreeLast - node.firstEntry + 1 <= limit) return { entries: await getEntries(db, node), whole: true }
  const entries = await db.all<EntryRow>(`${ENTRY} WHERE id BETWEEN ? AND ? AND node_id = ? ORDER BY id`, [node.firstEntry, node.subtreeLast, node.id])
  return { entries, whole: false }
}

/** The sutta before and the sutta after: the nearest nodes of the same level in the same collection. */
export async function getNeighbours(db: Db, node: NodeRow): Promise<{ prev: NodeRow | null; next: NodeRow | null }> {
  const same = `${NODE} WHERE n.collection = ? AND n.level = ? AND n.parent_id IS NOT NULL`
  const [prev, next] = await Promise.all([
    db.get<NodeRow>(`${same} AND n.id < ? ORDER BY n.id DESC LIMIT 1`, [node.collection, node.level, node.id]),
    db.get<NodeRow>(`${same} AND n.id > ? ORDER BY n.id LIMIT 1`, [node.collection, node.level, node.id]),
  ])
  return { prev, next }
}

/** A user position. It names the paragraph by its place in the source, which survives pack updates; entry ids do not. */
export function posOf(entry: Pick<EntryRow, 'file' | 'pageIdx' | 'entryIdx'>): string {
  return `${entry.file}:${entry.pageIdx}:${entry.entryIdx}`
}

const POS = /^([a-z0-9-]+):(\d{1,6}):(\d{1,6})$/

export function findEntryByPos(db: Db, pos: string): Promise<EntryRow | null> {
  const parts = POS.exec(pos)
  if (!parts) return Promise.resolve(null)
  return db.get<EntryRow>(`${ENTRY} WHERE file = ? AND page_idx = ? AND entry_idx = ?`, [parts[1], Number(parts[2]), Number(parts[3])])
}

export interface ShownText {
  column: TextColumn
  text: string
  type: EntryType
  /** true when this text stands in for one the reader asked for but the source does not have. */
  fallback: boolean
}

/** What to show instead when a text is missing. */
const FALLBACK: Record<TextColumn, TextColumn[]> = { apz: ['sinh', 'pali'], sinh: ['apz', 'pali'], pali: ['sinh', 'apz'] }
const has = (text: string) => text.trim().length > 0

/** The texts of one paragraph for a reading mode. Never a blank gap while any text exists. */
export function textsFor(entry: EntryRow, mode: ReadMode): ShownText[] {
  const wanted = mode.split('+') as TextColumn[]
  const shown = (column: TextColumn, fallback: boolean): ShownText =>
    ({ column, text: entry[column], type: column === 'pali' ? entry.type : entry.typeSinh, fallback })
  const present = wanted.filter((column) => has(entry[column]))
  if (present.length > 0) return present.map((column) => shown(column, false))
  const other = FALLBACK[wanted[0]!].find((column) => has(entry[column]))
  return other ? [shown(other, true)] : []
}

export function getFootnotes(db: Db, file: string, pageIdx: number, lang: 'pali' | 'sinh'): Promise<{ seq: number; text: string }[]> {
  return db.all('SELECT seq, text FROM footnote WHERE file = ? AND page_idx = ? AND lang = ? ORDER BY seq', [file, pageIdx, lang])
}

/** Whether tapping a node opens its text (true) or the list of its children (false). */
export function opensReader(node: NodeRow): boolean {
  if (node.firstEntry === null || node.subtreeLast === null) return false
  return node.childCount === 0 || node.subtreeLast - node.firstEntry + 1 <= READER_LIMIT
}

const SINHALA = /[\u0D80-\u0DFF]/

/**
 * The title for lists. Sinhala first, the Pali under it. Some headings are only a number
 * ("3. 2. 2. 5.") in Pali and formal Sinhala while the simple-Sinhala heading has the name.
 */
export function displayTitle(node: Pick<NodeRow, 'titlePali' | 'titleSinh' | 'titleApz'>): { main: string; pali: string } {
  const named = [node.titleSinh, node.titleApz].find((title) => SINHALA.test(title))
  const pali = SINHALA.test(node.titlePali) ? displayPali(node.titlePali) : ''
  if (named) return { main: named, pali }
  if (pali) return { main: pali, pali: '' }
  return { main: node.titleSinh || node.titleApz || node.titlePali, pali: '' }
}

export interface TopicRow {
  slug: string
  titleSi: string
  titleEn: string
  count: number
}

/** The topics, in the order the topic list gives them, each with the number of suttas it points to. */
export function getTopics(db: Db): Promise<TopicRow[]> {
  return db.all<TopicRow>(
    `SELECT t.slug, t.title_si AS titleSi, t.title_en AS titleEn, (SELECT count(*) FROM topic_node tn WHERE tn.topic_id = t.id) AS count
     FROM topic t ORDER BY t.seq, t.id`)
}

/** The suttas of one topic, in the order the topic list gives them. An unknown topic has none. */
export function getTopicSuttas(db: Db, slug: string): Promise<(NodeRow & { noteSi: string })[]> {
  return db.all<NodeRow & { noteSi: string }>(
    `${NODE.replace(' FROM node n', ', tn.note_si AS noteSi FROM node n')}
     JOIN topic_node tn ON tn.node_id = n.id JOIN topic t ON t.id = tn.topic_id
     WHERE t.slug = ? ORDER BY tn.seq`, [slug])
}

export interface PackInfo {
  schemaVersion: number
  sourceCommit: string
  entryCount: number
}

/** What the pack records about itself. */
export async function getPackInfo(db: Db): Promise<PackInfo> {
  const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM meta')
  const meta = new Map(rows.map((row) => [row.key, row.value]))
  return {
    schemaVersion: Number(meta.get('schema_version') ?? 0),
    sourceCommit: meta.get('source_commit') ?? '',
    entryCount: Number(meta.get('entry_count') ?? 0),
  }
}
