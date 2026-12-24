import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Manifest } from '@tipitaka/textkit'
import { loadExtras } from './extras.ts'
import { readSource } from './source.ts'
import { buildNodes } from './tree.ts'
import { MAX_ZIP_BYTES, verifyPack } from './verify.ts'
import { ATTRIBUTION, SCHEMA_VERSION, writePack } from './write-db.ts'
import { writeZip } from './zip.ts'

export const SUTTA_SCOPE = /^(dn|mn|sn|an|kn)-/
const DB_FILE = 'sutta.db'
const ZIP_PREFIX = 'sutta-pack-'
const MANIFEST_FILE = 'manifest.json'

export interface BuildOptions {
  /** A tipitaka.lk checkout. */
  source: string
  /** Folder for sutta.db, sutta-pack-<hash>.zip and manifest.json. */
  out: string
  sourceCommit: string
  builtAt: Date
  /** Path of the manifest of the pack that is published now, if there is one. */
  previous?: string
  /** Folder with sutta-names.json and topics.json; both must be there. Without this option the pack has no names or topics. */
  data?: string
}

export interface BuildResult {
  /** null when the pack has problems and must not be published. */
  manifest: Manifest | null
  problems: string[]
  /** Things that did not stop the build but that a person should look at. */
  warnings: string[]
}

const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')

/** Build the pack, check it, and only then write the zip and the manifest. */
export function buildPack(options: BuildOptions): BuildResult {
  mkdirSync(options.out, { recursive: true })
  const dbPath = join(options.out, DB_FILE)
  const manifestPath = join(options.out, MANIFEST_FILE)
  const staleZips = readdirSync(options.out).filter((file) => file.startsWith(ZIP_PREFIX) && file.endsWith('.zip'))
  for (const stale of [MANIFEST_FILE, ...staleZips]) rmSync(join(options.out, stale), { force: true })
  const warnings: string[] = []
  const stop = (problems: string[]): BuildResult => ({ manifest: null, problems, warnings })

  const builtAt = options.builtAt.toISOString()
  const files = readSource(options.source, SUTTA_SCOPE, (warning) => warnings.push(warning))
  // The build time stays out of the database: the same text must give the same file, byte for byte.
  const counts = writePack(dbPath, files, buildNodes(files), { sourceCommit: options.sourceCommit, scope: 'sutta' })

  if (options.data) {
    const db = new DatabaseSync(dbPath)
    const dataProblems = loadExtras(db, options.data)
    db.close()
    if (dataProblems.length > 0) return stop(dataProblems)
  }

  const previous = options.previous ? (JSON.parse(readFileSync(options.previous, 'utf8')) as Manifest) : undefined
  const problems = verifyPack(dbPath, previous)
  if (problems.length > 0) return stop(problems)

  const dbSha256 = sha256(dbPath)
  const zipFile = `${ZIP_PREFIX}${dbSha256.slice(0, 12)}.zip`
  const zipPath = join(options.out, zipFile)
  // A fixed time inside the zip, so the same database also gives the same zip.
  writeZip(zipPath, dbPath, DB_FILE, new Date('2000-01-01T00:00:00Z'))
  const zipBytes = statSync(zipPath).size
  if (zipBytes > MAX_ZIP_BYTES) {
    rmSync(zipPath)
    return stop([`zip is ${zipBytes} bytes, the limit is ${MAX_ZIP_BYTES}`])
  }

  const manifest: Manifest = {
    schemaVersion: SCHEMA_VERSION,
    packVersion: `${builtAt.slice(0, 10).replaceAll('-', '')}-${options.sourceCommit.slice(0, 7)}`,
    sourceCommit: options.sourceCommit,
    builtAt,
    scope: 'sutta',
    entryCount: counts.entries,
    nodeCount: counts.nodes,
    dbBytes: statSync(dbPath).size,
    zipBytes,
    zipSha256: sha256(zipPath),
    dbSha256,
    file: zipFile,
    fileCounts: Object.fromEntries(files.map((file) => [file.name, file.entries.length])),
    attribution: ATTRIBUTION,
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return { manifest, problems: [], warnings }
}
