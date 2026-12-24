import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { foldSpelling, normalizeExact } from '@tipitaka/textkit'

const NAMES_FILE = 'sutta-names.json'
const TOPICS_FILE = 'topics.json'

interface NameEntry { node: string; title: string; names: string[] }
interface TopicEntry { slug: string; title_si: string; title_en: string; suttas: { node: string; title: string; note_si?: string }[] }
interface NodeRef { id: number; title_pali: string }

/** Read a JSON list. A missing or broken file is a problem: a pack published without names would look fine and search worse. */
function readList<T>(dir: string, file: string, problems: string[]): T[] {
  const path = join(dir, file)
  if (!existsSync(path)) {
    problems.push(`${file}: the file is missing`)
    return []
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    problems.push(`${file}: not valid JSON: ${(error as Error).message}`)
    return []
  }
  if (!Array.isArray(parsed)) {
    problems.push(`${file}: must be a list`)
    return []
  }
  return parsed as T[]
}

/**
 * Load the common sutta names and the topic index into the pack.
 * Each item names a node and repeats its Pali title; a title that no longer
 * matches means the source moved, and the build must stop.
 * Returns problems; with any problem nothing is stored.
 */
export function loadExtras(db: DatabaseSync, dataDir: string): string[] {
  const problems: string[] = []
  const findNode = db.prepare('SELECT id, title_pali FROM node WHERE key = ?')

  /** The node id, or undefined after recording why the reference is wrong. */
  const resolve = (where: string, key: unknown, title: unknown): number | undefined => {
    if (typeof key !== 'string' || typeof title !== 'string') {
      problems.push(`${where}: an item needs "node" and "title"`)
      return undefined
    }
    const node = findNode.get(key) as NodeRef | undefined
    if (!node) {
      problems.push(`${where}: unknown node ${key}`)
      return undefined
    }
    if (normalizeExact(node.title_pali) !== normalizeExact(title)) {
      problems.push(`${where}: ${key} title is "${node.title_pali}", file says "${title}"`)
      return undefined
    }
    return node.id
  }

  const aliases: [number, string][] = []
  for (const item of readList<NameEntry>(dataDir, NAMES_FILE, problems)) {
    const nodeId = resolve(NAMES_FILE, item?.node, item?.title)
    if (nodeId === undefined) continue
    const names = Array.isArray(item.names) ? item.names.filter((name) => typeof name === 'string' && normalizeExact(name) !== '') : []
    if (names.length === 0) problems.push(`${NAMES_FILE}: ${item.node} has no names`)
    for (const name of names) aliases.push([nodeId, name])
  }

  const topics: { topic: TopicEntry; nodes: { id: number; note: string }[] }[] = []
  const slugs = new Set<string>()
  for (const topic of readList<TopicEntry>(dataDir, TOPICS_FILE, problems)) {
    if (typeof topic?.slug !== 'string' || typeof topic.title_si !== 'string' || typeof topic.title_en !== 'string' || !Array.isArray(topic.suttas)) {
      problems.push(`${TOPICS_FILE}: a topic needs "slug", "title_si", "title_en" and "suttas"`)
      continue
    }
    if (slugs.has(topic.slug)) problems.push(`${TOPICS_FILE}: slug ${topic.slug} is used twice`)
    slugs.add(topic.slug)
    if (topic.suttas.length === 0) problems.push(`${TOPICS_FILE}: ${topic.slug} has no suttas`)
    const nodes: { id: number; note: string }[] = []
    for (const sutta of topic.suttas) {
      const nodeId = resolve(`${TOPICS_FILE}: ${topic.slug}`, sutta?.node, sutta?.title)
      if (nodeId !== undefined) nodes.push({ id: nodeId, note: typeof sutta.note_si === 'string' ? sutta.note_si : '' })
    }
    topics.push({ topic, nodes })
  }

  if (problems.length > 0) return problems

  db.exec('BEGIN')
  try {
    db.exec('DELETE FROM alias; DELETE FROM topic_node; DELETE FROM topic;')
    const insertAlias = db.prepare('INSERT INTO alias(node_id, name, name_exact, name_fold) VALUES (?,?,?,?)')
    for (const [nodeId, name] of aliases) insertAlias.run(nodeId, name, normalizeExact(name), foldSpelling(name))
    const insertTopic = db.prepare('INSERT INTO topic(id, slug, title_si, title_en, seq) VALUES (?,?,?,?,?)')
    const insertTopicNode = db.prepare('INSERT INTO topic_node(topic_id, node_id, seq, note_si) VALUES (?,?,?,?)')
    topics.forEach(({ topic, nodes }, seq) => {
      insertTopic.run(seq + 1, topic.slug, topic.title_si, topic.title_en, seq)
      nodes.forEach((node, nodeSeq) => insertTopicNode.run(seq + 1, node.id, nodeSeq, node.note))
    })
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return []
}
