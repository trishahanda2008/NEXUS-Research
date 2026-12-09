import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import {
  clearSessionCookie,
  createSessionForUser,
  deleteSessionByHash,
  extractSessionToken,
  hashPassword,
  hashSessionToken,
  requireAuth,
  requireCsrfHeader,
  setSessionCookie,
  verifyPassword,
} from './server/auth.ts';
import type { AuthenticatedRequest } from './server/auth.ts';
import { checkpointDb, db, uploadsDir } from './server/db.ts';
import {
  backfillMissingEmbeddings,
  indexDocumentEmbeddings,
  verifyDocumentIndexingIntegrity,
} from './server/embeddings.ts';
import {
  LlmIntegrationError,
  generateGroundedRagAnswer,
  getLlmPublicStatus,
} from './server/geminiClient.ts';
import {
  chunkPageText,
  extractPdfDocument,
  extractPlainTextDocument,
  isCorruptedOrUnreadableText,
  retryPdfPagesOcr,
  type ExtractionStatus,
} from './server/pdfExtractor.ts';
import {
  buildGroundedSynthesis,
  retrieveRagEvidence,
  type PageByPageMeta,
  type StoredDocument,
  type StoredExcerpt,
} from './server/synthesis.ts';

const PORT = 3000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_MODES = new Set(['ask', 'compare', 'summary', 'insights']);
const VALID_FORMATS = new Set(['PDF', 'DOCX', 'MD', 'TXT']);
const RESOLVED_UPLOADS_DIR = path.resolve(uploadsDir);

function sanitizeIdForPath(value: string): string {
  return path.basename(value).replace(/[^a-zA-Z0-9_-]/g, '');
}

function getSafeUserPdfPath(userId: string, docId: string): string {
  const safeUser = sanitizeIdForPath(userId);
  const safeDoc = sanitizeIdForPath(docId);
  const target = path.resolve(RESOLVED_UPLOADS_DIR, safeUser, `${safeDoc}.pdf`);
  if (!target.startsWith(`${RESOLVED_UPLOADS_DIR}${path.sep}`)) {
    throw new Error('Invalid upload storage path');
  }
  return target;
}

function resolveContainedUploadPath(storedPath: string): string | null {
  if (!storedPath) return null;
  const resolved = path.resolve(storedPath);
  if (!resolved.startsWith(`${RESOLVED_UPLOADS_DIR}${path.sep}`)) {
    return null;
  }
  return resolved;
}

function saveUserPdfBuffer(userId: string, docId: string, buffer: Buffer): string {
  const targetPath = getSafeUserPdfPath(userId, docId);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, buffer);
  return targetPath;
}

function removeStoredPdfFile(storedPath: string | null | undefined): void {
  const safePath = resolveContainedUploadPath(storedPath || '');
  if (safePath && fs.existsSync(safePath)) {
    fs.unlinkSync(safePath);
  }
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB per file
    files: 20,
  },
});

function formatDateNow(): string {
  return new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimeLabel(): string {
  return `Today · ${new Date().toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function inferFormat(fileName: string): StoredDocument['fileType'] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) return 'DOCX';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'MD';
  if (lower.endsWith('.txt') || lower.endsWith('.csv')) return 'TXT';
  return 'PDF';
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function loadUserDocuments(userId: string): StoredDocument[] {
  const docRows = db
    .prepare(
      `SELECT id, name, file_type, file_size, pages, upload_date, uploaded_timestamp, authors, domain, abstract, key_findings, extraction_status, ocr_pages, failed_pages, missing_pages, unindexed_pages, indexed_pages_count, extraction_note
       FROM documents
       WHERE user_id = ?
       ORDER BY uploaded_timestamp DESC`
    )
    .all(userId) as Array<{
    id: string;
    name: string;
    file_type: 'PDF' | 'DOCX' | 'MD' | 'TXT';
    file_size: string;
    pages: number;
    upload_date: string;
    uploaded_timestamp: number;
    authors: string;
    domain: string;
    abstract: string;
    key_findings: string;
    extraction_status: ExtractionStatus;
    ocr_pages: string;
    failed_pages: string;
    missing_pages: string;
    unindexed_pages: string;
    indexed_pages_count: number;
    extraction_note: string;
  }>;

  const excerptRows = db
    .prepare(
      `SELECT id, document_id, section, page, text
       FROM document_excerpts
       WHERE user_id = ?
       ORDER BY page ASC, excerpt_order ASC`
    )
    .all(userId) as Array<{
    id: string;
    document_id: string;
    section: string;
    page: number;
    text: string;
  }>;

  const excerptMap = new Map<string, StoredExcerpt[]>();
  for (const row of excerptRows) {
    const list = excerptMap.get(row.document_id) || [];
    list.push({
      id: row.id,
      section: row.section,
      page: row.page,
      text: row.text,
    });
    excerptMap.set(row.document_id, list);
  }

  return docRows.map((d) => {
    const failedPages = safeJsonParse<number[]>(d.failed_pages, []);
    const indexedCount =
      typeof d.indexed_pages_count === 'number' && d.indexed_pages_count > 0
        ? d.indexed_pages_count
        : Math.max(0, d.pages - failedPages.length);
    return {
      id: d.id,
      name: d.name,
      fileType: d.file_type,
      fileSize: d.file_size,
      pages: d.pages,
      uploadDate: d.upload_date,
      uploadedTimestamp: d.uploaded_timestamp,
      authors: d.authors,
      domain: d.domain,
      abstract: d.abstract,
      keyFindings: safeJsonParse<string[]>(d.key_findings, []),
      extractionStatus: d.extraction_status || 'verified',
      ocrPages: safeJsonParse<number[]>(d.ocr_pages, []),
      failedPages,
      missingPages: safeJsonParse<number[]>(d.missing_pages, []),
      unindexedPages: safeJsonParse<number[]>(d.unindexed_pages, []),
      indexedPagesCount: indexedCount,
      extractionNote: d.extraction_note || '',
      excerpts: excerptMap.get(d.id) || [],
    };
  });
}

function loadUserSessions(userId: string) {
  const sessionRows = db
    .prepare(
      `SELECT id, title, updated_at, updated_timestamp, mode, selected_document_ids
       FROM research_sessions
       WHERE user_id = ?
       ORDER BY updated_timestamp DESC`
    )
    .all(userId) as Array<{
    id: string;
    title: string;
    updated_at: string;
    updated_timestamp: number;
    mode: 'ask' | 'compare' | 'summary' | 'insights';
    selected_document_ids: string;
  }>;

  const entryRows = db
    .prepare(
      `SELECT id, session_id, mode, query, timestamp, document_ids, summary_lead, sections, citations, page_meta
       FROM research_entries
       WHERE user_id = ?
       ORDER BY created_at ASC`
    )
    .all(userId) as Array<{
    id: string;
    session_id: string;
    mode: 'ask' | 'compare' | 'summary' | 'insights';
    query: string;
    timestamp: string;
    document_ids: string;
    summary_lead: string;
    sections: string;
    citations: string;
    page_meta: string;
  }>;

  const entryMap = new Map<string, Array<Record<string, unknown>>>();
  for (const e of entryRows) {
    const list = entryMap.get(e.session_id) || [];
    const parsedPageMeta = safeJsonParse<PageByPageMeta | null>(e.page_meta, null);
    list.push({
      id: e.id,
      mode: e.mode,
      readingMode: parsedPageMeta ? 'page_by_page' : 'rag',
      query: e.query,
      timestamp: e.timestamp,
      documentIds: safeJsonParse<string[]>(e.document_ids, []),
      summaryLead: e.summary_lead,
      sections: safeJsonParse(e.sections, []),
      citations: safeJsonParse(e.citations, []),
      ...(parsedPageMeta ? { pageByPageMeta: parsedPageMeta } : {}),
    });
    entryMap.set(e.session_id, list);
  }

  return sessionRows.map((s) => ({
    id: s.id,
    title: s.title,
    updatedAt: s.updated_at,
    mode: s.mode,
    selectedDocumentIds: safeJsonParse<string[]>(s.selected_document_ids, []),
    entries: entryMap.get(s.id) || [],
  }));
}

function loadUserSettings(userId: string, userName: string) {
  const row = db
    .prepare(
      `SELECT organization, citation_style, synthesis_depth, include_page_references, ocr_scanned_pdfs, extract_tables_automatically, default_mode
       FROM user_settings
       WHERE user_id = ?`
    )
    .get(userId) as
    | {
        organization: string;
        citation_style: 'APA' | 'IEEE' | 'Chicago' | 'BibTeX';
        synthesis_depth: 'Concise' | 'Balanced' | 'Comprehensive';
        include_page_references: number;
        ocr_scanned_pdfs: number;
        extract_tables_automatically: number;
        default_mode: 'ask' | 'compare' | 'summary' | 'insights';
      }
    | undefined;

  if (!row) {
    return {
      researcherName: userName,
      organization: 'Independent Researcher',
      citationStyle: 'IEEE' as const,
      synthesisDepth: 'Balanced' as const,
      includePageReferences: true,
      ocrScannedPdfs: true,
      extractTablesAutomatically: true,
      defaultMode: 'ask' as const,
    };
  }

  return {
    researcherName: userName,
    organization: row.organization,
    citationStyle: row.citation_style,
    synthesisDepth: row.synthesis_depth,
    includePageReferences: Boolean(row.include_page_references),
    ocrScannedPdfs: Boolean(row.ocr_scanned_pdfs),
    extractTablesAutomatically: Boolean(row.extract_tables_automatically),
    defaultMode: row.default_mode,
  };
}

function filterOwnedDocumentIds(userId: string, docIds: string[]): string[] {
  if (!Array.isArray(docIds) || docIds.length === 0) return [];
  const owned = new Set(
    (
      db
        .prepare('SELECT id FROM documents WHERE user_id = ?')
        .all(userId) as Array<{ id: string }>
    ).map((r) => r.id)
  );
  return Array.from(new Set(docIds.filter((id) => owned.has(id))));
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use('/api', requireCsrfHeader);

  // ---------------- AUTH ROUTES ----------------
  app.post('/api/auth/register', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || name.length > 80) {
      res
        .status(400)
        .json({ error: 'Please enter your full name (2–80 characters).' });
      return;
    }
    if (!EMAIL_REGEX.test(email) || email.length > 160) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res
        .status(400)
        .json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE LOWER(email) = ?')
      .get(email) as { id: string } | undefined;

    if (existing) {
      res
        .status(409)
        .json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    const now = Date.now();

    db.prepare(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, name, email, passwordHash, now);

    db.prepare(
      `INSERT INTO user_settings (user_id, organization, citation_style, synthesis_depth, include_page_references, ocr_scanned_pdfs, extract_tables_automatically, default_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(userId, 'Independent Researcher', 'IEEE', 'Balanced', 1, 1, 1, 'ask');

    const { rawToken } = createSessionForUser(userId);
    setSessionCookie(req, res, rawToken);
    checkpointDb();

    res.status(201).json({
      user: { id: userId, name, email },
      sessionToken: rawToken,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const email =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !EMAIL_REGEX.test(email) || email.length > 160) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    if (!password || password.length > 128) {
      res.status(400).json({ error: 'Please enter your password.' });
      return;
    }

    const userRow = db
      .prepare(
        'SELECT id, name, email, password_hash FROM users WHERE LOWER(email) = ?'
      )
      .get(email) as
      | { id: string; name: string; email: string; password_hash: string }
      | undefined;

    if (!userRow) {
      res.status(401).json({
        error:
          'No account was found with this email address. Check your email or create a new account.',
      });
      return;
    }

    if (!verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({
        error: 'Incorrect password. Please check your password and try again.',
      });
      return;
    }

    const { rawToken } = createSessionForUser(userRow.id);
    setSessionCookie(req, res, rawToken);
    checkpointDb();

    res.json({
      user: {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
      },
      sessionToken: rawToken,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const rawToken = extractSessionToken(req);
    if (rawToken) {
      deleteSessionByHash(hashSessionToken(rawToken));
      checkpointDb();
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // ---------------- DOCUMENTS ROUTES ----------------
  app.get('/api/documents', requireAuth, (req: AuthenticatedRequest, res) => {
    const docs = loadUserDocuments(req.user!.id);
    res.json({ documents: docs });
  });

  app.post(
    '/api/documents',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      const contentType = req.headers['content-type'] || '';
      if (contentType.includes('multipart/form-data')) {
        uploadMiddleware.array('files', 20)(req, res, (err) => {
          if (err) {
            res.status(400).json({
              error: err instanceof Error ? err.message : 'File upload failed.',
            });
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthenticatedRequest, res) => {
      const userId = req.user!.id;
      const settings = loadUserSettings(userId, req.user!.name);
      const uploadedFiles = Array.isArray(req.files)
        ? (req.files as Express.Multer.File[])
        : [];
      const jsonDocs = Array.isArray(req.body?.documents)
        ? (req.body.documents as Array<Record<string, unknown>>)
        : [];

      if (uploadedFiles.length === 0 && jsonDocs.length === 0) {
        res.status(400).json({ error: 'Please select at least one file to upload.' });
        return;
      }

      const created: StoredDocument[] = [];
      const duplicates: Array<{
        existingId: string;
        name: string;
        uploadedName: string;
      }> = [];

      const findDuplicateStmt = db.prepare(
        `SELECT id, name
         FROM documents
         WHERE user_id = ? AND content_hash = ? AND extraction_status != 'failed'
         LIMIT 1`
      );
      const insertDoc = db.prepare(
        `INSERT INTO documents (id, user_id, name, file_type, file_size, pages, upload_date, uploaded_timestamp, authors, domain, abstract, key_findings, extraction_status, ocr_pages, failed_pages, missing_pages, unindexed_pages, indexed_pages_count, pdf_storage_path, extraction_note, content_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertPage = db.prepare(
        `INSERT INTO document_pages (id, document_id, user_id, page_number, status, text, char_count, chunk_count, ocr_attempted, indexed_chunks, error_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertExcerpt = db.prepare(
        `INSERT INTO document_excerpts (id, document_id, user_id, section, page, text, excerpt_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      const baseTime = Date.now();
      const dateLabel = formatDateNow();

      // Handle real binary/text multipart uploads
      for (let idx = 0; idx < uploadedFiles.length; idx += 1) {
        const file = uploadedFiles[idx];
        const safeName = path.basename(file.originalname || `Document-${idx + 1}.pdf`).slice(0, 200);
        const fileType = inferFormat(safeName);
        const fileSize = formatBytes(file.size || file.buffer.length);

        if (!file.buffer || file.buffer.length === 0) {
          const docId = `doc_${crypto.randomUUID().slice(0, 12)}`;
          const uploadedTimestamp = baseTime + idx;
          const emptyNote = 'The uploaded file is empty (0 bytes) and contains no readable text.';
          const emptyAbstract = `Empty file "${safeName}" (0 bytes). Please upload a non-empty document.`;

          db.exec('BEGIN');
          try {
            insertDoc.run(
              docId,
              userId,
              safeName,
              fileType,
              '0 B',
              1,
              dateLabel,
              uploadedTimestamp,
              req.user!.name,
              'Uploaded Manuscript',
              emptyAbstract,
              '[]',
              'failed',
              '[]',
              '[1]',
              '[]',
              '[]',
              0,
              '',
              emptyNote,
              ''
            );
            insertPage.run(
              `pg_${crypto.randomUUID().slice(0, 10)}`,
              docId,
              userId,
              1,
              'failed',
              '',
              0,
              0,
              0,
              0,
              emptyNote
            );
            db.exec('COMMIT');
          } catch (err) {
            db.exec('ROLLBACK');
            throw err;
          }

          created.push({
            id: docId,
            name: safeName,
            fileType,
            fileSize: '0 B',
            pages: 1,
            uploadDate: dateLabel,
            uploadedTimestamp,
            authors: req.user!.name,
            domain: 'Uploaded Manuscript',
            abstract: emptyAbstract,
            keyFindings: [],
            extractionStatus: 'failed',
            ocrPages: [],
            failedPages: [1],
            missingPages: [],
            unindexedPages: [],
            indexedPagesCount: 0,
            extractionNote: emptyNote,
            excerpts: [],
          });
          continue;
        }

        const contentHash = crypto
          .createHash('sha256')
          .update(file.buffer)
          .digest('hex');

        const existingDup = findDuplicateStmt.get(userId, contentHash) as
          | { id: string; name: string }
          | undefined;
        if (existingDup) {
          duplicates.push({
            existingId: existingDup.id,
            name: existingDup.name,
            uploadedName: safeName,
          });
          continue;
        }

        let extracted;
        if (fileType === 'PDF') {
          extracted = await extractPdfDocument(file.buffer, safeName, {
            enableOcr: settings.ocrScannedPdfs,
          });
        } else if (fileType === 'MD' || fileType === 'TXT') {
          extracted = extractPlainTextDocument(
            file.buffer.toString('utf8'),
            safeName
          );
        } else {
          // DOCX / binary container fallback: attempt plain UTF-8 XML text extraction if uncompressed
          extracted = extractPlainTextDocument(
            file.buffer.toString('utf8').replace(/<[^>]+>/g, ' '),
            safeName
          );
        }

        const docId = `doc_${crypto.randomUUID().slice(0, 12)}`;
        const uploadedTimestamp = baseTime + idx;
        const storedHash =
          extracted.extractionStatus === 'failed' ? '' : contentHash;
        const pdfStoragePath =
          fileType === 'PDF' ? saveUserPdfBuffer(userId, docId, file.buffer) : '';

        const savedExcerpts: StoredExcerpt[] = [];
        db.exec('BEGIN');
        try {
          insertDoc.run(
            docId,
            userId,
            safeName,
            fileType,
            fileSize,
            extracted.pages,
            dateLabel,
            uploadedTimestamp,
            req.user!.name,
            'Uploaded Manuscript',
            extracted.abstract,
            JSON.stringify(extracted.keyFindings),
            extracted.extractionStatus,
            JSON.stringify(extracted.ocrPages),
            JSON.stringify(extracted.failedPages),
            '[]',
            '[]',
            0,
            pdfStoragePath,
            extracted.extractionNote,
            storedHash
          );

          for (const rec of extracted.pageRecords) {
            insertPage.run(
              `pg_${crypto.randomUUID().slice(0, 10)}`,
              docId,
              userId,
              rec.page,
              rec.status,
              rec.text,
              rec.charCount,
              rec.chunkCount,
              rec.ocrAttempted ? 1 : 0,
              0,
              rec.errorNote
            );
          }

          extracted.excerpts.forEach((exc, excIdx) => {
            const excId = `exc_${crypto.randomUUID().slice(0, 10)}`;
            insertExcerpt.run(
              excId,
              docId,
              userId,
              exc.section,
              exc.page,
              exc.text,
              excIdx
            );
            savedExcerpts.push({
              id: excId,
              section: exc.section,
              page: exc.page,
              text: exc.text,
            });
          });
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          removeStoredPdfFile(pdfStoragePath);
          throw err;
        }

        if (savedExcerpts.length > 0 && extracted.extractionStatus !== 'failed') {
          await indexDocumentEmbeddings(userId, docId, savedExcerpts);
        }

        const integrity = verifyDocumentIndexingIntegrity(
          userId,
          docId,
          extracted.pages
        );

        created.push({
          id: docId,
          name: safeName,
          fileType,
          fileSize,
          pages: extracted.pages,
          uploadDate: dateLabel,
          uploadedTimestamp,
          authors: req.user!.name,
          domain: 'Uploaded Manuscript',
          abstract: extracted.abstract,
          keyFindings: extracted.keyFindings,
          extractionStatus: integrity.extractionStatus,
          ocrPages: integrity.ocrPages,
          failedPages: integrity.failedPages,
          missingPages: integrity.missingPages,
          unindexedPages: integrity.unindexedPages,
          indexedPagesCount: integrity.indexedPagesCount,
          extractionNote: integrity.extractionNote,
          excerpts: savedExcerpts,
        });
      }

      // Handle JSON text payloads (validated strictly by extractPlainTextDocument)
      for (let idx = 0; idx < jsonDocs.length && idx < 20; idx += 1) {
        const item = jsonDocs[idx];
        const name =
          typeof item.name === 'string' && item.name.trim()
            ? item.name.trim().slice(0, 200)
            : `Document-${idx + 1}.txt`;
        const rawType =
          typeof item.fileType === 'string' ? item.fileType.toUpperCase() : 'TXT';
        const fileType = (
          VALID_FORMATS.has(rawType) ? rawType : 'TXT'
        ) as StoredDocument['fileType'];
        const fileSize =
          typeof item.fileSize === 'string' && item.fileSize.trim()
            ? item.fileSize.trim().slice(0, 32)
            : '1 KB';
        const authors =
          typeof item.authors === 'string' && item.authors.trim()
            ? item.authors.trim().slice(0, 140)
            : req.user!.name;
        const domain =
          typeof item.domain === 'string' && item.domain.trim()
            ? item.domain.trim().slice(0, 80)
            : 'Uploaded Manuscript';
        const contentText =
          typeof item.contentText === 'string'
            ? item.contentText.slice(0, 300000)
            : '';

        const contentHash = contentText.trim()
          ? crypto
              .createHash('sha256')
              .update(`${name}\n${contentText}`)
              .digest('hex')
          : '';

        if (contentHash) {
          const existingDup = findDuplicateStmt.get(userId, contentHash) as
            | { id: string; name: string }
            | undefined;
          if (existingDup) {
            duplicates.push({
              existingId: existingDup.id,
              name: existingDup.name,
              uploadedName: name,
            });
            continue;
          }
        }

        const extracted = extractPlainTextDocument(contentText, name);
        const pages =
          typeof item.pages === 'number' && Number.isFinite(item.pages)
            ? Math.max(1, Math.min(2000, Math.round(item.pages)))
            : extracted.pages;

        const docId = `doc_${crypto.randomUUID().slice(0, 12)}`;
        const uploadedTimestamp = baseTime + uploadedFiles.length + idx;
        const storedHash =
          extracted.extractionStatus === 'failed' ? '' : contentHash;

        const savedExcerpts: StoredExcerpt[] = [];
        db.exec('BEGIN');
        try {
          insertDoc.run(
            docId,
            userId,
            name,
            fileType,
            fileSize,
            pages,
            dateLabel,
            uploadedTimestamp,
            authors,
            domain,
            extracted.abstract,
            JSON.stringify(extracted.keyFindings),
            extracted.extractionStatus,
            JSON.stringify(extracted.ocrPages),
            JSON.stringify(extracted.failedPages),
            '[]',
            '[]',
            0,
            '',
            extracted.extractionNote,
            storedHash
          );

          for (const rec of extracted.pageRecords) {
            insertPage.run(
              `pg_${crypto.randomUUID().slice(0, 10)}`,
              docId,
              userId,
              rec.page,
              rec.status,
              rec.text,
              rec.charCount,
              rec.chunkCount,
              rec.ocrAttempted ? 1 : 0,
              0,
              rec.errorNote
            );
          }

          extracted.excerpts.forEach((exc, excIdx) => {
            const excId = `exc_${crypto.randomUUID().slice(0, 10)}`;
            insertExcerpt.run(
              excId,
              docId,
              userId,
              exc.section,
              exc.page,
              exc.text,
              excIdx
            );
            savedExcerpts.push({
              id: excId,
              section: exc.section,
              page: exc.page,
              text: exc.text,
            });
          });
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }

        if (savedExcerpts.length > 0 && extracted.extractionStatus !== 'failed') {
          await indexDocumentEmbeddings(userId, docId, savedExcerpts);
        }

        const integrity = verifyDocumentIndexingIntegrity(
          userId,
          docId,
          extracted.pages
        );

        created.push({
          id: docId,
          name,
          fileType,
          fileSize,
          pages,
          uploadDate: dateLabel,
          uploadedTimestamp,
          authors,
          domain,
          abstract: extracted.abstract,
          keyFindings: extracted.keyFindings,
          extractionStatus: integrity.extractionStatus,
          ocrPages: integrity.ocrPages,
          failedPages: integrity.failedPages,
          missingPages: integrity.missingPages,
          unindexedPages: integrity.unindexedPages,
          indexedPagesCount: integrity.indexedPagesCount,
          extractionNote: integrity.extractionNote,
          excerpts: savedExcerpts,
        });
      }

      checkpointDb();
      res.status(201).json({ documents: created, duplicates });
    }
  );

  app.post(
    '/api/documents/:id/retry-ocr',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const userId = req.user!.id;
      const docId = req.params.id;

      const docRow = db
        .prepare(
          `SELECT id, name, file_type, pages, pdf_storage_path, extraction_status, failed_pages, missing_pages
           FROM documents
           WHERE id = ? AND user_id = ?`
        )
        .get(docId, userId) as
        | {
            id: string;
            name: string;
            file_type: string;
            pages: number;
            pdf_storage_path: string;
            extraction_status: string;
            failed_pages: string;
            missing_pages: string;
          }
        | undefined;

      if (!docRow) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      if (docRow.file_type !== 'PDF') {
        res.status(400).json({ error: 'OCR retry is only supported for PDF documents.' });
        return;
      }

      const safePdfPath = resolveContainedUploadPath(docRow.pdf_storage_path);
      if (!safePdfPath || !fs.existsSync(safePdfPath)) {
        res.status(400).json({
          error:
            'Original PDF bytes are not stored for this legacy upload. Please delete and re-upload the PDF to run OCR.',
        });
        return;
      }

      const requestedPages = Array.isArray(req.body?.pages)
        ? req.body.pages
            .map((p: unknown) => Number(p))
            .filter(
              (p: number) => Number.isInteger(p) && p >= 1 && p <= docRow.pages
            )
        : [];

      let targetPages: number[] = requestedPages;
      if (targetPages.length === 0) {
        const failedRows = db
          .prepare(
            `SELECT page_number
             FROM document_pages
             WHERE document_id = ? AND user_id = ? AND (status = 'failed' OR char_count = 0)
             ORDER BY page_number ASC`
          )
          .all(docId, userId) as Array<{ page_number: number }>;

        targetPages = Array.from(
          new Set([
            ...failedRows.map((r) => r.page_number),
            ...safeJsonParse<number[]>(docRow.failed_pages, []),
            ...safeJsonParse<number[]>(docRow.missing_pages, []),
          ])
        )
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= docRow.pages)
          .sort((a, b) => a - b);
      }

      if (targetPages.length === 0) {
        await backfillMissingEmbeddings(userId);
        verifyDocumentIndexingIntegrity(userId, docId, docRow.pages);
        checkpointDb();
        const refreshed = loadUserDocuments(userId).find((d) => d.id === docId);
        res.json({ document: refreshed, retriedPages: [], recoveredPages: [] });
        return;
      }

      const pdfBuffer = fs.readFileSync(safePdfPath);
      const ocrResults = await retryPdfPagesOcr(pdfBuffer, targetPages);

      const recoveredExcerpts: StoredExcerpt[] = [];
      const recoveredPages: number[] = [];

      const upsertPageStmt = db.prepare(
        `INSERT INTO document_pages (id, document_id, user_id, page_number, status, text, char_count, chunk_count, ocr_attempted, indexed_chunks, error_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)
         ON CONFLICT(document_id, page_number) DO UPDATE SET
           status = excluded.status,
           text = excluded.text,
           char_count = excluded.char_count,
           chunk_count = excluded.chunk_count,
           ocr_attempted = 1,
           indexed_chunks = 0,
           error_note = excluded.error_note`
      );
      const deletePageExcerptsStmt = db.prepare(
        `DELETE FROM document_excerpts WHERE document_id = ? AND user_id = ? AND page = ?`
      );
      const insertExcerptStmt = db.prepare(
        `INSERT INTO document_excerpts (id, document_id, user_id, section, page, text, excerpt_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      db.exec('BEGIN');
      try {
        for (const pageNum of targetPages) {
          const outcome = ocrResults.get(pageNum);
          if (outcome && outcome.status === 'ocr_text' && outcome.text.trim()) {
            const chunks = chunkPageText(pageNum, outcome.text);
            const finalized =
              chunks.length > 0
                ? chunks
                : [{ section: `Page ${pageNum}`, page: pageNum, text: outcome.text.trim() }];

            deletePageExcerptsStmt.run(docId, userId, pageNum);
            upsertPageStmt.run(
              `pg_${crypto.randomUUID().slice(0, 10)}`,
              docId,
              userId,
              pageNum,
              'ocr_text',
              outcome.text,
              outcome.text.length,
              finalized.length,
              ''
            );

            finalized.forEach((exc, excIdx) => {
              const excId = `exc_${crypto.randomUUID().slice(0, 10)}`;
              insertExcerptStmt.run(
                excId,
                docId,
                userId,
                exc.section,
                exc.page,
                exc.text,
                pageNum * 100 + excIdx
              );
              recoveredExcerpts.push({
                id: excId,
                section: exc.section,
                page: exc.page,
                text: exc.text,
              });
            });
            recoveredPages.push(pageNum);
          } else {
            upsertPageStmt.run(
              `pg_${crypto.randomUUID().slice(0, 10)}`,
              docId,
              userId,
              pageNum,
              'failed',
              '',
              0,
              0,
              outcome?.errorNote || `OCR retry failed on page ${pageNum}.`
            );
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      if (recoveredExcerpts.length > 0) {
        await indexDocumentEmbeddings(userId, docId, recoveredExcerpts);
      }
      await backfillMissingEmbeddings(userId);
      verifyDocumentIndexingIntegrity(userId, docId, docRow.pages);

      // Update abstract/keyFindings if the doc had previously failed extraction
      if (docRow.extraction_status === 'failed' && recoveredExcerpts.length > 0) {
        const firstExcerpts = db
          .prepare(
            `SELECT text FROM document_excerpts
             WHERE document_id = ? AND user_id = ?
             ORDER BY page ASC, excerpt_order ASC
             LIMIT 4`
          )
          .all(docId, userId) as Array<{ text: string }>;
        const validTexts = firstExcerpts
          .map((r) => r.text)
          .filter((t) => !isCorruptedOrUnreadableText(t));
        if (validTexts.length > 0) {
          db.prepare(
            `UPDATE documents SET abstract = ?, key_findings = ? WHERE id = ? AND user_id = ?`
          ).run(
            validTexts[0].slice(0, 450),
            JSON.stringify(validTexts.map((t) => t.replace(/\n+/g, ' ').slice(0, 260))),
            docId,
            userId
          );
        }
      }

      checkpointDb();
      const updatedDoc = loadUserDocuments(userId).find((d) => d.id === docId);
      res.json({
        document: updatedDoc,
        retriedPages: targetPages,
        recoveredPages,
      });
    }
  );

  app.delete(
    '/api/documents/:id',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const userId = req.user!.id;
      const docId = req.params.id;

      const docMeta = db
        .prepare(
          'SELECT pdf_storage_path FROM documents WHERE id = ? AND user_id = ?'
        )
        .get(docId, userId) as { pdf_storage_path: string } | undefined;

      const result = db
        .prepare('DELETE FROM documents WHERE id = ? AND user_id = ?')
        .run(docId, userId);

      if (result.changes === 0) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      removeStoredPdfFile(docMeta?.pdf_storage_path);

      const userSessions = db
        .prepare(
          'SELECT id, selected_document_ids FROM research_sessions WHERE user_id = ?'
        )
        .all(userId) as Array<{ id: string; selected_document_ids: string }>;

      const updateSessionStmt = db.prepare(
        'UPDATE research_sessions SET selected_document_ids = ? WHERE id = ? AND user_id = ?'
      );

      for (const s of userSessions) {
        const ids = JSON.parse(s.selected_document_ids) as string[];
        if (ids.includes(docId)) {
          updateSessionStmt.run(
            JSON.stringify(ids.filter((id) => id !== docId)),
            s.id,
            userId
          );
        }
      }

      checkpointDb();
      res.json({ ok: true });
    }
  );

  // ---------------- SESSIONS ROUTES ----------------
  app.get('/api/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
    const sessions = loadUserSessions(req.user!.id);
    res.json({ sessions });
  });

  app.post('/api/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 160)
        : 'New Research Session';
    const rawMode =
      typeof req.body?.mode === 'string' ? req.body.mode.toLowerCase() : 'ask';
    const mode = (
      VALID_MODES.has(rawMode) ? rawMode : 'ask'
    ) as 'ask' | 'compare' | 'summary' | 'insights';

    const requestedDocIds = Array.isArray(req.body?.selectedDocumentIds)
      ? req.body.selectedDocumentIds.filter(
          (v: unknown): v is string => typeof v === 'string'
        )
      : [];
    const ownedDocIds = filterOwnedDocumentIds(userId, requestedDocIds);

    const sessionId = `sess_${crypto.randomUUID().slice(0, 12)}`;
    const now = Date.now();
    const updatedAt = formatTimeLabel();

    db.prepare(
      `INSERT INTO research_sessions (id, user_id, title, updated_at, updated_timestamp, mode, selected_document_ids)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      sessionId,
      userId,
      title,
      updatedAt,
      now,
      mode,
      JSON.stringify(ownedDocIds)
    );

    checkpointDb();
    res.status(201).json({
      session: {
        id: sessionId,
        title,
        updatedAt,
        mode,
        selectedDocumentIds: ownedDocIds,
        entries: [],
      },
    });
  });

  app.patch(
    '/api/sessions/:id',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const userId = req.user!.id;
      const sessionId = req.params.id;

      const existing = db
        .prepare(
          'SELECT id, title, mode, selected_document_ids FROM research_sessions WHERE id = ? AND user_id = ?'
        )
        .get(sessionId, userId) as
        | {
            id: string;
            title: string;
            mode: string;
            selected_document_ids: string;
          }
        | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Research session not found' });
        return;
      }

      const nextTitle =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 160)
          : existing.title;
      const rawMode =
        typeof req.body?.mode === 'string'
          ? req.body.mode.toLowerCase()
          : existing.mode;
      const nextMode = VALID_MODES.has(rawMode) ? rawMode : existing.mode;

      const nextDocIds = Array.isArray(req.body?.selectedDocumentIds)
        ? filterOwnedDocumentIds(
            userId,
            req.body.selectedDocumentIds.filter(
              (v: unknown): v is string => typeof v === 'string'
            )
          )
        : (JSON.parse(existing.selected_document_ids) as string[]);

      db.prepare(
        `UPDATE research_sessions
         SET title = ?, mode = ?, selected_document_ids = ?
         WHERE id = ? AND user_id = ?`
      ).run(nextTitle, nextMode, JSON.stringify(nextDocIds), sessionId, userId);

      checkpointDb();
      res.json({
        ok: true,
        selectedDocumentIds: nextDocIds,
        mode: nextMode,
        title: nextTitle,
      });
    }
  );

  app.delete(
    '/api/sessions/:id',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const userId = req.user!.id;
      const sessionId = req.params.id;

      const result = db
        .prepare('DELETE FROM research_sessions WHERE id = ? AND user_id = ?')
        .run(sessionId, userId);

      if (result.changes === 0) {
        res.status(404).json({ error: 'Research session not found' });
        return;
      }

      checkpointDb();
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/sessions/:id/query',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const userId = req.user!.id;
      const sessionId = req.params.id;
      const query =
        typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      const rawMode =
        typeof req.body?.mode === 'string' ? req.body.mode.toLowerCase() : 'ask';
      const mode = (
        VALID_MODES.has(rawMode) ? rawMode : 'ask'
      ) as 'ask' | 'compare' | 'summary' | 'insights';

      if (!query || query.length > 2000) {
        res.status(400).json({ error: 'Please enter a valid query.' });
        return;
      }

      const sessionRow = db
        .prepare(
          'SELECT id, title, selected_document_ids FROM research_sessions WHERE id = ? AND user_id = ?'
        )
        .get(sessionId, userId) as
        | { id: string; title: string; selected_document_ids: string }
        | undefined;

      if (!sessionRow) {
        res.status(404).json({ error: 'Research session not found' });
        return;
      }

      const selectedIds = JSON.parse(
        sessionRow.selected_document_ids
      ) as string[];
      const userDocs = loadUserDocuments(userId);
      const selectedDocs = userDocs.filter((d) => selectedIds.includes(d.id));

      if (selectedDocs.length === 0) {
        res.status(400).json({
          error: 'Select at least one uploaded document before running a query.',
        });
        return;
      }

      const rawReadingMode = req.body?.readingMode;
      const readingMode: 'rag' | 'page_by_page' | undefined =
        rawReadingMode === 'page_by_page'
          ? 'page_by_page'
          : rawReadingMode === 'rag'
          ? 'rag'
          : undefined;

      const priorRows = db
        .prepare(
          'SELECT query, summary_lead, page_meta FROM research_entries WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC'
        )
        .all(sessionId, userId) as Array<{
        query: string;
        summary_lead: string;
        page_meta: string;
      }>;

      const conversationHistory = priorRows.slice(-4).map((r) => ({
        query: r.query,
        summaryLead: r.summary_lead,
        pageByPageMeta: safeJsonParse<PageByPageMeta | null>(r.page_meta, null),
      }));

      let synthesis;
      try {
        synthesis = await buildGroundedSynthesis(
          userId,
          query,
          mode,
          selectedDocs,
          { conversationHistory, readingMode }
        );
      } catch (err) {
        if (err instanceof LlmIntegrationError) {
          res.status(err.httpStatus).json({
            error: err.message,
            errorCode: err.code,
          });
          return;
        }
        console.error('Research synthesis error:', err);
        res.status(502).json({
          error:
            'Unable to complete AI research synthesis right now. Please try again in a moment.',
          errorCode: 'SERVICE_UNAVAILABLE',
        });
        return;
      }

      db.prepare(
        `INSERT INTO research_entries (id, session_id, user_id, mode, query, timestamp, created_at, document_ids, summary_lead, sections, citations, page_meta)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        synthesis.id,
        sessionId,
        userId,
        synthesis.mode,
        synthesis.query,
        synthesis.timestamp,
        synthesis.createdAt,
        JSON.stringify(synthesis.documentIds),
        synthesis.summaryLead,
        JSON.stringify(synthesis.sections),
        JSON.stringify(synthesis.citations),
        synthesis.pageByPageMeta ? JSON.stringify(synthesis.pageByPageMeta) : ''
      );

      const defaultTitles = new Set([
        'New Research Session',
        'Cross-Paper Inquiry',
        'Comparative Synthesis',
        'Executive Literature Summary',
        'Key Findings Extraction',
      ]);

      const shouldRetitle =
        priorRows.length === 0 && defaultTitles.has(sessionRow.title);
      const nextTitle = shouldRetitle
        ? query.length > 44
          ? `${query.slice(0, 42)}...`
          : query
        : sessionRow.title;
      const updatedAt = formatTimeLabel();

      db.prepare(
        `UPDATE research_sessions
         SET title = ?, updated_at = ?, updated_timestamp = ?, mode = ?
         WHERE id = ? AND user_id = ?`
      ).run(nextTitle, updatedAt, Date.now(), mode, sessionId, userId);

      checkpointDb();
      res.status(201).json({
        entry: {
          id: synthesis.id,
          mode: synthesis.mode,
          readingMode: synthesis.readingMode || 'rag',
          query: synthesis.query,
          timestamp: synthesis.timestamp,
          documentIds: synthesis.documentIds,
          summaryLead: synthesis.summaryLead,
          sections: synthesis.sections,
          citations: synthesis.citations,
          ...(synthesis.pageByPageMeta
            ? { pageByPageMeta: synthesis.pageByPageMeta }
            : {}),
        },
        sessionMeta: {
          title: nextTitle,
          updatedAt,
          mode,
        },
      });
    }
  );

  // ---------------- FREE-TIER LLM STATUS & RAG TEST ROUTES ----------------
  app.get('/api/llm/status', requireAuth, (_req: AuthenticatedRequest, res) => {
    res.json(getLlmPublicStatus());
  });

  app.post(
    '/api/llm/test-rag',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const userId = req.user!.id;
      const query =
        typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      const rawDocIds = Array.isArray(req.body?.documentIds)
        ? req.body.documentIds.filter(
            (v: unknown): v is string => typeof v === 'string'
          )
        : [];

      if (!query || query.length > 2000) {
        res
          .status(400)
          .json({ ok: false, error: 'Please enter a valid test query.' });
        return;
      }

      const ownedIds = filterOwnedDocumentIds(userId, rawDocIds);
      const userDocs = loadUserDocuments(userId);
      const selectedDocs =
        ownedIds.length > 0
          ? userDocs.filter((d) => ownedIds.includes(d.id))
          : userDocs.filter((d) => d.extractionStatus !== 'failed').slice(0, 1);

      if (selectedDocs.length === 0) {
        res.status(400).json({
          ok: false,
          error:
            'Upload or select at least one readable document owned by your account before testing.',
        });
        return;
      }

      try {
        const retrieval = await retrieveRagEvidence(
          userId,
          query,
          'ask',
          selectedDocs
        );

        if (retrieval.insufficientEvidence || retrieval.citations.length === 0) {
          const statusInfo = getLlmPublicStatus();
          res.json({
            ok: true,
            llmCalled: false,
            model: statusInfo.model,
            summaryLead:
              retrieval.readableDocs.length === 0
                ? 'No readable text could be verified in the selected document(s).'
                : `No strong supporting passages were found in the selected document(s) for "${query}".`,
            insufficientEvidence: true,
            answerParagraphs: [
              retrieval.readableDocs.length === 0
                ? 'Selected document(s) have no readable extracted passages.'
                : 'Hybrid RAG found insufficient supporting evidence in the selected sources, so no excerpts were sent to Google’s Gemini API.',
            ],
            keyPoints: [],
            verifiedCitationIndices: [],
            citations: [],
            ragContext: '',
          });
          return;
        }

        const llmResult = await generateGroundedRagAnswer({
          userId,
          query,
          ragContext: retrieval.ragContext,
          citations: retrieval.citations,
        });

        res.json({
          ok: true,
          llmCalled: true,
          ...llmResult,
          citations: retrieval.citations,
          ragContext: retrieval.ragContext,
        });
      } catch (err) {
        if (err instanceof LlmIntegrationError) {
          res.status(err.httpStatus).json({
            ok: false,
            errorCode: err.code,
            error: err.message,
          });
          return;
        }
        res.status(502).json({
          ok: false,
          errorCode: 'SERVICE_UNAVAILABLE',
          error: 'Unable to complete the Gemini API request.',
        });
      }
    }
  );

  // ---------------- SETTINGS & WORKSPACE CLEAR ----------------
  app.get('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const settings = loadUserSettings(req.user!.id, req.user!.name);
    res.json({ settings });
  });

  app.patch('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const current = loadUserSettings(userId, req.user!.name);

    const researcherName =
      typeof req.body?.researcherName === 'string' &&
      req.body.researcherName.trim().length >= 2
        ? req.body.researcherName.trim().slice(0, 80)
        : current.researcherName;
    const organization =
      typeof req.body?.organization === 'string'
        ? req.body.organization.trim().slice(0, 120) || 'Independent Researcher'
        : current.organization;
    const citationStyle = ['APA', 'IEEE', 'Chicago', 'BibTeX'].includes(
      req.body?.citationStyle
    )
      ? req.body.citationStyle
      : current.citationStyle;
    const synthesisDepth = ['Concise', 'Balanced', 'Comprehensive'].includes(
      req.body?.synthesisDepth
    )
      ? req.body.synthesisDepth
      : current.synthesisDepth;
    const includePageReferences =
      typeof req.body?.includePageReferences === 'boolean'
        ? req.body.includePageReferences
        : current.includePageReferences;
    const ocrScannedPdfs =
      typeof req.body?.ocrScannedPdfs === 'boolean'
        ? req.body.ocrScannedPdfs
        : current.ocrScannedPdfs;
    const extractTablesAutomatically =
      typeof req.body?.extractTablesAutomatically === 'boolean'
        ? req.body.extractTablesAutomatically
        : current.extractTablesAutomatically;
    const defaultMode = VALID_MODES.has(req.body?.defaultMode)
      ? req.body.defaultMode
      : current.defaultMode;

    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(
      researcherName,
      userId
    );

    db.prepare(
      `INSERT INTO user_settings (user_id, organization, citation_style, synthesis_depth, include_page_references, ocr_scanned_pdfs, extract_tables_automatically, default_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         organization = excluded.organization,
         citation_style = excluded.citation_style,
         synthesis_depth = excluded.synthesis_depth,
         include_page_references = excluded.include_page_references,
         ocr_scanned_pdfs = excluded.ocr_scanned_pdfs,
         extract_tables_automatically = excluded.extract_tables_automatically,
         default_mode = excluded.default_mode`
    ).run(
      userId,
      organization,
      citationStyle,
      synthesisDepth,
      includePageReferences ? 1 : 0,
      ocrScannedPdfs ? 1 : 0,
      extractTablesAutomatically ? 1 : 0,
      defaultMode
    );

    checkpointDb();
    res.json({
      settings: {
        researcherName,
        organization,
        citationStyle,
        synthesisDepth,
        includePageReferences,
        ocrScannedPdfs,
        extractTablesAutomatically,
        defaultMode,
      },
    });
  });

  app.post(
    '/api/workspace/clear',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const userId = req.user!.id;
      const userPdfs = db
        .prepare('SELECT pdf_storage_path FROM documents WHERE user_id = ?')
        .all(userId) as Array<{ pdf_storage_path: string }>;

      for (const row of userPdfs) {
        removeStoredPdfFile(row.pdf_storage_path);
      }
      const userUploadDir = path.resolve(
        RESOLVED_UPLOADS_DIR,
        sanitizeIdForPath(userId)
      );
      if (
        userUploadDir.startsWith(`${RESOLVED_UPLOADS_DIR}${path.sep}`) &&
        fs.existsSync(userUploadDir)
      ) {
        fs.rmSync(userUploadDir, { recursive: true, force: true });
      }

      db.prepare('DELETE FROM research_sessions WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM documents WHERE user_id = ?').run(userId);
      checkpointDb();
      res.json({ ok: true });
    }
  );

  // ---------------- VITE / STATIC SERVING ----------------
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXUS Research server listening on http://0.0.0.0:${PORT}`);
    void backfillMissingEmbeddings().catch((err) => {
      console.error('Startup embedding backfill warning:', err);
    });
  });

  const handleShutdown = () => {
    checkpointDb();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', handleShutdown);
  process.on('SIGTERM', handleShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
