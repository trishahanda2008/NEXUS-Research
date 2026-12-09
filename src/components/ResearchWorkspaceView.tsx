import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  FileText,
  Filter,
  GitCompareArrows,
  Layers,
  Lightbulb,
  MessageSquareText,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Search,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';
import {
  QUICK_ACTION_PROMPTS,
  ResearchDocument,
  ResearchMode,
  ResearchSession,
  SourceCitation,
  WorkspaceSettings,
} from '../types/research';
import { renderStatusBadge } from './DocumentLibraryView';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { OBSERVATORY_EASE, SynthesisOrbitLoader } from './ObservatoryMotion';

interface ResearchWorkspaceViewProps {
  session: ResearchSession | null;
  documents: ResearchDocument[];
  settings: WorkspaceSettings;
  onUpdateSessionDocs: (sessionId: string, docIds: string[]) => Promise<void>;
  onUpdateSessionMode: (sessionId: string, mode: ResearchMode) => Promise<void>;
  onSubmitQuery: (
    sessionId: string,
    query: string,
    mode: ResearchMode,
    readingMode?: 'rag' | 'page_by_page'
  ) => Promise<void>;
  onRetryOcr?: (docId: string) => Promise<void>;
  onCreateSession: () => Promise<void>;
  onTriggerUpload: () => void;
  onInspectDocument: (docId: string) => void;
  prefilledPrompt?: string;
  onClearPrefilledPrompt?: () => void;
}

const MODE_OPTIONS: Array<{
  id: ResearchMode;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
  placeholder: string;
}> = [
  {
    id: 'ask',
    label: 'Ask',
    subtitle: 'Grounded inquiry with thread memory',
    icon: <MessageSquareText className="w-3.5 h-3.5" />,
    placeholder:
      'Ask a specific research question across your selected documents...',
  },
  {
    id: 'compare',
    label: 'Compare',
    subtitle: 'Structured cross-source contrast tables',
    icon: <GitCompareArrows className="w-3.5 h-3.5" />,
    placeholder:
      'Specify methodologies, metrics, or claims to compare across sources...',
  },
  {
    id: 'summary',
    label: 'Summary',
    subtitle: 'Stratified full-document section synthesis',
    icon: <BookOpen className="w-3.5 h-3.5" />,
    placeholder: 'Request an executive abstract or section-focused synthesis...',
  },
  {
    id: 'insights',
    label: 'Insights',
    subtitle: 'Recurring themes with strict evidence separation',
    icon: <Lightbulb className="w-3.5 h-3.5" />,
    placeholder:
      'Extract empirical findings, edge-case constraints, or takeaways...',
  },
];

export const ResearchWorkspaceView: React.FC<ResearchWorkspaceViewProps> = ({
  session,
  documents,
  settings,
  onUpdateSessionDocs,
  onUpdateSessionMode,
  onSubmitQuery,
  onRetryOcr,
  onCreateSession,
  onTriggerUpload,
  onInspectDocument,
  prefilledPrompt,
  onClearPrefilledPrompt,
}) => {
  const [queryInput, setQueryInput] = useState('');
  const [readingMode, setReadingMode] = useState<'rag' | 'page_by_page'>('rag');
  const [docSearch, setDocSearch] = useState('');
  const [activeCitationId, setActiveCitationId] = useState<string | null>(null);
  const [activeCitationEntryId, setActiveCitationEntryId] = useState<string | null>(
    null
  );
  const [copiedEntryId, setCopiedEntryId] = useState<string | null>(null);
  const [showMobileDocs, setShowMobileDocs] = useState(false);
  const [showMobileRefs, setShowMobileRefs] = useState(false);
  const [showDesktopRefs, setShowDesktopRefs] = useState(true);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [retryingOcrDocId, setRetryingOcrDocId] = useState<string | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();

  const threadEndRef = useRef<HTMLDivElement>(null);
  const citationRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    setActiveCitationId(null);
    setActiveCitationEntryId(null);
    setQueryError(null);
  }, [session?.id]);

  useEffect(() => {
    if (prefilledPrompt) {
      setQueryInput(prefilledPrompt);
      onClearPrefilledPrompt?.();
    }
  }, [prefilledPrompt, onClearPrefilledPrompt]);

  if (!session) {
    return (
      <div className="flex-1 overflow-y-auto bg-cloud-atmosphere flex items-center justify-center p-6">
        <div className="max-w-lg w-full text-center space-y-6 py-10 px-6">
          <EmptyStateIllustration variant="workspace" />
          <div className="space-y-2">
            <h1 className="font-display text-3xl text-[#17152D]">
              Enter your research observatory
            </h1>
            <p className="text-sm text-[#443F63] leading-relaxed max-w-md mx-auto">
              {documents.length === 0
                ? 'Upload your first research paper, then start a session to query, compare, and inspect verified citations.'
                : 'Start a new research session to select manuscripts from your library and synthesize cited findings.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {documents.length === 0 && (
              <button
                type="button"
                onClick={onTriggerUpload}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md border border-[#17152D]/16 bg-[#FFFFFF] hover:bg-[#EAE5F4] text-[#17152D] text-xs font-semibold transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[#48417F]" />
                <span>Upload Paper</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void onCreateSession()}
              className="px-5 py-2.5 rounded-md bg-linear-to-r from-[#4E9994] to-[#48417F] hover:opacity-95 text-[#FFFFFF] text-xs font-semibold transition-opacity"
            >
              Start New Session
            </button>
          </div>
        </div>
      </div>
    );
  }

  const selectedDocs = documents.filter((d) =>
    session.selectedDocumentIds.includes(d.id)
  );
  const failedSelectedDocs = selectedDocs.filter(
    (d) => d.extractionStatus === 'failed'
  );
  const ocrRetryableDocs = selectedDocs.filter(
    (d) =>
      d.fileType === 'PDF' &&
      (d.extractionStatus === 'failed' ||
        d.extractionStatus === 'partial' ||
        d.failedPages.length > 0)
  );

  const filteredDocs = documents.filter((d) => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      d.name.toLowerCase().includes(q) ||
      d.domain.toLowerCase().includes(q) ||
      d.authors.toLowerCase().includes(q)
    );
  });

  const latestEntry =
    session.entries.length > 0
      ? session.entries[session.entries.length - 1]
      : null;

  const focusedEntry =
    (activeCitationEntryId
      ? session.entries.find((e) => e.id === activeCitationEntryId)
      : null) || latestEntry;

  const activeCitations: SourceCitation[] = focusedEntry
    ? focusedEntry.citations
    : selectedDocs.flatMap((doc, docIdx) =>
        doc.excerpts.slice(0, 1).map((exc) => ({
          id: `preview-${doc.id}-${exc.id}`,
          index: docIdx + 1,
          documentId: doc.id,
          documentName: doc.name,
          section: exc.section,
          page: exc.page,
          excerpt: exc.text,
        }))
      );

  const toggleDoc = (docId: string) => {
    const exists = session.selectedDocumentIds.includes(docId);
    const next = exists
      ? session.selectedDocumentIds.filter((id) => id !== docId)
      : [...session.selectedDocumentIds, docId];
    void onUpdateSessionDocs(session.id, next);
  };

  const handleCitationClick = (entryId: string, citationId: string) => {
    setActiveCitationEntryId(entryId);
    setActiveCitationId(citationId);
    setShowDesktopRefs(true);
    setShowMobileRefs(true);
    window.setTimeout(() => {
      const target = citationRefs.current[citationId];
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 60);
  };

  const handleCopyEntry = (entryId: string) => {
    const entry = session.entries.find((e) => e.id === entryId);
    if (!entry) return;
    const lines: string[] = [
      `# ${entry.query}`,
      '',
      entry.summaryLead,
      '',
      ...entry.sections.flatMap((sec) => [
        sec.heading ? `## ${sec.heading}` : '',
        ...(sec.paragraphs || []),
        ...(sec.comparisonHeaders && sec.comparisonRows
          ? [
              `| ${sec.comparisonHeaders.join(' | ')} |`,
              `| ${sec.comparisonHeaders.map(() => '---').join(' | ')} |`,
              ...sec.comparisonRows.map(
                (r) => `| ${r.dimension} | ${r.values.join(' | ')} |`
              ),
            ]
          : []),
        ...(sec.bullets || []).map((b) => `- **${b.title}**: ${b.detail}`),
        '',
      ]),
    ];
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
    setCopiedEntryId(entryId);
    window.setTimeout(() => setCopiedEntryId(null), 2000);
  };

  const handleRunQuery = async (
    customPrompt?: string,
    overrideReadingMode?: 'rag' | 'page_by_page'
  ) => {
    const text = (customPrompt ?? queryInput).trim();
    if (!text || selectedDocs.length === 0 || isSynthesizing) return;

    const effectiveReadingMode = overrideReadingMode ?? readingMode;
    setIsSynthesizing(true);
    setQueryError(null);
    if (!customPrompt) {
      setQueryInput('');
    }
    try {
      await onSubmitQuery(
        session.id,
        text,
        session.mode,
        effectiveReadingMode === 'page_by_page' ? 'page_by_page' : undefined
      );
      setActiveCitationId(null);
      setActiveCitationEntryId(null);
      window.setTimeout(() => {
        threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 50);
    } catch (err) {
      setQueryError(
        err instanceof Error ? err.message : 'Unable to complete query.'
      );
      if (!customPrompt) {
        setQueryInput(text);
      }
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleRetryOcrDoc = async (docId: string) => {
    if (!onRetryOcr || retryingOcrDocId) return;
    setRetryingOcrDocId(docId);
    setQueryError(null);
    try {
      await onRetryOcr(docId);
    } catch (err) {
      setQueryError(
        err instanceof Error ? err.message : 'Unable to retry OCR right now.'
      );
    } finally {
      setRetryingOcrDocId(null);
    }
  };

  const activeModeConfig =
    MODE_OPTIONS.find((m) => m.id === session.mode) || MODE_OPTIONS[0];

  /* Selected Sources Rail */
  const documentSelectorPanel = (
    <div className="flex flex-col h-full bg-[#ECE8F4]/78">
      <div className="px-4 py-4 border-b border-[#17152D]/10 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base text-[#17152D]">
            Selected Sources
          </h2>
          <p className="text-xs text-[#5C587A] font-mono tabular-nums mt-0.5">
            {selectedDocs.length} of {documents.length} active
          </p>
        </div>
        <div className="flex items-center gap-2">
          {documents.length > 0 && (
            <button
              type="button"
              onClick={() =>
                void onUpdateSessionDocs(
                  session.id,
                  selectedDocs.length === documents.length
                    ? []
                    : documents.map((d) => d.id)
                )
              }
              className="text-xs font-semibold text-[#2C6B67] hover:text-[#17152D] transition-colors"
            >
              {selectedDocs.length === documents.length ? 'Clear' : 'All'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowMobileDocs(false)}
            aria-label="Close document selector"
            className="xl:hidden p-1 text-[#443F63] hover:text-[#17152D]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="px-3.5 py-3 border-b border-[#17152D]/8">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#6B678E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={docSearch}
            onChange={(e) => setDocSearch(e.target.value)}
            placeholder="Filter manuscripts..."
            className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#FFFFFF]/85 border border-[#17152D]/12 text-xs text-[#17152D] placeholder:text-[#7E7A9D] focus:outline-none focus:border-[#4E9994] focus:ring-1 focus:ring-[#4E9994]/30 transition-all"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#17152D]/8 px-2 py-1">
        {documents.length === 0 ? (
          <div className="p-4 text-center space-y-3">
            <p className="text-xs text-[#443F63] leading-relaxed">
              Your library has no documents yet. Upload a paper to include it in
              this session.
            </p>
            <button
              type="button"
              onClick={onTriggerUpload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-linear-to-r from-[#4E9994] to-[#48417F] text-[#FFFFFF] text-xs font-semibold transition-opacity hover:opacity-95"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Paper</span>
            </button>
          </div>
        ) : (
          filteredDocs.map((doc) => {
            const checked = session.selectedDocumentIds.includes(doc.id);
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => toggleDoc(doc.id)}
                className={`w-full text-left px-3 py-3 rounded-md transition-all duration-150 flex items-start gap-2.5 my-0.5 border ${
                  checked
                    ? 'bg-linear-to-r from-[#FFFFFF] to-[#E8F4F3]/70 border-[#4E9994]/30 text-[#17152D] shadow-[0_4px_12px_-8px_rgba(23,21,45,0.2)]'
                    : 'bg-transparent border-transparent hover:bg-[#FFFFFF]/60 text-[#443F63]'
                }`}
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-xs flex items-center justify-center border shrink-0 transition-all duration-150 ${
                    checked
                      ? 'bg-linear-to-br from-[#4E9994] to-[#48417F] border-[#48417F] text-[#FFFFFF] scale-100'
                      : 'border-[#17152D]/22 bg-[#FFFFFF]/80 scale-95'
                  }`}
                >
                  {checked && <Check className="w-3 h-3" />}
                </span>
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block text-[13px] font-medium leading-snug line-clamp-2 text-[#17152D]">
                    {doc.name}
                  </span>
                  <span className="block text-[11px] text-[#5C587A] font-mono tabular-nums">
                    {doc.fileType} · {doc.pages}p · {doc.domain}
                  </span>
                  <span className="block pt-0.5">{renderStatusBadge(doc)}</span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  /* Evidence & Citations Panel */
  const referencesPanel = (
    <div className="flex flex-col h-full bg-[#ECE8F4]/78">
      <div className="px-4 py-4 border-b border-[#17152D]/10 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base text-[#17152D]">
            Source References
          </h2>
          <p className="text-xs text-[#5C587A] font-mono tabular-nums mt-0.5">
            {activeCitations.length} verified passage
            {activeCitations.length === 1 ? '' : 's'} · {settings.citationStyle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowMobileRefs(false);
            setShowDesktopRefs(false);
          }}
          title="Collapse Source References"
          aria-label="Collapse source references"
          className="p-1.5 rounded-md text-[#443F63] hover:text-[#17152D] hover:bg-[#17152D]/8 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#17152D]/10 px-4 py-2">
        {activeCitations.length === 0 ? (
          <div className="py-12 px-3 text-center space-y-3">
            <EmptyStateIllustration variant="references" />
            <p className="text-xs text-[#443F63] leading-relaxed">
              Select at least one uploaded document to inspect verified passages
              and page citations.
            </p>
          </div>
        ) : (
          activeCitations.map((citation) => {
            const isHighlighted = activeCitationId === citation.id;
            return (
              <div
                key={citation.id}
                ref={(el) => {
                  citationRefs.current[citation.id] = el;
                }}
                onClick={() => setActiveCitationId(citation.id)}
                className={`py-4 px-3 -mx-1 rounded-lg transition-all duration-200 space-y-2 cursor-pointer ${
                  isHighlighted
                    ? 'animate-citation-beacon bg-linear-to-br from-[#FFFFFF] via-[#F2F8F8] to-[#EAE7F8] ring-1 ring-[#4E9994] shadow-[0_10px_24px_-14px_rgba(78,153,148,0.45)]'
                    : 'bg-linear-to-r from-[#FFFFFF]/75 via-[#F7F5FC]/60 to-transparent hover:from-[#FFFFFF]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold tabular-nums shrink-0 transition-colors ${
                        isHighlighted
                          ? 'bg-linear-to-r from-[#4E9994] to-[#48417F] text-[#FFFFFF]'
                          : 'bg-[#17152D] text-[#F3F0F8]'
                      }`}
                    >
                      [{citation.index}]
                    </span>
                    <span className="text-xs font-semibold text-[#17152D] truncate">
                      {citation.documentName}
                    </span>
                  </div>
                  {isHighlighted && (
                    <span className="font-mono text-[10px] font-semibold text-[#2C6B67] shrink-0">
                      Linked
                    </span>
                  )}
                </div>

                {settings.includePageReferences && (
                  <div className="text-[11px] font-mono tabular-nums text-[#2C6B67] font-medium">
                    p. {citation.page} · {citation.section}
                  </div>
                )}

                <blockquote className="text-[12.5px] leading-relaxed text-[#322E4D] pt-1">
                  "{citation.excerpt}"
                </blockquote>

                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectDocument(citation.documentId);
                    }}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#48417F] hover:text-[#2C6B67] transition-colors"
                  >
                    <span>Inspect document</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden relative bg-cloud-atmosphere">
      {/* Left Document Selection Column (Desktop XL) */}
      <div className="hidden xl:block w-72 border-r border-[#17152D]/10 shrink-0">
        {documentSelectorPanel}
      </div>

      {/* Central Research Observatory Stage */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Unified Instrument Lens Toolbar */}
        <div className="px-4 sm:px-7 py-3 border-b border-[#17152D]/10 bg-[#F3F0F8]/88 backdrop-blur-sm flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3.5">
            <div
              role="tablist"
              aria-label="Research mode"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#E7E2F2] border border-[#17152D]/10"
            >
              {MODE_OPTIONS.map((opt) => {
                const active = session.mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => void onUpdateSessionMode(session.id, opt.id)}
                    className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-[#FFFFFF]'
                        : 'text-[#443F63] hover:text-[#17152D]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="workspaceModePill"
                        transition={{ duration: 0.2, ease: OBSERVATORY_EASE }}
                        className="absolute inset-0 rounded-md bg-linear-to-r from-[#17152D] via-[#342E68] to-[#2C6B67] shadow-xs"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`relative z-10 ${
                        active ? 'text-[#7BC5C0]' : 'text-[#5C587A]'
                      }`}
                    >
                      {opt.icon}
                    </span>
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <AnimatePresence mode="wait">
              <motion.span
                key={activeModeConfig.id}
                initial={reducedMotion ? false : { opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0, x: 4 }}
                transition={{ duration: 0.18, ease: OBSERVATORY_EASE }}
                className="hidden 2xl:inline text-xs text-[#5C587A]"
              >
                {activeModeConfig.subtitle}
              </motion.span>
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobileDocs(true)}
              className="xl:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#17152D]/14 bg-[#FFFFFF] hover:bg-[#EAE5F4] text-xs font-semibold text-[#17152D] whitespace-nowrap"
            >
              <PanelLeft className="w-3.5 h-3.5 text-[#48417F]" />
              <span>Sources ({selectedDocs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMobileRefs(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#B4D8D5] bg-[#E8F4F3] hover:bg-[#D7ECEA] text-xs font-semibold text-[#275C58] whitespace-nowrap"
            >
              <PanelRight className="w-3.5 h-3.5" />
              <span>References ({activeCitations.length})</span>
            </button>
            <span className="hidden lg:inline-flex items-center gap-1.5 text-xs text-[#5C587A] font-mono tabular-nums whitespace-nowrap px-1">
              <Filter className="w-3.5 h-3.5 text-[#4E9994]" />
              <span>
                {selectedDocs.length} source
                {selectedDocs.length === 1 ? '' : 's'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setShowDesktopRefs((v) => !v)}
              aria-expanded={showDesktopRefs}
              className={`hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap ${
                showDesktopRefs
                  ? 'border-[#B4D8D5] bg-[#E8F4F3] hover:bg-[#D7ECEA] text-[#275C58]'
                  : 'border-[#17152D]/14 bg-[#FFFFFF] hover:bg-[#EAE5F4] text-[#17152D]'
              }`}
            >
              <PanelRight className="w-3.5 h-3.5" />
              <span>
                {showDesktopRefs
                  ? 'Hide References'
                  : `References (${activeCitations.length})`}
              </span>
            </button>
          </div>
        </div>

        {/* Central Synthesis Stream */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-7">
          <div className="max-w-3xl mx-auto space-y-10">
            {session.entries.length === 0 ? (
              <div className="py-6 space-y-8">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeModeConfig.id}
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: OBSERVATORY_EASE }}
                    className="text-center space-y-5 py-7 px-5 rounded-xl bg-linear-to-b from-[#FFFFFF]/85 via-[#F6F4FB]/60 to-transparent border border-[#17152D]/8"
                  >
                    <EmptyStateIllustration variant="workspace" />
                    <div className="space-y-2 max-w-lg mx-auto">
                      <div className="font-mono text-xs text-[#48417F]">
                        {activeModeConfig.label} Lens ·{' '}
                        {activeModeConfig.subtitle}
                      </div>
                      <h1 className="font-display text-2xl sm:text-3xl text-[#17152D]">
                        {session.title}
                      </h1>
                      <p className="text-sm text-[#443F63] leading-relaxed">
                        {documents.length === 0
                          ? 'Upload at least one paper to your library before running a research query.'
                          : selectedDocs.length > 0
                          ? `Ready across ${selectedDocs.length} selected document${
                              selectedDocs.length === 1 ? '' : 's'
                            }. Choose a starting inquiry below or pose your own question.`
                          : 'Select one or more documents from the Sources rail to begin querying your library.'}
                      </p>
                    </div>
                    {documents.length === 0 && (
                      <button
                        type="button"
                        onClick={onTriggerUpload}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-linear-to-r from-[#4E9994] to-[#48417F] text-[#FFFFFF] text-xs font-semibold transition-opacity hover:opacity-95"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload First Document</span>
                      </button>
                    )}
                  </motion.div>
                </AnimatePresence>

                {selectedDocs.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[#5C587A] pb-1 border-b border-[#17152D]/10">
                      Suggested inquiries for {activeModeConfig.label} mode
                    </div>
                    <div className="divide-y divide-[#17152D]/10">
                      {[
                        QUICK_ACTION_PROMPTS[session.mode],
                        'Identify key claims and methodological assumptions across the selected documents.',
                        'Summarize the main sections and primary evidence in these sources.',
                      ].map((starter, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => void handleRunQuery(starter)}
                          className="w-full text-left py-3.5 px-3 rounded-md hover:bg-[#FFFFFF]/85 text-[14px] text-[#17152D] transition-all duration-150 flex items-center justify-between gap-4 group"
                        >
                          <span>{starter}</span>
                          <ArrowUpRight className="w-4 h-4 text-[#7779C9] group-hover:text-[#4E9994] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0 transition-transform duration-150" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              session.entries.map((entry) => (
                <motion.article
                  key={entry.id}
                  initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.34, ease: OBSERVATORY_EASE }}
                  className="rounded-xl bg-[#FFFFFF]/94 border border-[#17152D]/10 shadow-[0_12px_34px_-16px_rgba(23,21,45,0.14)] p-6 sm:p-8 space-y-6"
                >
                  <div className="space-y-2.5 pb-4 border-b border-[#17152D]/10">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                      <span className="font-semibold text-[#2C6B67]">
                        {entry.mode.charAt(0).toUpperCase() +
                          entry.mode.slice(1)}
                      </span>
                      <span className="text-[#7779C9]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#5C587A]">
                        {entry.documentIds.length} source
                        {entry.documentIds.length === 1 ? '' : 's'} ·{' '}
                        {entry.timestamp}
                      </span>
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl text-[#17152D] leading-snug">
                      {entry.query}
                    </h2>
                  </div>

                  <p className="text-[15px] leading-[1.7] text-[#282447]">
                    {entry.summaryLead}
                  </p>

                  <div className="space-y-6">
                    {entry.sections.map((section, sIdx) => (
                      <div key={sIdx} className="space-y-3">
                        {section.heading && (
                          <h3 className="font-display text-lg text-[#17152D] tracking-tight pt-1">
                            {section.heading}
                          </h3>
                        )}

                        {section.paragraphs &&
                          section.paragraphs.map((p, pIdx) => (
                            <p
                              key={pIdx}
                              className="text-[14.5px] leading-[1.7] text-[#3B3759]"
                            >
                              {p}
                            </p>
                          ))}

                        {section.comparisonHeaders && section.comparisonRows && (
                          <div className="overflow-x-auto rounded-lg border border-[#17152D]/12 bg-[#FFFFFF]">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="bg-linear-to-r from-[#17152D] to-[#3A346B] text-[#F3F0F8]">
                                  {section.comparisonHeaders.map((h, hIdx) => (
                                    <th
                                      key={hIdx}
                                      className="px-4 py-3 text-xs font-semibold whitespace-nowrap"
                                    >
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#17152D]/10">
                                {section.comparisonRows.map((row, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className="hover:bg-[#F6F4FB] transition-colors"
                                  >
                                    <td className="px-4 py-3 text-xs font-semibold text-[#17152D] align-top">
                                      {row.dimension}
                                    </td>
                                    {row.values.map((val, vIdx) => (
                                      <td
                                        key={vIdx}
                                        className="px-4 py-3 text-xs text-[#3B3759] leading-relaxed align-top"
                                      >
                                        {val}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {section.bullets && (
                          <ul className="divide-y divide-[#17152D]/10">
                            {section.bullets.map((bullet, bIdx) => (
                              <li
                                key={bIdx}
                                className="py-3.5 px-3 rounded-md bg-linear-to-r from-[#F6F4FB]/70 via-transparent to-transparent space-y-1.5 my-1"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <span className="text-[14px] font-semibold text-[#17152D]">
                                    {bullet.title}
                                  </span>
                                  {bullet.citationIndices.length > 0 && (
                                    <span className="flex items-center gap-1 shrink-0">
                                      {bullet.citationIndices.map((idxNum) => {
                                        const cit = entry.citations.find(
                                          (c) => c.index === idxNum
                                        );
                                        if (!cit) return null;
                                        const selected =
                                          activeCitationId === cit.id;
                                        return (
                                          <button
                                            key={cit.id}
                                            type="button"
                                            onClick={() =>
                                              handleCitationClick(
                                                entry.id,
                                                cit.id
                                              )
                                            }
                                            title={`Jump to ${cit.documentName} (p. ${cit.page})`}
                                            className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold tabular-nums transition-all duration-150 border ${
                                              selected
                                                ? 'bg-linear-to-r from-[#4E9994] to-[#48417F] border-[#48417F] text-[#FFFFFF] scale-105 shadow-xs'
                                                : 'bg-[#E8F4F3] border-[#B4D8D5] text-[#275C58] hover:bg-[#D7ECEA] hover:border-[#4E9994]'
                                            }`}
                                          >
                                            [{idxNum}]
                                          </button>
                                        );
                                      })}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[13.5px] leading-relaxed text-[#3B3759]">
                                  {bullet.detail}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#17152D]/10 text-xs text-[#5C587A]">
                    <div className="flex items-center gap-2 min-w-0 font-mono tabular-nums">
                      <FileText className="w-3.5 h-3.5 text-[#4E9994] shrink-0" />
                      <span className="truncate">
                        {entry.readingMode === 'page_by_page' && entry.pageByPageMeta
                          ? `Sequential pp. ${entry.pageByPageMeta.startPage}–${entry.pageByPageMeta.endPage} of ${entry.pageByPageMeta.totalPages} · ${entry.citations.length} page source${entry.citations.length === 1 ? '' : 's'}`
                          : `Grounded in ${entry.citations.length} passage${entry.citations.length === 1 ? '' : 's'} across ${entry.documentIds.length} document${entry.documentIds.length === 1 ? '' : 's'}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {entry.pageByPageMeta?.nextStartPage && (
                        <button
                          type="button"
                          disabled={isSynthesizing}
                          onClick={() => {
                            const meta = entry.pageByPageMeta!;
                            const nextStart = meta.nextStartPage!;
                            const nextEnd = Math.min(
                              meta.totalPages,
                              nextStart + 9
                            );
                            void handleRunQuery(
                              `Explain pages ${nextStart}–${nextEnd} page by page`,
                              'page_by_page'
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-[#B4D8D5] bg-[#E8F4F3] hover:bg-[#D7ECEA] disabled:opacity-45 text-xs font-semibold text-[#275C58] transition-colors"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>
                            Continue pp. {entry.pageByPageMeta.nextStartPage}–
                            {Math.min(
                              entry.pageByPageMeta.totalPages,
                              entry.pageByPageMeta.nextStartPage + 9
                            )}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopyEntry(entry.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border transition-colors text-xs font-medium ${
                          copiedEntryId === entry.id
                            ? 'bg-[#E8F4F3] text-[#275C58] border-[#B4D8D5]'
                            : 'bg-[#F3F0F8] hover:bg-[#EAE5F4] border-[#17152D]/12 text-[#17152D]'
                        }`}
                      >
                        {copiedEntryId === entry.id ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy synthesis</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </motion.article>
              ))
            )}

            <AnimatePresence>
              {isSynthesizing && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: OBSERVATORY_EASE }}
                >
                  <SynthesisOrbitLoader
                    modeLabel={activeModeConfig.label}
                    sourceCount={selectedDocs.length}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <div ref={threadEndRef} />
          </div>
        </div>

        {/* Precision Research Instrument Composer */}
        <div className="px-4 sm:px-8 py-4 border-t border-[#17152D]/10 bg-[#F3F0F8]/90 backdrop-blur-sm shrink-0">
          <div className="max-w-3xl mx-auto space-y-2">
            {(failedSelectedDocs.length > 0 || ocrRetryableDocs.length > 0) && (
              <div className="px-3.5 py-2.5 rounded-md bg-[#FDF1F2] border border-[#E7C2C8] text-xs text-[#8C2D3D] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {failedSelectedDocs.length > 0
                      ? failedSelectedDocs.length === 1
                        ? `"${failedSelectedDocs[0].name}" has no verified extracted text and cannot supply citations until OCR or re-upload recovers readable pages.`
                        : `${failedSelectedDocs.length} selected documents failed text extraction and cannot supply citations until recovered.`
                      : `"${ocrRetryableDocs[0].name}" has ${ocrRetryableDocs[0].failedPages.length} unreadable page${ocrRetryableDocs[0].failedPages.length === 1 ? '' : 's'} (${ocrRetryableDocs[0].failedPages.slice(0, 8).join(', ')}).`}
                  </span>
                </div>
                {onRetryOcr && ocrRetryableDocs.length > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(retryingOcrDocId)}
                    onClick={() => void handleRetryOcrDoc(ocrRetryableDocs[0].id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#E7C2C8] bg-[#FFFFFF] hover:bg-[#FDF6F7] disabled:opacity-50 text-[11.5px] font-semibold text-[#8C2D3D] shrink-0 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${
                        retryingOcrDocId === ocrRetryableDocs[0].id
                          ? 'animate-spin'
                          : ''
                      }`}
                    />
                    <span>
                      {retryingOcrDocId === ocrRetryableDocs[0].id
                        ? 'Retrying OCR...'
                        : 'Retry OCR'}
                    </span>
                  </button>
                )}
              </div>
            )}
            {queryError && (
              <div className="px-3.5 py-2.5 rounded-md bg-[#FDF1F2] border border-[#E7C2C8] text-xs font-medium text-[#8C2D3D]">
                {queryError}
              </div>
            )}
            <div className="rounded-xl bg-[#FFFFFF] border border-[#48417F]/20 focus-within:border-[#4E9994] focus-within:ring-2 focus-within:ring-[#4E9994]/18 shadow-[0_12px_30px_-14px_rgba(23,21,45,0.16)] transition-all p-4 space-y-3">
              <textarea
                rows={2}
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleRunQuery();
                  }
                }}
                placeholder={
                  selectedDocs.length === 0
                    ? 'Select at least one document to ask a question...'
                    : readingMode === 'page_by_page'
                    ? 'Specify pages (e.g., "Explain pages 1–20 page by page" or "Explain every page")...'
                    : activeModeConfig.placeholder
                }
                disabled={selectedDocs.length === 0 || isSynthesizing}
                className="w-full bg-transparent text-sm text-[#17152D] placeholder:text-[#7E7A9D] resize-none focus:outline-none disabled:opacity-50"
              />
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[#17152D]/10">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    aria-pressed={readingMode === 'page_by_page'}
                    onClick={() =>
                      setReadingMode((m) =>
                        m === 'page_by_page' ? 'rag' : 'page_by_page'
                      )
                    }
                    title="Toggle between semantic RAG Q&A and sequential page-by-page document explanation"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11.5px] font-semibold transition-colors whitespace-nowrap ${
                      readingMode === 'page_by_page'
                        ? 'border-[#B4D8D5] bg-[#E8F4F3] text-[#275C58]'
                        : 'border-[#17152D]/14 bg-[#F7F5FC] hover:bg-[#EAE5F4] text-[#443F63]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      {readingMode === 'page_by_page'
                        ? 'Page-by-Page Active'
                        : 'Page-by-Page'}
                    </span>
                  </button>
                  <span className="text-xs font-mono text-[#5C587A] truncate">
                    {selectedDocs.length === 0
                      ? 'No documents selected'
                      : `Scope: ${selectedDocs
                          .slice(0, 2)
                          .map((d) => d.name.replace(/\.(pdf|docx|md|txt)$/i, ''))
                          .join(', ')}${
                          selectedDocs.length > 2
                            ? ` +${selectedDocs.length - 2} more`
                            : ''
                        }`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRunQuery()}
                  disabled={
                    !queryInput.trim() ||
                    selectedDocs.length === 0 ||
                    isSynthesizing
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-linear-to-r from-[#17152D] via-[#3B356B] to-[#2C6B67] hover:opacity-95 disabled:opacity-40 text-[#FFFFFF] text-xs font-semibold transition-all whitespace-nowrap shrink-0"
                >
                  <span>
                    {isSynthesizing
                      ? 'Synthesizing...'
                      : readingMode === 'page_by_page'
                      ? 'Explain Pages'
                      : `Run ${activeModeConfig.label}`}
                  </span>
                  <Send className="w-3.5 h-3.5 text-[#7BC5C0]" />
                </button>
              </div>
            </div>
            <p className="text-[11px] text-[#5C587A] px-1 leading-relaxed">
              {readingMode === 'page_by_page'
                ? 'Sequential Page-by-Page mode reads ordered pages directly in 5-page batches without top-k RAG filtering.'
                : 'Normal Q&A retrieves top ranked Hybrid RAG excerpts; ask "explain page by page" or enable Page-by-Page mode for sequential multi-page reading.'}
            </p>
          </div>
        </div>
      </div>

      {/* Right Collapsible Source References Panel (Desktop LG+) */}
      <AnimatePresence initial={false}>
        {showDesktopRefs && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, x: 16 }}
            transition={{ duration: 0.22, ease: OBSERVATORY_EASE }}
            className="hidden lg:block w-80 xl:w-96 border-l border-[#17152D]/10 shrink-0"
          >
            {referencesPanel}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile / Tablet Document Selector Drawer */}
      <AnimatePresence>
        {showMobileDocs && (
          <div className="fixed inset-0 z-50 xl:hidden flex justify-start">
            <motion.div
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-[#17152D]/50 backdrop-blur-xs"
              onClick={() => setShowMobileDocs(false)}
            />
            <motion.div
              initial={reducedMotion ? false : { x: -24, opacity: 0.9 }}
              animate={{ x: 0, opacity: 1 }}
              exit={reducedMotion ? undefined : { x: -24, opacity: 0 }}
              transition={{ duration: 0.22, ease: OBSERVATORY_EASE }}
              className="relative z-10 w-80 max-w-full h-full border-r border-[#17152D]/14 bg-[#F3F0F8] shadow-2xl"
            >
              {documentSelectorPanel}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile / Tablet References Drawer */}
      <AnimatePresence>
        {showMobileRefs && (
          <div className="fixed inset-0 z-50 lg:hidden flex justify-end">
            <motion.div
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-[#17152D]/50 backdrop-blur-xs"
              onClick={() => setShowMobileRefs(false)}
            />
            <motion.div
              initial={reducedMotion ? false : { x: 24, opacity: 0.9 }}
              animate={{ x: 0, opacity: 1 }}
              exit={reducedMotion ? undefined : { x: 24, opacity: 0 }}
              transition={{ duration: 0.22, ease: OBSERVATORY_EASE }}
              className="relative z-10 w-88 max-w-full h-full border-l border-[#17152D]/14 bg-[#F3F0F8] shadow-2xl"
            >
              {referencesPanel}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
