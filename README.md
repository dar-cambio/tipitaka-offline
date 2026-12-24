# Tipitaka Offline

An Android app (React Native, Expo) for reading and searching the Sutta Pitaka in Pali, formal Sinhala and simple Sinhala with no internet connection. No AI service, no server of our own, no login.

Status: the text pack builder is working. The app itself is not built yet.

## What is in this repository

| Folder | What it is |
|---|---|
| `packages/textkit` | Shared TypeScript: text normalising, the search query builder, the markup parser. Used by the builder and by the app, so index text and query text are treated the same way. |
| `tools/packer` | Command-line tool that builds the text pack (one SQLite file with full-text search) from a tipitaka.lk checkout. Uses only what Node 22 has built in. |
| `data` | Our own additions: common names of well-known suttas and a small topic index. |
| `docs` | The study behind the design and the build plans. |
| `.github/workflows` | The weekly job that rebuilds and publishes the pack. |

## The text and its licence

Text: Buddha Jayanthi Tripitaka and Sinhala translations from tipitaka.lk and pitaka.lk (CC BY-ND 4.0). Unmodified.

- The pack stores every paragraph exactly as the source has it. Only the search indexes hold normalised text.
- No program code from the tipitaka.lk repository is used here.
- The licence asks that copies stay in sync with corrections made upstream. The weekly job does that.
- Errors in the text should be reported to the maintainers of tipitaka.lk, not fixed here.

## The names and topics files are a draft

`data/sutta-names.json` (54 suttas) and `data/topics.json` (10 topics) were put together by locating each sutta in the text and reading its opening. **They are a draft, to be checked by a Dhamma reviewer** before a public release.

Each item repeats the Pali title of its sutta. If the source text changes so that a title no longer matches, the build stops and names the item.

## Building the pack

Needs Node 22.18 or newer and git.

```bash
npm install
npm test
git clone --depth 1 --filter=blob:none --sparse https://github.com/pathnirvana/tipitaka.lk.git .source/tipitaka.lk
git -C .source/tipitaka.lk sparse-checkout set public/static/text public/static/text-apz
npm run pack -- build --source .source/tipitaka.lk --out out
```

This writes `out/sutta.db` (about 217 MB), `out/sutta-pack-<hash>.zip` (about 52 MB) and `out/manifest.json`. The same source text always gives the same database, byte for byte, so the hash in the zip name only changes when the pack really changed. The build refuses to write a manifest when a check fails: the pack lost more than 1% of its paragraphs against the previous one, a source file vanished or lost more than 10%, a translation has more paragraphs than the Pali on some page, or one of the two data files is missing.

To find suttas for the names and topics files:

```bash
npm run pack -- candidates --db out/sutta.db --title "සතිපට්ඨාන"
npm run pack -- candidates --db out/sutta.db "මව්පියන්ට සැලකීම"
```

## Rules for changing the pack

- The release is named `pack-v1`. The `1` is the pack schema version, and an app reads only the release of the schema it understands.
- **A change to `packages/textkit/src/normalize.ts`, to the tokenizer string or to the tables is a new schema version**: raise `SCHEMA_VERSION`, publish to a new release name, and ship an app that reads it. The app normalises what the user types with the same code that built the index; if the two differ, searches silently miss.
- Two packs are the same pack when `dbSha256` in the manifest is equal. `packVersion` is only a label for people.

## Keeping the weekly job alive

GitHub switches off scheduled jobs in a public repository after 60 days with no activity in it. When that happens the pack stops following upstream corrections and nobody is told. Check the Actions page once a month, or push any small commit.
