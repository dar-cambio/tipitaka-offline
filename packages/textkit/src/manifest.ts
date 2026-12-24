/** Describes one published pack. The app reads it to decide whether to download. */
export interface Manifest {
  schemaVersion: 1
  /** `<build date as YYYYMMDD>-<first 7 characters of sourceCommit>`. A label for people; two packs are the same pack when dbSha256 is equal. */
  packVersion: string
  sourceCommit: string
  builtAt: string
  scope: 'sutta'
  entryCount: number
  nodeCount: number
  dbBytes: number
  zipBytes: number
  zipSha256: string
  dbSha256: string
  /** Name of the zip in the release. It carries the start of dbSha256, so a new pack never overwrites the one in use. */
  file: string
  /** Entries per source file. The next build compares against this to notice a file that vanished. */
  fileCounts: Record<string, number>
  attribution: string
}
