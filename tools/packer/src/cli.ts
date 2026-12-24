import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { parseArgs } from 'node:util'
import { buildPack } from './build.ts'
import { findByTitle, findCandidates } from './candidates.ts'

const USAGE = `Usage:
  npm run pack -- build --source <tipitaka.lk checkout> --out <folder> [--data <folder>] [--previous <manifest.json>]
  npm run pack -- candidates --db <sutta.db> [--title] "<Sinhala words>"

build       writes sutta.db, sutta-pack-<hash>.zip and manifest.json. --data defaults to "data".
candidates  lists suttas for the names and topics files: by text, or by title with --title.`

/** The commit of the source checkout. Refuses a folder that only sits inside some other repository. */
function sourceCommit(source: string): string {
  const git = (...args: string[]) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8' }).trim()
  if (realpathSync(git('rev-parse', '--show-toplevel')) !== realpathSync(source)) {
    throw new Error(`${source} is not the top folder of a git checkout, so its version is unknown`)
  }
  return git('rev-parse', 'HEAD')
}

function build(args: string[]): number {
  const { values } = parseArgs({
    args,
    options: { source: { type: 'string' }, out: { type: 'string' }, previous: { type: 'string' }, data: { type: 'string', default: 'data' } },
  })
  if (!values.source || !values.out) {
    console.error(USAGE)
    return 2
  }
  if (!existsSync(values.data)) throw new Error(`data folder "${values.data}" does not exist`)
  const started = Date.now()
  const { manifest, problems, warnings } = buildPack({
    source: values.source,
    out: values.out,
    previous: values.previous,
    data: values.data,
    sourceCommit: sourceCommit(values.source),
    builtAt: new Date(),
  })
  if (warnings.length > 0) {
    console.error(`${warnings.length} places where a translation has fewer paragraphs than the Pali (first 10):`)
    for (const warning of warnings.slice(0, 10)) console.error(`  - ${warning}`)
  }
  if (!manifest) {
    console.error('The pack was NOT published. Problems:')
    for (const problem of problems) console.error(`  - ${problem}`)
    return 1
  }
  const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`
  console.log(`Pack ${manifest.packVersion}: ${manifest.entryCount} entries, ${manifest.nodeCount} nodes`)
  console.log(`  ${manifest.file}`)
  console.log(`  database ${mb(manifest.dbBytes)}, zip ${mb(manifest.zipBytes)}, built in ${((Date.now() - started) / 1000).toFixed(0)} s`)
  return 0
}

function candidates(args: string[]): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { db: { type: 'string' }, title: { type: 'boolean', default: false } },
  })
  const words = positionals.join(' ')
  if (!values.db || words === '') {
    console.error(USAGE)
    return 2
  }
  const db = new DatabaseSync(values.db, { readOnly: true })
  try {
    const found = values.title ? findByTitle(db, words) : findCandidates(db, words, 15)
    if (found.length === 0) console.log('Nothing found.')
    for (const c of found) console.log([c.key, c.titlePali, c.titleSinh, `in: ${c.parentTitle}`, values.title ? '' : `hits: ${c.hits}`].filter(Boolean).join('\t'))
  } finally {
    db.close()
  }
  return 0
}

function main(): number {
  const [command, ...rest] = process.argv.slice(2)
  if (command === 'build') return build(rest)
  if (command === 'candidates') return candidates(rest)
  console.error(USAGE)
  return 2
}

try {
  process.exitCode = main()
} catch (error) {
  console.error(`Error: ${(error as Error).message}`)
  process.exitCode = 1
}
