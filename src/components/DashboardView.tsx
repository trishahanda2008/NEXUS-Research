import {
  ArrowRight,
  BookMarked,
  FileSearch,
  FileText,
  GitCompareArrows,
  Lightbulb,
  Plus,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import React from 'react';
import {
  FileFormat,
  NavView,
  ResearchDocument,
  ResearchMode,
  ResearchSession,
  UploadResult,
} from '../types/research';
import { renderStatusBadge } from './DocumentLibraryView';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { SectionCoordinateHeader } from './NexusMark';
import {
  AnimatedNumber,
  OBSERVATORY_EASE,
  ObservatoryAmbientField,
} from './ObservatoryMotion';
import { UploadDropzone } from './UploadDropzone';

interface DashboardViewProps {
  researcherName: string;
  documents: ResearchDocument[];
  sessions: ResearchSession[];
  onFilesUploaded: (files: File[]) => Promise<UploadResult>;
  onQuickAction: (mode: ResearchMode) => void;
  onNewSession: () => void;
  onOpenDocumentInWorkspace: (docId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onNavigate: (view: NavView) => void;
}

const FORMAT_BAR_COLOR: Record<FileFormat, string> = {
  PDF: 'bg-[#17152D]',
  DOCX: 'bg-[#48417F]',
  MD: 'bg-[#7779C9]',
  TXT: 'bg-[#4E9994]',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  researcherName,
  documents,
  sessions,
  onFilesUploaded,
  onQuickAction,
  onNewSession,
  onOpenDocumentInWorkspace,
  onSelectSession,
  onNavigate,
}) => {
  const reducedMotion = useReducedMotion();
  const firstName =
    researcherName.replace(/^Dr\.\s*/i, '').split(' ')[0] || 'Researcher';

  const totalPages = documents.reduce((acc, doc) => acc + doc.pages, 0);
  const totalPassages = documents.reduce(
    (acc, doc) => acc + doc.excerpts.length,
    0
  );

  const verifiedCount = documents.filter(
    (d) => d.extractionStatus === 'verified'
  ).length;
  const ocrCount = documents.filter(
    (d) => d.extractionStatus === 'ocr_applied'
  ).length;
  const attentionCount = documents.filter(
    (d) => d.extractionStatus === 'partial' || d.extractionStatus === 'failed'
  ).length;

  const formatCounts: Array<{
    format: FileFormat;
    count: number;
    pages: number;
  }> = (['PDF', 'DOCX', 'MD', 'TXT'] as FileFormat[]).map((fmt) => {
    const matching = documents.filter((d) => d.fileType === fmt);
    return {
      format: fmt,
      count: matching.length,
      pages: matching.reduce((sum, d) => sum + d.pages, 0),
    };
  });

  const quickActions: Array<{
    num: string;
    mode: ResearchMode;
    title: string;
    description: string;
    icon: React.ReactNode;
    surfaceClass: string;
  }> = [
    {
      num: '01',
      mode: 'ask',
      title: 'Ask Your Papers',
      description:
        'Query across selected sources and verify answers against page-anchored passages.',
      icon: <FileSearch className="w-4 h-4 text-[#48417F]" />,
      surfaceClass:
        'bg-linear-to-br from-[#FFFFFF] via-[#F7F5FC] to-[#ECEAF8] hover:border-[#7779C9]',
    },
    {
      num: '02',
      mode: 'compare',
      title: 'Compare Research',
      description:
        'Contrast claims, methods, or concepts side by side in structured tables.',
      icon: <GitCompareArrows className="w-4 h-4 text-[#2C6B67]" />,
      surfaceClass:
        'bg-linear-to-br from-[#FFFFFF] via-[#F4F9F9] to-[#E6F1F1] hover:border-[#4E9994]',
    },
    {
      num: '03',
      mode: 'summary',
      title: 'Generate Summary',
      description:
        'Compile structured section overviews preserving equations and definitions.',
      icon: <BookMarked className="w-4 h-4 text-[#17152D]" />,
      surfaceClass:
        'bg-linear-to-br from-[#FFFFFF] via-[#F5F4FA] to-[#EAE6F5] hover:border-[#48417F]',
    },
    {
      num: '04',
      mode: 'insights',
      title: 'Extract Key Insights',
      description:
        'Surface recurring themes while keeping direct evidence separate from interpretation.',
      icon: <Lightbulb className="w-4 h-4 text-[#2C6B67]" />,
      surfaceClass:
        'bg-linear-to-br from-[#FFFFFF] via-[#F4F7FA] to-[#E8EFF4] hover:border-[#4E9994]',
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-cloud-atmosphere">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-9 space-y-10">
        {/* Atmospheric Observatory Welcome & Real Corpus Figures */}
        <motion.section
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: OBSERVATORY_EASE }}
          className="rounded-xl bg-observatory-dome text-[#F3F0F8] p-7 sm:p-9 relative overflow-hidden border border-[#7779C9]/20 shadow-[0_22px_50px_-24px_rgba(23,21,45,0.5)]"
        >
          <ObservatoryAmbientField intensity="panel" />

          {/* Subtle ornamental observatory arc */}
          <svg
            viewBox="0 0 220 220"
            fill="none"
            className="hidden sm:block absolute -top-12 -right-10 w-56 h-56 opacity-25 pointer-events-none"
            aria-hidden="true"
          >
            <g className="animate-orbit-slow">
              <circle
                cx="110"
                cy="110"
                r="88"
                stroke="#7779C9"
                strokeWidth="1"
                strokeDasharray="3 5"
              />
              <circle cx="110" cy="22" r="2.5" fill="#7BC5C0" />
            </g>
            <g className="animate-orbit-reverse">
              <circle
                cx="110"
                cy="110"
                r="58"
                stroke="#4E9994"
                strokeWidth="1"
              />
              <circle cx="168" cy="110" r="2" fill="#9B9CE0" />
            </g>
          </svg>

          <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-7">
            <div className="space-y-2.5 max-w-xl">
              <div className="text-xs font-mono text-[#7BC5C0]">
                Personal Research Observatory
              </div>
              <h1 className="font-display text-3xl sm:text-[38px] leading-[1.1] text-[#FFFFFF] text-balance">
                Welcome back, {firstName}
              </h1>
              <p className="text-sm sm:text-[15px] text-[#D0CCE8] leading-relaxed">
                {documents.length === 0
                  ? 'Your library starts empty and private to your account. Upload your first paper or open a new session below.'
                  : 'Inspect uploaded manuscripts, track page extraction status, or enter a grounded synthesis session.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 shrink-0">
              <div className="flex items-center gap-6 tabular-nums">
                <div>
                  <div className="font-mono text-2xl font-semibold text-[#FFFFFF]">
                    <AnimatedNumber value={documents.length} />
                  </div>
                  <div className="text-xs text-[#BEB9DC]">Documents</div>
                </div>
                <div className="h-8 w-px bg-[#FFFFFF]/16" aria-hidden="true" />
                <div>
                  <div className="font-mono text-2xl font-semibold text-[#FFFFFF]">
                    <AnimatedNumber value={totalPages} />
                  </div>
                  <div className="text-xs text-[#BEB9DC]">Pages</div>
                </div>
                <div className="h-8 w-px bg-[#FFFFFF]/16" aria-hidden="true" />
                <div>
                  <div className="font-mono text-2xl font-semibold text-[#FFFFFF]">
                    <AnimatedNumber value={totalPassages} />
                  </div>
                  <div className="text-xs text-[#BEB9DC]">Passages</div>
                </div>
                <div className="h-8 w-px bg-[#FFFFFF]/16" aria-hidden="true" />
                <div>
                  <div className="font-mono text-2xl font-semibold text-[#7BC5C0]">
                    <AnimatedNumber value={sessions.length} />
                  </div>
                  <div className="text-xs text-[#BEB9DC]">Sessions</div>
                </div>
              </div>

              <button
                type="button"
                onClick={onNewSession}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-linear-to-r from-[#4E9994] to-[#5867A8] hover:from-[#438782] hover:to-[#4B5A99] text-[#FFFFFF] text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 shadow-[0_10px_24px_-10px_rgba(78,153,148,0.6)]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Research</span>
              </button>
            </div>
          </div>
        </motion.section>

        {/* Integrated Upload Zone */}
        <section aria-label="Document upload">
          <UploadDropzone onFilesUploaded={onFilesUploaded} />
        </section>

        {/* Research Entryways */}
        <section aria-label="Quick actions" className="space-y-4">
          <SectionCoordinateHeader
            index="01"
            label="Research Lenses"
            rightLabel="Launches Workspace"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {quickActions.map((action, idx) => (
              <motion.button
                key={action.mode}
                type="button"
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.35,
                  delay: 0.05 + idx * 0.05,
                  ease: OBSERVATORY_EASE,
                }}
                onClick={() => onQuickAction(action.mode)}
                className={`group text-left p-5 rounded-xl border border-[#17152D]/10 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-16px_rgba(23,21,45,0.2)] transition-all duration-200 flex flex-col justify-between gap-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] ${action.surfaceClass}`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#48417F] tabular-nums">
                      {action.num}
                    </span>
                    <span className="transition-transform duration-200 group-hover:scale-110">
                      {action.icon}
                    </span>
                  </div>
                  <h2 className="font-display text-xl text-[#17152D]">
                    {action.title}
                  </h2>
                  <p className="text-[13px] text-[#443F63] leading-relaxed">
                    {action.description}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2C6B67] group-hover:text-[#17152D]">
                  <span>Open mode</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-1" />
                </div>
              </motion.button>
            ))}
          </div>
        </section>

        {/* Corpus Breakdown, Recent Documents & Sessions */}
        {documents.length === 0 ? (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2">
            <div className="lg:col-span-7 py-10 px-6 border-t border-[#17152D]/12 text-center space-y-4">
              <EmptyStateIllustration variant="library" />
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="font-display text-2xl text-[#17152D]">
                  No research documents uploaded yet
                </h2>
                <p className="text-sm text-[#443F63] leading-relaxed">
                  Your library begins empty and isolated to your account. Upload
                  a PDF, DOCX, Markdown, or text file above to index your first
                  source.
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 py-10 px-6 border-t border-[#17152D]/12 flex flex-col items-center justify-center text-center space-y-3">
              <EmptyStateIllustration variant="workspace" />
              <h2 className="font-display text-xl text-[#17152D]">
                {sessions.length === 0
                  ? 'No sessions recorded yet'
                  : `${sessions.length} saved session${
                      sessions.length === 1 ? '' : 's'
                    }`}
              </h2>
              <p className="text-xs text-[#5C587A] max-w-xs leading-relaxed">
                {sessions.length === 0
                  ? 'Once you upload a paper and submit an inquiry, your session history will appear here.'
                  : 'Open Research History to review or resume your saved threads.'}
              </p>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('history')}
                  className="px-4 py-2 rounded-md border border-[#17152D]/16 bg-[#FFFFFF] hover:bg-[#EAE6F4] text-xs font-semibold text-[#17152D] transition-colors"
                >
                  Open Research History
                </button>
              )}
            </div>
          </section>
        ) : (
          <>
            <section
              aria-label="Corpus breakdown"
              className="rounded-xl bg-[#FFFFFF]/80 border border-[#17152D]/10 p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl text-[#17152D]">
                    Corpus Composition & Index Health
                  </h2>
                  <p className="text-xs text-[#5C587A] mt-0.5">
                    File distribution, indexed page volume, and text extraction
                    provenance in your library.
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#443F63]">
                  {documents.length} files · {totalPages} pages ·{' '}
                  {verifiedCount} verified
                  {ocrCount > 0 ? ` · ${ocrCount} OCR` : ''}
                  {attentionCount > 0 ? ` · ${attentionCount} partial/failed` : ''}
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-[#E5E0F0] overflow-hidden flex gap-px">
                {formatCounts.map(({ format, count }) => {
                  if (count === 0) return null;
                  const pct = (count / documents.length) * 100;
                  return (
                    <motion.div
                      key={format}
                      initial={reducedMotion ? false : { scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.45, ease: OBSERVATORY_EASE }}
                      style={{ width: `${pct}%`, transformOrigin: 'left' }}
                      title={`${format}: ${count} document${
                        count === 1 ? '' : 's'
                      }`}
                      className={`h-full ${FORMAT_BAR_COLOR[format]}`}
                    />
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-xs pt-1">
                {formatCounts.map(({ format, count, pages }) => (
                  <div key={format} className="flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-xs ${FORMAT_BAR_COLOR[format]}`}
                      aria-hidden="true"
                    />
                    <span className="font-mono font-semibold text-[#17152D]">
                      {format}
                    </span>
                    <span className="font-mono tabular-nums text-[#5C587A]">
                      {count} ({pages}p)
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-1">
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between border-b border-[#17152D]/12 pb-2.5">
                  <h2 className="font-display text-xl text-[#17152D]">
                    Recent Documents
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('library')}
                    className="text-xs font-semibold text-[#2C6B67] hover:text-[#17152D] transition-colors"
                  >
                    View all documents
                  </button>
                </div>

                <div className="divide-y divide-[#17152D]/10">
                  {documents.slice(0, 5).map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-4 py-3.5 px-2.5 hover:bg-[#FFFFFF]/85 rounded-lg transition-all duration-150"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-md bg-[#EAE5F4] flex items-center justify-center text-[#48417F] shrink-0 mt-0.5">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-[#17152D] truncate">
                            {doc.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C587A] mt-1 font-mono tabular-nums">
                            <span className="font-semibold text-[#48417F]">
                              {doc.fileType}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {doc.pages}p · {doc.uploadDate}
                            </span>
                            <span aria-hidden="true">·</span>
                            {renderStatusBadge(doc)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={doc.extractionStatus === 'failed'}
                        onClick={() => onOpenDocumentInWorkspace(doc.id)}
                        className="px-3.5 py-1.5 rounded-md border border-[#17152D]/14 bg-[#FFFFFF] hover:bg-[#E8F4F3] hover:border-[#4E9994] disabled:opacity-45 text-xs font-semibold text-[#17152D] transition-colors whitespace-nowrap shrink-0"
                      >
                        Analyze
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between border-b border-[#17152D]/12 pb-2.5">
                  <h2 className="font-display text-xl text-[#17152D]">
                    Recent Sessions
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('history')}
                    className="text-xs font-semibold text-[#2C6B67] hover:text-[#17152D] transition-colors"
                  >
                    View history
                  </button>
                </div>

                {sessions.length === 0 ? (
                  <div className="py-8 px-4 text-center space-y-2">
                    <p className="text-sm font-medium text-[#17152D]">
                      No sessions started yet
                    </p>
                    <p className="text-xs text-[#5C587A]">
                      Click Analyze on any readable document or choose a
                      research lens above.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#17152D]/10">
                    {sessions.slice(0, 5).map((session) => (
                      <button
                        key={session.id}
                        type="button"
                        onClick={() => onSelectSession(session.id)}
                        className="w-full text-left py-3.5 px-2.5 hover:bg-[#FFFFFF]/85 rounded-lg transition-all duration-150 flex items-center justify-between gap-3 group"
                      >
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-[#17152D] truncate">
                            {session.title}
                          </div>
                          <div className="text-xs font-mono text-[#5C587A] mt-1 tabular-nums">
                            {session.mode.charAt(0).toUpperCase() +
                              session.mode.slice(1)}{' '}
                            · {session.selectedDocumentIds.length} sources ·{' '}
                            {session.updatedAt}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#7779C9] group-hover:text-[#4E9994] shrink-0 transition-transform duration-150 group-hover:translate-x-1" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
