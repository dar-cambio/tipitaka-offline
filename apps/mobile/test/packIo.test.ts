// Runs the phone side of the download (src/device/packIo.ts) against stand-ins for the Expo modules.
// The stand-ins finish their file work a little later, as the real modules do on another thread.
import { createHash } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'

const disk = vi.hoisted(() => ({ files: new Map<string, Uint8Array>(), remote: new Uint8Array(0), ranges: [] as string[], failWrites: false }))

vi.mock('expo-file-system', () => {
  const later = () => new Promise<void>((resolve) => setTimeout(resolve, 5))
  const join = (parts: (string | { uri: string })[]) => parts.map((p) => (typeof p === 'string' ? p : p.uri).replace(/\/+$/, '')).join('/')
  class Directory {
    uri: string
    constructor(...parts: (string | { uri: string })[]) { this.uri = join(parts) }
    get exists() { return true }
    create() {}
    delete() { for (const key of [...disk.files.keys()]) if (key.startsWith(`${this.uri}/`)) disk.files.delete(key) }
  }
  class File {
    uri: string
    constructor(...parts: (string | { uri: string })[]) { this.uri = join(parts) }
    get exists() { return disk.files.has(this.uri) }
    get size() { return disk.files.get(this.uri)?.length ?? 0 }
    get name() { return this.uri.slice(this.uri.lastIndexOf('/') + 1) }
    get parentDirectory() { return new Directory(this.uri.slice(0, this.uri.lastIndexOf('/'))) }
    create() { disk.files.set(this.uri, new Uint8Array(0)) }
    delete() { if (!disk.files.delete(this.uri)) throw new Error(`no such file: ${this.uri}`) }
    async bytes() { return disk.files.get(this.uri)! }
    async write(content: Uint8Array, options?: { append?: boolean }) {
      await later()
      if (disk.failWrites) throw new Error('ENOSPC: no space left on device')
      const before = options?.append ? (disk.files.get(this.uri) ?? new Uint8Array(0)) : new Uint8Array(0)
      const joined = new Uint8Array(before.length + content.length)
      joined.set(before); joined.set(content, before.length)
      disk.files.set(this.uri, joined)
    }
    async move(destination: File, options?: { overwrite?: boolean }) {
      await later()
      const bytes = disk.files.get(this.uri)
      if (!bytes) throw new Error(`no such file: ${this.uri}`)
      if (disk.files.has(destination.uri) && !options?.overwrite) throw new Error('destination exists')
      disk.files.set(destination.uri, bytes); disk.files.delete(this.uri)
      this.uri = destination.uri
    }
    async digest() { return createHash('sha256').update(disk.files.get(this.uri)!).digest('hex').toUpperCase() }
    static async downloadFileAsync(_url: string, destination: File, options: { headers: Record<string, string> }) {
      const range = /^bytes=(\d+)-(\d+)$/.exec(options.headers.Range ?? '')!
      disk.ranges.push(options.headers.Range ?? '')
      disk.files.set(destination.uri, disk.remote.slice(Number(range[1]), Number(range[2]) + 1))
      return destination
    }
  }
  return { Directory, File, Paths: { cache: new Directory('file:///cache'), availableDiskSpace: 5e9 } }
})
vi.mock('expo-sqlite', () => ({ defaultDatabaseDirectory: '/data/SQLite' }))
vi.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ type: 'WIFI' }), NetworkStateType: { WIFI: 'WIFI' } }))
vi.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: async () => {}, deactivateKeepAwake: async () => {} }))
vi.mock('react-native-zip-archive', () => ({ unzip: async () => '' }))

import { CHUNK_BYTES, createPackIo } from '../src/device/packIo.ts'
import { openUserStore } from '../src/core/settings.ts'
import { memoryUserDb } from './helpers.ts'

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
async function io() {
  const userDb = memoryUserDb()
  await openUserStore(userDb)
  return createPackIo(userDb, 'https://example.org/pack/', { pauseMs: 0 })
}

beforeEach(() => {
  disk.files.clear(); disk.ranges.length = 0; disk.failWrites = false
  disk.remote = new Uint8Array(CHUNK_BYTES * 2 + 1234).map((_, i) => (i * 31 + (i >> 8)) & 255)
})

test('when the download says it is done, the whole file is there under its final name', async () => {
  const pack = await io()
  const to = pack.paths.download('sutta-pack-abc.zip')
  await pack.download('https://example.org/pack/sutta-pack-abc.zip', to, disk.remote.length, () => {})
  expect(disk.files.get(to)?.length).toBe(disk.remote.length)   // not still being written, not still under the .part name
  expect(await pack.sha256(to)).toBe(sha(disk.remote))
  expect(disk.ranges).toHaveLength(3)
  expect([...disk.files.keys()]).toEqual([to])                  // no .part and no .chunk left behind
})

test('a part that cannot be written to the phone stops the download with an error', async () => {
  const pack = await io()
  disk.failWrites = true
  const to = pack.paths.download('sutta-pack-abc.zip')
  await expect(pack.download('https://example.org/pack/sutta-pack-abc.zip', to, disk.remote.length, () => {})).rejects.toThrow('ENOSPC')
  expect(disk.files.has(to)).toBe(false)
})

test('putting a file in place is finished, or has failed, before the call returns', async () => {
  const pack = await io()
  disk.files.set('file:///cache/pack/unzip/sutta.db', new Uint8Array([1, 2, 3]))
  disk.files.set(pack.paths.pack, new Uint8Array([9]))          // the old pack
  await pack.replaceFile('file:///cache/pack/unzip/sutta.db', pack.paths.pack)
  expect([...disk.files.get(pack.paths.pack)!]).toEqual([1, 2, 3])
  expect(disk.files.has('file:///cache/pack/unzip/sutta.db')).toBe(false)
  await expect(pack.replaceFile('file:///cache/pack/unzip/gone.db', pack.paths.pack)).rejects.toThrow('no such file')
  expect([...disk.files.get(pack.paths.pack)!]).toEqual([1, 2, 3]) // a failed swap leaves the pack alone
})
