import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export type EntryType = 'heading' | 'paragraph' | 'gatha' | 'centered' | 'unindented'
export type Collection = 'dn' | 'mn' | 'sn' | 'an' | 'kn'

/** One paragraph in its three texts. Text is exactly what the source file holds. */
export interface SourceEntry {
  pageIdx: number
  entryIdx: number
  /** Printed page number of the Pali page in the BJT book. */
  pageNum: number
  /** Type of the Pali side. */
  type: EntryType
  /** Type of the formal Sinhala side. A Pali verse is often translated as a prose paragraph. */
  sinhType: EntryType
  level: number
  pali: string
  sinh: string
  apz: string
}

export interface SourceFootnote {
  pageIdx: number
  lang: 'pali' | 'sinh'
  seq: number
  text: string
}

export interface SourceFile {
  name: string
  collection: Collection
  bookId: number
  entries: SourceEntry[]
  footnotes: SourceFootnote[]
}

interface RawEntry { type: EntryType; text: string; level?: number }
interface RawSide { entries: RawEntry[]; footnotes?: { text: string }[] }
interface RawPage { pageNum: number; pali: RawSide; sinh: RawSide }
interface RawFile { filename?: string; bookId?: number; pages: RawPage[] }
interface RawApzFile { pages: { entries: string[] }[] }

const TEXT_DIR = 'public/static/text'
const APZ_DIR = 'public/static/text-apz'

const COLLECTION_ORDER: readonly string[] = ['dn', 'mn', 'sn', 'an', 'kn']
/** The books of the Khuddaka Nikaya in their traditional order. File names do not sort this way. */
const KHUDDAKA_ORDER: readonly string[] = [
  'khp', 'dhp', 'ud', 'iti', 'snp', 'vv', 'pv', 'thag', 'thig', 'jat', 'mn', 'nc', 'ps', 'ap', 'bv', 'cp', 'nett', 'petk',
]

/** Position of a file's book inside its collection; 0 where name order already is canon order. */
function bookRank(name: string): number {
  const [collection, book] = name.split('-')
  if (!COLLECTION_ORDER.includes(collection ?? '')) throw new Error(`${name}.json: no place in the collection order`)
  if (collection !== 'kn') return 0
  const rank = KHUDDAKA_ORDER.indexOf(book ?? '')
  if (rank === -1) throw new Error(`${name}.json: no place in the Khuddaka book order`)
  return rank
}

/** Canon order: collection, then book, then name parts with numbers compared as numbers. */
function compareNames(a: string, b: string): number {
  const pa = a.split('-')
  const pb = b.split('-')
  const byCollection = COLLECTION_ORDER.indexOf(pa[0]!) - COLLECTION_ORDER.indexOf(pb[0]!)
  if (byCollection !== 0) return byCollection
  const byBook = bookRank(a) - bookRank(b)
  if (byBook !== 0) return byBook
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const x = pa[i]!
    const y = pb[i]!
    if (x === y) continue
    const numeric = /^\d+$/.test(x) && /^\d+$/.test(y)
    if (numeric) return Number(x) - Number(y)
    return x < y ? -1 : 1
  }
  return pa.length - pb.length
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

/**
 * Read every source file whose name matches `scope` from a tipitaka.lk checkout.
 * Entry i of a page is the same paragraph in Pali, formal Sinhala and simple Sinhala;
 * a side that has no entry i gives an empty string and a warning. A side with MORE entries than
 * the Pali side means the three texts are no longer aligned, and that stops the build.
 */
export function readSource(root: string, scope: RegExp, onWarning: (message: string) => void = () => {}): SourceFile[] {
  const textDir = join(root, TEXT_DIR)
  const names = readdirSync(textDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .filter((name) => scope.test(name))
  for (const name of names) bookRank(name) // refuse a file we cannot order

  const files = names.map((name): SourceFile => {
    const raw = readJson<RawFile>(join(textDir, `${name}.json`))
    if (raw.filename !== name) throw new Error(`${name}.json: filename inside the file is "${raw.filename}"`)
    if (typeof raw.bookId !== 'number') throw new Error(`${name}.json: bookId is missing`)

    const apzPath = join(root, APZ_DIR, `${name}.json`)
    const apz = existsSync(apzPath) ? readJson<RawApzFile>(apzPath) : null

    const entries: SourceEntry[] = []
    const footnotes: SourceFootnote[] = []
    if (apz && apz.pages.length > raw.pages.length)
      throw new Error(`${name}: apz has ${apz.pages.length} pages, pali has ${raw.pages.length}`)
    raw.pages.forEach((page, pageIdx) => {
      const apzEntries = apz?.pages[pageIdx]?.entries ?? []
      const sides: [string, number, boolean][] = [['sinh', page.sinh.entries.length, true], ['apz', apzEntries.length, apz !== null]]
      for (const [side, length, present] of sides) {
        const message = `${name} page ${pageIdx}: ${side} has ${length} entries, pali has ${page.pali.entries.length}`
        if (length > page.pali.entries.length) throw new Error(message)
        if (present && length < page.pali.entries.length) onWarning(message)
      }
      page.pali.entries.forEach((pali, entryIdx) => {
        const sinh = page.sinh.entries[entryIdx]
        entries.push({
          pageIdx,
          entryIdx,
          pageNum: page.pageNum,
          type: pali.type,
          sinhType: sinh?.type ?? pali.type,
          level: pali.level ?? 0,
          pali: pali.text,
          sinh: sinh?.text ?? '',
          apz: apzEntries[entryIdx] ?? '',
        })
      })
      for (const lang of ['pali', 'sinh'] as const) {
        ;(page[lang].footnotes ?? []).forEach((note, seq) => {
          footnotes.push({ pageIdx, lang, seq, text: note.text })
        })
      }
    })

    return { name, collection: name.slice(0, 2) as Collection, bookId: raw.bookId, entries, footnotes }
  })

  return files.sort((a, b) => compareNames(a.name, b.name))
}
