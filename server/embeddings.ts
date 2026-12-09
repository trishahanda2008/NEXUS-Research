import { pipeline } from '@huggingface/transformers';
import { db } from './db.ts';
import { isCorruptedOrUnreadableText } from './pdfExtractor.ts';

export const LOCAL_EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2';
export const LOCAL_EMBEDDING_DIMS = 384;

type FeatureExtractionPipeline = (
  texts: string | string[],
  options?: { pooling?: 'mean' | 'cls' | 'none'; normalize?: boolean }
) => Promise<{ data: Float32Array; dims: number[] }>;

let embedderPromise: Promise<FeatureExtractionPipeline> | null = null;

async function getEmbedder(): Promise<FeatureExtractionPipeline> {
  if (!embedderPromise) {
    embedderPromise = pipeline(
      'feature-extraction',
      LOCAL_EMBEDDING_MODEL,
      { dtype: 'q8' }
    ) as unknown as Promise<FeatureExtractionPipeline>;
  }
  return embedderPromise;
}

export function vectorToBuffer(vec: Float32Array): Buffer {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength);
}

export function bufferToVector(buf: Uint8Array): Float32Array {
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return new Float32Array(copy.buffer);
}

export function cosineSimilarityNormalized(
  a: Float32Array,
  b: Float32Array
): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
  }
  if (!Number.isFinite(dot)) return 0;
  return Math.max(-1, Math.min(1, dot));
}

export async function embedTexts(texts: string[]): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  const embedder = await getEmbedder();
  const vectors: Float32Array[] = [];
  const batchSize = 16;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize).map((t) => t.slice(0, 2000));
    const output = await embedder(batch, { pooling: 'mean', normalize: true });
    const dims = output.dims;
    const width = dims[dims.length - 1] || LOCAL_EMBEDDING_DIMS;

    for (let row = 0; row < batch.length; row += 1) {
      const start = row * width;
      const slice = output.data.slice(start, start + width);
      vectors.push(new Float32Array(slice));
    }
  }

  return vectors;
}

export async function embedQuery(query: string): Promise<Float32Array> {
  const [vec] = await embedTexts([query]);
  return vec || new Float32Array(LOCAL_EMBEDDING_DIMS);
}

export async function indexDocumentEmbeddings(
  userId: string,
  documentId: string,
  excerpts: Array<{ id: string; section: string; page: number; text: string }>
): Promise<number> {
  const valid = excerpts.filter((e) => !isCorruptedOrUnreadableText(e.text));
  if (valid.length === 0) return 0;

  const inputs = valid.map((e) =>
    e.section && !e.section.startsWith('Page ')
      ? `${e.section}\n${e.text}`
      : e.text
  );

  const vectors = await embedTexts(inputs);
  const now = Date.now();

  const stmt = db.prepare(
    `INSERT INTO chunk_embeddings (excerpt_id, document_id, user_id, model, dimensions, vector_blob, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(excerpt_id) DO UPDATE SET
       model = excluded.model,
       dimensions = excluded.dimensions,
       vector_blob = excluded.vector_blob,
       created_at = excluded.created_at`
  );

  db.exec('BEGIN');
  try {
    for (let i = 0; i < valid.length; i += 1) {
      const vec = vectors[i];
      if (!vec) continue;
      stmt.run(
        valid[i].id,
        documentId,
        userId,
        LOCAL_EMBEDDING_MODEL,
        vec.length,
        vectorToBuffer(vec),
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return valid.length;
}

export interface DocumentIndexingIntegrity {
  totalPages: number;
  extractedPagesCount: number;
  indexedPagesCount: number;
  ocrPages: number[];
  failedPages: number[];
  missingPages: number[];
  unindexedPages: number[];
  extractionStatus: 'verified' | 'ocr_applied' | 'partial' | 'failed';
  extractionNote: string;
}

/**
 * Verifies every page 1..totalPages is accounted for in document_pages,
 * chunked in document_excerpts, and indexed in chunk_embeddings.
 * Never marks a document verified/ocr_applied when any page is missing, failed, or unindexed.
 */
export function verifyDocumentIndexingIntegrity(
  userId: string,
  documentId: string,
  totalPages: number
): DocumentIndexingIntegrity {
  const pageRows = db
    .prepare(
      `SELECT page_number, status, char_count
       FROM document_pages
       WHERE document_id = ? AND user_id = ?
       ORDER BY page_number ASC`
    )
    .all(documentId, userId) as Array<{
    page_number: number;
    status: string;
    char_count: number;
  }>;

  const excerptStats = db
    .prepare(
      `SELECT e.page AS page_number,
              COUNT(e.id) AS chunk_count,
              COUNT(ce.excerpt_id) AS indexed_chunks
       FROM document_excerpts e
       LEFT JOIN chunk_embeddings ce ON ce.excerpt_id = e.id
       WHERE e.document_id = ? AND e.user_id = ?
       GROUP BY e.page`
    )
    .all(documentId, userId) as Array<{
    page_number: number;
    chunk_count: number;
    indexed_chunks: number;
  }>;

  const pageMap = new Map(pageRows.map((r) => [r.page_number, r]));
  const statsMap = new Map(excerptStats.map((r) => [r.page_number, r]));

  const ocrPages: number[] = [];
  const failedPages: number[] = [];
  const missingPages: number[] = [];
  const unindexedPages: number[] = [];
  let extractedPagesCount = 0;
  let indexedPagesCount = 0;

  const updatePageCounts = db.prepare(
    `UPDATE document_pages
     SET chunk_count = ?, indexed_chunks = ?
     WHERE document_id = ? AND user_id = ? AND page_number = ?`
  );

  db.exec('BEGIN');
  try {
    for (let p = 1; p <= totalPages; p += 1) {
      const pageRec = pageMap.get(p);
      const stat = statsMap.get(p);
      const chunkCount = stat?.chunk_count || 0;
      const indexedChunks = stat?.indexed_chunks || 0;

      if (!pageRec) {
        if (chunkCount > 0) {
          extractedPagesCount += 1;
          if (indexedChunks >= chunkCount) {
            indexedPagesCount += 1;
          } else {
            unindexedPages.push(p);
          }
        } else {
          missingPages.push(p);
        }
        continue;
      }

      updatePageCounts.run(chunkCount, indexedChunks, documentId, userId, p);

      if (pageRec.status === 'failed' || pageRec.char_count === 0) {
        failedPages.push(p);
        continue;
      }

      if (pageRec.status === 'ocr_text') {
        ocrPages.push(p);
      }

      if (chunkCount === 0) {
        missingPages.push(p);
        continue;
      }

      extractedPagesCount += 1;
      if (indexedChunks < chunkCount) {
        unindexedPages.push(p);
      } else {
        indexedPagesCount += 1;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  let extractionStatus: 'verified' | 'ocr_applied' | 'partial' | 'failed';
  if (extractedPagesCount === 0) {
    extractionStatus = 'failed';
  } else if (
    failedPages.length > 0 ||
    missingPages.length > 0 ||
    unindexedPages.length > 0
  ) {
    extractionStatus = 'partial';
  } else if (ocrPages.length > 0) {
    extractionStatus = 'ocr_applied';
  } else {
    extractionStatus = 'verified';
  }

  const formatList = (nums: number[]) =>
    nums.slice(0, 12).join(', ') + (nums.length > 12 ? ', ...' : '');

  let extractionNote = `All ${totalPages} pages extracted, chunked, and indexed (${indexedPagesCount}/${totalPages} verified).`;
  if (extractionStatus === 'ocr_applied') {
    extractionNote = `All ${totalPages} pages indexed; OCR applied to ${ocrPages.length} page${
      ocrPages.length === 1 ? '' : 's'
    } (${formatList(ocrPages)}).`;
  } else if (extractionStatus === 'partial') {
    const parts = [
      `Indexed ${indexedPagesCount} of ${totalPages} pages`,
      ocrPages.length > 0 ? `OCR on ${ocrPages.length} page(s)` : '',
      failedPages.length > 0
        ? `failed extraction/OCR on ${failedPages.length} page(s): ${formatList(failedPages)}`
        : '',
      missingPages.length > 0
        ? `missing chunks on page(s): ${formatList(missingPages)}`
        : '',
      unindexedPages.length > 0
        ? `incomplete vector index on page(s): ${formatList(unindexedPages)}`
        : '',
    ].filter(Boolean);
    extractionNote = `${parts.join('; ')}.`;
  } else if (extractionStatus === 'failed') {
    extractionNote = `Extraction failed across ${totalPages} page${
      totalPages === 1 ? '' : 's'
    }. No readable pages were indexed.`;
  }

  db.prepare(
    `UPDATE documents
     SET extraction_status = ?,
         ocr_pages = ?,
         failed_pages = ?,
         missing_pages = ?,
         unindexed_pages = ?,
         indexed_pages_count = ?,
         extraction_note = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    extractionStatus,
    JSON.stringify(ocrPages),
    JSON.stringify(failedPages),
    JSON.stringify(missingPages),
    JSON.stringify(unindexedPages),
    indexedPagesCount,
    extractionNote,
    documentId,
    userId
  );

  return {
    totalPages,
    extractedPagesCount,
    indexedPagesCount,
    ocrPages,
    failedPages,
    missingPages,
    unindexedPages,
    extractionStatus,
    extractionNote,
  };
}

/**
 * Computes and stores local embeddings for any previously uploaded valid excerpts
 * that do not yet have a row in chunk_embeddings (e.g., pre-Stage-2 documents).
 */
export async function backfillMissingEmbeddings(
  userId?: string
): Promise<number> {
  const missingRows = (
    userId
      ? db
          .prepare(
            `SELECT e.id, e.document_id, e.user_id, e.section, e.page, e.text
             FROM document_excerpts e
             JOIN documents d ON d.id = e.document_id
             LEFT JOIN chunk_embeddings ce ON ce.excerpt_id = e.id
             WHERE e.user_id = ?
               AND d.extraction_status != 'failed'
               AND ce.excerpt_id IS NULL`
          )
          .all(userId)
      : db
          .prepare(
            `SELECT e.id, e.document_id, e.user_id, e.section, e.page, e.text
             FROM document_excerpts e
             JOIN documents d ON d.id = e.document_id
             LEFT JOIN chunk_embeddings ce ON ce.excerpt_id = e.id
             WHERE d.extraction_status != 'failed'
               AND ce.excerpt_id IS NULL`
          )
          .all()
  ) as Array<{
    id: string;
    document_id: string;
    user_id: string;
    section: string;
    page: number;
    text: string;
  }>;

  if (missingRows.length === 0) return 0;

  const grouped = new Map<
    string,
    {
      userId: string;
      docId: string;
      excerpts: Array<{ id: string; section: string; page: number; text: string }>;
    }
  >();

  for (const row of missingRows) {
    const key = `${row.user_id}:${row.document_id}`;
    const entry = grouped.get(key) || {
      userId: row.user_id,
      docId: row.document_id,
      excerpts: [],
    };
    entry.excerpts.push({
      id: row.id,
      section: row.section,
      page: row.page,
      text: row.text,
    });
    grouped.set(key, entry);
  }

  let indexed = 0;
  for (const group of grouped.values()) {
    indexed += await indexDocumentEmbeddings(
      group.userId,
      group.docId,
      group.excerpts
    );
  }

  return indexed;
}

/**
 * Loads stored vector embeddings strictly scoped to the authenticated userId
 * and selected document IDs, returning a map from excerpt_id -> cosine similarity.
 */
export function scoreUserVectorChunks(
  userId: string,
  documentIds: string[],
  queryVec: Float32Array
): Map<string, number> {
  const scores = new Map<string, number>();
  if (documentIds.length === 0 || queryVec.length === 0) return scores;

  const placeholders = documentIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT excerpt_id, vector_blob
       FROM chunk_embeddings
       WHERE user_id = ? AND document_id IN (${placeholders})`
    )
    .all(userId, ...documentIds) as Array<{
    excerpt_id: string;
    vector_blob: Uint8Array;
  }>;

  for (const row of rows) {
    const chunkVec = bufferToVector(row.vector_blob);
    const sim = cosineSimilarityNormalized(queryVec, chunkVec);
    scores.set(row.excerpt_id, sim);
  }

  return scores;
}
