// The search pipeline: common names, then exact words, then sound-alike spellings,
// then "any of these words", and when nothing is found, spelling suggestions.
import { buildQuery, displayPali, findRanges, foldSpelling, normalizeExact } from '@tipitaka/textkit'
import type { Db } from './db.ts'
import { displayTitle, posOf } from './library.ts'
import type { TextColumn } from './library.ts'

export interface SearchOptions {
  /** Search only these texts. Default: all three. */
  columns?: TextColumn[]
  /** Search only these collections ('dn', 'mn', 'sn', 'an', 'kn'). Default: all. */
  collections?: string[]
  /** The words must follow each other in this order. */
  phrase?: boolean
  /** Most results to return. Default 30. */
  limit?: number
  /** Turns one word typed in Latin letters into possible Sinhala spellings, most likely first. */
  singlish?: (latin: string) => Promise<string[]>
}

export interface SearchHit {
  nodeId: number
  nodeKey: string
  titlePali: string
  titleSinh: string
  titleApz: string
  /** Title of the section above, for telling apart results with the same title. */
  parentTitle: string
  collection: string
  /** The best paragraph of this result, as `file:pageIdx:entryIdx`. */
  pos: string
  column: TextColumn
  /** Plain text ready to show; empty for a name result. */
  snippet: string
  /** Places in the snippet to mark. */
  ranges: [number, number][]
  hitsInNode: number
  /** What to mark when the reader opens this result. */
  terms: string[]
  /** true when the terms are sound-alike spellings. */
  fold: boolean
}

export type TextStage = 'exact' | 'forgiving' | 'question' | 'none'

export interface SearchOutcome {
  /** 'name' when a common name matched; otherwise the same as textStage. */
  stage: 'name' | TextStage
  /** How the text results were found. */
  textStage: TextStage
  hits: SearchHit[]
  /** Paragraphs that matched, before grouping by sutta. */
  totalEntries: number
  /** For Latin input: the Sinhala words that were searched. */
  understoodAs: string[]
  /** When nothing was found: words from the text that look like what was typed. */
  suggestions: string[]
}

const SINHALA = /[\u0D80-\u0DFF]/
const LATIN = /[a-zA-Z]/
const COLLECTIONS: ReadonlySet<string> = new Set(['dn', 'mn', 'sn', 'an', 'kn'])
const SNIPPET_ORDER: readonly TextColumn[] = ['apz', 'sinh', 'pali']
const MARKUP = /\*\*|__|\$\$|\{[^}]{0,4}\}/g

const DEFAULT_LIMIT = 30
/** Paragraphs read per stage before grouping by sutta. */
const READ_LIMIT = 200
const NAME_LIMIT = 5
const MIN_NAME_LENGTH = 3
/** With fewer exact paragraphs than this, sound-alike spellings are added. */
const FEW = 3
const QUESTION_WORDS = 3
const CANDIDATES_PER_WORD = 30
const SUGGESTIONS_PER_WORD = 3
const MAX_DISTANCE = 2
const SNIPPET_LENGTH = 160
const SNIPPET_LEAD = 50

interface MatchRow { id: number; nodeId: number; file: string; pageIdx: number; entryIdx: number; pali: string; sinh: string; apz: string }
interface NodeInfo { id: number; key: string; titlePali: string; titleSinh: string; titleApz: string; collection: string
  parentPali: string | null; parentSinh: string | null; parentApz: string | null }
interface Group { best: MatchRow; count: number; terms: string[]; fold: boolean }

/** Edit distance between two words, giving up (returning limit + 1) once it must exceed the limit. */
export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    let rowBest = i
    for (let j = 1; j <= b.length; j++) {
      const value = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
      current.push(value)
      if (value < rowBest) rowBest = value
    }
    if (rowBest > limit) return limit + 1
    previous = current
  }
  return previous[b.length]!
}

/**
 * Other ways people type the same sound. The converter writes ෛ as "ei";
 * most people type "ai" (maithri), so both are tried.
 */
function latinVariants(word: string): string[] {
  const variants = [word]
  if (word.includes('ai')) variants.push(word.replaceAll('ai', 'ei'))
  return variants
}

/** Text as shown in a result: no markup signs, one line, Pali with joined letters. */
function plain(raw: string, column: TextColumn): string {
  const text = raw.replace(MARKUP, '').replace(/\s+/g, ' ').trim()
  return column === 'pali' ? displayPali(text) : text
}

/** About 160 characters around the first marked word, cut at spaces so no letter is split. */
function cut(text: string, ranges: [number, number][]): { snippet: string; ranges: [number, number][] } {
  if (text.length <= SNIPPET_LENGTH) return { snippet: text, ranges }
  const first = ranges[0] ?? [0, 0]
  let start = Math.max(0, first[0] - SNIPPET_LEAD)
  if (start > 0) {
    const space = text.indexOf(' ', start)
    start = space >= 0 && space < first[0] ? space + 1 : first[0]
  }
  let end = Math.min(text.length, start + SNIPPET_LENGTH)
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end)
    end = Math.max(space > start ? space : end, Math.min(first[1], text.length))
  }
  const lead = start > 0 ? '…' : ''
  const shift = lead.length - start
  return {
    snippet: lead + text.slice(start, end) + (end < text.length ? '…' : ''),
    ranges: ranges.filter(([from, to]) => from >= start && to <= end).map(([from, to]) => [from + shift, to + shift]),
  }
}

function snippetOf(row: MatchRow, columns: readonly TextColumn[], terms: string[], fold: boolean) {
  for (const column of columns) {
    const text = plain(row[column], column)
    const ranges = findRanges(text, terms, { fold, prefix: true })
    if (ranges.length > 0) return { column, ...cut(text, ranges) }
  }
  // A phrase can match across a marker that the snippet no longer has. Show the text without marks.
  const column = columns.find((c) => row[c].trim().length > 0) ?? 'pali'
  return { column, ...cut(plain(row[column], column), []) }
}

export async function search(db: Db, input: string, opts: SearchOptions = {}): Promise<SearchOutcome> {
  const outcome: SearchOutcome = { stage: 'none', textStage: 'none', hits: [], totalEntries: 0, understoodAs: [], suggestions: [] }
  const text = input.trim()
  if (!text) return outcome

  const asked = opts.collections ?? []
  const collections = asked.filter((c) => COLLECTIONS.has(c))
  if (asked.length > 0 && collections.length === 0) return outcome
  // Only names from the fixed list above reach the SQL text.
  const inCollections = (column: string) => (collections.length > 0 ? ` AND ${column} IN (${collections.map((c) => `'${c}'`).join(',')})` : '')
  const columns = SNIPPET_ORDER.filter((c) => !opts.columns || opts.columns.length === 0 || opts.columns.includes(c))
  const columnFilter = opts.columns && opts.columns.length > 0 ? opts.columns : undefined
  const limit = opts.limit ?? DEFAULT_LIMIT

  const groups = new Map<number, Group>()
  const seenEntries = new Set<number>()

  /** Run one MATCH. A query the database refuses counts as "nothing found", never as a crash. */
  const run = async (table: 'fts' | 'fts_fold', match: string, terms: string[], fold: boolean): Promise<number> => {
    try {
      const rows = await db.all<MatchRow>(
        `SELECT e.id, e.node_id AS nodeId, e.file, e.page_idx AS pageIdx, e.entry_idx AS entryIdx, e.pali, e.sinh, e.apz
         FROM ${table} JOIN entry e ON e.id = ${table}.rowid
         WHERE ${table} MATCH ?${inCollections('substr(e.file, 1, 2)')} ORDER BY ${table}.rank LIMIT ${READ_LIMIT}`, [match])
      for (const row of rows) {
        if (seenEntries.has(row.id)) continue
        seenEntries.add(row.id)
        const group = groups.get(row.nodeId)
        if (group) group.count += 1
        else groups.set(row.nodeId, { best: row, count: 1, terms, fold })
      }
      if (rows.length < READ_LIMIT) return rows.length
      const total = await db.get<{ c: number }>(
        `SELECT count(*) AS c FROM ${table} JOIN entry e ON e.id = ${table}.rowid WHERE ${table} MATCH ?${inCollections('substr(e.file, 1, 2)')}`, [match])
      return total?.c ?? rows.length
    } catch {
      return 0
    }
  }

  // Stage: common names.
  const nameNodes: number[] = []
  const folded = foldSpelling(text)
  if (folded.length >= MIN_NAME_LENGTH) {
    const rows = await db.all<{ nodeId: number }>(
      `SELECT a.node_id AS nodeId FROM alias a JOIN node n ON n.id = a.node_id
       WHERE substr(a.name_fold, 1, length(?)) = ?${inCollections('n.collection')}
       ORDER BY (a.name_fold = ?) DESC, length(a.name_fold), a.rowid LIMIT 50`, [folded, folded, folded])
    for (const row of rows) if (!nameNodes.includes(row.nodeId) && nameNodes.length < NAME_LIMIT) nameNodes.push(row.nodeId)
  }

  // Stages: the text.
  const latinOnly = LATIN.test(text) && !SINHALA.test(text)
  if (latinOnly) {
    if (opts.singlish) {
      // For each typed word: the Sinhala spellings it may stand for, and which of them the text really has.
      const words: { known: string[]; guesses: string[] }[] = []
      for (const word of text.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 1)) {
        const found: string[] = []
        for (const variant of latinVariants(word)) found.push(...(await opts.singlish(variant)))
        const candidates = [...new Set(found.map(normalizeExact).filter((c) => c && !c.includes(' ')))].slice(0, 300)
        if (candidates.length === 0) continue
        const inText = new Set((await db.all<{ term: string }>(
          `SELECT term FROM fts_vocab WHERE term IN (${candidates.map(() => '?').join(',')})`, candidates)).map((r) => r.term))
        words.push({ known: candidates.filter((c) => inText.has(c)).slice(0, CANDIDATES_PER_WORD), guesses: candidates.slice(0, CANDIDATES_PER_WORD) })
      }
      const quoted = (list: string[]) => `(${list.map((w) => `"${w.replaceAll('"', '')}"`).join(' OR ')})`
      const withColumns = (match: string) => (columnFilter ? `{${columnFilter.join(' ')}} : (${match})` : match)
      const runKnown = async (list: typeof words) => {
        const terms = list.flatMap((w) => w.known)
        outcome.totalEntries = await run('fts', withColumns(list.map((w) => quoted(w.known)).join(' AND ')), terms, false)
        if (groups.size > 0) {
          outcome.textStage = 'exact'
          outcome.understoodAs = terms
        }
      }
      const known = words.filter((w) => w.known.length > 0)
      if (words.length > 0 && known.length === words.length) {
        await runKnown(words)
      } else if (words.length > 0) {
        // Some word has no spelling that the text holds exactly. Try sound-alike spellings for all of them.
        const folds = words.map((w) => [...new Set((w.known.length > 0 ? w.known : w.guesses).map(foldSpelling).filter(Boolean))])
        if (folds.every((f) => f.length > 0)) {
          outcome.totalEntries = await run('fts_fold', withColumns(folds.map(quoted).join(' AND ')), folds.flat(), true)
        }
        if (groups.size > 0) {
          outcome.textStage = 'forgiving'
          outcome.understoodAs = words.flatMap((w) => (w.known.length > 0 ? w.known : w.guesses.slice(0, 3)))
        } else if (known.length > 0) {
          await runKnown(known) // leave out the words nothing is known for
        }
      }
    }
  } else {
    const exact = buildQuery(text, 'exact', { prefix: true, phrase: opts.phrase, columns: columnFilter })
    const exactCount = exact ? await run(exact.table, exact.match, exact.terms, false) : 0
    outcome.totalEntries = exactCount
    if (exactCount > 0) outcome.textStage = 'exact'
    if (exactCount < FEW) {
      const forgiving = buildQuery(text, 'forgiving', { prefix: true, phrase: opts.phrase, columns: columnFilter })
      const forgivingCount = forgiving ? await run(forgiving.table, forgiving.match, forgiving.terms, true) : 0
      outcome.totalEntries = Math.max(exactCount, forgivingCount)
      if (exactCount === 0 && groups.size > 0) outcome.textStage = 'forgiving'
    }
    if (groups.size === 0 && normalizeExact(text).split(' ').length >= QUESTION_WORDS) {
      const question = buildQuery(text, 'question', { columns: columnFilter })
      if (question) outcome.totalEntries = await run(question.table, question.match, question.terms, false)
      if (groups.size > 0) outcome.textStage = 'question'
    }
  }

  // Put the results together: names first, then one result per sutta.
  const textNodes = [...groups.keys()].filter((id) => !nameNodes.includes(id))
  const wanted = [...nameNodes, ...textNodes].slice(0, limit)
  if (wanted.length > 0) {
    const infos = await db.all<NodeInfo & { firstFile: string | null; firstPage: number | null; firstEntryIdx: number | null }>(
      `SELECT n.id, n.key, n.title_pali AS titlePali, n.title_sinh AS titleSinh, n.title_apz AS titleApz, n.collection,
         p.title_pali AS parentPali, p.title_sinh AS parentSinh, p.title_apz AS parentApz,
         f.file AS firstFile, f.page_idx AS firstPage, f.entry_idx AS firstEntryIdx
       FROM node n LEFT JOIN node p ON p.id = n.parent_id LEFT JOIN entry f ON f.id = n.first_entry
       WHERE n.id IN (${wanted.map(() => '?').join(',')})`, wanted)
    const byId = new Map(infos.map((info) => [info.id, info]))
    for (const id of wanted) {
      const info = byId.get(id)
      if (!info) continue
      const base = {
        nodeId: info.id, nodeKey: info.key, titlePali: info.titlePali, titleSinh: info.titleSinh, titleApz: info.titleApz, collection: info.collection,
        parentTitle: info.parentSinh === null ? '' : displayTitle({ titlePali: info.parentPali ?? '', titleSinh: info.parentSinh, titleApz: info.parentApz ?? '' }).main,
      }
      const group = groups.get(id)
      if (nameNodes.includes(id)) {
        if (info.firstFile === null) continue
        outcome.hits.push({
          ...base, pos: posOf({ file: info.firstFile, pageIdx: info.firstPage ?? 0, entryIdx: info.firstEntryIdx ?? 0 }),
          column: 'sinh', snippet: '', ranges: [], hitsInNode: group?.count ?? 0, terms: group?.terms ?? [], fold: group?.fold ?? false,
        })
      } else if (group) {
        outcome.hits.push({ ...base, pos: posOf(group.best), ...snippetOf(group.best, columns, group.terms, group.fold), hitsInNode: group.count, terms: group.terms, fold: group.fold })
      }
    }
  }

  if (outcome.hits.length > 0) {
    outcome.stage = nameNodes.length > 0 && outcome.hits.some((hit) => nameNodes.includes(hit.nodeId)) ? 'name' : outcome.textStage
  }

  // Nothing or hardly anything found: offer more common words from the text that look like what was typed.
  if (!latinOnly && outcome.totalEntries < FEW) {
    const suggestions: string[] = []
    for (const word of normalizeExact(text).split(' ').filter((w) => w.length > 1 && SINHALA.test(w))) {
      const first = word[0]!
      const target = foldSpelling(word)
      const terms = await db.all<{ term: string; doc: number }>(
        'SELECT term, doc FROM fts_vocab WHERE term >= ? AND term <= ? AND length(term) BETWEEN ? AND ?',
        [first, `${first}\uffff`, word.length - MAX_DISTANCE, word.length + MAX_DISTANCE])
      const near = terms
        .map((row) => ({ ...row, distance: editDistance(foldSpelling(row.term), target, MAX_DISTANCE) }))
        .filter((row) => row.distance <= MAX_DISTANCE && row.term !== word && row.doc > outcome.totalEntries)
        .sort((a, b) => a.distance - b.distance || b.doc - a.doc)
      for (const row of near.slice(0, SUGGESTIONS_PER_WORD)) if (!suggestions.includes(row.term)) suggestions.push(row.term)
    }
    outcome.suggestions = suggestions
  }
  return outcome
}
