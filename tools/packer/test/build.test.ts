import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { Manifest } from '@tipitaka/textkit'
import { buildPack } from '../src/build.ts'
import { FIXTURES } from './paths.ts'

const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
const out = mkdtempSync(join(tmpdir(), 'pack-out-'))
const result = buildPack({ source: FIXTURES, out, sourceCommit: '0e53332abcdef', builtAt: new Date('2026-12-24T10:20:30Z') })

const zipName = `sutta-pack-${result.manifest?.dbSha256.slice(0, 12)}.zip`

test('build writes the database, the zip and a manifest that describes them', () => {
  expect(result.problems).toEqual([])
  expect(zipName).toMatch(/^sutta-pack-[0-9a-f]{12}\.zip$/)
  const manifest: Manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'))
  expect(manifest).toEqual(result.manifest)
  expect(manifest).toMatchObject({
    schemaVersion: 1, packVersion: '20261224-0e53332', sourceCommit: '0e53332abcdef', builtAt: '2026-12-24T10:20:30.000Z',
    scope: 'sutta', entryCount: 12, nodeCount: 10, file: zipName,
    attribution: 'Text: Buddha Jayanthi Tripitaka and Sinhala translations from tipitaka.lk and pitaka.lk (CC BY-ND 4.0). Unmodified.',
  })
  expect(manifest.dbBytes).toBe(statSync(join(out, 'sutta.db')).size)
  expect(manifest.zipBytes).toBe(statSync(join(out, zipName)).size)
  expect(Object.values(manifest.fileCounts).reduce((a, n) => a + n, 0)).toBe(12)
  expect(Object.keys(manifest.fileCounts).sort()).toEqual(['dn-1', 'dn-1-3', 'kn-dhp'])
  expect(manifest.dbSha256).toBe(sha256(join(out, 'sutta.db')))
  expect(manifest.zipSha256).toBe(sha256(join(out, zipName)))
})

test('the zip holds exactly the database file', () => {
  const unpacked = execFileSync('unzip', ['-p', join(out, zipName), 'sutta.db'], { maxBuffer: 1 << 28 })
  expect(unpacked.equals(readFileSync(join(out, 'sutta.db')))).toBe(true)
})

test('a pack that shrank against the previous manifest is reported and gets no manifest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pack-out-'))
  const previous = join(dir, 'previous.json')
  writeFileSync(previous, JSON.stringify({ ...result.manifest, entryCount: 5000 }))
  const shrunk = buildPack({ source: FIXTURES, out: dir, sourceCommit: 'abc1234', builtAt: new Date('2026-12-25T00:00:00Z'), previous })
  expect(shrunk.problems[0]).toMatch(/entry count dropped/)
  expect(shrunk.manifest).toBeNull()
  expect(() => statSync(join(dir, 'manifest.json'))).toThrow()
})

test('names and topics from the data folder go into the pack', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pack-out-'))
  const data = join(FIXTURES, '../data')
  const built = buildPack({ source: FIXTURES, out: dir, data, sourceCommit: 'abc1234', builtAt: new Date('2026-12-25T00:00:00Z') })
  expect(built.problems).toEqual([])
  const names = execFileSync('unzip', ['-p', join(dir, built.manifest!.file), 'sutta.db'], { maxBuffer: 1 << 28 })
  expect(names.includes(Buffer.from('Brahmajala Sutta'))).toBe(true)
})

test('a data file that points at a wrong sutta stops the build', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pack-out-'))
  const data = mkdtempSync(join(tmpdir(), 'pack-data-'))
  writeFileSync(join(data, 'sutta-names.json'), JSON.stringify([{ node: 'dn-1#2', title: 'වෙනත්', names: ['x y'] }]))
  const built = buildPack({ source: FIXTURES, out: dir, data, sourceCommit: 'abc1234', builtAt: new Date('2026-12-25T00:00:00Z') })
  expect(built.manifest).toBeNull()
  expect(built.problems[0]).toMatch(/sutta-names\.json: dn-1#2 title is/)
  expect(readdirSync(dir).filter((f) => f.endsWith('.zip'))).toEqual([])
})

test('the same text built at another time gives the same database, so nothing new is published', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pack-out-'))
  const later = buildPack({ source: FIXTURES, out: dir, sourceCommit: '0e53332abcdef', builtAt: new Date('2027-01-05T08:00:00Z') })
  expect(later.manifest!.dbSha256).toBe(result.manifest!.dbSha256)
  expect(later.manifest!.file).toBe(result.manifest!.file)
  expect(later.manifest!.builtAt).not.toBe(result.manifest!.builtAt)
})

test('a data folder that lacks one of its two files stops the build', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pack-out-'))
  const data = mkdtempSync(join(tmpdir(), 'pack-data-'))
  writeFileSync(join(data, 'topics.json'), '[]')
  const built = buildPack({ source: FIXTURES, out: dir, data, sourceCommit: 'abc1234', builtAt: new Date('2026-12-25T00:00:00Z') })
  expect(built.manifest).toBeNull()
  expect(built.problems).toEqual(['sutta-names.json: the file is missing'])
})
