import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isCorruptedOrUnreadableText } from './pdfExtractor.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
export const uploadsDir = path.join(dataDir, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'nexus.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id);

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    file_type TEXT NOT NULL,
    file_size TEXT NOT NULL,
    pages INTEGER NOT NULL,
    upload_date TEXT NOT NULL,
    uploaded_timestamp INTEGER NOT NULL,
    authors TEXT NOT NULL,
    domain TEXT NOT NULL,
    abstract TEXT NOT NULL,
    key_findings TEXT NOT NULL,
    extraction_status TEXT NOT NULL DEFAULT 'verified',
    ocr_pages TEXT NOT NULL DEFAULT '[]',
    failed_pages TEXT NOT NULL DEFAULT '[]',
    extraction_note TEXT NOT NULL DEFAULT '',
    content_hash TEXT NOT NULL DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);

  CREATE TABLE IF NOT EXISTS document_excerpts (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    section TEXT NOT NULL,
    page INTEGER NOT NULL,
    text TEXT NOT NULL,
    excerpt_order INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_document_excerpts_doc_id ON document_excerpts(document_id);

  CREATE TABLE IF NOT EXISTS document_pages (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    status TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    char_count INTEGER NOT NULL DEFAULT 0,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    ocr_attempted INTEGER NOT NULL DEFAULT 0,
    indexed_chunks INTEGER NOT NULL DEFAULT 0,
    error_note TEXT NOT NULL DEFAULT '',
    UNIQUE(document_id, page_number)
  );

  CREATE INDEX IF NOT EXISTS idx_document_pages_doc_page ON document_pages(document_id, page_number);

  CREATE TABLE IF NOT EXISTS chunk_embeddings (
    excerpt_id TEXT PRIMARY KEY REFERENCES document_excerpts(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    model TEXT NOT NULL,
    dimensions INTEGER NOT NULL,
    vector_blob BLOB NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_chunk_embeddings_user_doc ON chunk_embeddings(user_id, document_id);

  CREATE TABLE IF NOT EXISTS research_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    updated_timestamp INTEGER NOT NULL,
    mode TEXT NOT NULL,
    selected_document_ids TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_research_sessions_user_id ON research_sessions(user_id);

  CREATE TABLE IF NOT EXISTS research_entries (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES research_sessions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL,
    query TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    document_ids TEXT NOT NULL,
    summary_lead TEXT NOT NULL,
    sections TEXT NOT NULL,
    citations TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_research_entries_session_id ON research_entries(session_id);

  CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    organization TEXT NOT NULL,
    citation_style TEXT NOT NULL,
    synthesis_depth TEXT NOT NULL,
    include_page_references INTEGER NOT NULL,
    ocr_scanned_pdfs INTEGER NOT NULL,
    extract_tables_automatically INTEGER NOT NULL,
    default_mode TEXT NOT NULL
  );
`);

// Safe column migration for existing databases
const docCols = db.prepare('PRAGMA table_info(documents)').all() as Array<{
  name: string;
}>;
const existingColNames = new Set(docCols.map((c) => c.name));

if (!existingColNames.has('extraction_status')) {
  db.exec(
    "ALTER TABLE documents ADD COLUMN extraction_status TEXT NOT NULL DEFAULT 'verified';"
  );
}
if (!existingColNames.has('ocr_pages')) {
  db.exec(
    "ALTER TABLE documents ADD COLUMN ocr_pages TEXT NOT NULL DEFAULT '[]';"
  );
}
if (!existingColNames.has('failed_pages')) {
  db.exec(
    "ALTER TABLE documents ADD COLUMN failed_pages TEXT NOT NULL DEFAULT '[]';"
  );
}
if (!existingColNames.has('extraction_note')) {
  db.exec(
    "ALTER TABLE documents ADD COLUMN extraction_note TEXT NOT NULL DEFAULT '';"
  );
}
if (!existingColNames.has('content_hash')) {
  db.exec(
    "ALTER TABLE documents ADD COLUMN content_hash TEXT NOT NULL DEFAULT '';"
  );
}
if (!existingColNames.has('missing_pages')) {
  db.exec(
    "ALTER TABLE documents ADD COLUMN missing_pages TEXT NOT NULL DEFAULT '[]';"
  );
}
if (!existingColNames.has('unindexed_pages')) {
  db.exec(
    "ALTER TABLE documents ADD COLUMN unindexed_pages TEXT NOT NULL DEFAULT '[]';"
  );
}
if (!existingColNames.has('indexed_pages_count')) {
  db.exec(
    'ALTER TABLE documents ADD COLUMN indexed_pages_count INTEGER NOT NULL DEFAULT 0;'
  );
}
if (!existingColNames.has('pdf_storage_path')) {
  db.exec(
    "ALTER TABLE documents ADD COLUMN pdf_storage_path TEXT NOT NULL DEFAULT '';"
  );
}
db.exec(
  'CREATE INDEX IF NOT EXISTS idx_documents_user_hash ON documents(user_id, content_hash);'
);

const entryCols = db.prepare('PRAGMA table_info(research_entries)').all() as Array<{
  name: string;
}>;
const existingEntryColNames = new Set(entryCols.map((c) => c.name));
if (!existingEntryColNames.has('page_meta')) {
  db.exec(
    "ALTER TABLE research_entries ADD COLUMN page_meta TEXT NOT NULL DEFAULT '';"
  );
}

// Quarantine any previously indexed corrupted excerpts (e.g., ICC color profile / binary garbage)
// so they are never returned as verified source content.
const existingDocs = db
  .prepare('SELECT id, name, abstract, extraction_status FROM documents')
  .all() as Array<{
  id: string;
  name: string;
  abstract: string;
  extraction_status: string;
}>;

for (const doc of existingDocs) {
  const excerpts = db
    .prepare('SELECT id, text FROM document_excerpts WHERE document_id = ?')
    .all(doc.id) as Array<{ id: string; text: string }>;

  const corruptedExcerptIds = excerpts
    .filter((e) => isCorruptedOrUnreadableText(e.text))
    .map((e) => e.id);

  if (
    corruptedExcerptIds.length > 0 ||
    isCorruptedOrUnreadableText(doc.abstract)
  ) {
    for (const excId of corruptedExcerptIds) {
      db.prepare('DELETE FROM document_excerpts WHERE id = ?').run(excId);
    }
    const remaining = db
      .prepare(
        'SELECT COUNT(*) as cnt FROM document_excerpts WHERE document_id = ?'
      )
      .get(doc.id) as { cnt: number };

    if (remaining.cnt === 0) {
      db.prepare(
        `UPDATE documents
         SET extraction_status = 'failed',
             abstract = ?,
             key_findings = '[]',
             extraction_note = ?
         WHERE id = ?`
      ).run(
        `Previous extraction for "${doc.name}" produced unreadable PDF metadata or binary text. Please delete and re-upload the PDF to extract its pages cleanly.`,
        'Corrupted legacy extraction quarantined. Re-upload this PDF to run full page extraction.',
        doc.id
      );
    }
  }
}

export function checkpointDb(): void {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // Ignore transient busy checkpoint error; WAL will checkpoint on next commit
  }
}

