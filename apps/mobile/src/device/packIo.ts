// The phone side of the pack manager: real files, real network, real SQLite.
// Everything that decides something lives in core/pack.ts, where it is tested.
import { Directory, File, Paths } from 'expo-file-system'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import * as Network from 'expo-network'
import * as SQLite from 'expo-sqlite'
import { unzip } from 'react-native-zip-archive'

import type { UserDb } from '@/core/db'
import { DB_FILE_IN_ZIP, downloadInChunks, parseManifest } from '@/core/pack'
import type { ChunkIo, InstalledPack, PackIo } from '@/core/pack'
import { readJson, writeJson } from '@/core/settings'
import { toPath, toUri } from './paths'

export const PACK_DB_NAME = 'sutta.db'
const WAITING_DB_NAME = 'sutta.next.db'
/** Small parts: on a weak connection a lost part costs little. */
export const CHUNK_BYTES = 2 * 1024 * 1024
const TRIES_PER_PART = 3
const PAUSE_MS = 2000
const KEEP_AWAKE_TAG = 'pack-download'
const MANIFEST_TIMEOUT_MS = 20_000
/** Files SQLite may leave beside a database. A stale one must never sit beside a new pack. */
const SIDE_FILES = ['-wal', '-shm', '-journal']

const sqliteDir = () => new Directory(toUri(SQLite.defaultDatabaseDirectory as string))
const workDir = () => new Directory(Paths.cache, 'pack')

function removeQuietly(uri: string): void {
  try {
    const file = new File(uri)
    if (file.exists) file.delete()
  } catch {
    // A file that cannot be removed now is removed by the next try, or by Android when it clears the cache.
  }
}

function asInstalled(value: unknown): InstalledPack | null {
  if (value === null || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  return typeof v.packVersion === 'string' && typeof v.dbSha256 === 'string' ? { packVersion: v.packVersion, dbSha256: v.dbSha256 } : null
}

function chunkIo(url: string, to: string): ChunkIo {
  const part = new File(`${to}.part`)
  const chunk = new File(`${to}.chunk`)
  return {
    async partSize() {
      return part.exists ? part.size : 0
    },
    async fetchRange(from, toByte, onBytes) {
      if (chunk.exists) chunk.delete()
      await File.downloadFileAsync(url, chunk, {
        headers: { Range: `bytes=${from}-${toByte}` },
        idempotent: true,
        onProgress: ({ bytesWritten }) => onBytes(bytesWritten),
      })
      return chunk.size
    },
    async appendChunk() {
      const bytes = await chunk.bytes()
      if (!part.exists) part.create({ intermediates: true })
      await part.write(bytes, { append: true })
      chunk.delete()
    },
    async finish() {
      removeQuietly(to)
      await part.move(new File(to))
    },
    async reset() {
      removeQuietly(part.uri)
      removeQuietly(chunk.uri)
    },
  }
}

export function createPackIo(userDb: UserDb, baseUrl: string, options: { pauseMs?: number } = {}): PackIo {
  const pauseMs = options.pauseMs ?? PAUSE_MS
  const unzipDir = new Directory(workDir(), 'unzip')
  return {
    paths: {
      download: (file) => new File(workDir(), file.replace(/[^A-Za-z0-9._-]/g, '_')).uri,
      unzipDir: unzipDir.uri,
      unzippedDb: new File(unzipDir, DB_FILE_IN_ZIP).uri,
      pack: new File(sqliteDir(), PACK_DB_NAME).uri,
      waiting: new File(sqliteDir(), WAITING_DB_NAME).uri,
    },
    now: () => Date.now(),

    async fetchManifest() {
      const stop = new AbortController()
      const timer = setTimeout(() => stop.abort(), MANIFEST_TIMEOUT_MS)
      try {
        const response = await fetch(`${baseUrl}manifest.json`, { signal: stop.signal, headers: { 'Cache-Control': 'no-cache' } })
        if (!response.ok) throw new Error(`manifest: HTTP ${response.status}`)
        return parseManifest(await response.json())
      } finally {
        clearTimeout(timer)
      }
    },

    async freeBytes() {
      return Paths.availableDiskSpace
    },

    async isOnWifi() {
      const state = await Network.getNetworkStateAsync()
      return state.type === Network.NetworkStateType.WIFI
    },

    async download(url, to, totalBytes, onProgress) {
      const dir = workDir()
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true })
      // The download can take minutes; a sleeping phone would cut it.
      await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {})
      try {
        await downloadInChunks(chunkIo(url, to), totalBytes, CHUNK_BYTES, onProgress, {
          tries: TRIES_PER_PART,
          pause: (attempt) => new Promise((resolve) => setTimeout(resolve, pauseMs * attempt)),
        })
      } finally {
        await deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {})
      }
    },

    async sha256(path) {
      return (await new File(path).digest('SHA-256')).toLowerCase()
    },

    async unzip(zip, toDir) {
      const dir = new Directory(toDir)
      if (dir.exists) dir.delete()
      dir.create({ intermediates: true, idempotent: true })
      await unzip(toPath(zip), toPath(toDir))
    },

    async checkDb(path) {
      const file = new File(path)
      if (!file.exists) return { schemaVersion: 0, ok: false }
      const db = await SQLite.openDatabaseAsync(file.name, undefined, toPath(file.parentDirectory.uri))
      try {
        const check = await db.getFirstAsync<{ quick_check: string }>('PRAGMA quick_check')
        const schema = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'")
        return { schemaVersion: Number(schema?.value ?? 0), ok: check?.quick_check === 'ok' }
      } finally {
        await db.closeAsync()
        for (const side of SIDE_FILES) removeQuietly(`${path}${side}`)
      }
    },

    async replaceFile(from, to) {
      const target = new File(to)
      const dir = target.parentDirectory
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true })
      for (const side of SIDE_FILES) removeQuietly(`${to}${side}`)
      await new File(from).move(target, { overwrite: true })
    },

    async remove(path) {
      removeQuietly(path)
      for (const side of SIDE_FILES) removeQuietly(`${path}${side}`)
    },

    getInstalled: async () => asInstalled(await readJson(userDb, 'pack-installed')),
    setInstalled: (pack) => writeJson(userDb, 'pack-installed', pack),
    getWaiting: async () => asInstalled(await readJson(userDb, 'pack-waiting')),
    setWaiting: (pack) => writeJson(userDb, 'pack-waiting', pack),
    getLastCheck: async () => {
      const at = await readJson(userDb, 'pack-last-check')
      return typeof at === 'number' ? at : null
    },
    setLastCheck: (at) => writeJson(userDb, 'pack-last-check', at),
  }
}
