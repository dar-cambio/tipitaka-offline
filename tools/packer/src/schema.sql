-- The text pack. Read-only on the phone. schema_version in meta says which app can read it.

CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  -- keys: schema_version, source_commit, scope, entry_count, attribution

-- The tree of collections, books, chapters and suttas, built from headings.
CREATE TABLE node(
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  parent_id INTEGER,
  collection TEXT NOT NULL,
  file TEXT,
  level INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  title_pali TEXT NOT NULL,
  title_sinh TEXT NOT NULL,
  title_apz TEXT NOT NULL,
  first_entry INTEGER,   -- first entry of the node's own text
  last_entry INTEGER,    -- last entry of the node's own text
  subtree_last INTEGER   -- last entry of the node or of anything below it
);
CREATE INDEX node_parent ON node(parent_id, seq);

-- One paragraph in three texts. pali, sinh and apz hold the source strings unchanged.
CREATE TABLE entry(
  id INTEGER PRIMARY KEY,
  node_id INTEGER NOT NULL,
  file TEXT NOT NULL,
  page_idx INTEGER NOT NULL,
  entry_idx INTEGER NOT NULL,
  book_id INTEGER NOT NULL,
  page_num INTEGER NOT NULL,
  type TEXT NOT NULL,       -- type of the Pali side
  type_sinh TEXT NOT NULL,  -- type of the Sinhala side (a Pali verse is often Sinhala prose)
  level INTEGER NOT NULL,
  pali TEXT NOT NULL,
  sinh TEXT NOT NULL,
  apz TEXT NOT NULL
);
CREATE UNIQUE INDEX entry_pos ON entry(file, page_idx, entry_idx);
CREATE INDEX entry_node ON entry(node_id);

CREATE TABLE footnote(
  id INTEGER PRIMARY KEY,
  file TEXT NOT NULL,
  page_idx INTEGER NOT NULL,
  lang TEXT NOT NULL,
  seq INTEGER NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX footnote_page ON footnote(file, page_idx, lang);

-- Search indexes. rowid = entry.id. fts holds normalizeExact text, fts_fold holds foldSpelling text.
CREATE VIRTUAL TABLE fts USING fts5(pali, sinh, apz, content='', detail=full,
  tokenize="unicode61 remove_diacritics 0 categories 'L* N* Co Mn Mc'");
CREATE VIRTUAL TABLE fts_fold USING fts5(pali, sinh, apz, content='', detail=full,
  tokenize="unicode61 remove_diacritics 0 categories 'L* N* Co Mn Mc'");
CREATE VIRTUAL TABLE fts_vocab USING fts5vocab(fts, 'row');

-- Our own additions (not source text): common names of suttas, and a topic index.
CREATE TABLE alias(node_id INTEGER NOT NULL, name TEXT NOT NULL, name_exact TEXT NOT NULL, name_fold TEXT NOT NULL);
CREATE INDEX alias_fold ON alias(name_fold);
CREATE TABLE topic(id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title_si TEXT NOT NULL, title_en TEXT NOT NULL, seq INTEGER NOT NULL);
CREATE TABLE topic_node(topic_id INTEGER NOT NULL, node_id INTEGER NOT NULL, seq INTEGER NOT NULL, note_si TEXT NOT NULL DEFAULT '');
CREATE INDEX topic_node_topic ON topic_node(topic_id, seq);
