export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export type NavView = 'dashboard' | 'workspace' | 'library' | 'history' | 'settings';

export type FileFormat = 'PDF' | 'DOCX' | 'MD' | 'TXT';

export type ResearchMode = 'ask' | 'compare' | 'summary' | 'insights';

export type ExtractionStatus = 'verified' | 'ocr_applied' | 'partial' | 'failed';

export interface DocumentExcerpt {
  id: string;
  section: string;
  page: number;
  text: string;
}

export interface ResearchDocument {
  id: string;
  name: string;
  fileType: FileFormat;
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
  excerpts: DocumentExcerpt[];
}

export interface DuplicateUploadInfo {
  existingId: string;
  name: string;
  uploadedName: string;
}

export interface UploadResult {
  documents: ResearchDocument[];
  duplicates: DuplicateUploadInfo[];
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

export interface ResearchEntry {
  id: string;
  mode: ResearchMode;
  readingMode?: 'rag' | 'page_by_page';
  query: string;
  timestamp: string;
  documentIds: string[];
  summaryLead: string;
  sections: SynthesisSection[];
  citations: SourceCitation[];
  pageByPageMeta?: PageByPageMeta;
}

export interface ResearchSession {
  id: string;
  title: string;
  updatedAt: string;
  mode: ResearchMode;
  selectedDocumentIds: string[];
  entries: ResearchEntry[];
}

export interface WorkspaceSettings {
  researcherName: string;
  organization: string;
  citationStyle: 'APA' | 'IEEE' | 'Chicago' | 'BibTeX';
  synthesisDepth: 'Concise' | 'Balanced' | 'Comprehensive';
  includePageReferences: boolean;
  ocrScannedPdfs: boolean;
  extractTablesAutomatically: boolean;
  defaultMode: ResearchMode;
}

export const QUICK_ACTION_PROMPTS: Record<ResearchMode, string> = {
  ask: 'What key methodologies, equations, and concepts are covered across the selected documents?',
  compare:
    'Compare the scope, structure, and primary takeaways across the selected documents.',
  summary:
    'Generate a structured research summary covering objectives and main findings from these documents.',
  insights:
    'Extract the most important passages, evidence, and takeaways from the selected documents.',
};
