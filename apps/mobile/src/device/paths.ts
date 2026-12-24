// Two spellings of the same place: file modules want "file:///data/…", SQLite and unzip want "/data/…".
export function toUri(pathOrUri: string): string {
  return pathOrUri.startsWith('file://') ? pathOrUri : `file://${pathOrUri}`
}

export function toPath(pathOrUri: string): string {
  return pathOrUri.startsWith('file://') ? decodeURI(pathOrUri.slice('file://'.length)) : pathOrUri
}
