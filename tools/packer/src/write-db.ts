import { existsSync, readFileSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { foldSpelling, normalizeExact } from '@tipitaka/textkit'
import type { SourceFile } from './source.ts'
import type { Placed } from './tree.ts'

export const SCHEMA_VERSION = 1 as const
export const ATTRIBUTION =
  'Text: Buddha Jayanthi Tripitaka and Sinhala translations from tipitaka.lk and pitaka.lk (CC BY-ND 4.0). Unmodified.'

export interface PackMeta {
  sourceCommit: string
  scope: string
}

const SCHEMA = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')

/**
 * Write the pack database. Source text goes in unchanged; only the two search
 * indexes hold normalised text. Entry ids run from 1 in reading order.
 */
export function writePack(dbPath: string, files: SourceFile[], placed: Placed, meta: PackMeta): { entries: number; nodes: number } {
  if (existsSync(dbPath)) rmSync(dbPath)
  const db = new DatabaseSync(dbPath)
  try {
    db.exec('PRAGMA page_size = 4096; PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;')
    db.exec('BEGIN')
    db.exec(SCHEMA)

    const insertEntry = db.prepare(
      'INSERT INTO entry(id, node_id, file, page_idx, entry_idx, book_id, page_num, type, type_sinh, level, pali, sinh, apz) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    const insertExact = db.prepare('INSERT INTO fts(rowid, pali, sinh, apz) VALUES (?,?,?,?)')
    const insertFold = db.prepare('INSERT INTO fts_fold(rowid, pali, sinh, apz) VALUES (?,?,?,?)')
    const insertFootnote = db.prepare('INSERT INTO footnote(file, page_idx, lang, seq, text) VALUES (?,?,?,?,?)')

    const first = new Map<number, number>() // node id -> first own entry
    const last = new Map<number, number>() // node id -> last own entry
    let id = 0
    for (const file of files) {
      for (const entry of file.entries) {
        id += 1
        const nodeId = placed.nodeOfEntry.get(`${file.name}:${entry.pageIdx}:${entry.entryIdx}`)
        if (nodeId === undefined) throw new Error(`${file.name}:${entry.pageIdx}:${entry.entryIdx} has no node`)
        if (!first.has(nodeId)) first.set(nodeId, id)
        last.set(nodeId, id)
        insertEntry.run(id, nodeId, file.name, entry.pageIdx, entry.entryIdx, file.bookId, entry.pageNum,
          entry.type, entry.sinhType, entry.level, entry.pali, entry.sinh, entry.apz)
        insertExact.run(id, normalizeExact(entry.pali), normalizeExact(entry.sinh), normalizeExact(entry.apz))
        insertFold.run(id, foldSpelling(entry.pali), foldSpelling(entry.sinh), foldSpelling(entry.apz))
      }
      for (const note of file.footnotes) insertFootnote.run(file.name, note.pageIdx, note.lang, note.seq, note.text)
    }

    // Children always have a higher id than their parent, so one pass from the end
    // carries each node's last entry up to all of its ancestors.
    const subtreeLast = new Map<number, number>(last)
    for (let i = placed.nodes.length - 1; i >= 0; i--) {
      const node = placed.nodes[i]!
      const mine = subtreeLast.get(node.id)
      if (node.parentId === null || mine === undefined) continue
      subtreeLast.set(node.parentId, Math.max(subtreeLast.get(node.parentId) ?? 0, mine))
    }

    const insertNode = db.prepare(
      'INSERT INTO node(id, key, parent_id, collection, file, level, seq, title_pali, title_sinh, title_apz, first_entry, last_entry, subtree_last) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    for (const node of placed.nodes) {
      insertNode.run(node.id, node.key, node.parentId, node.collection, node.file, node.level, node.seq,
        node.titlePali, node.titleSinh, node.titleApz, first.get(node.id) ?? null, last.get(node.id) ?? null, subtreeLast.get(node.id) ?? null)
    }

    const insertMeta = db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)')
    const metaRows: Record<string, string> = {
      schema_version: String(SCHEMA_VERSION),
      source_commit: meta.sourceCommit,
      scope: meta.scope,
      entry_count: String(id),
      attribution: ATTRIBUTION,
    }
    for (const [key, value] of Object.entries(metaRows)) insertMeta.run(key, value)

    db.exec('COMMIT')
    db.exec("INSERT INTO fts(fts) VALUES('optimize'); INSERT INTO fts_fold(fts_fold) VALUES('optimize');")
    db.exec('VACUUM')
    return { entries: id, nodes: placed.nodes.length }
  } finally {
    db.close()
  }
}
