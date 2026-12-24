declare module '@pnfo/singlish-search' {
  /** Possible Sinhala spellings of a word typed in Latin letters, most likely first. */
  export function getPossibleMatches(input: string, options?: { maxMatches?: number }): string[]
  export function isSinglishQuery(query: string): boolean
}
