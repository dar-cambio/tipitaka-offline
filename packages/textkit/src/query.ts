import { foldSpelling, normalizeExact } from './normalize.ts'

export type SearchMode = 'exact' | 'forgiving' | 'question'
export type TextColumn = 'pali' | 'sinh' | 'apz'

export interface QueryOptions {
  /** Match words that start with each typed word. */
  prefix?: boolean
  /** The words must follow each other in this order. */
  phrase?: boolean
  /** The words must be within this many words of each other. */
  near?: number
  /** Search only these texts. Default: all three. */
  columns?: TextColumn[]
}

export interface BuiltQuery {
  table: 'fts' | 'fts_fold'
  /** A string that is safe to bind to `MATCH ?`. */
  match: string
  /** The words that were searched, in index form. Used for highlighting. */
  terms: string[]
}

/** Filler words of a Sinhala question. They carry no topic. */
export const STOP_WORDS: ReadonlySet<string> = new Set(
  ('ද කෙසේද කොහොමද මොකක්ද කුමක්ද ගැන සඳහා සහ හා යනු කියන්නේ කරගන්නේ කරන්නේ වන්නේ ' +
    'ඇති වූ ය ඒ මේ එය මෙය කර ගන්නේ දෙයක් කුමක් කවර කොතැන කියන කොහේද තියෙන්නේ').split(' '),
)

/** Common Sinhala word endings, longest first. */
const SUFFIXES = ['යන්ගේ', 'වරුන්', 'යෙන්', 'යන්', 'යෙහි', 'යට', 'යේ', 'යෝ', 'වල', 'ගේ', 'ෙන්', 'ෙහි', 'ට', 'ය', 'ේ', 'ක්', 'ෝ', 'ා', 'ි', 'ු']
const MIN_STEM = 3

/** Cut one common ending off a word, but never below three characters. */
export function stem(word: string): string {
  for (const suffix of SUFFIXES) {
    if (word.endsWith(suffix) && word.length - suffix.length >= MIN_STEM) {
      return word.slice(0, word.length - suffix.length)
    }
  }
  return word
}

const quote = (word: string, prefix: boolean) => `"${word}"${prefix ? '*' : ''}`

/**
 * Turn what the person typed into an FTS5 MATCH string.
 * Every word is quoted, so FTS operators in the input are plain text.
 * Returns null when there is nothing worth searching for.
 */
export function buildQuery(input: string, mode: SearchMode, opts: QueryOptions = {}): BuiltQuery | null {
  const normalized = mode === 'forgiving' ? foldSpelling(input) : normalizeExact(input)
  let terms = normalized.split(' ').filter((word) => word.length > 1)
  let match: string

  if (mode === 'question') {
    terms = [...new Set(terms.filter((word) => !STOP_WORDS.has(word)).map(stem))]
    if (terms.length === 0) return null
    match = terms.map((word) => quote(word, true)).join(' OR ')
  } else {
    if (terms.length === 0) return null
    const prefix = opts.prefix === true
    if (opts.phrase) {
      match = quote(terms.join(' '), prefix)
    } else if (opts.near !== undefined && terms.length > 1) {
      match = `NEAR(${terms.map((word) => quote(word, prefix)).join(' ')}, ${Math.max(1, Math.floor(opts.near))})`
    } else {
      match = terms.map((word) => quote(word, prefix)).join(' ')
    }
  }

  if (opts.columns && opts.columns.length > 0) match = `{${opts.columns.join(' ')}} : (${match})`
  return { table: mode === 'forgiving' ? 'fts_fold' : 'fts', match, terms }
}
