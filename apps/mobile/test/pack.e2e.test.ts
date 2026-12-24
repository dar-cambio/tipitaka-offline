// The whole way from a published pack to a searchable database, with real bytes:
// the pack builder of plan 1 makes the files, a small local server publishes them,
// and the app's own PackManager fetches, checks, unpacks and installs them.
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { inflateRawSync } from 'node:zlib'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { buildPack } from '@tipitaka/packer/build'
import { FIXTURE_DATA, FIXTURE_SOURCE } from '@tipitaka/packer/testing'
import type { Db } from '../src/core/db.ts'
import { DB_FILE_IN_ZIP, PackManager, downloadInChunks, parseManifest } from '../src/core/pack.ts'
import type { ChunkIo, InstalledPack, PackIo } from '../src/core/pack.ts'
import { search } from '../src/core/search.ts'
import { openUserStore, readJson, writeJson } from '../src/core/settings.ts'
import { FIX, memoryUserDb } from './helpers.ts'

const BASE = 'https://pack.test/'
const CHUNK = 1024
const published = mkdtempSync(join(tmpdir(), 'published-'))
const phone = mkdtempSync(join(tmpdir(), 'phone-'))
const requests: string[] = []
let origin = ''
/** When set, the server cuts the connection instead of answering requests that start at or after this byte. */
let cutFrom: number | null = null

const server = createServer((request, response) => {
  const path = join(published, decodeURIComponent(request.url ?? '').replace(/^\/+/, ''))
  if (!existsSync(path)) return void response.writeHead(404).end()
  const body = readFileSync(path)
  const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? '')
  requests.push(`${request.url} ${request.headers.range ?? 'whole'}`)
  if (!range) return void response.writeHead(200, { 'content-length': body.length }).end(body)
  const [from, to] = [Number(range[1]), Math.min(Number(range[2]), body.length - 1)]
  if (cutFrom !== null && from >= cutFrom) return void request.socket.destroy()
  response.writeHead(206, { 'content-range': `bytes ${from}-${to}/${body.length}` }).end(body.subarray(from, to + 1))
})

/** Reads the one file out of a zip written by the pack builder. */
function unzipOne(zipPath: string, toDir: string): void {
  const zip = readFileSync(zipPath)
  if (zip.readUInt32LE(0) !== 0x04034b50) throw new Error('not a zip file')
  const packedSize = zip.readUInt32LE(18)
  const nameLength = zip.readUInt16LE(26)
  const start = 30 + nameLength + zip.readUInt16LE(28)
  const name = zip.subarray(30, 30 + nameLength).toString('utf8')
  rmSync(toDir, { recursive: true, force: true })
  mkdirSync(toDir, { recursive: true })
  writeFileSync(join(toDir, name), inflateRawSync(zip.subarray(start, start + packedSize)))
}

/** The same PackIo as on the phone, with Node's file, network and SQLite calls in place of Expo's. */
async function nodeIo(): Promise<PackIo> {
  const kv = memoryUserDb()
  await openUserStore(kv)
  const real = (url: string) => url.replace(BASE, `${origin}/`)
  const chunks = (url: string, to: string): ChunkIo => ({
    partSize: async () => (existsSync(`${to}.part`) ? statSync(`${to}.part`).size : 0),
    fetchRange: async (from, toByte, onBytes) => {
      const response = await fetch(real(url), { headers: { Range: `bytes=${from}-${toByte}` } })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      writeFileSync(`${to}.chunk`, bytes)
      onBytes(bytes.length)
      return bytes.length
    },
    appendChunk: async () => {
      appendFileSync(`${to}.part`, readFileSync(`${to}.chunk`))
      rmSync(`${to}.chunk`)
    },
    finish: async () => renameSync(`${to}.part`, to),
    reset: async () => rmSync(`${to}.part`, { force: true }),
  })
  const installed = async (key: string) => (await readJson<InstalledPack>(kv, key)) ?? null
  return {
    paths: {
      download: (file) => join(phone, 'cache', file),
      unzipDir: join(phone, 'cache', 'unzip'),
      unzippedDb: join(phone, 'cache', 'unzip', DB_FILE_IN_ZIP),
      pack: join(phone, 'db', 'sutta.db'),
      waiting: join(phone, 'db', 'sutta.next.db'),
    },
    now: () => Date.now(),
    fetchManifest: async () => parseManifest(await (await fetch(real(`${BASE}manifest.json`))).json()),
    freeBytes: async () => 10e9,
    isOnWifi: async () => true,
    download: async (url, to, total, onProgress) => {
      mkdirSync(dirname(to), { recursive: true })
      await downloadInChunks(chunks(url, to), total, CHUNK, onProgress)
    },
    sha256: async (path) => createHash('sha256').update(readFileSync(path)).digest('hex'),
    unzip: async (zip, toDir) => unzipOne(zip, toDir),
    checkDb: async (path) => {
      const db = new DatabaseSync(path, { readOnly: true })
      try {
        const check = db.prepare('PRAGMA quick_check').get() as { quick_check: string }
        const schema = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as { value: string }
        return { schemaVersion: Number(schema.value), ok: check.quick_check === 'ok' }
      } finally {
        db.close()
      }
    },
    replaceFile: async (from, to) => {
      mkdirSync(dirname(to), { recursive: true })
      renameSync(from, to)
    },
    remove: async (path) => rmSync(path, { force: true }),
    getInstalled: () => installed('pack-installed'),
    setInstalled: (pack) => writeJson(kv, 'pack-installed', pack),
    getWaiting: () => installed('pack-waiting'),
    setWaiting: (pack) => writeJson(kv, 'pack-waiting', pack),
    getLastCheck: async () => null,
    setLastCheck: async () => {},
  }
}

beforeAll(async () => {
  const built = buildPack({ source: FIXTURE_SOURCE, data: FIXTURE_DATA, out: published, sourceCommit: 'abc1234', builtAt: new Date('2026-12-25T00:00:00Z') })
  expect(built.problems).toEqual([])
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => {
  server.close()
  rmSync(published, { recursive: true, force: true })
  rmSync(phone, { recursive: true, force: true })
})

test('a pack made by the pack builder is fetched in parts, survives a cut connection, and ends up searchable', async () => {
  const manifest = parseManifest(JSON.parse(readFileSync(join(published, 'manifest.json'), 'utf8')))
  expect(manifest.zipBytes).toBeGreaterThan(CHUNK * 3) // so the download really has several parts

  const io = await nodeIo()
  const pm = new PackManager(io, BASE)
  await pm.start()
  expect(pm.state).toMatchObject({ kind: 'missing', manifest: { file: manifest.file, zipSha256: manifest.zipSha256 } })

  cutFrom = CHUNK * 2 // the connection dies after two parts
  await pm.installNow()
  expect(pm.state).toEqual({ kind: 'error', reason: 'offline' })
  expect(statSync(`${io.paths.download(manifest.file)}.part`).size).toBe(CHUNK * 2)
  expect(existsSync(io.paths.pack)).toBe(false)

  cutFrom = null
  requests.length = 0
  await pm.installNow()
  expect(pm.state).toMatchObject({ kind: 'ready', packVersion: manifest.packVersion })
  expect(requests[0]).toBe(`/${manifest.file} bytes=${CHUNK * 2}-${CHUNK * 3 - 1}`) // went on, did not start again
  expect(existsSync(io.paths.download(manifest.file))).toBe(false)                  // the zip is gone
  expect(existsSync(io.paths.unzippedDb)).toBe(false)

  // The installed file is the database the builder made, byte for byte, and the app's search works on it.
  expect(createHash('sha256').update(readFileSync(io.paths.pack)).digest('hex')).toBe(manifest.dbSha256)
  const raw = new DatabaseSync(io.paths.pack, { readOnly: true })
  const db: Db = {
    all: async <T>(sql: string, params: unknown[] = []) => raw.prepare(sql).all(...(params as string[])).map((row) => ({ ...row })) as T[],
    get: async <T>(sql: string, params: unknown[] = []) => ({ ...raw.prepare(sql).get(...(params as string[])) }) as T,
  }
  expect((await search(db, FIX.wordInDn1)).hits[0]).toMatchObject({ nodeKey: 'dn-1#2' })
  raw.close()

  // A second start needs no network at all.
  const again = new PackManager(io, BASE)
  server.close()
  await again.start()
  expect(again.state).toMatchObject({ kind: 'ready', packVersion: manifest.packVersion })
})
