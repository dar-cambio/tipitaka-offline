/** One stretch of text with one style, or a footnote pointer (empty text). */
export interface MarkupRun {
  text: string
  bold: boolean
  underline?: true
  /** The pointer between the braces, for example "1" or "*". */
  footnote?: string
}

// **bold**, __underline__, $$ (a style marker we do not draw), and {1} footnote pointers.
const TOKEN = /\*\*|__|\$\$|\{([^}]{0,4})\}/g

/** Split source text into styled runs for display. The source string is not changed. */
export function parseMarkup(raw: string): MarkupRun[] {
  const runs: MarkupRun[] = []
  let bold = false
  let underline = false
  let last = 0

  const pushText = (text: string) => {
    if (text === '') return
    const prev = runs[runs.length - 1]
    if (prev && prev.footnote === undefined && prev.bold === bold && (prev.underline === true) === underline) {
      prev.text += text
      return
    }
    runs.push(underline ? { text, bold, underline: true } : { text, bold })
  }

  for (const m of raw.matchAll(TOKEN)) {
    pushText(raw.slice(last, m.index))
    last = m.index + m[0].length
    if (m[0] === '**') bold = !bold
    else if (m[0] === '__') underline = !underline
    else if (m[0] !== '$$') runs.push({ text: '', bold: false, footnote: m[1] ?? '' })
  }
  pushText(raw.slice(last))
  return runs
}
