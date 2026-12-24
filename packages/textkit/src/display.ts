/**
 * Display helpers. Nothing here changes stored text; it only decides how text is drawn.
 */
import { foldSpelling, normalizeExact } from './normalize.ts'

const HAL = '\u0DCA'
const ZWJ = '\u200D'

/**
 * The stored Pali has no joiner characters, so "බ්ර" would be drawn as two separate letters.
 * For display, put a joiner after a hal kirima that is followed by ර or ය.
 */
export function displayPali(text: string): string {
  return text.replace(/\u0DCA(?=[රය])/g, HAL + ZWJ)
}

export interface WordSpan {
  /** The word as the exact index stores it. */
  word: string
  /** Position of the word's first character in the raw text. */
  start: number
  /** Position after the word's last character in the raw text. */
  end: number
}

/** Things that normalizeExact deletes without breaking the word around them. */
const TRANSPARENT = /[\u200c\u200d]|\*\*|__|\{[^}]{0,4}\}/y
const WORD_CHAR = /[\u0D80-\u0DFF0-9a-zA-Z]/

/** The words of a raw text, each with its position in that raw text. */
export function wordsWithOffsets(raw: string): WordSpan[] {
  const spans: WordSpan[] = []
  let start = -1
  let end = -1
  const flush = () => {
    if (start < 0) return
    const word = normalizeExact(raw.slice(start, end))
    if (word) spans.push({ word, start, end })
    start = -1
  }
  let i = 0
  while (i < raw.length) {
    TRANSPARENT.lastIndex = i
    const skipped = TRANSPARENT.exec(raw)
    if (skipped) {
      i += skipped[0].length
    } else if (WORD_CHAR.test(raw[i]!)) {
      if (start < 0) start = i
      end = ++i
    } else {
      flush()
      i++
    }
  }
  flush()
  return spans
}

/** Positions in the raw text of every word that matches one of the terms. */
export function findRanges(raw: string, terms: string[], opts: { fold: boolean; prefix: boolean }): [number, number][] {
  const shape = (s: string) => (opts.fold ? foldSpelling(s) : normalizeExact(s))
  const wanted = terms.map(shape).filter((t) => t.length > 0)
  if (wanted.length === 0) return []
  const exact = new Set(wanted)
  const ranges: [number, number][] = []
  for (const span of wordsWithOffsets(raw)) {
    const word = opts.fold ? foldSpelling(span.word) : span.word
    if (exact.has(word) || (opts.prefix && wanted.some((t) => word.startsWith(t)))) ranges.push([span.start, span.end])
  }
  return ranges
}
