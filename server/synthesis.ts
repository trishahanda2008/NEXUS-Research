import crypto from 'node:crypto';
import { db } from './db.ts';
import {
  backfillMissingEmbeddings,
  embedQuery,
  scoreUserVectorChunks,
} from './embeddings.ts';
import {
  generateModeSynthesis,
  generatePageBatchExplanation,
  type ConversationTurn,
  type DocumentSummaryMeta,
  type GenAiClientLike,
} from './geminiClient.ts';
import {
  type ExtractionStatus,
  isCorruptedOrUnreadableText,
} from './pdfExtractor.ts';

export interface StoredExcerpt {
  id: string;
  section: string;
  page: number;
  text: string;
}

export interface StoredDocument {
  id: string;
  name: string;
  fileType: 'PDF' | 'DOCX' | 'MD' | 'TXT';
  fileSize: string;
  pages: number;
  uploadDate: string;
  uploadedTimestamp: number;
  authors: string;
  domain: string;
  abstract: string;
  keyFindings: string[];
  extractionStatus: ExtractionStatus;
  ocrPages: number[];
  failedPages: number[];
  missingPages?: number[];
  unindexedPages?: number[];
  indexedPagesCount?: number;
  extractionNote: string;
  excerpts: StoredExcerpt[];
}

export interface PageByPageMeta {
  documentId: string;
  documentName: string;
  startPage: number;
  endPage: number;
  totalPages: number;
  nextStartPage: number | null;
  remainingPages: number;
  batchesProcessed: Array<{ start: number; end: number }>;
}

export interface SourceCitation {
  id: string;
  index: number;
  documentId: string;
  documentName: string;
  section: string;
  page: number;
  excerpt: string;
}

export interface SynthesisSection {
  heading?: string;
  paragraphs?: string[];
  bullets?: Array<{
    title: string;
    detail: string;
    citationIndices: number[];
  }>;
  comparisonRows?: Array<{
    dimension: string;
    values: string[];
  }>;
  comparisonHeaders?: string[];
}

export interface SynthesisResult {
  id: string;
  mode: 'ask' | 'compare' | 'summary' | 'insights';
  readingMode?: 'rag' | 'page_by_page';
  query: string;
  timestamp: string;
  createdAt: number;
  documentIds: string[];
  summaryLead: string;
  sections: SynthesisSection[];
  citations: SourceCitation[];
  pageByPageMeta?: PageByPageMeta;
  ragContext?: string;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'what',
  'when',
  'where',
  'which',
  'how',
  'why',
  'are',
  'was',
  'were',
  'have',
  'has',
  'had',
  'about',
  'into',
  'across',
  'between',
  'explain',
  'describe',
  'summarize',
  'compare',
  'list',
  'tell',
  'give',
  'does',
  'can',
  'using',
  'without',
  'two',
  'is',
  'in',
  'on',
  'at',
  'to',
  'of',
  'by',
  'or',
  'an',
  'as',
  'be',
  'it',
  'if',
  'do',
  'my',
  'we',
  'no',
  'so',
  'up',
  'not',
  'but',
  'all',
  'any',
  'its',
  'out',
  'they',
  'them',
  'their',
  'there',
  'these',
  'those',
  'than',
  'then',
  'will',
  'would',
  'could',
  'should',
  'did',
]);

const FOLLOWUP_REFERENCE_REGEX =
  /\b(it|its|they|them|their|that|those|this|these|same|above|previous|former|latter|both|also|more)\b/i;

function tokenizeQuery(query: string): { terms: string[]; bigrams: string[] } {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const terms = Array.from(new Set(words));
  const bigrams: string[] = [];
  for (let i = 0; i < words.length - 1; i += 1) {
    bigrams.push(`${words[i]} ${words[i + 1]}`);
  }
  return { terms, bigrams };
}

function buildEffectiveRetrievalQuery(
  query: string,
  mode: 'ask' | 'compare' | 'summary' | 'insights',
  conversationHistory: ConversationTurn[]
): string {
  const trimmed = query.trim();
  if (mode !== 'ask' || conversationHistory.length === 0) return trimmed;

  const { terms } = tokenizeQuery(trimmed);
  // Only borrow prior-turn subject terms when the follow-up itself is terse or pronoun-only
  const needsSubjectAnchor =
    terms.length <= 2 ||
    (terms.length <= 3 && FOLLOWUP_REFERENCE_REGEX.test(trimmed));
  if (!needsSubjectAnchor) return trimmed;

  const latestTurn = conversationHistory[conversationHistory.length - 1];
  const anchor = latestTurn?.query?.trim();
  if (!anchor) return trimmed;
  return `${trimmed} ${trimmed} ${anchor}`;
}

function scoreExcerptLexical(
  exc: StoredExcerpt,
  terms: string[],
  bigrams: string[]
): { rawScore: number; matchedTerms: number } {
  const lowerText = exc.text.toLowerCase();
  const lowerSection = exc.section.toLowerCase();

  if (terms.length === 0) return { rawScore: 1, matchedTerms: 0 };

  let rawScore = 0;
  let matchedTerms = 0;

  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = lowerText.match(new RegExp(`\\b${escaped}\\b`, 'g'));
    const substringMatch = lowerText.includes(term);

    if (matches && matches.length > 0) {
      matchedTerms += 1;
      rawScore += 3 + Math.min(3, matches.length - 1);
    } else if (substringMatch) {
      matchedTerms += 1;
      rawScore += 1.5;
    }

    if (lowerSection.includes(term)) {
      rawScore += 2.5;
    }
  }

  for (const bg of bigrams) {
    if (lowerText.includes(bg) || lowerSection.includes(bg)) {
      rawScore += 4;
    }
  }

  // Reward coverage of multiple distinct query terms
  rawScore += matchedTerms * 2;
  return { rawScore, matchedTerms };
}

export function buildRagContext(citations: SourceCitation[]): string {
  if (citations.length === 0) return '';
  return citations
    .map(
      (c) =>
        `[${c.index}] ${c.documentName} · p. ${c.page} · ${c.section}\n${c.excerpt}`
    )
    .join('\n\n');
}

interface ScoredCandidate {
  doc: StoredDocument;
  exc: StoredExcerpt;
  hybridScore: number;
  semanticScore: number;
  rawLexical: number;
  matchedTerms: number;
}

export interface RagRetrievalBundle {
  readableDocs: StoredDocument[];
  unreadableDocs: StoredDocument[];
  docValidExcerpts: Map<string, StoredExcerpt[]>;
  sparseDocs: StoredDocument[];
  citations: SourceCitation[];
  docTopPassages: Map<string, Array<{ exc: StoredExcerpt; citIndex: number }>>;
  ragContext: string;
  insufficientEvidence: boolean;
}

/**
 * Selects up to `quota` candidates spread across evenly-spaced page/chunk strata
 * so Summary mode covers beginning, middle, and ending sections without silent omissions.
 */
function pickStratifiedCandidates(
  chronological: ScoredCandidate[],
  quota: number
): ScoredCandidate[] {
  if (chronological.length <= quota) return [...chronological];
  const picked: ScoredCandidate[] = [];
  const pickedIds = new Set<string>();
  const pickedPages = new Set<number>();

  for (let b = 0; b < quota; b += 1) {
    const start = Math.floor((b * chronological.length) / quota);
    const end = Math.max(
      start + 1,
      Math.floor(((b + 1) * chronological.length) / quota)
    );
    const slice = chronological.slice(start, end);

    const bestDistinct = slice
      .filter((c) => !pickedIds.has(c.exc.id) && !pickedPages.has(c.exc.page))
      .sort((a, c) => c.hybridScore - a.hybridScore)[0];

    const fallback = slice
      .filter((c) => !pickedIds.has(c.exc.id))
      .sort((a, c) => c.hybridScore - a.hybridScore)[0];

    const chosen = bestDistinct || fallback;
    if (chosen) {
      picked.push(chosen);
      pickedIds.add(chosen.exc.id);
      pickedPages.add(chosen.exc.page);
    }
  }

  return picked.sort((a, b) => a.exc.page - b.exc.page);
}

/**
 * Runs Stage 2 Hybrid RAG retrieval (local embeddings + lexical/bigram matching)
 * strictly scoped to userId and selectedDocs, producing verified SourceCitation
 * records and the formatted ragContext prompt block without transmitting full files.
 */
export async function retrieveRagEvidence(
  userId: string,
  query: string,
  mode: 'ask' | 'compare' | 'summary' | 'insights',
  selectedDocs: StoredDocument[],
  conversationHistory: ConversationTurn[] = []
): Promise<RagRetrievalBundle> {
  // Defense-in-depth: never expose corrupted or unreadable excerpts as verified sources
  const docValidExcerpts = new Map<string, StoredExcerpt[]>();
  const readableDocs: StoredDocument[] = [];
  const unreadableDocs: StoredDocument[] = [];

  for (const doc of selectedDocs) {
    const valid = doc.excerpts.filter(
      (exc) => !isCorruptedOrUnreadableText(exc.text)
    );
    if (doc.extractionStatus !== 'failed' && valid.length > 0) {
      docValidExcerpts.set(doc.id, valid);
      readableDocs.push(doc);
    } else {
      unreadableDocs.push(doc);
    }
  }

  if (readableDocs.length === 0) {
    return {
      readableDocs,
      unreadableDocs,
      docValidExcerpts,
      sparseDocs: [],
      citations: [],
      docTopPassages: new Map(),
      ragContext: '',
      insufficientEvidence: true,
    };
  }

  // Ensure any pre-existing valid chunks for this user have local vector embeddings
  await backfillMissingEmbeddings(userId);

  const retrievalQuery = buildEffectiveRetrievalQuery(
    query,
    mode,
    conversationHistory
  );
  const { terms, bigrams } = tokenizeQuery(retrievalQuery);
  const queryVec = await embedQuery(retrievalQuery);
  const vectorScores = scoreUserVectorChunks(
    userId,
    readableDocs.map((d) => d.id),
    queryVec
  );

  // Score every valid chunk using Hybrid RAG (semantic cosine + normalized lexical/bigram)
  const perDocRanked = new Map<string, ScoredCandidate[]>();
  const perDocChronological = new Map<string, ScoredCandidate[]>();
  const allScored: ScoredCandidate[] = [];
  let bestMatchedTerms = 0;
  let bestSemanticScore = 0;

  for (const doc of readableDocs) {
    const valid = docValidExcerpts.get(doc.id) || [];
    const scored: ScoredCandidate[] = valid.map((exc) => {
      const semanticScore = Math.max(0, vectorScores.get(exc.id) ?? 0);
      const { rawScore: rawLexical, matchedTerms } = scoreExcerptLexical(
        exc,
        terms,
        bigrams
      );
      const lexicalNorm =
        terms.length === 0 ? 0.5 : 1 - Math.exp(-rawLexical / 6);
      const hybridScore = 0.62 * semanticScore + 0.38 * lexicalNorm;

      if (matchedTerms > bestMatchedTerms) bestMatchedTerms = matchedTerms;
      if (semanticScore > bestSemanticScore) bestSemanticScore = semanticScore;

      return {
        doc,
        exc,
        hybridScore,
        semanticScore,
        rawLexical,
        matchedTerms,
      };
    });

    const ranked = [...scored].sort((a, b) => {
      if (Math.abs(b.hybridScore - a.hybridScore) > 1e-6) {
        return b.hybridScore - a.hybridScore;
      }
      if (b.rawLexical !== a.rawLexical) return b.rawLexical - a.rawLexical;
      return a.exc.page - b.exc.page;
    });

    const chronological = [...scored].sort((a, b) => a.exc.page - b.exc.page);

    perDocRanked.set(doc.id, ranked);
    perDocChronological.set(doc.id, chronological);
    allScored.push(...ranked);
  }

  allScored.sort((a, b) => {
    if (Math.abs(b.hybridScore - a.hybridScore) > 1e-6) {
      return b.hybridScore - a.hybridScore;
    }
    if (b.rawLexical !== a.rawLexical) return b.rawLexical - a.rawLexical;
    return a.exc.page - b.exc.page;
  });

  // Detect out-of-scope / unsupported questions in Ask mode so we never hallucinate relevance
  const topCandidate = allScored[0];
  const hasWeakRelevance =
    !topCandidate ||
    (bestMatchedTerms === 0 && bestSemanticScore < 0.24) ||
    (bestSemanticScore < 0.18 && topCandidate.rawLexical < 6);

  if (mode === 'ask' && terms.length > 0 && hasWeakRelevance) {
    return {
      readableDocs,
      unreadableDocs,
      docValidExcerpts,
      sparseDocs: [],
      citations: [],
      docTopPassages: new Map(),
      ragContext: '',
      insufficientEvidence: true,
    };
  }

  const pickedCandidates: ScoredCandidate[] = [];
  const pickedIds = new Set<string>();
  const pickedPageKeys = new Set<string>();
  const perDocPickedCount = new Map<string, number>();

  const maxPerDoc =
    mode === 'summary'
      ? readableDocs.length === 1
        ? 12
        : Math.max(4, Math.floor(14 / readableDocs.length))
      : mode === 'compare'
      ? readableDocs.length === 1
        ? 8
        : 4
      : mode === 'insights'
      ? readableDocs.length === 1
        ? 10
        : 5
      : readableDocs.length === 1
      ? 6
      : 3;

  const maxTotalCitations =
    mode === 'summary'
      ? readableDocs.length === 1
        ? 12
        : Math.min(14, readableDocs.length * maxPerDoc)
      : mode === 'compare'
      ? readableDocs.length === 1
        ? 8
        : Math.min(12, readableDocs.length * 4)
      : mode === 'insights'
      ? readableDocs.length === 1
        ? 10
        : Math.min(12, readableDocs.length * 4)
      : readableDocs.length === 1
      ? 6
      : 7;

  const tryPick = (cand: ScoredCandidate, requireDistinctPage: boolean): boolean => {
    if (pickedCandidates.length >= maxTotalCitations) return false;
    if (pickedIds.has(cand.exc.id)) return false;
    const count = perDocPickedCount.get(cand.doc.id) || 0;
    if (count >= maxPerDoc) return false;
    const pageKey = `${cand.doc.id}:${cand.exc.page}`;
    if (requireDistinctPage && pickedPageKeys.has(pageKey)) return false;

    pickedCandidates.push(cand);
    pickedIds.add(cand.exc.id);
    pickedPageKeys.add(pageKey);
    perDocPickedCount.set(cand.doc.id, count + 1);
    return true;
  };

  if (mode === 'summary') {
    for (const doc of readableDocs) {
      const remainingBudget = maxTotalCitations - pickedCandidates.length;
      if (remainingBudget <= 0) break;
      const quota = Math.min(maxPerDoc, remainingBudget);
      const chrono = perDocChronological.get(doc.id) || [];
      const stratified = pickStratifiedCandidates(chrono, quota);
      for (const cand of stratified) {
        tryPick(cand, false);
      }
    }
  } else if (mode === 'ask') {
    for (const cand of allScored) {
      if (pickedCandidates.length >= maxTotalCitations) break;
      if (
        pickedCandidates.length >= 2 &&
        cand.matchedTerms === 0 &&
        cand.semanticScore < 0.22
      ) {
        continue;
      }
      tryPick(cand, true);
    }
    for (const cand of allScored) {
      if (pickedCandidates.length >= maxTotalCitations) break;
      if (
        pickedCandidates.length >= 2 &&
        cand.matchedTerms === 0 &&
        cand.semanticScore < 0.22
      ) {
        continue;
      }
      tryPick(cand, false);
    }
  } else if (mode === 'compare' && readableDocs.length === 1) {
    // Single-document concept comparison: ensure diverse query terms & distinct pages are represented
    const doc = readableDocs[0];
    const ranked = perDocRanked.get(doc.id) || [];
    const docChrono = perDocChronological.get(doc.id) || [];

    if (terms.length >= 2) {
      for (const term of terms.slice(0, 6)) {
        if (pickedCandidates.length >= maxTotalCitations) break;
        const termMatch = ranked.find(
          (c) =>
            !pickedIds.has(c.exc.id) &&
            !pickedPageKeys.has(`${c.doc.id}:${c.exc.page}`) &&
            (c.exc.text.toLowerCase().includes(term) ||
              c.exc.section.toLowerCase().includes(term))
        );
        if (termMatch) tryPick(termMatch, true);
      }
    }
    for (const cand of ranked) {
      if (pickedCandidates.length >= maxTotalCitations) break;
      tryPick(cand, true);
    }
    if (pickedCandidates.length < Math.min(6, docChrono.length)) {
      for (const cand of pickStratifiedCandidates(docChrono, maxTotalCitations)) {
        if (pickedCandidates.length >= maxTotalCitations) break;
        tryPick(cand, false);
      }
    }
  } else {
    // Multi-doc Compare or single/multi-doc Insights: balanced distinct-page selection
    for (let round = 0; round < maxPerDoc; round += 1) {
      for (const doc of readableDocs) {
        if (pickedCandidates.length >= maxTotalCitations) break;
        const ranked = perDocRanked.get(doc.id) || [];
        const distinctMatch = ranked.find(
          (c) =>
            !pickedIds.has(c.exc.id) &&
            !pickedPageKeys.has(`${c.doc.id}:${c.exc.page}`)
        );
        if (distinctMatch) {
          tryPick(distinctMatch, true);
        } else {
          const fallbackMatch = ranked.find((c) => !pickedIds.has(c.exc.id));
          if (fallbackMatch) {
            tryPick(fallbackMatch, false);
          }
        }
      }
    }
  }

  const citations: SourceCitation[] = [];
  const docTopPassages = new Map<
    string,
    Array<{ exc: StoredExcerpt; citIndex: number }>
  >();

  pickedCandidates.forEach((cand, idx) => {
    const citIndex = idx + 1;
    citations.push({
      id: `cit-${crypto.randomUUID().slice(0, 8)}`,
      index: citIndex,
      documentId: cand.doc.id,
      documentName: cand.doc.name,
      section: cand.exc.section,
      page: cand.exc.page,
      excerpt: cand.exc.text,
    });
    const list = docTopPassages.get(cand.doc.id) || [];
    list.push({ exc: cand.exc, citIndex });
    docTopPassages.set(cand.doc.id, list);
  });

  const sparseDocs = readableDocs.filter((d) => {
    const valid = docValidExcerpts.get(d.id) || [];
    const totalChars = valid.reduce((sum, e) => sum + e.text.length, 0);
    return totalChars < 120 || (d.pages >= 3 && valid.length <= 1);
  });

  return {
    readableDocs,
    unreadableDocs,
    docValidExcerpts,
    sparseDocs,
    citations,
    docTopPassages,
    ragContext: buildRagContext(citations),
    insufficientEvidence: citations.length === 0,
  };
}

export interface ConversationTurnWithPageMeta extends ConversationTurn {
  pageByPageMeta?: PageByPageMeta | null;
}

interface SequentialPageRow {
  pageNumber: number;
  status: 'pdf_text' | 'ocr_text' | 'failed';
  text: string;
  errorNote: string;
}

const PAGE_BY_PAGE_PATTERNS = [
  /\bpage[\s-]*by[\s-]*page\b/i,
  /\bpage[\s-]*wise\b/i,
  /\b(?:every|all|each)\s+pages?\b/i,
  /\bpages?\s+\d+\s*(?:-|–|—|to|through)\s*\d+\b/i,
  /\bpp?\.\s*\d+\s*(?:-|–|—|to)\s*\d+\b/i,
  /\b(?:explain|summarize|read|walk\s+through|break\s+down|describe|analyze|cover)\s+(?:from\s+)?pages?\s+\d+\b/i,
  /\bwhat\s+is\s+on\s+pages?\s+\d+\b/i,
];

const CONTINUATION_PATTERN =
  /^(?:continue|next(?:\s+(?:batch|pages?))?|more\s+pages|keep\s+going|go\s+on|proceed)(?:\s|$)/i;

export function isPageByPageQuery(
  query: string,
  conversationHistory: ConversationTurnWithPageMeta[] = []
): boolean {
  const trimmed = query.trim();
  for (const pat of PAGE_BY_PAGE_PATTERNS) {
    if (pat.test(trimmed)) return true;
  }
  const latestWithMeta = [...conversationHistory]
    .reverse()
    .find((t) => Boolean(t.pageByPageMeta));
  if (
    latestWithMeta?.pageByPageMeta?.nextStartPage &&
    CONTINUATION_PATTERN.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function parseRequestedPageRange(
  query: string,
  totalPages: number,
  conversationHistory: ConversationTurnWithPageMeta[] = []
): { startPage: number; endPage: number } {
  const safeTotal = Math.max(1, totalPages);
  const rangeMatch = query.match(
    /\b(?:pages?|pp?\.?)\s*(\d{1,4})\s*(?:-|–|—|to|through)\s*(\d{1,4})\b/i
  );
  if (rangeMatch) {
    const a = Math.max(1, Math.min(safeTotal, Number(rangeMatch[1])));
    const b = Math.max(1, Math.min(safeTotal, Number(rangeMatch[2])));
    return { startPage: Math.min(a, b), endPage: Math.max(a, b) };
  }

  const fromMatch = query.match(
    /\b(?:from|starting(?:\s+at)?)\s+page\s+(\d{1,4})\b/i
  );
  if (fromMatch) {
    const start = Math.max(1, Math.min(safeTotal, Number(fromMatch[1])));
    return { startPage: start, endPage: safeTotal };
  }

  const singlePageMatch = query.match(/\bpage\s+(\d{1,4})\b/i);
  if (singlePageMatch && !/\bpage[\s-]*by[\s-]*page\b/i.test(query)) {
    const p = Math.max(1, Math.min(safeTotal, Number(singlePageMatch[1])));
    return { startPage: p, endPage: p };
  }

  const latestMeta = [...conversationHistory]
    .reverse()
    .find((t) => Boolean(t.pageByPageMeta))?.pageByPageMeta;
  if (latestMeta?.nextStartPage && CONTINUATION_PATTERN.test(query.trim())) {
    const start = Math.max(1, Math.min(safeTotal, latestMeta.nextStartPage));
    return { startPage: start, endPage: safeTotal };
  }

  return { startPage: 1, endPage: safeTotal };
}

/**
 * Retrieves ordered page-level text directly from document_pages (or falls back
 * to grouping document_excerpts by page) WITHOUT semantic top-k filtering.
 */
export function loadSequentialDocumentPages(
  userId: string,
  doc: StoredDocument,
  startPage: number,
  endPage: number
): SequentialPageRow[] {
  const dbRows = db
    .prepare(
      `SELECT page_number, status, text, error_note
       FROM document_pages
       WHERE user_id = ? AND document_id = ? AND page_number BETWEEN ? AND ?
       ORDER BY page_number ASC`
    )
    .all(userId, doc.id, startPage, endPage) as Array<{
    page_number: number;
    status: 'pdf_text' | 'ocr_text' | 'failed';
    text: string;
    error_note: string;
  }>;

  const rowMap = new Map(dbRows.map((r) => [r.page_number, r]));
  const excerptByPage = new Map<number, string[]>();
  for (const exc of doc.excerpts) {
    if (exc.page < startPage || exc.page > endPage) continue;
    if (isCorruptedOrUnreadableText(exc.text)) continue;
    const list = excerptByPage.get(exc.page) || [];
    list.push(exc.text);
    excerptByPage.set(exc.page, list);
  }

  const pages: SequentialPageRow[] = [];
  for (let p = startPage; p <= endPage; p += 1) {
    const dbRow = rowMap.get(p);
    if (dbRow) {
      pages.push({
        pageNumber: p,
        status: dbRow.status,
        text: dbRow.text,
        errorNote: dbRow.error_note,
      });
      continue;
    }
    const excTexts = excerptByPage.get(p) || [];
    if (excTexts.length > 0) {
      pages.push({
        pageNumber: p,
        status: doc.ocrPages.includes(p) ? 'ocr_text' : 'pdf_text',
        text: excTexts.join('\n\n'),
        errorNote: '',
      });
    } else {
      pages.push({
        pageNumber: p,
        status: 'failed',
        text: '',
        errorNote: doc.failedPages.includes(p)
          ? `Page ${p} failed extraction or OCR during upload.`
          : `No extracted text record was found for page ${p}.`,
      });
    }
  }

  return pages;
}

function selectTargetDocForPageReading(
  query: string,
  selectedDocs: StoredDocument[],
  conversationHistory: ConversationTurnWithPageMeta[]
): StoredDocument {
  const lower = query.toLowerCase();
  const named = selectedDocs.find((d) => {
    const base = d.name.replace(/\.(pdf|docx|md|txt)$/i, '').toLowerCase();
    return lower.includes(d.name.toLowerCase()) || (base.length >= 4 && lower.includes(base));
  });
  if (named) return named;

  const latestMeta = [...conversationHistory]
    .reverse()
    .find((t) => Boolean(t.pageByPageMeta))?.pageByPageMeta;
  if (latestMeta?.documentId) {
    const prevDoc = selectedDocs.find((d) => d.id === latestMeta.documentId);
    if (prevDoc) return prevDoc;
  }

  return (
    selectedDocs.find((d) => d.fileType === 'PDF' && d.extractionStatus !== 'failed') ||
    selectedDocs.find((d) => d.extractionStatus !== 'failed') ||
    selectedDocs[0]
  );
}

/**
 * Page-by-Page Sequential Reading Mode:
 * Bypasses top-k semantic search, retrieves sequential pages directly from
 * document_pages, batches them into 5-page groups (e.g., 1-5, 6-10, 11-15),
 * and sends actual page content to Gemini so every page is explained individually.
 */
export async function buildSequentialPageSynthesis(
  userId: string,
  query: string,
  mode: 'ask' | 'compare' | 'summary' | 'insights',
  selectedDocs: StoredDocument[],
  options?: {
    conversationHistory?: ConversationTurnWithPageMeta[];
    overrideClient?: GenAiClientLike;
    maxPagesPerTurn?: number;
    batchSize?: number;
  }
): Promise<SynthesisResult> {
  const now = Date.now();
  const timeStr = new Date(now).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  const conversationHistory = options?.conversationHistory ?? [];
  const targetDoc = selectTargetDocForPageReading(
    query,
    selectedDocs,
    conversationHistory
  );

  if (!targetDoc || targetDoc.extractionStatus === 'failed') {
    return {
      id: `entry-${crypto.randomUUID().slice(0, 12)}`,
      mode,
      readingMode: 'page_by_page',
      query: query.trim(),
      timestamp: `Today · ${timeStr}`,
      createdAt: now,
      documentIds: selectedDocs.map((d) => d.id),
      summaryLead: `No readable pages were extracted for "${targetDoc?.name || 'selected document'}".`,
      sections: [
        {
          heading: 'Extraction Required',
          paragraphs: [
            targetDoc?.extractionNote ||
              'This document has no verified extracted text pages. Retry OCR or re-upload a readable PDF before requesting a page-by-page explanation.',
          ],
        },
      ],
      citations: [],
    };
  }

  const totalPages = Math.max(1, targetDoc.pages);
  const { startPage, endPage: requestedEndPage } = parseRequestedPageRange(
    query,
    totalPages,
    conversationHistory
  );

  const batchSize = Math.max(1, Math.min(10, options?.batchSize ?? 5));
  const maxPagesPerTurn = Math.max(batchSize, options?.maxPagesPerTurn ?? 10);
  const actualEndPage = Math.min(
    requestedEndPage,
    startPage + maxPagesPerTurn - 1
  );

  const sequentialPages = loadSequentialDocumentPages(
    userId,
    targetDoc,
    startPage,
    actualEndPage
  );

  const citations: SourceCitation[] = [];
  const citationIndexByPage = new Map<number, number>();
  for (const p of sequentialPages) {
    if (p.status !== 'failed' && p.text.trim().length > 0) {
      const citIdx = citations.length + 1;
      citationIndexByPage.set(p.pageNumber, citIdx);
      citations.push({
        id: `cit-${crypto.randomUUID().slice(0, 8)}`,
        index: citIdx,
        documentId: targetDoc.id,
        documentName: targetDoc.name,
        section: `Page ${p.pageNumber}${p.status === 'ocr_text' ? ' (OCR)' : ''}`,
        page: p.pageNumber,
        excerpt: p.text.trim().slice(0, 700),
      });
    }
  }

  const sections: SynthesisSection[] = [];
  const batchesProcessed: Array<{ start: number; end: number }> = [];
  const failedInWindow: number[] = [];

  for (let i = 0; i < sequentialPages.length; i += batchSize) {
    const slice = sequentialPages.slice(i, i + batchSize);
    const batchStart = slice[0].pageNumber;
    const batchEnd = slice[slice.length - 1].pageNumber;
    batchesProcessed.push({ start: batchStart, end: batchEnd });

    for (const p of slice) {
      if (p.status === 'failed' || !p.text.trim()) {
        failedInWindow.push(p.pageNumber);
      }
    }

    const batchResult = await generatePageBatchExplanation({
      userId,
      documentName: targetDoc.name,
      totalPages,
      query,
      batchPages: slice.map((p) => ({
        pageNumber: p.pageNumber,
        status: p.status,
        text: p.text,
        citationIndex: citationIndexByPage.get(p.pageNumber) || 0,
        errorNote: p.errorNote,
      })),
      overrideClient: options?.overrideClient,
    });

    sections.push({
      heading:
        batchStart === batchEnd
          ? `Page ${batchStart}`
          : `Pages ${batchStart}–${batchEnd}`,
      paragraphs: [batchResult.batchOverview],
      bullets: batchResult.pages.map((p) => ({
        title: p.title,
        detail: [
          p.explanation,
          p.keyConcepts ? `Key concepts: ${p.keyConcepts}` : '',
        ]
          .filter(Boolean)
          .join(' '),
        citationIndices: p.citationIndices,
      })),
    });
  }

  const remainingPages = Math.max(0, totalPages - actualEndPage);
  const nextStartPage = remainingPages > 0 ? actualEndPage + 1 : null;

  const batchSummaryLabel = batchesProcessed
    .map((b) => (b.start === b.end ? `${b.start}` : `${b.start}–${b.end}`))
    .join(', ');

  if (failedInWindow.length > 0 || targetDoc.failedPages.length > 0) {
    const failedAll = targetDoc.failedPages;
    sections.push({
      heading: 'Extraction & OCR Page Status',
      paragraphs: [
        failedInWindow.length > 0
          ? `Pages in this batch with missing/unreadable text: ${failedInWindow.join(', ')}. Use Retry OCR in the Document Inspector or Workspace to reprocess failed scanned pages.`
          : `Document-wide failed/unreadable pages (${failedAll.length}): ${failedAll.join(', ')}.`,
      ],
    });
  }

  const indexedCount =
    targetDoc.indexedPagesCount && targetDoc.indexedPagesCount > 0
      ? targetDoc.indexedPagesCount
      : totalPages - targetDoc.failedPages.length;

  sections.push({
    heading: `Sequential Document Coverage (${totalPages} pages)`,
    paragraphs: [
      remainingPages > 0
        ? `Explained pages ${startPage}–${actualEndPage} sequentially in manageable batches (${batchSummaryLabel}). All ${indexedCount} of ${totalPages} pages are extracted and indexed locally; pages ${nextStartPage}–${totalPages} (${remainingPages} remaining) are ready to continue next.`
        : `Completed sequential page-by-page explanation covering pages ${startPage}–${actualEndPage} (${indexedCount} of ${totalPages} pages extracted and indexed).`,
    ],
  });

  const pageByPageMeta: PageByPageMeta = {
    documentId: targetDoc.id,
    documentName: targetDoc.name,
    startPage,
    endPage: actualEndPage,
    totalPages,
    nextStartPage,
    remainingPages,
    batchesProcessed,
  };

  return {
    id: `entry-${crypto.randomUUID().slice(0, 12)}`,
    mode,
    readingMode: 'page_by_page',
    query: query.trim(),
    timestamp: `Today · ${timeStr}`,
    createdAt: now,
    documentIds: [targetDoc.id],
    summaryLead: `Sequential page-by-page explanation for "${targetDoc.name}" covering pages ${startPage}–${actualEndPage} of ${totalPages} (batches: ${batchSummaryLabel}).`,
    sections,
    citations,
    pageByPageMeta,
  };
}

/**
 * Stage 4 Grounded Synthesis:
 * 1. Routes page-by-page requests to sequential page batching (never top-k RAG filtering).
 * 2. Otherwise retrieves top passages via Stage 2 Hybrid RAG (`retrieveRagEvidence`).
 * 3. Refuses cleanly without external calls when documents are unreadable or Ask has insufficient evidence.
 * 4. Invokes the verified free-tier Gemini LLM strictly on retrieved evidence and preserves real citations.
 */
export async function buildGroundedSynthesis(
  userId: string,
  query: string,
  mode: 'ask' | 'compare' | 'summary' | 'insights',
  selectedDocs: StoredDocument[],
  options?: {
    conversationHistory?: ConversationTurnWithPageMeta[];
    overrideClient?: GenAiClientLike;
    readingMode?: 'rag' | 'page_by_page';
    maxPagesPerTurn?: number;
  }
): Promise<SynthesisResult> {
  const conversationHistory = options?.conversationHistory ?? [];

  if (
    options?.readingMode === 'page_by_page' ||
    isPageByPageQuery(query, conversationHistory)
  ) {
    return buildSequentialPageSynthesis(userId, query, mode, selectedDocs, {
      conversationHistory,
      overrideClient: options?.overrideClient,
      maxPagesPerTurn: options?.maxPagesPerTurn,
    });
  }

  const now = Date.now();
  const timeStr = new Date(now).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  const retrieval = await retrieveRagEvidence(
    userId,
    query,
    mode,
    selectedDocs,
    conversationHistory
  );
  const {
    readableDocs,
    unreadableDocs,
    docValidExcerpts,
    sparseDocs,
    citations,
    ragContext,
    insufficientEvidence,
  } = retrieval;

  if (readableDocs.length === 0) {
    const docNames = selectedDocs.map((d) => d.name).join(', ');
    return {
      id: `entry-${crypto.randomUUID().slice(0, 12)}`,
      mode,
      readingMode: 'rag',
      query: query.trim(),
      timestamp: `Today · ${timeStr}`,
      createdAt: now,
      documentIds: selectedDocs.map((d) => d.id),
      summaryLead: `No readable text could be verified in the selected document${
        selectedDocs.length === 1 ? '' : 's'
      } (${docNames}).`,
      sections: [
        {
          heading: 'Extraction Required',
          paragraphs: [
            'The selected document(s) currently have no valid extracted text passages (for example, from an empty file, failed extraction, or unreadable scanned image). Retry OCR or upload a readable document so NEXUS Research can index its passages.',
          ],
        },
      ],
      citations: [],
      ragContext: '',
    };
  }

  if (mode === 'ask' && insufficientEvidence) {
    return {
      id: `entry-${crypto.randomUUID().slice(0, 12)}`,
      mode,
      readingMode: 'rag',
      query: query.trim(),
      timestamp: `Today · ${timeStr}`,
      createdAt: now,
      documentIds: selectedDocs.map((d) => d.id),
      summaryLead: `No strong supporting passages were found in the selected document${
        readableDocs.length === 1 ? '' : 's'
      } for "${query.trim()}".`,
      sections: [
        {
          heading: 'Insufficient Supporting Evidence',
          paragraphs: [
            'None of the indexed passages in the selected document(s) matched your question closely enough by either semantic similarity or keyword overlap. No external AI generation was invoked. Try rephrasing with concepts from your notes or selecting additional documents.',
          ],
        },
      ],
      citations: [],
      ragContext: '',
    };
  }

  const documentMetadata: DocumentSummaryMeta[] = readableDocs.map((d) => ({
    name: d.name,
    pages: d.pages,
    extractionStatus: d.extractionStatus,
    ocrPages: d.ocrPages,
    failedPages: d.failedPages,
    totalChunks: (docValidExcerpts.get(d.id) || []).length,
  }));

  const llmResult = await generateModeSynthesis({
    userId,
    mode,
    query: query.trim(),
    ragContext,
    citations,
    documentMetadata,
    conversationHistory,
    overrideClient: options?.overrideClient,
  });

  const sections: SynthesisSection[] = llmResult.sections.map((sec) => ({
    heading: sec.heading,
    paragraphs: sec.paragraphs,
    bullets: sec.bullets,
    comparisonHeaders: sec.comparisonHeaders,
    comparisonRows: sec.comparisonRows,
  }));

  let finalCitations: SourceCitation[] = [];
  if (llmResult.verifiedCitationIndices.length > 0) {
    const keep = new Set(llmResult.verifiedCitationIndices);
    finalCitations = citations.filter((c) => keep.has(c.index));
  } else if (citations.length > 0 && !llmResult.insufficientEvidence) {
    finalCitations = citations;
  } else if (
    citations.length > 0 &&
    sections.some(
      (s) =>
        (s.bullets && s.bullets.length > 0) ||
        (s.paragraphs &&
          s.paragraphs.some((p) => /\bp\.\s*\d+|passage|excerpt/i.test(p)))
    )
  ) {
    // Never claim "Grounded in 0 passages" when the model returned content derived from retrieved citations
    finalCitations = citations;
  }

  if (sparseDocs.length > 0) {
    sections.push({
      heading: 'Limited Text Coverage Notice',
      paragraphs: [
        `The following document(s) contain very short or sparse extracted text, which may limit answer completeness: ${sparseDocs
          .map((d) => d.name)
          .join(', ')}.`,
      ],
    });
  }

  const partialDocs = readableDocs.filter((d) => d.failedPages.length > 0);
  if (partialDocs.length > 0) {
    sections.push({
      heading: 'Partial Extraction Notice',
      paragraphs: partialDocs.map(
        (d) =>
          `${d.name}: pages ${d.failedPages.join(', ')} could not be reliably extracted and were excluded from grounded synthesis${
            d.ocrPages.length > 0
              ? ` (${d.ocrPages.length} page${d.ocrPages.length === 1 ? '' : 's'} processed via OCR)`
              : ''
          }.`
      ),
    });
  }

  if (unreadableDocs.length > 0) {
    sections.push({
      heading: 'Skipped Unreadable Documents',
      paragraphs: [
        `The following selected document(s) have failed or missing text extraction and were excluded from citations: ${unreadableDocs
          .map((d) => d.name)
          .join(', ')}. Re-upload or retry OCR to run page-level extraction.`,
      ],
    });
  }

  return {
    id: `entry-${crypto.randomUUID().slice(0, 12)}`,
    mode,
    readingMode: 'rag',
    query: query.trim(),
    timestamp: `Today · ${timeStr}`,
    createdAt: now,
    documentIds: selectedDocs.map((d) => d.id),
    summaryLead: llmResult.summaryLead,
    sections,
    citations: finalCitations,
    ragContext,
  };
}


