# Mobile App Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Android app that downloads the text pack once, then lets a person browse, read and search the Sutta Pitaka in Pali, formal Sinhala and simple Sinhala with no internet.

**Architecture:** An Expo app in `apps/mobile`. All logic that touches the pack lives in `apps/mobile/src/core` as plain TypeScript behind a small `Db` interface, so it is tested on a computer against the fixture pack from plan 1. Screens are thin and call the core. The pack is a read-only SQLite file; the user's own data is in a second file, `user.db`, that pack updates never touch.

**Tech Stack:** Expo SDK 58, React Native 0.88, TypeScript, expo-router, expo-sqlite, expo-file-system, expo-crypto, expo-network, expo-localization, react-native-zip-archive, `@shopify/flash-list`, `@pnfo/singlish-search`, Noto Sans Sinhala and Noto Serif Sinhala fonts, vitest for the core, EAS Build for the APK.

**Spec:** [docs/OFFLINE-APP-STUDY.md](../../OFFLINE-APP-STUDY.md). This is plan 2 of 3. It needs plan 1, [2026-12-24-text-pack.md](2026-12-24-text-pack.md), finished and a pack published. Plan 3 covers highlights, notes, progress, backup, voice search, read-aloud, sharing and the daily passage.

## Global Constraints

- No AI service and no server of our own. The only network calls are to `https://github.com/<owner>/<repo>/releases/download/pack-latest/`.
- After the first pack download every feature in this plan works in flight mode.
- Source text is shown as stored, apart from the display rules of Task 2. It is never edited or saved back.
- Pack schema version supported by this app: `1`.
- Android first. Minimum Android 8 (API 26). The app is built with a development build, not Expo Go.
- Interface languages: Sinhala (default when the phone language is Sinhala) and English.
- Default reading text: simple Sinhala. Default search columns: all three.
- User positions are stored as `file:pageIdx:entryIdx`, never as `entry.id`.
- The About screen shows this text exactly: `Text: Buddha Jayanthi Tripitaka and Sinhala translations from tipitaka.lk and pitaka.lk (CC BY-ND 4.0). Unmodified.`
- Speed targets on a low-cost phone (2 GB memory): first search results within 500 ms, a sutta opens within 300 ms.
- Expo API names in this plan were read from the SDK 58 documentation on 24 December 2026. Before using one, open `https://docs.expo.dev/versions/v58.0.0/sdk/<module>/` and follow it if it differs.

## Carried over from building plan 1 (25 December 2026)

These facts were found while building the text pack. They override anything below that says otherwise.

- **Blocker for Task 1:** npm on the build computer points at a company package server that was not reachable, and switching it is the owner's decision. Expo and React Native cannot be installed until npm can reach a registry.
- The pack builder uses Node's built-in `node:sqlite`, not better-sqlite3. Test helpers here do the same.
- Measured pack: database 216 MB, zip 52 MB (not 36 MB). The setup screen shows the real numbers from the manifest.
- `entry` has a column `type_sinh`. 26,662 Pali verses are plain paragraphs on the Sinhala side, so each side is drawn with its own type.
- `parseMarkup` runs can carry `underline: true` (the source uses `__text__`). The `$$` markers of the source are hidden by `parseMarkup`.
- The `Manifest` type is exported from `@tipitaka/textkit`.
- Imports inside `packages/textkit` carry `.ts` extensions. The app's `tsconfig.json` needs `allowImportingTsExtensions`.
- Node titles (`title_pali`, `title_sinh`) already have markup and footnote pointers removed.
- Text before the first heading of a file (for example a centred `3.`) belongs to that first heading, so a sutta can start with one centred line before its title.
- The first pack has 54 suttas with common names and 10 topics.

## Review Focus

1. **The download is interrupted** (network lost, app closed). Expected: the next start resumes or restarts it, and a half-written file is never opened as the pack. Test in Task 5.
2. **Not enough free space.** Expected: a clear message before the download starts, with the space needed. Test in Task 5.
3. **A pack update fails its checks.** Expected: the old pack stays in use and the app keeps working. Test in Task 5.
4. **The published pack has a newer schema than the app supports.** Expected: the old pack stays, and the app asks the user to update the app. Test in Task 5.
5. **A paragraph has no simple Sinhala text.** Expected: the reader shows the formal Sinhala for that paragraph, or the Pali if that is empty too, never a blank gap. Test in Task 3.

---

## File Structure

```
apps/mobile/
  app.json, eas.json, package.json, tsconfig.json
  app/                             expo-router screens
    _layout.tsx                    fonts, providers, pack gate
    index.tsx                      home
    setup.tsx                      first-run download
    library/[nodeKey].tsx          browse the tree
    read/[nodeKey].tsx             reader
    search.tsx                     search
    topics/index.tsx, topics/[slug].tsx
    settings.tsx, about.tsx
    debug.tsx                      device checks (development builds only)
  src/core/
    db.ts                          Db interface, expo-sqlite adapter
    library.ts                     tree and reading queries
    search.ts                      search pipeline
    pack.ts                        decidePackAction, PackManager
    settings.ts                    settings and last-read in user.db
  src/ui/                          EntryView, RichText, SearchResultRow, NodeRow, theme.ts
  src/i18n/                        si.json, en.json, index.ts
  test/                            vitest tests for src/core
packages/textkit/src/display.ts    displayPali, wordsWithOffsets, findRanges
```

---

### Task 1: App skeleton and device checks

**Files:**
- Create: `apps/mobile/*` from `npx create-expo-app@latest apps/mobile --template default@sdk-58`, then `app.json`, `eas.json`, `app/_layout.tsx`, `app/debug.tsx`

**Interfaces:**
- Produces: a development build that runs on an Android phone, and a written answer to three device questions.

- [ ] **Step 1: Create the app and install the modules**

Run `npx expo install expo-sqlite expo-file-system expo-crypto expo-network expo-localization expo-font @expo-google-fonts/noto-sans-sinhala @expo-google-fonts/noto-serif-sinhala @shopify/flash-list react-native-zip-archive` and `npm i @pnfo/singlish-search @tipitaka/textkit`. In `app.json`: name `Tipitaka Offline` (working name), Android package `lk.tipitakaoffline.app` (working id), `"newArchEnabled": true`, `minSdkVersion` 26 through `expo-build-properties`.

- [ ] **Step 2: Write `eas.json`**

Profiles: `development` (`developmentClient: true`, `distribution: internal`, Android `buildType: apk`) and `preview` (`distribution: internal`, Android `buildType: apk`).

- [ ] **Step 3: Write `app/debug.tsx` with three checks that print PASS or FAIL**

1. **Sinhala search setting.** Open an in-memory database, run `CREATE VIRTUAL TABLE t USING fts5(a, tokenize="unicode61 remove_diacritics 0 categories 'L* N* Co Mn Mc'")`, insert `ධම්මං සරණං ගච්ඡාමි`, and expect `SELECT count(*) FROM t WHERE t MATCH '"ධම්මං"'` to be 1 and `MATCH '"ධම"'` to be 0. Then create `fts5vocab` on it and expect 3 terms.
2. **Unzip.** Write a small zip to the cache folder, unzip it with `react-native-zip-archive`, and read the file back.
3. **Sinhala rendering.** Show `බ්‍රහ්මජාල සූත්‍රය`, `අය්‍යො`, `ශ්‍රී`, and one line with a bold word in the middle, in both fonts.

- [ ] **Step 4: Build and run on a real phone**

Run: `eas build --profile development --platform android`, install the APK, open the debug screen.
Expected: checks 1 and 2 print PASS; the words in check 3 look the same as on tipitaka.lk in the phone's browser.

- [ ] **Step 5: Record the result and act on it**

Write the phone model, Android version and the three results at the top of `apps/mobile/README.md`. If check 1 fails, replace `expo-sqlite` with `op-sqlite` behind the `Db` interface of Task 3 before going on. If check 2 fails, publish the pack as plain `sutta.db` in plan 1's workflow and skip unzipping.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(mobile): app skeleton and device checks"
```

---

### Task 2: Display rules and match highlighting

**Files:**
- Create: `packages/textkit/src/display.ts`
- Modify: `packages/textkit/src/index.ts`
- Test: `packages/textkit/test/display.test.ts`

**Interfaces:**
- Consumes: `normalizeExact`, `foldSpelling`.
- Produces:
  - `displayPali(text: string): string`. The stored Pali has no joiner characters. For display it puts U+200D after a hal kirima (U+0DCA) that is followed by `ර` or `ය`.
  - `wordsWithOffsets(raw: string): { word: string; start: number; end: number }[]`. `word` is the `normalizeExact` form; `start` and `end` are positions in `raw`.
  - `findRanges(raw: string, terms: string[], opts: { fold: boolean; prefix: boolean }): [number, number][]`. The positions in `raw` of the words that match a term.

- [ ] **Step 1: Write the failing tests**

```ts
test('displayPali joins ra and ya', () => {
  expect(displayPali('බ්රහ්මජාලසුත්තං')).toBe('බ්‍රහ්මජාලසුත්තං')
  expect(displayPali('අය්යො')).toBe('අය්‍යො')
  expect(displayPali('ධම්මං')).toBe('ධම්මං')
})
test('wordsWithOffsets keeps raw positions through markup', () => {
  const raw = 'එකල **උදායී** තෙම'
  const w = wordsWithOffsets(raw)
  expect(w.map(x => x.word)).toEqual(['එකල', 'උදායී', 'තෙම'])
  expect(raw.slice(w[1].start, w[1].end)).toBe('උදායී')
})
test('findRanges: exact, prefix and folded', () => {
  const raw = 'නමො තස්ස භගවතො'
  expect(findRanges(raw, ['තස්ස'], { fold: false, prefix: false })).toEqual([[4, 8]])
  expect(findRanges(raw, ['භග'], { fold: false, prefix: true })).toEqual([[9, 15]])
  expect(findRanges(raw, ['බගවතො'], { fold: true, prefix: false })).toEqual([[9, 15]])
  expect(findRanges(raw, ['බුද්ධ'], { fold: false, prefix: false })).toEqual([])
})
```

- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run packages/textkit`. Expected: FAIL.
- [ ] **Step 3: Implement the three functions.**
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Compare with the source site.** Open 20 Pali headings in the app's debug screen through `displayPali` and the same headings on tipitaka.lk. They must look the same. Note any difference in `apps/mobile/README.md` and ask before adding a rule.
- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(textkit): Pali display rule and match highlighting"
```

---

### Task 3: Reading the pack

**Files:**
- Create: `apps/mobile/src/core/db.ts`, `apps/mobile/src/core/library.ts`, `apps/mobile/test/helpers.ts`
- Test: `apps/mobile/test/library.test.ts`

**Interfaces:**
- Consumes: the pack schema of plan 1 Task 5 and Task 7; `buildFixturePack` from `@tipitaka/packer/testing`.
- Produces:

```ts
export interface Db { all<T>(sql: string, params?: unknown[]): Promise<T[]>; get<T>(sql: string, params?: unknown[]): Promise<T | null> }
export function expoDb(handle: import('expo-sqlite').SQLiteDatabase): Db
export interface NodeRow { id: number; key: string; parentId: number | null; collection: string; level: number
  titlePali: string; titleSinh: string; firstEntry: number | null; subtreeLast: number; childCount: number }
export interface EntryRow { id: number; nodeId: number; file: string; pageIdx: number; entryIdx: number; bookId: number
  pageNum: number; type: EntryType; typeSinh: EntryType; level: number; pali: string; sinh: string; apz: string }
export type EntryType = 'heading'|'paragraph'|'gatha'|'centered'|'unindented'
export type ReadMode = 'apz' | 'sinh' | 'pali' | 'pali+apz' | 'pali+sinh' | 'apz+sinh'
export const READER_LIMIT = 600      // a node with more entries than this opens as a list of its children
export function getRoots(db: Db): Promise<NodeRow[]>
export function getChildren(db: Db, nodeId: number): Promise<NodeRow[]>
export function getNodeByKey(db: Db, key: string): Promise<NodeRow | null>
export function getBreadcrumb(db: Db, nodeId: number): Promise<NodeRow[]>           // root first, the node last
export function getEntries(db: Db, node: NodeRow): Promise<EntryRow[]>               // ids firstEntry … subtreeLast
export function getNeighbours(db: Db, node: NodeRow): Promise<{ prev: NodeRow | null; next: NodeRow | null }>  // same level, reading order
export function findEntryByPos(db: Db, pos: string): Promise<EntryRow | null>        // pos is "file:pageIdx:entryIdx"
export function textsFor(entry: EntryRow, mode: ReadMode): { column: 'pali'|'sinh'|'apz'; text: string; type: EntryType; fallback: boolean }[]   // type: entry.type for pali, entry.typeSinh for sinh and apz
export function getFootnotes(db: Db, file: string, pageIdx: number, lang: 'pali'|'sinh'): Promise<{ seq: number; text: string }[]>
```

`test/helpers.ts` exports `fixtureDb(): Db`, a `Db` over Node's `node:sqlite` on the fixture pack built with `{ extras: true }`.

- [ ] **Step 1: Write the failing tests**

```ts
test('tree', async () => {
  const roots = await getRoots(db); expect(roots.map(r => r.key)).toEqual(['dn', 'mn', 'sn', 'an', 'kn'])
  const dn = roots[0]; const kids = await getChildren(db, dn.id); expect(kids[0].key).toBe('dn-1#1')
  const sutta = (await getNodeByKey(db, 'dn-1#2'))!
  expect((await getBreadcrumb(db, sutta.id)).map(n => n.key)).toEqual(['dn', 'dn-1#1', 'dn-1#2'])
  expect((await getNeighbours(db, sutta)).next!.key).toBe('dn-1-3#1')
})
test('entries of a sutta, in order, starting with its heading', async () => {
  const e = await getEntries(db, (await getNodeByKey(db, 'dn-1#2'))!)
  expect(e[0].type).toBe('heading'); expect(e.map(x => x.id)).toEqual([...e.map(x => x.id)].sort((a, b) => a - b))
})
test('a saved position that no longer exists gives null', async () => {
  expect(await findEntryByPos(db, 'dn-1:0:2')).not.toBeNull()
  expect(await findEntryByPos(db, 'dn-1:99:0')).toBeNull()
  expect(await findEntryByPos(db, 'rubbish')).toBeNull()
})
test('textsFor falls back when a text is empty', () => {
  const e = { type: 'gatha', typeSinh: 'paragraph', pali: 'P', sinh: 'S', apz: '' } as EntryRow
  expect(textsFor(e, 'apz')).toEqual([{ column: 'sinh', text: 'S', type: 'paragraph', fallback: true }])
  expect(textsFor({ ...e, sinh: '' }, 'apz')).toEqual([{ column: 'pali', text: 'P', type: 'gatha', fallback: true }])
  expect(textsFor({ ...e, apz: 'A' }, 'pali+apz')).toEqual([
    { column: 'pali', text: 'P', type: 'gatha', fallback: false }, { column: 'apz', text: 'A', type: 'paragraph', fallback: false }])
  expect(textsFor({ ...e, pali: '', sinh: '' }, 'apz')).toEqual([])
})
```

- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run apps/mobile/test/library.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `db.ts` and `library.ts`.** `childCount` comes from a sub-query. `textsFor` fallback order for a Sinhala column is the other Sinhala column, then Pali; in a two-text mode a column that is empty is left out and nothing replaces it, unless both are empty, in which case the fallback order applies once.
- [ ] **Step 4: Run and see them pass**, then **commit**

```bash
git add -A && git commit -m "feat(mobile): read tree, suttas and footnotes from the pack"
```

---

### Task 4: Search

**Files:**
- Create: `apps/mobile/src/core/search.ts`
- Test: `apps/mobile/test/search.test.ts`

**Interfaces:**
- Consumes: `Db`, `buildQuery`, `foldSpelling`, `normalizeExact`, `findRanges`, tables `fts`, `fts_fold`, `fts_vocab`, `alias`, `entry`, `node`.
- Produces:

```ts
export interface SearchOptions { columns?: ('pali'|'sinh'|'apz')[]; collections?: string[]; phrase?: boolean; limit?: number
  singlish?: (latin: string) => Promise<string[]> }          // candidates, most likely first
export interface SearchHit { nodeId: number; nodeKey: string; titlePali: string; titleSinh: string; collection: string
  pos: string; column: 'pali'|'sinh'|'apz'; snippet: string; ranges: [number, number][]; hitsInNode: number }
export interface SearchOutcome { stage: 'name' | 'exact' | 'forgiving' | 'question' | 'none'
  hits: SearchHit[]; totalEntries: number; understoodAs: string[]; suggestions: string[] }
export function search(db: Db, input: string, opts?: SearchOptions): Promise<SearchOutcome>
```

The pipeline, in order. It stops at the first stage that returns hits, except that name hits are placed in front of text hits:

1. **Latin letters.** When the input has Latin letters and no Sinhala letters, call `opts.singlish` for each word, keep at most 30 candidates per word that exist as a `term` in `fts_vocab`, and continue with those Sinhala words joined by OR inside each word position. `understoodAs` lists the kept words. With no `singlish` function or no kept word, go to stage 6.
2. **Name.** Rows of `alias` whose `name_fold` equals or starts with `foldSpelling(input)` (or the lower-cased input for Latin names). At most 5.
3. **Exact.** `buildQuery(input, 'exact', { prefix: true, phrase, columns })` on `fts`.
4. **Forgiving.** When stage 3 found fewer than 3 entries, the same with mode `'forgiving'` on `fts_fold`, added after the exact hits without repeats.
5. **Question.** When there is still nothing and the input has 3 or more words, mode `'question'`.
6. **Suggestions.** When there is nothing: for each input word, up to 3 terms of `fts_vocab` that start with the same first letter and whose folded form is within edit distance 2 of the folded word, most frequent first. `stage` is `'none'`.

Ranking and grouping: order by `bm25` of the table, read the best 200 entries, group by node keeping the best entry of each node, count the entries per node as `hitsInNode`, return at most `limit` nodes (default 30). `collections` filters on the two-letter start of `entry.file`. The snippet is the raw text of the first column in the order `apz`, `sinh`, `pali` (limited to `opts.columns`) that contains a match, cut to 160 characters around the first match, with `ranges` relative to the snippet.

- [ ] **Step 1: Write the failing tests** (the fixture words are named in `test/helpers.ts`)

```ts
test('exact word', async () => {
  const r = await search(db, FIX.wordInDn1); expect(r.stage).toBe('exact')
  expect(r.hits[0].nodeKey).toBe('dn-1#2'); expect(r.hits[0].snippet.slice(...r.hits[0].ranges[0])).toContain(FIX.wordInDn1)
})
test('chanting-book spelling is found by the forgiving stage', async () => {
  const r = await search(db, FIX.longVowelPhrase, { phrase: true }); expect(r.stage).toBe('forgiving'); expect(r.hits).toHaveLength(1)
})
test('a common name comes first', async () => {
  const r = await search(db, 'බ්‍රහ්මජාල සූත්‍රය'); expect(r.stage).toBe('name'); expect(r.hits[0].nodeKey).toBe('dn-1#2')
})
test('Singlish goes through the candidates', async () => {
  const r = await search(db, 'brahmajalasuttam', { singlish: async () => ['බ්රහ්මජාලසුත්තං', 'නැතිවචනය'] })
  expect(r.understoodAs).toEqual(['බ්රහ්මජාලසුත්තං']); expect(r.hits.length).toBeGreaterThan(0)
})
test('a typing slip gives suggestions, not an error', async () => {
  const r = await search(db, FIX.wordWithSlip); expect(r.stage).toBe('none'); expect(r.suggestions).toContain(FIX.wordInDn1)
})
test('collections filter and odd input', async () => {
  expect((await search(db, FIX.wordInDn1, { collections: ['kn'] })).hits).toEqual([])
  for (const s of ['', '"', '*', 'AND', '(((', 'ක']) expect((await search(db, s)).stage).toBe('none')
})
```

- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run apps/mobile/test/search.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `search`.**
- [ ] **Step 4: Run and see them pass**, then **commit**

```bash
git add -A && git commit -m "feat(mobile): search pipeline with name, exact, forgiving and question stages"
```

---

### Task 5: Installing and updating the pack

**Files:**
- Create: `apps/mobile/src/core/pack.ts`, `apps/mobile/app/setup.tsx`
- Modify: `apps/mobile/app/_layout.tsx`
- Test: `apps/mobile/test/pack.test.ts`

**Interfaces:**
- Consumes: `Manifest`, exported from `@tipitaka/textkit`.
- Produces:

```ts
export const PACK_BASE_URL = 'https://github.com/<owner>/<repo>/releases/download/pack-latest/'
export const SUPPORTED_SCHEMA = 1
export const SPACE_MARGIN_BYTES = 50 * 1024 * 1024
export type PackAction = 'install' | 'update' | 'none' | 'app-too-old'
export function decidePackAction(installed: { packVersion: string } | null, manifest: Manifest): PackAction
export function spaceNeeded(manifest: Manifest): number              // zipBytes + dbBytes + SPACE_MARGIN_BYTES
export type PackState = { kind: 'checking' } | { kind: 'missing'; manifest: Manifest; needsBytes: number; freeBytes: number }
  | { kind: 'downloading'; received: number; total: number } | { kind: 'installing' }
  | { kind: 'ready'; packVersion: string; updateWaiting: boolean } | { kind: 'error'; reason: 'offline' | 'no-space' | 'bad-file' | 'app-too-old' }
export interface PackIo {                                              // real one uses Expo modules; tests use a fake
  fetchManifest(): Promise<Manifest>; freeBytes(): Promise<number>
  download(url: string, to: string, onProgress: (received: number, total: number) => void): Promise<void>   // resumes a partial file
  sha256(path: string): Promise<string>; unzip(zip: string, toDir: string): Promise<void>
  checkDb(path: string): Promise<{ schemaVersion: number; ok: boolean }>
  replaceFile(from: string, to: string): Promise<void>; remove(path: string): Promise<void>
  getInstalled(): Promise<{ packVersion: string } | null>; setInstalled(v: { packVersion: string }): Promise<void>
}
export class PackManager { constructor(io: PackIo); state: PackState; subscribe(fn: (s: PackState) => void): () => void
  start(): Promise<void>                // decides, and installs when nothing is installed
  installNow(): Promise<void>           // first install, or an update the user asked for
  applyWaitingUpdate(): Promise<void>   // called at app start, before the pack is opened
}
```

Rules: a first install runs when the user taps Download on the setup screen. An update is downloaded only on Wi-Fi, at most one check a day, into a waiting file; it replaces the pack at the next app start, never while the app is open. Every new file is checked (`sha256` equals `zipSha256`, `checkDb` is ok and its schema is 1) before `replaceFile`. On any failure the waiting files are removed and the installed pack is left alone.

- [ ] **Step 1: Write the failing tests**

```ts
const M: Manifest = { ...BASE, schemaVersion: 1, packVersion: '20261224-0e53332', zipBytes: 52e6, dbBytes: 216e6 }
test('decidePackAction', () => {
  expect(decidePackAction(null, M)).toBe('install')
  expect(decidePackAction({ packVersion: '20261224-0e53332' }, M)).toBe('none')
  expect(decidePackAction({ packVersion: '20261201-aaaaaaa' }, M)).toBe('update')
  expect(decidePackAction({ packVersion: '20261201-aaaaaaa' }, { ...M, schemaVersion: 2 as 1 })).toBe('app-too-old')
  expect(decidePackAction(null, { ...M, schemaVersion: 2 as 1 })).toBe('app-too-old')
})
test('not enough space is reported before any download', async () => {
  const io = fakeIo({ free: 100e6 }); const pm = new PackManager(io); await pm.start(); await pm.installNow()
  expect(pm.state).toEqual({ kind: 'error', reason: 'no-space' }); expect(io.calls).not.toContain('download')
})
test('a file with the wrong checksum is removed and nothing is installed', async () => {
  const io = fakeIo({ sha: 'wrong' }); const pm = new PackManager(io); await pm.start(); await pm.installNow()
  expect(pm.state).toEqual({ kind: 'error', reason: 'bad-file' }); expect(io.calls).not.toContain('replaceFile'); expect(io.calls).toContain('remove')
})
test('a failed update keeps the old pack', async () => {
  const io = fakeIo({ installed: { packVersion: 'old' }, checkDb: { schemaVersion: 1, ok: false } })
  const pm = new PackManager(io); await pm.start(); await pm.installNow()
  expect(await io.getInstalled()).toEqual({ packVersion: 'old' }); expect(pm.state).toMatchObject({ kind: 'ready', packVersion: 'old' })
})
test('offline with a pack installed is ready; offline without one is an error', async () => {
  expect((await started(fakeIo({ offline: true, installed: { packVersion: 'old' } }))).state.kind).toBe('ready')
  expect((await started(fakeIo({ offline: true }))).state).toEqual({ kind: 'error', reason: 'offline' })
})
test('an interrupted download is continued, not restarted from nothing', async () => {
  const io = fakeIo({ failDownloadOnce: true }); const pm = new PackManager(io); await pm.start()
  await pm.installNow(); await pm.installNow()
  expect(io.downloadStarts).toEqual([0, io.bytesBeforeFailure]); expect(pm.state.kind).toBe('ready')
})
```

- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run apps/mobile/test/pack.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `decidePackAction`, `spaceNeeded` and `PackManager`** against `PackIo`.
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Implement the real `PackIo`** with `expo-file-system` (download task with pause and resume, free space, move, delete), `expo-crypto` (SHA-256 of the file bytes), `react-native-zip-archive`, `expo-sqlite` (`PRAGMA quick_check` and `meta.schema_version`), and `expo-network` for the Wi-Fi rule. The pack lives at `<SQLite default directory>/sutta.db`; downloads go to the cache directory.
- [ ] **Step 6: Write `app/setup.tsx` and the gate in `_layout.tsx`.** The setup screen shows the download size in MB, the space needed, a Download button, a progress bar, and one message per error reason with a Retry button. The layout calls `applyWaitingUpdate`, then `start`, and shows setup until the state is `ready`.
- [ ] **Step 7: Check on the phone**

| Action | Expected |
|---|---|
| Fresh install, tap Download on Wi-Fi | Progress reaches 100%, the home screen opens |
| Switch on flight mode, close and open the app | Home screen opens at once |
| Start the download, switch off Wi-Fi at about 50%, switch it on, tap Retry | The download continues from about 50% |
| Fresh install in flight mode | The "no internet" message with Retry |

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "feat(mobile): first-run pack download and safe updates"
```

---

### Task 6: Settings, languages and themes

**Files:**
- Create: `apps/mobile/src/core/settings.ts`, `apps/mobile/src/i18n/{index.ts,si.json,en.json}`, `apps/mobile/src/ui/theme.ts`, `apps/mobile/app/settings.tsx`
- Test: `apps/mobile/test/settings.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Settings { uiLanguage: 'si' | 'en'; readMode: ReadMode; fontScale: number; theme: 'light' | 'sepia' | 'dark'
  font: 'sans' | 'serif'; elderMode: boolean; searchColumns: ('pali'|'sinh'|'apz')[] }
export const DEFAULT_SETTINGS: Settings   // 'si' or 'en' from the phone language, 'apz', 1.0, 'light', 'serif', false, ['apz','sinh','pali']
export const FONT_SCALE_MIN = 0.85; export const FONT_SCALE_MAX = 2.0; export const ELDER_FONT_SCALE = 1.6
export function loadSettings(userDb: Db & { run(sql: string, params?: unknown[]): Promise<void> }): Promise<Settings>
export function saveSettings(userDb, patch: Partial<Settings>): Promise<Settings>
export interface LastRead { nodeKey: string; pos: string; titleSinh: string; at: string }
export function getLastRead(userDb): Promise<LastRead | null>; export function setLastRead(userDb, v: LastRead): Promise<void>
export function t(key: string, vars?: Record<string, string | number>): string
```

`user.db` has one table for this plan: `kv(key TEXT PRIMARY KEY, value TEXT NOT NULL)`. Settings are one JSON value under the key `settings`.

- [ ] **Step 1: Write the failing tests**

```ts
test('defaults, saving, and repair of bad stored values', async () => {
  expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS)
  expect((await saveSettings(db, { fontScale: 9 })).fontScale).toBe(FONT_SCALE_MAX)
  await db.run("INSERT OR REPLACE INTO kv VALUES('settings', ?)", ['{"theme":"pink","readMode":"apz+sinh"}'])
  const s = await loadSettings(db); expect(s.theme).toBe('light'); expect(s.readMode).toBe('apz+sinh')
  await db.run("INSERT OR REPLACE INTO kv VALUES('settings', 'not json')"); expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS)
})
test('every English string has a Sinhala string and the other way round', () => {
  expect(Object.keys(si).sort()).toEqual(Object.keys(en).sort())
})
```

- [ ] **Step 2: Run and see them fail**, **Step 3: implement**, **Step 4: run and see them pass.**
- [ ] **Step 5: Write `settings.tsx`.** Rows: interface language, reading text (the six modes), text size slider, font, theme, elder mode switch, text version and "check for update" (shows `packVersion`). Elder mode sets `fontScale` to `ELDER_FONT_SCALE` and makes the home screen show four large buttons only.
- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(mobile): settings, Sinhala and English interface, themes"
```

---

### Task 7: Library and reader

**Files:**
- Create: `apps/mobile/app/index.tsx`, `app/library/[nodeKey].tsx`, `app/read/[nodeKey].tsx`, `src/ui/EntryView.tsx`, `src/ui/RichText.tsx`, `src/ui/NodeRow.tsx`

**Interfaces:**
- Consumes: `library.ts`, `settings.ts`, `parseMarkup`, `displayPali`, `findRanges`.
- Produces: routes `/library/<nodeKey>` and `/read/<nodeKey>?pos=<file:pageIdx:entryIdx>&terms=<comma list>&fold=<0|1>`.

Behaviour:
- **Home:** search box (opens `/search`), "Continue reading" card from `getLastRead`, the five collections, Topics.
- **Library:** children of the node. A node opens the reader when it has no children or when its entry range is at most `READER_LIMIT`; otherwise it opens its own children. Titles are shown in Sinhala with the Pali underneath.
- **Reader:** breadcrumb, a `FlashList` of `EntryView`, previous and next sutta buttons, a mode button that cycles the six modes, a text-size control. It scrolls to `pos` when given, and saves `setLastRead` when the top visible entry changes (at most once a second).
- **`EntryView`:** each text is drawn with the `type` that `textsFor` gives it. `heading` in a larger weight by level; `gatha` keeps line breaks and is indented; `centered` is centred; `paragraph` has a first-line indent; `unindented` has none. Pali goes through `displayPali`. A text shown as a fallback carries a small label naming the text (`BJT` or `පාළි`). Bold and underlined runs come from `parseMarkup`. A footnote pointer is a small raised number; tapping it opens a bottom sheet with that page's footnotes from `getFootnotes`. Words inside `ranges` from `findRanges(raw, terms, …)` have a highlight background.
- The printed page number (`pageNum` for Pali, `pageNum + 1` for formal Sinhala) is shown in the margin when it changes.

- [ ] **Step 1: Write `RichText.tsx` and `EntryView.tsx`.** Keep each bold or highlighted run as one `Text` child that starts and ends at a space, so Sinhala letters are never split across two `Text` elements.
- [ ] **Step 2: Write the three screens.**
- [ ] **Step 3: Check the page-number rule once.** Open DN 1 on tipitaka.lk, switch on its scanned page view for the first Pali page and the first Sinhala page, and compare the printed numbers with what the reader shows. If the Sinhala page is not `pageNum + 1`, show `pageNum` for both and note it in `apps/mobile/README.md`.
- [ ] **Step 4: Check on the phone**

| Action | Expected |
|---|---|
| Home → දීඝ නිකාය → first chapter → බ්‍රහ්මජාල සූත්‍රය | The sutta opens in simple Sinhala within 300 ms |
| Tap the mode button six times | Each of the six modes shows; no paragraph is blank |
| Open a Dhammapada chapter in `pali+apz` | Verses keep their line breaks; Pali shows joined letters |
| Tap a footnote number | The footnote sheet opens |
| Close the app, open it, tap Continue reading | The same sutta opens at the same paragraph |
| Set text size to maximum, then elder mode | Text grows; nothing is cut off |

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(mobile): home, library and reader"
```

---

### Task 8: Search screen

**Files:**
- Create: `apps/mobile/app/search.tsx`, `src/ui/SearchResultRow.tsx`

**Interfaces:**
- Consumes: `search`, `getPossibleMatches` from `@pnfo/singlish-search`, `Settings.searchColumns`.

Behaviour:
- The search runs 300 ms after the last key press and on Submit. A newer search cancels the display of an older one.
- Chips under the box: text (All, Simple Sinhala, Formal Sinhala, Pali), collection (All and the five), and "exact phrase".
- Above the results, one line says what happened: for `forgiving`, "Showing similar spellings"; for `question`, "Showing passages with these words"; for Latin input, "Understood as: …" with the `understoodAs` words; for `none`, "Nothing found" and the `suggestions` as buttons that run that search.
- Each result row shows the sutta title, the collection, the snippet with highlighted ranges, and "+N more in this sutta" when `hitsInNode` is above 1. Tapping opens `/read/<nodeKey>?pos=…&terms=…&fold=…`.
- The last 20 searches are kept in `kv` under `recent-searches` and shown when the box is empty.

- [ ] **Step 1: Write the screen and the row.**
- [ ] **Step 2: Check on the phone, in flight mode**

| Type | Expected |
|---|---|
| `මෛත්‍රී` | Results within 500 ms, the word highlighted |
| `නමෝ තස්ස භගවතෝ` with "exact phrase" | "Showing similar spellings" and at least one result |
| `sigalovada` | The Sigala sutta first |
| `maithri` | "Understood as: …" and results |
| `කෝපය පාලනය කරගන්නේ කෙසේද` | "Showing passages with these words" and results |
| `සතිපටිඨානය` | "Nothing found" with a suggestion; tapping it searches |
| `"((*` | "Nothing found", no error |

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "feat(mobile): search screen"
```

---

### Task 9: Topics and About

**Files:**
- Create: `apps/mobile/app/topics/index.tsx`, `app/topics/[slug].tsx`, `app/about.tsx`
- Modify: `apps/mobile/src/core/library.ts`
- Test: `apps/mobile/test/library.test.ts`

**Interfaces:**
- Produces: `getTopics(db: Db): Promise<{ slug: string; titleSi: string; titleEn: string; count: number }[]>` and `getTopicSuttas(db: Db, slug: string): Promise<(NodeRow & { noteSi: string })[]>`.

- [ ] **Step 1: Write the failing tests**

```ts
test('topics', async () => {
  const topics = await getTopics(db); expect(topics[0]).toMatchObject({ slug: FIX.topicSlug, count: FIX.topicCount })
  expect((await getTopicSuttas(db, FIX.topicSlug)).map(n => n.key)).toEqual(FIX.topicNodeKeys)
  expect(await getTopicSuttas(db, 'no-such-topic')).toEqual([])
})
```

- [ ] **Step 2: Run and see them fail**, **Step 3: implement the two functions**, **Step 4: run and see them pass.**
- [ ] **Step 5: Write the screens.** Topics list with a filter box; a topic page lists its suttas and opens the reader. About shows: the attribution text from Global Constraints; a paragraph on each of the three texts, including that the simple Sinhala text is derived from A. P. de Zoysa's translation, was prepared with the help of an AI model and is still being corrected by its maintainers; the text version and source commit from `meta`; links to tipitaka.lk, pitaka.lk and tripitaka.online that open in the browser; and the statement that the app collects nothing.
- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(mobile): topics and About"
```

---

### Task 10: Test APK and acceptance

**Files:**
- Modify: `apps/mobile/README.md` (results)

- [ ] **Step 1: Run every automated test**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 2: Build the APK**

Run: `eas build --profile preview --platform android`
Expected: a download link for an APK. Note the APK size in the README.

- [ ] **Step 3: Run the acceptance list on the lowest-cost phone available and write the numbers in the README**

| Check | Target |
|---|---|
| First-run download and install on Wi-Fi | Under 3 minutes |
| Space used after install | Under 300 MB |
| Cold start to home, pack installed | Under 3 seconds |
| First results for `මෛත්‍රී` | Under 500 ms |
| Opening බ්‍රහ්මජාල සූත්‍රය | Under 300 ms |
| Scrolling a long sutta in `pali+apz` | No blank areas |
| All the phone tables of Tasks 5, 7 and 8, in flight mode | As listed there |
| TalkBack reads the home buttons and a paragraph | Yes |

- [ ] **Step 4: Fix anything above a target, or record it with the measured number and ask.**

- [ ] **Step 5: Commit and tag**

```bash
git add -A && git commit -m "docs(mobile): acceptance results" && git tag app-core-v0.1
```
