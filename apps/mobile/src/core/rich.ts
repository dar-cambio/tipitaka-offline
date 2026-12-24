// Turns one stored text into pieces to draw. Nothing stored is changed.
import { displayPali, findRanges, parseMarkup } from '@tipitaka/textkit'

export interface Piece {
  text: string
  bold: boolean
  underline: boolean
  /** A word the search found. */
  mark: boolean
  /** A footnote pointer; its text is empty. */
  footnote?: string
}

export interface RichOptions {
  /** Pali is drawn with joined letters. */
  pali: boolean
  /** Words to mark. */
  terms: string[]
  /** The terms are sound-alike spellings. */
  fold: boolean
}

/**
 * The pieces of a text, in order. Marks always cover whole words, so a Sinhala
 * letter with its vowel signs is never cut in two by a mark.
 */
export function richPieces(raw: string, opts: RichOptions): Piece[] {
  const pieces: Piece[] = []
  for (const run of parseMarkup(raw)) {
    if (run.footnote !== undefined) {
      pieces.push({ text: '', bold: false, underline: false, mark: false, footnote: run.footnote })
      continue
    }
    const text = opts.pali ? displayPali(run.text) : run.text
    const style = { bold: run.bold, underline: run.underline === true }
    const ranges = opts.terms.length > 0 ? findRanges(text, opts.terms, { fold: opts.fold, prefix: true }) : []
    let at = 0
    for (const [start, end] of ranges) {
      if (start > at) pieces.push({ text: text.slice(at, start), ...style, mark: false })
      pieces.push({ text: text.slice(start, end), ...style, mark: true })
      at = end
    }
    if (at < text.length) pieces.push({ text: text.slice(at), ...style, mark: false })
  }
  return pieces
}
