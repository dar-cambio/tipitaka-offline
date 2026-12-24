# Tipitaka Offline — the app

Expo SDK 58, React Native 0.88, Android first. Plan: `docs/superpowers/plans/2026-12-24-mobile-app-core.md`.

## Where it stands (25 December 2026)

**Written and checked on a computer:** all screens (download, home, library, reader, search, topics, settings, about) and all logic behind them.

**Never run on a phone.** The pack is published and a first APK was built on 2026-12-25 (Expo `preview` profile), but nobody has installed it yet. Until the lists below are filled in, treat every screen as unproved.

### Checked on a computer

| Check | Result |
|---|---|
| `npm test` (whole repository) | 180 tests pass |
| `npm run typecheck` | no errors |
| `npx expo-doctor` | 20 of 20 checks pass |
| `npm run bundle:check -w @tipitaka/mobile` (Android bundle) | builds, 3.1 MB |
| End-to-end install test (`test/pack.e2e.test.ts`): a pack made by the pack builder is served by a local server, fetched in parts, the connection is cut once, the download goes on, the file is checked, unpacked, installed and searched. **This runs the app's decisions (`src/core/pack.ts`) with Node's file and network calls, not the phone's.** | passes |
| The phone-side download code (`src/device/packIo.ts`) against stand-ins for the Expo file module (`test/packIo.test.ts`) | passes; the real Expo modules have never run |
| The seven searches of the plan, on the real pack (81,277 paragraphs), on a computer | 0–40 ms each; up to 200 ms when spelling suggestions are worked out; a two-letter word beginning such as `කර` 30–140 ms. Phone times are unknown. |

### Open: device checks

Build an APK, install it, and open **Device checks**. The button is on the download screen (before any text is installed) and at the end of Settings. Fill this in.

| | Result |
|---|---|
| Phone model | |
| Android version | |
| 1. Sinhala search setting (FTS5 tokenizer, fts5vocab) | not run |
| 2. Unzip | not run |
| 3. Sinhala letters look the same as on tipitaka.lk | not run |

If check 1 fails: replace `expo-sqlite` with `op-sqlite` behind the `Db` interface in `src/core/db.ts`.
If check 2 fails: publish the pack as a plain `sutta.db` and skip unzipping.

### Open: first run and updates (plan, task 5)

| Action | Expected | Result |
|---|---|---|
| Fresh install, tap Download on Wi-Fi | Progress reaches 100%, the home screen opens | not run |
| Flight mode on, close and open the app | Home screen opens at once | not run |
| Start the download, switch off Wi-Fi at about 50%, switch it on, tap Try again | The download continues from about 50% | not run |
| Fresh install in flight mode | The "no internet" message with Try again | not run |

The download asks GitHub for the file in 2 MB parts (HTTP `Range`), tries each part three times, and keeps the screen awake. Checked from a computer on 2026-12-25 against the published `pack-v1` release, with no login: `manifest.json` answers 200; a 2 MB part from the middle of the zip answers 206 with the right `Content-Range`; the whole zip (52,129,242 bytes) has the SHA-256 the manifest names. The same download through the Expo modules on a real phone is **not yet proved**.

Also to try on the phone: leave the app while it says "Checking and unpacking", then come back; publish a second pack and check that Settings → "Check for newer text" shows its size and asks before downloading; publish a pack with `schemaVersion` 2 and check that the old text stays and the app says it must be updated.

### Open: reader (task 7)

| Action | Expected | Result |
|---|---|---|
| Home → දීඝ නිකාය → first chapter → බ්‍රහ්මජාල සූත්‍රය | Opens in simple Sinhala within 300 ms | not run |
| Tap the text button six times | Each of the six modes shows; no paragraph is blank | not run |
| Open a Dhammapada chapter in Pali and simple Sinhala | Verses keep their line breaks; Pali shows joined letters | not run |
| Tap a footnote number | The footnote panel opens | not run |
| Close the app, open it, tap Continue reading | The same sutta at the same paragraph | not run |
| Largest text size, then "Large and simple" | Text grows; nothing is cut off | not run |

Printed page numbers: the reader shows the stored page for Pali and the next page for the formal Sinhala. All 8,774 stored page numbers are even, which fits "Pali on the left page, Sinhala on the right". It has **not** been compared with the scanned pages on tipitaka.lk. If it is wrong, change `pageNumbers` in `src/core/reader.ts`.

### Open: search, in flight mode (task 8)

| Type | Expected | Result |
|---|---|---|
| `මෛත්‍රී` | Results within 500 ms, the word marked | not run |
| `නමෝ තස්ස භගවතෝ` with "Exact phrase" | "Showing similar spellings" and at least one result | not run |
| `sigalovada` | The Sigala sutta first | not run |
| `maithri` | "Understood as: …" and results | not run |
| `කෝපය පාලනය කරගන්නේ කෙසේද` | "Showing passages with these words" and results | not run |
| `සතිපටිඨානය` | One result (the text has this spelling once) and the suggestion `සතිපට්ඨානය`; tapping it searches | not run |
| `"((*` | "Nothing found", no error | not run |

### Open: acceptance (task 10)

| Check | Target | Result |
|---|---|---|
| APK size | — | 99.5 MB (four processor types in one file; a phone installs one of them) |
| First-run download and install on Wi-Fi | Under 3 minutes | not run |
| Space used after install | Under 300 MB (about 220 MB more while a downloaded update waits for the next start) | not run |
| Cold start to home, pack installed | Under 3 seconds | not run |
| First results for `මෛත්‍රී` | Under 500 ms | not run |
| Opening බ්‍රහ්මජාල සූත්‍රය | Under 300 ms | not run |
| Scrolling a long sutta in Pali and simple Sinhala | No blank areas | not run |
| TalkBack reads the home buttons and a paragraph | Yes | not run |

## Before the first real build

1. The pack is published: the `pack-v1` release holds `manifest.json` and the zip (first published 2026-12-25 by the "Build text pack" job). See the root `README.md`.
2. `expo.extra.packBaseUrl` in `app.json` holds the release address of this repository, ending in `/releases/download/pack-v1/`. Change it if the repository moves. If it ever holds `<owner>/<repo>` again, the app says "The download address is not set in this build".
3. The app is linked to its Expo project (`expo.extra.eas.projectId` and `expo.owner` in `app.json`). Someone else building it must run `npx eas-cli@latest login` and set their own.
4. Build: `npx eas-cli@latest build --profile preview --platform android` (run in `apps/mobile`). The root `package-lock.json` names no registry host, so the build server installs the pinned versions from the public registry.

## How the code is laid out

| Folder | What is in it |
|---|---|
| `src/core/` | All logic, with no phone module in it: reading the pack, search, pack install and update, settings. It has tests in `test/`, except the small expo-sqlite adapter in `db.ts`. |
| `src/device/` | The phone side of the pack install: files, network, unzip, SQLite. Thin; decisions live in `src/core/pack.ts`. Only the download part has a test, and that test uses stand-ins for the Expo modules. `open.ts` has never run. |
| `src/ui/` | Shared screen parts: text, buttons, paragraph view, footnote panel, result row, download screen, theme. |
| `src/app/` | The screens (expo-router routes). |
| `src/i18n/` | Sinhala and English interface texts. A test keeps the two files in step. |

## Checks that run on a computer

```bash
npm test                               # from the repository root
npm run typecheck
npm run bundle:check -w @tipitaka/mobile
```
