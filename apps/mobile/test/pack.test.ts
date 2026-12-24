import { expect, test } from 'vitest'
import type { Manifest } from '@tipitaka/textkit'
import { PackManager, SPACE_MARGIN_BYTES, decidePackAction, downloadInChunks, isPackUrlConfigured, parseManifest, spaceNeeded } from '../src/core/pack.ts'
import type { ChunkIo, InstalledPack, PackIo, PackState } from '../src/core/pack.ts'

const M: Manifest = {
  schemaVersion: 1, packVersion: '20261224-0e53332', sourceCommit: '0e53332', builtAt: '2026-12-24T00:00:00Z', scope: 'sutta',
  entryCount: 81277, nodeCount: 7654, dbBytes: 216e6, zipBytes: 52e6, zipSha256: 'zip-sha', dbSha256: 'db-sha-new',
  file: 'sutta-pack-0438.zip', attribution: '', fileCounts: {},
}
const OLD: InstalledPack = { packVersion: '20261201-aaaaaaa', dbSha256: 'db-sha-old' }
const DAY = 24 * 60 * 60 * 1000

interface FakeOptions {
  manifest?: Manifest; installed?: InstalledPack; waiting?: InstalledPack; offline?: boolean; free?: number; sha?: string
  checkDb?: { schemaVersion: number; ok: boolean }; failDownloadOnce?: boolean; wifi?: boolean; lastCheck?: number; failReplace?: boolean
}

function fakeIo(o: FakeOptions = {}) {
  let installed = o.installed ?? null
  let waiting = o.waiting ?? null
  let lastCheck = o.lastCheck ?? null
  let failNext = o.failDownloadOnce === true
  const manifest = o.manifest ?? M
  const partial = new Map<string, number>()
  const io = {
    calls: [] as string[],
    files: new Set<string>(),
    downloadStarts: [] as number[],
    bytesBeforeFailure: 20e6,
    clock: 1_800_000_000_000,
    paths: { download: (file: string) => `cache/${file}`, unzipDir: 'cache/unzip', unzippedDb: 'cache/unzip/sutta.db', pack: 'db/sutta.db', waiting: 'db/sutta.next.db' },
    now: () => io.clock,
    async fetchManifest() { io.calls.push('fetchManifest'); if (o.offline) throw new Error('no network'); return manifest },
    async freeBytes() { return o.free ?? 2e9 },
    async isOnWifi() { return o.wifi ?? true },
    async download(_url: string, to: string, _total: number, onProgress: (received: number, total: number) => void) {
      io.calls.push('download')
      const from = partial.get(to) ?? 0
      io.downloadStarts.push(from)
      if (failNext) { failNext = false; partial.set(to, io.bytesBeforeFailure); throw new Error('connection lost') }
      onProgress(manifest.zipBytes, manifest.zipBytes)
      partial.delete(to); io.files.add(to)
    },
    async sha256() { io.calls.push('sha256'); return o.sha ?? manifest.zipSha256 },
    async unzip(_zip: string, toDir: string) { io.calls.push('unzip'); io.files.add(`${toDir}/sutta.db`) },
    async checkDb() { io.calls.push('checkDb'); return o.checkDb ?? { schemaVersion: 1, ok: true } },
    async replaceFile(from: string, to: string) {
      io.calls.push(`replaceFile ${from} -> ${to}`)
      if (o.failReplace) throw new Error('disk error')
      io.files.delete(from); io.files.add(to)
    },
    async remove(path: string) { io.calls.push(`remove ${path}`); io.files.delete(path); partial.delete(path) },
    async getInstalled() { return installed },
    async setInstalled(v: InstalledPack | null) { io.calls.push('setInstalled'); installed = v },
    async getWaiting() { return waiting },
    async setWaiting(v: InstalledPack | null) { waiting = v },
    async getLastCheck() { return lastCheck },
    async setLastCheck(at: number) { lastCheck = at },
  }
  return io satisfies PackIo
}
const URL = 'https://example.org/releases/download/pack-v1/'
const started = async (io: PackIo) => { const pm = new PackManager(io, URL); await pm.start(); return pm }

test('decidePackAction', () => {
  expect(decidePackAction(null, M)).toBe('install')
  expect(decidePackAction({ packVersion: 'any label', dbSha256: 'db-sha-new' }, M)).toBe('none')
  expect(decidePackAction(OLD, M)).toBe('update')
  expect(decidePackAction({ packVersion: M.packVersion, dbSha256: 'other' }, M)).toBe('update') // same label, other content
  expect(decidePackAction(OLD, { ...M, schemaVersion: 2 as 1 })).toBe('app-too-old')
  expect(decidePackAction(null, { ...M, schemaVersion: 2 as 1 })).toBe('app-too-old')
})

test('space needed is the zip, the unpacked database and a margin', () => {
  expect(spaceNeeded(M)).toBe(52e6 + 216e6 + SPACE_MARGIN_BYTES)
})

test('first start with nothing installed shows what the download needs, and downloads nothing by itself', async () => {
  const io = fakeIo({ free: 1e9 })
  const pm = await started(io)
  expect(pm.state).toEqual({ kind: 'missing', manifest: M, needsBytes: spaceNeeded(M), freeBytes: 1e9 })
  expect(io.calls).not.toContain('download')
})

test('a first install goes through download, check, unzip, check, and only then becomes the pack', async () => {
  const io = fakeIo()
  const pm = await started(io)
  const seen: PackState['kind'][] = []
  pm.subscribe((s) => { if (seen.at(-1) !== s.kind) seen.push(s.kind) })
  await pm.installNow()
  expect(seen).toEqual(['downloading', 'installing', 'ready'])
  expect(pm.state).toEqual({ kind: 'ready', packVersion: M.packVersion, updateWaiting: false, appTooOld: false })
  expect(io.calls.filter((c) => !c.startsWith('remove') && c !== 'fetchManifest')).toEqual(
    ['download', 'sha256', 'unzip', 'checkDb', 'replaceFile cache/unzip/sutta.db -> db/sutta.db', 'setInstalled'])
  expect(await io.getInstalled()).toEqual({ packVersion: M.packVersion, dbSha256: M.dbSha256 })
  expect([...io.files]).toEqual(['db/sutta.db']) // the zip and the unpacked copy are gone
})

test('not enough space is reported before any download', async () => {
  const io = fakeIo({ free: 100e6 }); const pm = new PackManager(io, URL); await pm.start(); await pm.installNow()
  expect(pm.state).toEqual({ kind: 'error', reason: 'no-space' }); expect(io.calls).not.toContain('download')
  expect(pm.manifest).toEqual(M) // the screen can still say how much is needed
})

test('a file with the wrong checksum is removed and nothing is installed', async () => {
  const io = fakeIo({ sha: 'wrong' }); const pm = new PackManager(io, URL); await pm.start(); await pm.installNow()
  expect(pm.state).toEqual({ kind: 'error', reason: 'bad-file' })
  expect(io.calls.some((c) => c.startsWith('replaceFile'))).toBe(false)
  expect(io.calls).toContain('remove cache/sutta-pack-0438.zip')
  expect(io.calls).not.toContain('unzip')
  expect(await io.getInstalled()).toBeNull()
})

test('an unpacked database that fails its check, or has another schema, is never installed', async () => {
  for (const checkDb of [{ schemaVersion: 1, ok: false }, { schemaVersion: 2, ok: true }]) {
    const io = fakeIo({ checkDb }); const pm = await started(io); await pm.installNow()
    expect(pm.state).toEqual({ kind: 'error', reason: 'bad-file' })
    expect(io.calls.some((c) => c.startsWith('replaceFile'))).toBe(false)
    expect([...io.files]).toEqual([])
  }
})

test('a failed update keeps the old pack', async () => {
  const io = fakeIo({ installed: OLD, checkDb: { schemaVersion: 1, ok: false } })
  const pm = new PackManager(io, URL); await pm.start()
  expect(await pm.downloadUpdate()).toBe('failed')
  expect(io.calls).toContain('checkDb')                      // it really got as far as the check
  expect(await io.getInstalled()).toEqual(OLD); expect(pm.state).toMatchObject({ kind: 'ready', packVersion: OLD.packVersion, updateWaiting: false })
  expect(await io.getWaiting()).toBeNull()
})

test('offline with a pack installed is ready; offline without one is an error', async () => {
  expect((await started(fakeIo({ offline: true, installed: OLD }))).state.kind).toBe('ready')
  expect((await started(fakeIo({ offline: true }))).state).toEqual({ kind: 'error', reason: 'offline' })
})

test('with a pack installed, start does not wait for the network', async () => {
  const io = fakeIo({ installed: OLD })
  const pm = await started(io)
  expect(pm.state).toEqual({ kind: 'ready', packVersion: OLD.packVersion, updateWaiting: false, appTooOld: false })
  expect(io.calls).toEqual([])
})

test('an interrupted download is continued, not restarted from nothing', async () => {
  const io = fakeIo({ failDownloadOnce: true }); const pm = new PackManager(io, URL); await pm.start()
  await pm.installNow()
  expect(pm.state).toEqual({ kind: 'error', reason: 'offline' })
  await pm.installNow()
  expect(io.downloadStarts).toEqual([0, io.bytesBeforeFailure]); expect(pm.state.kind).toBe('ready')
})

test('a newer schema with nothing installed asks for an app update', async () => {
  const pm = await started(fakeIo({ manifest: { ...M, schemaVersion: 2 as 1 } }))
  expect(pm.state).toEqual({ kind: 'error', reason: 'app-too-old' })
})

test('a newer schema with a pack installed keeps the pack and says the app is too old', async () => {
  const io = fakeIo({ installed: OLD, manifest: { ...M, schemaVersion: 2 as 1 } })
  const pm = await started(io); await pm.checkForUpdate()
  expect(pm.state).toEqual({ kind: 'ready', packVersion: OLD.packVersion, updateWaiting: false, appTooOld: true })
  expect(io.calls).not.toContain('download')
})

test('an update is fetched in the background on Wi-Fi and waits for the next start', async () => {
  const io = fakeIo({ installed: OLD })
  const pm = await started(io); await pm.checkForUpdate()
  expect(pm.state).toEqual({ kind: 'ready', packVersion: OLD.packVersion, updateWaiting: true, appTooOld: false })
  expect(await io.getInstalled()).toEqual(OLD)                       // the open pack is not touched
  expect(io.calls).toContain('replaceFile cache/unzip/sutta.db -> db/sutta.next.db')
  expect(await io.getWaiting()).toEqual({ packVersion: M.packVersion, dbSha256: M.dbSha256 })

  const next = new PackManager(io, URL)                                    // the next app start
  await next.applyWaitingUpdate(); await next.start()
  expect(io.calls).toContain('replaceFile db/sutta.next.db -> db/sutta.db')
  expect(await io.getInstalled()).toEqual({ packVersion: M.packVersion, dbSha256: M.dbSha256 })
  expect(await io.getWaiting()).toBeNull()
  expect(next.state).toMatchObject({ kind: 'ready', packVersion: M.packVersion, updateWaiting: false })
})

test('no background update on mobile data, and at most one check a day', async () => {
  const mobile = fakeIo({ installed: OLD, wifi: false })
  await (await started(mobile)).checkForUpdate()
  expect(mobile.calls).not.toContain('download')

  const recent = fakeIo({ installed: OLD, lastCheck: 1_800_000_000_000 - DAY + 60_000 })
  await (await started(recent)).checkForUpdate()
  expect(recent.calls).toEqual([])
  const dayOld = fakeIo({ installed: OLD, lastCheck: 1_800_000_000_000 - DAY - 1 })
  await (await started(dayOld)).checkForUpdate()
  expect(dayOld.calls).toContain('fetchManifest')
})

test('a background update that fails leaves no files and no error on screen', async () => {
  for (const o of [{ sha: 'wrong' }, { checkDb: { schemaVersion: 1, ok: false } }, { free: 1 }, { offline: true }]) {
    const io = fakeIo({ installed: OLD, ...o })
    const pm = await started(io); await pm.checkForUpdate()
    expect(pm.state).toEqual({ kind: 'ready', packVersion: OLD.packVersion, updateWaiting: false, appTooOld: false })
    expect([...io.files]).toEqual([])
    expect(await io.getWaiting()).toBeNull()
  }
})

test('a waiting update that cannot be put in place is dropped and the old pack stays', async () => {
  const io = fakeIo({ installed: OLD, waiting: { packVersion: 'new', dbSha256: 'n' }, failReplace: true })
  const pm = new PackManager(io, URL); await pm.applyWaitingUpdate(); await pm.start()
  expect(await io.getInstalled()).toEqual(OLD)
  expect(await io.getWaiting()).toBeNull()
  expect(io.calls).toContain('remove db/sutta.next.db')
  expect(pm.state).toMatchObject({ kind: 'ready', packVersion: OLD.packVersion })
})

test('the same pack is not downloaded again', async () => {
  const io = fakeIo({ installed: { packVersion: 'x', dbSha256: M.dbSha256 } })
  const pm = await started(io); await pm.checkForUpdate(); await pm.installNow()
  expect(io.calls).not.toContain('download')
  expect(pm.state).toMatchObject({ kind: 'ready', updateWaiting: false })
})

test('a pack that turns out to be unreadable is forgotten, and the app offers the download again', async () => {
  const io = fakeIo({ installed: OLD, checkDb: { schemaVersion: 1, ok: false } })
  const pm = await started(io)
  io.files.add('db/sutta.db')
  await pm.reportUnreadable()
  expect(await io.getInstalled()).toBeNull()
  expect(io.files.has('db/sutta.db')).toBe(false)
  expect(pm.state.kind).toBe('missing')
})

test('a build with no download address says so, instead of blaming the internet', async () => {
  expect(isPackUrlConfigured('https://github.com/<owner>/<repo>/releases/download/pack-v1/')).toBe(false)
  expect(isPackUrlConfigured('http://example.org/pack/')).toBe(false)
  expect(isPackUrlConfigured('https://example.org/pack')).toBe(false)
  expect(isPackUrlConfigured('')).toBe(false)
  expect(isPackUrlConfigured(URL)).toBe(true)
  const io = fakeIo()
  const pm = new PackManager(io); await pm.start()   // the placeholder address
  expect(pm.state).toEqual({ kind: 'error', reason: 'not-configured' })
  expect(io.calls).toEqual([])
  const withPack = new PackManager(fakeIo({ installed: OLD })); await withPack.start(); await withPack.checkForUpdate()
  expect(withPack.state.kind).toBe('ready')            // an installed pack still works
})

test('the download address is the base address plus the file name from the manifest', async () => {
  const urls: string[] = []
  const io = fakeIo()
  const download = io.download
  io.download = async (url, ...rest) => { urls.push(url); return download(url, ...rest) }
  const pm = await started(io); await pm.installNow()
  expect(urls).toEqual([URL + M.file])
})

test('a manifest from the network is checked field by field', () => {
  const good = JSON.parse(JSON.stringify({ ...M, zipSha256: 'a'.repeat(64), dbSha256: 'B'.repeat(64) }))
  expect(parseManifest(good)).toMatchObject({ file: M.file, zipBytes: 52e6, zipSha256: 'a'.repeat(64), dbSha256: 'b'.repeat(64) })
  const bad: Record<string, unknown>[] = [
    { file: '../../evil.zip' }, { file: 'pack.zip?x=1' }, { file: 'https://evil.example/p.zip' }, { file: 'pack.exe' }, { file: 7 },
    { zipBytes: -1 }, { zipBytes: 1.5 }, { zipBytes: '52000000' }, { zipBytes: 3e9 }, { dbBytes: 0 }, { dbBytes: 9e9 },
    { zipSha256: 'xyz' }, { dbSha256: '' }, { schemaVersion: '1' }, { schemaVersion: 0 }, { packVersion: '' }, { packVersion: 'x'.repeat(200) },
  ]
  for (const change of bad) expect(() => parseManifest({ ...good, ...change }), JSON.stringify(change)).toThrow()
  for (const notAnObject of [null, 'text', 7, [], undefined]) expect(() => parseManifest(notAnObject)).toThrow()
  // A newer schema is still a valid manifest: the manager answers it with "update the app".
  expect(parseManifest({ ...good, schemaVersion: 2 }).schemaVersion).toBe(2)
})

function fakeChunks(o: { part?: number; total: number; ignoreRange?: boolean; failAt?: number }) {
  const io = {
    part: o.part ?? 0, chunk: 0, finished: false, resets: 0, ranges: [] as [number, number][],
    async partSize() { return io.part },
    async fetchRange(from: number, to: number, onBytes: (n: number) => void) {
      io.ranges.push([from, to])
      if (o.failAt !== undefined && from >= o.failAt) throw new Error('connection lost')
      io.chunk = o.ignoreRange ? o.total : to - from + 1
      onBytes(io.chunk)
      return io.chunk
    },
    async appendChunk() { io.part += io.chunk; io.chunk = 0 },
    async finish() { io.finished = true },
    async reset() { io.resets += 1; io.part = 0 },
  }
  return io satisfies ChunkIo
}

test('a file is fetched in parts, and each part is asked for by its byte range', async () => {
  const io = fakeChunks({ total: 25 })
  const seen: number[] = []
  await downloadInChunks(io, 25, 10, (received) => seen.push(received))
  expect(io.ranges).toEqual([[0, 9], [10, 19], [20, 24]])
  expect(io.part).toBe(25); expect(io.finished).toBe(true)
  expect(seen.at(-1)).toBe(25)
  expect(Math.max(...seen)).toBe(25)
})

test('parts already on the phone are not fetched again', async () => {
  const io = fakeChunks({ total: 25, part: 13 })
  await downloadInChunks(io, 25, 10, () => {})
  expect(io.ranges).toEqual([[13, 22], [23, 24]])
  expect(io.finished).toBe(true)
})

test('a lost connection keeps the parts that arrived', async () => {
  const io = fakeChunks({ total: 25, failAt: 10 })
  await expect(downloadInChunks(io, 25, 10, () => {})).rejects.toThrow('connection lost')
  expect(io.part).toBe(10); expect(io.finished).toBe(false)
})

test('a complete partial file only needs finishing; one that is too long is thrown away', async () => {
  const done = fakeChunks({ total: 25, part: 25 })
  await downloadInChunks(done, 25, 10, () => {})
  expect(done.ranges).toEqual([]); expect(done.finished).toBe(true)
  const tooLong = fakeChunks({ total: 25, part: 40 })
  await downloadInChunks(tooLong, 25, 10, () => {})
  expect(tooLong.resets).toBe(1); expect(tooLong.ranges[0]).toEqual([0, 9]); expect(tooLong.part).toBe(25)
})

test('a server that sends the whole file instead of a part is accepted at the start and refused later', async () => {
  const fresh = fakeChunks({ total: 25, ignoreRange: true })
  await downloadInChunks(fresh, 25, 10, () => {})
  expect(fresh.part).toBe(25); expect(fresh.finished).toBe(true)
  const midway = fakeChunks({ total: 25, part: 10, ignoreRange: true })
  await expect(downloadInChunks(midway, 25, 10, () => {})).rejects.toThrow()
  expect(midway.resets).toBe(1) // the mixed-up partial file is not kept
  expect(midway.finished).toBe(false)
})


test('a pack that could not be opened but passes its check is kept, not deleted', async () => {
  const io = fakeIo({ installed: OLD })                     // checkDb says the file is fine
  const pm = await started(io)
  io.files.add('db/sutta.db')
  await pm.reportUnreadable()
  expect(await io.getInstalled()).toEqual(OLD)
  expect(io.files.has('db/sutta.db')).toBe(true)
  expect(pm.state).toEqual({ kind: 'error', reason: 'cannot-open' })
  await pm.start()                                          // "Try again"
  expect(pm.state).toMatchObject({ kind: 'ready', packVersion: OLD.packVersion })
})

test('a check the user asked for looks, says what it found, and downloads nothing by itself', async () => {
  const current = await started(fakeIo({ installed: { packVersion: 'x', dbSha256: M.dbSha256 } }))
  expect(await current.checkNow()).toBe('current')

  const io = fakeIo({ installed: OLD, wifi: false, lastCheck: 1_800_000_000_000 }) // asked for: the daily limit does not stop it
  const pm = await started(io)
  expect(await pm.checkNow()).toBe('available')
  expect(pm.manifest?.zipBytes).toBe(M.zipBytes)             // so the screen can say how big it is
  expect(io.calls).not.toContain('download')
  expect(pm.state).toMatchObject({ kind: 'ready', updateWaiting: false })

  expect(await (await started(fakeIo({ installed: OLD, manifest: { ...M, schemaVersion: 2 as 1 } }))).checkNow()).toBe('app-too-old')
  expect(await (await started(fakeIo({ installed: OLD, offline: true }))).checkNow()).toBe('failed')
  expect(await (await started(fakeIo())).checkNow()).toBe('failed') // nothing installed: nothing to check
})

test('the user starts the update download, sees progress, and it waits for the next start', async () => {
  const io = fakeIo({ installed: OLD, wifi: false })
  const pm = await started(io)
  expect(await pm.checkNow()).toBe('available')
  const seen: number[] = []
  expect(await pm.downloadUpdate((received) => seen.push(received))).toBe('waiting')
  expect(seen.at(-1)).toBe(M.zipBytes)
  expect(pm.state).toMatchObject({ kind: 'ready', packVersion: OLD.packVersion, updateWaiting: true })
  expect(await pm.checkNow()).toBe('waiting')                // and it is not offered a second time
  expect(await pm.downloadUpdate()).toBe('waiting')
  expect(io.calls.filter((c) => c === 'download')).toHaveLength(1)

  for (const o of [{ free: 1 }, { sha: 'wrong' }, { offline: true }]) {
    const failing = await started(fakeIo({ installed: OLD, ...o }))
    expect(await failing.downloadUpdate()).toBe('failed')
    expect(failing.state).toMatchObject({ kind: 'ready', packVersion: OLD.packVersion, updateWaiting: false })
  }
})

test('a check that could not finish its work is tried again at the next start, not a day later', async () => {
  // On mobile data: the newer text is seen but not fetched. That must not count as "checked today".
  const mobile = fakeIo({ installed: OLD, wifi: false })
  await (await started(mobile)).checkForUpdate()
  expect(await mobile.getLastCheck()).toBeNull()

  // A download that failed must not count either.
  const broken = fakeIo({ installed: OLD, sha: 'wrong' })
  await (await started(broken)).checkForUpdate()
  expect(await broken.getLastCheck()).toBeNull()

  // "Nothing newer" and a finished download do count.
  const same = fakeIo({ installed: { packVersion: 'x', dbSha256: M.dbSha256 } })
  await (await started(same)).checkForUpdate()
  expect(await same.getLastCheck()).toBe(same.clock)
  const fetched = fakeIo({ installed: OLD })
  await (await started(fetched)).checkForUpdate()
  expect(await fetched.getLastCheck()).toBe(fetched.clock)
})

test('"this app is too old for the newest text" is found again at every start, so the notice does not vanish', async () => {
  const io = fakeIo({ installed: OLD, manifest: { ...M, schemaVersion: 2 as 1 } })
  await (await started(io)).checkForUpdate()
  expect(await io.getLastCheck()).toBeNull()
  const nextStart = await started(io)
  await nextStart.checkForUpdate()
  expect(nextStart.state).toMatchObject({ kind: 'ready', appTooOld: true })
})

test('a part that fails is asked for again a few times before the download gives up', async () => {
  let failures = 2
  const pauses: number[] = []
  const io = fakeChunks({ total: 25 })
  const fetchRange = io.fetchRange
  io.fetchRange = async (from, to, onBytes) => {
    if (from === 10 && failures-- > 0) { io.ranges.push([from, to]); throw new Error('connection lost') }
    return fetchRange(from, to, onBytes)
  }
  await downloadInChunks(io, 25, 10, () => {}, { tries: 3, pause: async (attempt) => void pauses.push(attempt) })
  expect(io.ranges).toEqual([[0, 9], [10, 19], [10, 19], [10, 19], [20, 24]])
  expect(pauses).toEqual([1, 2])
  expect(io.finished).toBe(true)

  const hopeless = fakeChunks({ total: 25, failAt: 10 })
  await expect(downloadInChunks(hopeless, 25, 10, () => {}, { tries: 3, pause: async () => {} })).rejects.toThrow('connection lost')
  expect(hopeless.ranges.filter(([from]) => from === 10)).toHaveLength(3)
  expect(hopeless.part).toBe(10)                             // what arrived is kept for the next try
})
