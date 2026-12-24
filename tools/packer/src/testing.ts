import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { loadExtras } from './extras.ts'
import { readSource } from './source.ts'
import { buildNodes } from './tree.ts'
import { writePack } from './write-db.ts'

/** The small fake tipitaka.lk checkout that the tests build from. */
export const FIXTURE_SOURCE = fileURLToPath(new URL('../test/fixtures/src', import.meta.url))
/** Small names and topics files that match the fixture source. */
export const FIXTURE_DATA = fileURLToPath(new URL('../test/fixtures/data', import.meta.url))
export const SUTTA_SCOPE = /^(dn|mn|sn|an|kn)-/

/** Build the fixture pack in a new temp folder and return the path of the database file. */
export function buildFixturePack(opts: { extras?: boolean } = {}): string {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'pack-')), 'sutta.db')
  const files = readSource(FIXTURE_SOURCE, SUTTA_SCOPE)
  writePack(dbPath, files, buildNodes(files), { sourceCommit: 'fixture', scope: 'sutta' })
  if (opts.extras) {
    const db = new DatabaseSync(dbPath)
    const problems = loadExtras(db, FIXTURE_DATA)
    db.close()
    if (problems.length > 0) throw new Error(problems.join('\n'))
  }
  return dbPath
}
