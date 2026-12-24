// Getting the text pack onto the phone and keeping it up to date, without ever
// leaving the app with a broken or half-written pack.
import type { Manifest } from '@tipitaka/textkit'

/** Placeholder. The real address comes from app.json (extra.packBaseUrl). */
export const PACK_BASE_URL = 'https://github.com/<owner>/<repo>/releases/download/pack-v1/'
export const SUPPORTED_SCHEMA = 1
export const SPACE_MARGIN_BYTES = 50 * 1024 * 1024
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000
export const DB_FILE_IN_ZIP = 'sutta.db'

/** What is on the phone. Two packs are the same pack when dbSha256 is equal; packVersion is a label for people. */
export interface InstalledPack {
  packVersion: string
  dbSha256: string
}

export type PackAction = 'install' | 'update' | 'none' | 'app-too-old'

export function decidePackAction(installed: InstalledPack | null, manifest: Manifest): PackAction {
  if (manifest.schemaVersion !== SUPPORTED_SCHEMA) return 'app-too-old'
  if (!installed) return 'install'
  return installed.dbSha256 === manifest.dbSha256 ? 'none' : 'update'
}

/** true for a real https address that ends in a slash; false for the placeholder. */
export function isPackUrlConfigured(baseUrl: string): boolean {
  return /^https:\/\/[^<>\s]+\/$/.test(baseUrl)
}

const SHA256 = /^[0-9a-f]{64}$/i
const MAX_ZIP_BYTES = 1024 ** 3
const MAX_DB_BYTES = 4 * 1024 ** 3

/**
 * Checks a manifest that came from the network before anything in it is used.
 * The file name becomes part of an address and of a path on the phone, so only a plain name is allowed.
 */
export function parseManifest(value: unknown): Manifest {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('manifest: not an object')
  const raw = value as Record<string, unknown>
  const text = (key: string, max: number): string => {
    const v = raw[key]
    if (typeof v !== 'string' || v.length === 0 || v.length > max) throw new Error(`manifest: bad ${key}`)
    return v
  }
  const whole = (key: string, max: number): number => {
    const v = raw[key]
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > max) throw new Error(`manifest: bad ${key}`)
    return v
  }
  const hash = (key: string): string => {
    const v = text(key, 64)
    if (!SHA256.test(v)) throw new Error(`manifest: bad ${key}`)
    return v.toLowerCase()
  }
  const file = text('file', 100)
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/.test(file)) throw new Error('manifest: bad file')
  const optionalText = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string).slice(0, 500) : '')
  const optionalCount = (key: string) => (typeof raw[key] === 'number' && Number.isFinite(raw[key]) ? (raw[key] as number) : 0)
  return {
    schemaVersion: whole('schemaVersion', 1_000_000) as Manifest['schemaVersion'],
    packVersion: text('packVersion', 60),
    sourceCommit: optionalText('sourceCommit'),
    builtAt: optionalText('builtAt'),
    scope: optionalText('scope') as Manifest['scope'],
    entryCount: optionalCount('entryCount'),
    nodeCount: optionalCount('nodeCount'),
    dbBytes: whole('dbBytes', MAX_DB_BYTES),
    zipBytes: whole('zipBytes', MAX_ZIP_BYTES),
    zipSha256: hash('zipSha256'),
    dbSha256: hash('dbSha256'),
    file,
    attribution: optionalText('attribution'),
    fileCounts: {},
  }
}

/** The file operations that downloading in parts needs. */
export interface ChunkIo {
  /** Bytes of this file already on the phone from an earlier try. */
  partSize(): Promise<number>
  /** Fetch bytes from..to (both included) into a scratch file. Returns how many bytes arrived. */
  fetchRange(from: number, to: number, onBytes: (received: number) => void): Promise<number>
  /** Add the scratch file to the end of the partial file. */
  appendChunk(): Promise<void>
  /** The partial file is complete: give it its final name. */
  finish(): Promise<void>
  /** Throw the partial file away. */
  reset(): Promise<void>
}

/**
 * Downloads a file of a known size in parts. Parts that arrived stay on the phone,
 * so after a lost connection or a closed app the next try goes on where this one stopped.
 */
export async function downloadInChunks(
  io: ChunkIo,
  total: number,
  chunkBytes: number,
  onProgress: (received: number, total: number) => void,
  /** How often one part is asked for before giving up, and what to wait for between tries. */
  retry: { tries: number; pause: (attempt: number) => Promise<void> } = { tries: 1, pause: async () => {} },
): Promise<void> {
  let have = await io.partSize()
  if (have > total) {
    await io.reset()
    have = 0
  }
  while (have < total) {
    const start = have
    const to = Math.min(start + chunkBytes, total) - 1
    let got = 0
    for (let attempt = 1; ; attempt++) {
      try {
        got = await io.fetchRange(start, to, (received) => onProgress(Math.min(total, start + received), total))
        break
      } catch (error) {
        if (attempt >= retry.tries) throw error
        onProgress(start, total)
        await retry.pause(attempt)
      }
    }
    if (got !== to - start + 1) {
      // The server did not send the part that was asked for. The whole file is fine when nothing was there yet.
      if (start > 0 || got !== total) {
        await io.reset()
        throw new Error(`download: asked for ${to - start + 1} bytes, got ${got}`)
      }
    }
    await io.appendChunk()
    have = start + got
    onProgress(have, total)
  }
  await io.finish()
}

/** Free space needed for a download: the zip and the unpacked database exist together for a moment. */
export function spaceNeeded(manifest: Manifest): number {
  return manifest.zipBytes + manifest.dbBytes + SPACE_MARGIN_BYTES
}

export type PackErrorReason = 'offline' | 'no-space' | 'bad-file' | 'app-too-old' | 'not-configured' | 'cannot-open'

export type PackState =
  | { kind: 'checking' }
  | { kind: 'missing'; manifest: Manifest; needsBytes: number; freeBytes: number }
  | { kind: 'downloading'; received: number; total: number }
  | { kind: 'installing' }
  | { kind: 'ready'; packVersion: string; updateWaiting: boolean; appTooOld: boolean }
  | { kind: 'error'; reason: PackErrorReason }

/** Everything the manager needs from the phone. The real one uses Expo modules; tests use a fake. */
export interface PackIo {
  paths: {
    /** Where a zip is downloaded to. One path per file name, so a partial download of another pack is never continued. */
    download(file: string): string
    unzipDir: string
    unzippedDb: string
    /** The pack the app reads. */
    pack: string
    /** A checked newer pack, waiting for the next app start. In the same folder as the pack, so the swap is one rename. */
    waiting: string
  }
  now(): number
  fetchManifest(): Promise<Manifest>
  freeBytes(): Promise<number>
  isOnWifi(): Promise<boolean>
  /** Continues a partial file at `to` when there is one. */
  download(url: string, to: string, totalBytes: number, onProgress: (received: number, total: number) => void): Promise<void>
  sha256(path: string): Promise<string>
  unzip(zip: string, toDir: string): Promise<void>
  checkDb(path: string): Promise<{ schemaVersion: number; ok: boolean }>
  /** Moves `from` over `to` in one step. */
  replaceFile(from: string, to: string): Promise<void>
  /** Removes a file if it is there. Never throws. */
  remove(path: string): Promise<void>
  getInstalled(): Promise<InstalledPack | null>
  setInstalled(pack: InstalledPack | null): Promise<void>
  getWaiting(): Promise<InstalledPack | null>
  setWaiting(pack: InstalledPack | null): Promise<void>
  getLastCheck(): Promise<number | null>
  setLastCheck(at: number): Promise<void>
}

/**
 * What a check for newer text found: nothing newer; newer text already fetched and waiting for the next start;
 * newer text that is not fetched yet; newer text this app cannot read; or the check could not be made.
 */
export type UpdateResult = 'current' | 'waiting' | 'available' | 'app-too-old' | 'failed'

class PackFailure extends Error {
  constructor(readonly reason: PackErrorReason) {
    super(reason)
  }
}

export class PackManager {
  state: PackState = { kind: 'checking' }
  /** The last manifest read from the network, if any. */
  manifest: Manifest | null = null
  private installed: InstalledPack | null = null
  private waiting = false
  private appTooOld = false
  private busy = false
  private readonly listeners = new Set<(state: PackState) => void>()

  constructor(private readonly io: PackIo, private readonly baseUrl: string = PACK_BASE_URL) {}

  subscribe(listener: (state: PackState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private set(state: PackState): void {
    this.state = state
    for (const listener of this.listeners) listener(state)
  }

  private setReady(): void {
    if (this.installed) this.set({ kind: 'ready', packVersion: this.installed.packVersion, updateWaiting: this.waiting, appTooOld: this.appTooOld })
  }

  /** Call at app start, before the pack is opened: puts a waiting update in place. */
  async applyWaitingUpdate(): Promise<void> {
    const waiting = await this.io.getWaiting()
    if (!waiting) return
    try {
      await this.io.replaceFile(this.io.paths.waiting, this.io.paths.pack)
      await this.io.setInstalled(waiting)
    } catch {
      await this.io.remove(this.io.paths.waiting) // the old pack is still in place
    }
    await this.io.setWaiting(null)
  }

  /**
   * The installed pack could not be opened. If the file fails its check it is forgotten, so the download
   * is offered again. If the file is sound, it is kept: the person may have no internet to fetch it again.
   */
  async reportUnreadable(): Promise<void> {
    const check = await this.io.checkDb(this.io.paths.pack).catch(() => ({ schemaVersion: 0, ok: false }))
    if (check.ok && check.schemaVersion === SUPPORTED_SCHEMA) {
      this.set({ kind: 'error', reason: 'cannot-open' })
      return
    }
    await this.io.setInstalled(null)
    await this.io.remove(this.io.paths.pack)
    this.installed = null
    await this.start()
  }

  /** Decides what the app can do right now. With a pack installed it never waits for the network. */
  async start(): Promise<void> {
    this.installed = await this.io.getInstalled()
    this.waiting = (await this.io.getWaiting()) !== null
    if (this.installed) {
      this.setReady()
      return
    }
    if (!isPackUrlConfigured(this.baseUrl)) {
      this.set({ kind: 'error', reason: 'not-configured' })
      return
    }
    this.set({ kind: 'checking' })
    try {
      this.manifest = await this.io.fetchManifest()
    } catch {
      this.set({ kind: 'error', reason: 'offline' })
      return
    }
    if (decidePackAction(null, this.manifest) === 'app-too-old') {
      this.set({ kind: 'error', reason: 'app-too-old' })
      return
    }
    this.set({ kind: 'missing', manifest: this.manifest, needsBytes: spaceNeeded(this.manifest), freeBytes: await this.io.freeBytes() })
  }

  /** Download, check and unpack. Returns the path of a database that passed every check, or throws a PackFailure. */
  private async fetchChecked(manifest: Manifest, progress: (received: number, total: number) => void, unpacking: () => void): Promise<string> {
    const { paths } = this.io
    const zip = paths.download(manifest.file)
    try {
      await this.io.download(this.baseUrl + manifest.file, zip, manifest.zipBytes, progress)
    } catch {
      throw new PackFailure('offline') // the partial file stays, so the next try continues it
    }
    if ((await this.io.sha256(zip)) !== manifest.zipSha256) {
      await this.io.remove(zip)
      throw new PackFailure('bad-file')
    }
    unpacking()
    let check = { schemaVersion: 0, ok: false }
    try {
      await this.io.unzip(zip, paths.unzipDir)
      check = await this.io.checkDb(paths.unzippedDb)
    } catch {
      // handled below as a bad file
    }
    await this.io.remove(zip)
    if (!check.ok || check.schemaVersion !== SUPPORTED_SCHEMA) {
      await this.io.remove(paths.unzippedDb)
      throw new PackFailure('bad-file')
    }
    return paths.unzippedDb
  }

  /** Fetch a newer pack and leave it waiting for the next start. The pack in use is not touched. */
  private async fetchUpdate(manifest: Manifest, progress: (received: number, total: number) => void): Promise<void> {
    const checked = await this.fetchChecked(manifest, progress, () => {})
    try {
      await this.io.replaceFile(checked, this.io.paths.waiting)
    } catch {
      await this.io.remove(checked)
      await this.io.remove(this.io.paths.waiting)
      throw new PackFailure('bad-file')
    }
    await this.io.setWaiting({ packVersion: manifest.packVersion, dbSha256: manifest.dbSha256 })
    this.waiting = true
  }

  /** The first install. With a pack installed this does nothing; updates go through checkNow and downloadUpdate. */
  async installNow(): Promise<void> {
    if (this.busy || this.installed) return
    this.busy = true
    try {
      await this.firstInstall()
    } finally {
      this.busy = false
    }
  }

  private async firstInstall(): Promise<void> {
    if (!isPackUrlConfigured(this.baseUrl)) {
      this.set({ kind: 'error', reason: 'not-configured' })
      return
    }
    try {
      this.manifest ??= await this.io.fetchManifest()
    } catch {
      this.set({ kind: 'error', reason: 'offline' })
      return
    }
    const manifest = this.manifest
    if (decidePackAction(null, manifest) === 'app-too-old') {
      this.set({ kind: 'error', reason: 'app-too-old' })
      return
    }
    if ((await this.io.freeBytes()) < spaceNeeded(manifest)) {
      this.set({ kind: 'error', reason: 'no-space' })
      return
    }
    try {
      this.set({ kind: 'downloading', received: 0, total: manifest.zipBytes })
      const checked = await this.fetchChecked(
        manifest,
        (received, total) => this.set({ kind: 'downloading', received, total: total > 0 ? total : manifest.zipBytes }),
        () => this.set({ kind: 'installing' }),
      )
      await this.io.replaceFile(checked, this.io.paths.pack)
      this.installed = { packVersion: manifest.packVersion, dbSha256: manifest.dbSha256 }
      await this.io.setInstalled(this.installed)
      await this.io.setLastCheck(this.io.now())
      this.setReady()
    } catch (error) {
      this.set({ kind: 'error', reason: error instanceof PackFailure ? error.reason : 'bad-file' })
    }
  }

  /** Whether the phone is on Wi-Fi now, for screens that warn before a large download. */
  isOnWifi(): Promise<boolean> {
    return this.io.isOnWifi().catch(() => false)
  }

  /** Reads the published manifest and says how it compares with what is on the phone. Fetches no pack. */
  private async look(): Promise<UpdateResult> {
    try {
      this.manifest = await this.io.fetchManifest()
    } catch {
      return 'failed'
    }
    const action = decidePackAction(this.installed, this.manifest)
    this.appTooOld = action === 'app-too-old'
    if (action === 'app-too-old') return 'app-too-old'
    if (action !== 'update') return 'current'
    return (await this.io.getWaiting())?.dbSha256 === this.manifest.dbSha256 ? 'waiting' : 'available'
  }

  /** Fetches the pack of the last manifest and leaves it waiting. The pack in use stays whatever happens. */
  private async fetchNow(progress: (received: number, total: number) => void): Promise<'waiting' | 'failed'> {
    const manifest = this.manifest
    if (!manifest) return 'failed'
    try {
      if ((await this.io.freeBytes()) < spaceNeeded(manifest)) return 'failed'
      await this.fetchUpdate(manifest, progress)
      return 'waiting'
    } catch {
      return 'failed' // offline, or the new file was bad; nothing of it is left behind
    }
  }

  private async guarded<T>(idle: T, work: () => Promise<T>): Promise<T> {
    if (this.busy || !this.installed || !isPackUrlConfigured(this.baseUrl)) return idle
    this.busy = true
    try {
      return await work()
    } catch {
      return idle
    } finally {
      this.busy = false
      this.setReady()
    }
  }

  /**
   * Look for a newer pack in the background and fetch it: at most once a day, and only on Wi-Fi.
   * Never shows an error. A check counts as done for the day only when it ended with "nothing newer"
   * or with the newer pack fetched; anything else is tried again at the next start.
   */
  async checkForUpdate(): Promise<void> {
    await this.guarded(undefined, async () => {
      const last = await this.io.getLastCheck()
      if (last !== null && this.io.now() - last < CHECK_INTERVAL_MS) return
      let found = await this.look()
      if (found === 'available' && (await this.io.isOnWifi())) found = await this.fetchNow(() => {})
      if (found === 'current' || found === 'waiting') await this.io.setLastCheck(this.io.now())
    })
  }

  /** A check the user asked for. It only looks; the screen then says the size and asks before downloadUpdate. */
  checkNow(): Promise<UpdateResult> {
    return this.guarded<UpdateResult>('failed', () => this.look())
  }

  /** The user said yes to the download, on whatever network they are on. */
  downloadUpdate(onProgress: (received: number, total: number) => void = () => {}): Promise<'waiting' | 'failed'> {
    return this.guarded<'waiting' | 'failed'>('failed', async () => {
      const found = await this.look()
      if (found === 'waiting') return 'waiting'
      return found === 'available' ? this.fetchNow(onProgress) : 'failed'
    })
  }
}
