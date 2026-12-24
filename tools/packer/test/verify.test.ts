import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import type { Manifest } from '@tipitaka/textkit'
import { buildFixturePack } from '../src/testing.ts'
import { verifyPack } from '../src/verify.ts'

const FIXTURE_PACK = buildFixturePack()
const FIXTURE_ENTRY_COUNT = 12
function fileCountsOf(path: string): Record<string, number> {
  const db = new DatabaseSync(path, { readOnly: true })
  const rows = db.prepare('SELECT file, count(*) c FROM entry GROUP BY file').all() as { file: string; c: number }[]
  db.close()
  return Object.fromEntries(rows.map((r) => [r.file, r.c]))
}
const FIXTURE_MANIFEST: Manifest = {
  schemaVersion: 1, packVersion: '20261224-fixture', sourceCommit: 'fixture', builtAt: '2026-12-24T00:00:00Z', scope: 'sutta',
  entryCount: FIXTURE_ENTRY_COUNT, nodeCount: 10, dbBytes: 1, zipBytes: 1, zipSha256: '', dbSha256: '', file: 'sutta-pack-000000000000.zip',
  attribution: '', fileCounts: fileCountsOf(FIXTURE_PACK),
}

function brokenCopy(sql: string): string {
  const copy = join(mkdtempSync(join(tmpdir(), 'pack-broken-')), 'sutta.db')
  copyFileSync(FIXTURE_PACK, copy)
  const db = new DatabaseSync(copy)
  db.exec(sql)
  db.close()
  return copy
}

test('a good pack has no problems', () => {
  expect(verifyPack(FIXTURE_PACK)).toEqual([])
  expect(verifyPack(FIXTURE_PACK, FIXTURE_MANIFEST)).toEqual([])
})

test('a pack that shrank more than 1% is a problem', () => {
  const prev = { ...FIXTURE_MANIFEST, entryCount: FIXTURE_ENTRY_COUNT * 2 }
  expect(verifyPack(FIXTURE_PACK, prev)[0]).toMatch(/entry count dropped/)
})

test('a pack that shrank by less than 1% is accepted', () => {
  expect(verifyPack(FIXTURE_PACK, { ...FIXTURE_MANIFEST, entryCount: 12.1 })).toEqual([])
})

test('an entry without a node is a problem', () => {
  expect(verifyPack(brokenCopy('UPDATE entry SET node_id = 999999 WHERE id = 1'))[0]).toMatch(/entry 1 has no node/)
})

test('a heading that lost its parent is a problem', () => {
  expect(verifyPack(brokenCopy("UPDATE node SET parent_id = NULL WHERE key = 'dn-1#2'"))[0]).toMatch(/node dn-1#2 has no parent/)
  expect(verifyPack(brokenCopy("UPDATE node SET parent_id = 999999 WHERE key = 'dn-1#2'"))[0]).toMatch(/node dn-1#2 has no parent/)
})

test('a search index with a different number of rows is a problem', () => {
  expect(verifyPack(brokenCopy('DELETE FROM entry WHERE id = 12')).join('\n')).toMatch(/fts has 12 rows, entry has 11/)
})

test('a file that is not a database is a problem, not a crash', () => {
  const junk = join(mkdtempSync(join(tmpdir(), 'pack-junk-')), 'sutta.db')
  writeFileSync(junk, 'this is not a database')
  expect(verifyPack(junk)[0]).toMatch(/cannot read/)
})

test('a previous manifest without usable counts is a problem, not a silent pass', () => {
  expect(verifyPack(FIXTURE_PACK, {} as Manifest).join('\n')).toMatch(/previous manifest/)
  expect(verifyPack(FIXTURE_PACK, { ...FIXTURE_MANIFEST, entryCount: null as unknown as number }).join('\n')).toMatch(/previous manifest/)
  expect(verifyPack(FIXTURE_PACK, { ...FIXTURE_MANIFEST, fileCounts: undefined as unknown as Record<string, number> }).join('\n')).toMatch(/previous manifest/)
})

test('a source file that disappeared is a problem even when the total hardly changes', () => {
  const previous = { ...FIXTURE_MANIFEST, fileCounts: { ...FIXTURE_MANIFEST.fileCounts, 'kn-khp': 1 } }
  expect(verifyPack(FIXTURE_PACK, previous)).toContainEqual(expect.stringMatching(/kn-khp.*is missing/))
})

test('a source file that lost most of its text is a problem', () => {
  const previous = { ...FIXTURE_MANIFEST, fileCounts: { ...FIXTURE_MANIFEST.fileCounts, 'kn-dhp': 40 } }
  expect(verifyPack(FIXTURE_PACK, previous)).toContainEqual(expect.stringMatching(/kn-dhp.*dropped from 40/))
})
