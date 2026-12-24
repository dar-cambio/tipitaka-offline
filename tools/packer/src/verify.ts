import { statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Manifest } from '@tipitaka/textkit'

export const MAX_DB_BYTES = 230 * 1024 * 1024
export const MAX_ZIP_BYTES = 64 * 1024 * 1024
/** A new pack may have at most this share fewer entries than the one before. */
const MAX_SHRINK = 0.01
/** One source file may have at most this share fewer entries than before. */
const MAX_FILE_SHRINK = 0.1

function usable(previous: Manifest): boolean {
  const counts: unknown = previous.fileCounts
  return Number.isFinite(previous.entryCount) && previous.entryCount > 0 && typeof counts === 'object' && counts !== null &&
    Object.values(counts).every((n) => Number.isFinite(n))
}
const ROOT_KEYS = "('dn','mn','sn','an','kn')"

/** Check a built pack. Returns a list of problems; an empty list means the pack may be published. */
export function verifyPack(dbPath: string, previous?: Manifest): string[] {
  const problems: string[] = []
  let db: DatabaseSync
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
  } catch (error) {
    return [`cannot read ${dbPath}: ${(error as Error).message}`]
  }
  try {
    const rows = <T>(sql: string) => db.prepare(sql).all() as T[]
    const count = (sql: string) => (rows<{ c: number }>(sql)[0]?.c ?? 0)

    const integrity = rows<{ integrity_check: string }>('PRAGMA integrity_check')[0]?.integrity_check
    if (integrity !== 'ok') problems.push(`integrity check says: ${integrity}`)

    for (const row of rows<{ id: number }>(
      'SELECT e.id FROM entry e LEFT JOIN node n ON n.id = e.node_id WHERE n.id IS NULL LIMIT 20')) {
      problems.push(`entry ${row.id} has no node`)
    }
    for (const row of rows<{ key: string }>(
      `SELECT n.key FROM node n LEFT JOIN node p ON p.id = n.parent_id WHERE p.id IS NULL AND n.key NOT IN ${ROOT_KEYS} LIMIT 20`)) {
      problems.push(`node ${row.key} has no parent`)
    }
    const roots = count(`SELECT count(*) c FROM node WHERE parent_id IS NULL AND key IN ${ROOT_KEYS}`)
    if (roots !== 5) problems.push(`expected 5 collection nodes, found ${roots}`)

    const entries = count('SELECT count(*) c FROM entry')
    if (entries === 0) problems.push('the pack has no entries')
    for (const table of ['fts', 'fts_fold']) {
      const indexed = count(`SELECT count(*) c FROM ${table}`)
      if (indexed !== entries) problems.push(`${table} has ${indexed} rows, entry has ${entries}`)
    }
    if (previous && !usable(previous)) {
      problems.push('the previous manifest has no usable entryCount and fileCounts, so the new pack cannot be compared with it')
    } else if (previous) {
      if (entries < previous.entryCount * (1 - MAX_SHRINK)) {
        problems.push(`entry count dropped from ${previous.entryCount} to ${entries} (more than ${MAX_SHRINK * 100}%)`)
      }
      const now = new Map(rows<{ file: string; c: number }>('SELECT file, count(*) c FROM entry GROUP BY file').map((r) => [r.file, r.c]))
      for (const [file, before] of Object.entries(previous.fileCounts)) {
        const after = now.get(file)
        if (after === undefined) problems.push(`source file ${file} is missing (it had ${before} entries)`)
        else if (after < before * (1 - MAX_FILE_SHRINK)) problems.push(`source file ${file} dropped from ${before} to ${after} entries (more than ${MAX_FILE_SHRINK * 100}%)`)
      }
    }
  } catch (error) {
    problems.push(`cannot read ${dbPath}: ${(error as Error).message}`)
  } finally {
    db.close()
  }

  const bytes = statSync(dbPath).size
  if (bytes > MAX_DB_BYTES) problems.push(`database is ${bytes} bytes, the limit is ${MAX_DB_BYTES}`)
  return problems
}
