// What the reader screen shows, worked out without any screen code so it can be tested.
import { READ_MODES, posOf, textsFor } from './library.ts'
import type { EntryRow, ReadMode, ShownText } from './library.ts'

export function nextMode(mode: ReadMode): ReadMode {
  return READ_MODES[(READ_MODES.indexOf(mode) + 1) % READ_MODES.length] ?? 'apz'
}

/**
 * The printed page numbers to show for a stored page number. In the printed books the Pali is on one
 * page and the formal Sinhala on the page facing it. The simple Sinhala text was never printed in
 * these books, so it is given the Pali page as its reference.
 */
export function pageNumbers(mode: ReadMode, pageNum: number): number[] {
  if (!(pageNum > 0)) return []
  const numbers: number[] = []
  for (const column of mode.split('+')) {
    const number = column === 'sinh' ? pageNum + 1 : pageNum
    if (column !== 'apz' && !numbers.includes(number)) numbers.push(number)
  }
  return numbers.length > 0 ? numbers : [pageNum]
}

export type ReaderItem =
  | { kind: 'page'; key: string; numbers: number[] }
  | { kind: 'entry'; key: string; entry: EntryRow; texts: ShownText[] }

/** The rows of the reader: a small page line whenever the printed page changes, then the paragraphs of that page. */
export function readerItems(entries: EntryRow[], mode: ReadMode): ReaderItem[] {
  const items: ReaderItem[] = []
  let lastPage = ''
  for (const entry of entries) {
    const page = `${entry.file}:${entry.pageNum}`
    if (page !== lastPage) {
      lastPage = page
      const numbers = pageNumbers(mode, entry.pageNum)
      if (numbers.length > 0) items.push({ kind: 'page', key: `p:${posOf(entry)}`, numbers })
    }
    items.push({ kind: 'entry', key: posOf(entry), entry, texts: textsFor(entry, mode) })
  }
  return items
}

/** Where in the list a saved place is. A place that is not in this list means the top. */
export function itemIndexOfPos(items: ReaderItem[], pos: string | undefined): number {
  if (!pos) return 0
  const index = items.findIndex((item) => item.kind === 'entry' && item.key === pos)
  return index < 0 ? 0 : index
}

const POS = /^[a-z0-9-]+:\d{1,6}:\d{1,6}$/
const MAX_TERMS = 20

export interface ReaderParams {
  nodeKey: string
  pos: string | undefined
  /** Words to mark. */
  terms: string[]
  fold: boolean
}

/** Node keys hold a # sign, and an address cuts everything after a # off. In links the sign is written as ~. */
const toLink = (nodeKey: string) => nodeKey.replaceAll('#', '~')
const fromLink = (value: string) => value.replaceAll('~', '#')
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? ''

/** The link that opens the list under a node. */
export function libraryHref(nodeKey: string) {
  return { pathname: '/library/[nodeKey]' as const, params: { nodeKey: toLink(nodeKey) } }
}

export function parseLibraryKey(value: string | string[] | undefined): string {
  return fromLink(one(value))
}

/** The link that opens a sutta, at a place and with words marked when given. */
export function readerHref(nodeKey: string, opts: { pos?: string; terms?: string[]; fold?: boolean } = {}) {
  const params: Record<string, string> = { nodeKey: toLink(nodeKey) }
  if (opts.pos) params.pos = opts.pos
  if (opts.terms && opts.terms.length > 0) params.terms = opts.terms.join(',')
  if (opts.fold) params.fold = '1'
  return { pathname: '/read/[nodeKey]' as const, params }
}

/** Reads the values of a reader link. Anything odd is dropped rather than trusted. */
export function parseReaderParams(params: Record<string, string | string[] | undefined>): ReaderParams {
  const pos = one(params.pos)
  return {
    nodeKey: fromLink(one(params.nodeKey)),
    pos: POS.test(pos) ? pos : undefined,
    terms: one(params.terms).split(',').map((term) => term.trim()).filter(Boolean).slice(0, MAX_TERMS),
    fold: one(params.fold) === '1',
  }
}

/** The paragraph nearest the top among the rows a list reports as visible. Page lines and rows that are gone do not count. */
export function topEntryKey(visible: readonly { item?: ReaderItem | null; index: number | null }[]): string | null {
  let best: { key: string; index: number } | null = null
  for (const token of visible) {
    if (token.item?.kind !== 'entry' || token.index === null) continue
    if (!best || token.index < best.index) best = { key: token.item.key, index: token.index }
  }
  return best?.key ?? null
}

/**
 * Remembers where the reader is, without writing on every scrolled row: the latest place is written
 * a moment after it was noted, so the place where the scrolling stops is always the one saved.
 */
export class PlaceSaver {
  private latest: string | null = null
  private written: string | null = null
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly write: (pos: string) => void, private readonly delayMs: number = 1000) {}

  note(pos: string): void {
    this.latest = pos
    this.timer ??= setTimeout(() => this.flush(), this.delayMs)
  }

  /** Write now. Call when the reader is left or the app goes to the background. */
  flush(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    if (this.latest === null || this.latest === this.written) return
    this.written = this.latest
    this.write(this.latest)
  }
}
