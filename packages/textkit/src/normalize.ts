/**
 * Text normalising shared by the pack builder and the app.
 * The same function must run on index text and on query text, or searches miss.
 */

/** Spelling pairs that people mix up when typing Pali or Sinhala from memory. */
export const FOLD: Record<string, string> = {
  'ඛ':'ක','ඝ':'ග','ඡ':'ච','ඣ':'ජ','ඨ':'ට','ඪ':'ඩ','ථ':'ත','ධ':'ද','ඵ':'ප','භ':'බ',
  'ණ':'න','ළ':'ල','ශ':'ස','ෂ':'ස','ඤ':'ඥ','ඞ':'ං','ඟ':'ග','ඳ':'ද','ඬ':'ඩ','ඹ':'බ','ඦ':'ජ',
  'ආ':'අ','ඈ':'ඇ','ඊ':'ඉ','ඌ':'උ','ඒ':'එ','ඕ':'ඔ',
  'ා':'','ෑ':'ැ','ී':'ි','ූ':'ු','ේ':'ෙ','ෝ':'ො','ඃ':'',
}

const JOINERS = /[\u200c\u200d]/g
const EMPHASIS = /\*\*|__/g
/** Footnote pointers such as {1} or {12}. */
export const FOOTNOTE_POINTER = /\{[^}]{0,4}\}/g
const NOT_WORD = /[^\u0D80-\u0DFF0-9a-zA-Z]/g
const SPACES = /\s+/g
/** The nasal before a k-group letter: books print ඞ්, people type ං. */
const NASAL = /ඞ\u0DCA/g
/** A consonant, hal kirima, and the same consonant again. */
const DOUBLED = /(.)\u0DCA\1/g

/** Text as stored in the exact index: no markup, no joiners, no punctuation. */
export function normalizeExact(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(JOINERS, '')
    .replace(EMPHASIS, '')
    .replace(FOOTNOTE_POINTER, '')
    .replace(NOT_WORD, ' ')
    .toLowerCase()
    .replace(SPACES, ' ')
    .trim()
}

/** Text as stored in the forgiving index: sound-alike spellings become equal. */
export function foldSpelling(raw: string): string {
  let out = ''
  for (const ch of normalizeExact(raw).replace(NASAL, 'ං')) out += FOLD[ch] ?? ch
  return out.replace(DOUBLED, '$1').replace(SPACES, ' ').trim()
}
