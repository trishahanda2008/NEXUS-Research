import {
  ArrowRight,
  Download,
  MessageSquareText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useMemo, useState } from 'react';
import {
  ResearchDocument,
  ResearchMode,
  ResearchSession,
} from '../types/research';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { OBSERVATORY_EASE } from './ObservatoryMotion';

interface ResearchHistoryViewProps {
  sessions: ResearchSession[];
  documents: ResearchDocument[];
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onExportSession: (sessionId: string) => void;
  onCreateSession: () => void;
}

const MODE_LABELS: Record<ResearchMode, string> = {
  ask: 'Ask',
  compare: 'Compare',
  summary: 'Summary',
  insights: 'Insights',
};

const MODE_TEXT_COLOR: Record<ResearchMode, string> = {
  ask: 'text-[#48417F]',
  compare: 'text-[#2C6B67]',
  summary: 'text-[#17152D]',
  insights: 'text-[#464896]',
};

export const ResearchHistoryView: React.FC<ResearchHistoryViewProps> = ({
  sessions,
  documents,
  onSelectSession,
  onDeleteSession,
  onExportSession,
  onCreateSession,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | ResearchMode>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();

  const docNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of documents) {
      map.set(d.id, d.name);
    }
    return map;
  }, [documents]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (modeFilter !== 'all' && s.mode !== modeFilter) return false;
      if (!q) return true;
      const inTitle = s.title.toLowerCase().includes(q);
      const inQueries = s.entries.some(
        (e) =>
          e.query.toLowerCase().includes(q) ||
          e.summaryLead.toLowerCase().includes(q)
      );
      const inDocs = s.selectedDocumentIds.some((id) =>
        (docNameMap.get(id) || '').toLowerCase().includes(q)
      );
      return inTitle || inQueries || inDocs;
    });
  }, [sessions, searchQuery, modeFilter, docNameMap]);

  const handleDelete = async (sessionId: string) => {
    setDeletingId(sessionId);
    setErrorMsg(null);
    try {
      await onDeleteSession(sessionId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to delete session.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const modeTabs: Array<'all' | ResearchMode> = [
    'all',
    'ask',
    'compare',
    'summary',
    'insights',
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-cloud-atmosphere">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-9 space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#17152D]/12 pb-5">
          <div>
            <h1 className="font-display text-3xl sm:text-[34px] text-[#17152D]">
              Research History
            </h1>
            <p className="text-sm text-[#443F63] mt-1">
              Review past inquiry threads, summaries, insights, and paper
              comparisons stored in your account.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-mono tabular-nums text-[#5C587A]">
              {filteredSessions.length} of {sessions.length} sessions
            </span>
            <button
              type="button"
              onClick={onCreateSession}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-linear-to-r from-[#4E9994] to-[#48417F] hover:opacity-95 text-[#FFFFFF] text-xs font-semibold transition-opacity whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Session</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="px-4 py-3 rounded-md bg-[#FDF1F2] border border-[#E7C2C8] text-xs font-medium text-[#8C2D3D]"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-[#6B678E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sessions, questions, or papers..."
              className="w-full pl-9 pr-3 py-2 rounded-md bg-[#FFFFFF] border border-[#17152D]/14 text-sm text-[#17152D] placeholder:text-[#7E7A9D] focus:outline-none focus:border-[#4E9994] focus:ring-2 focus:ring-[#4E9994]/18 transition-all"
            />
          </div>

          <div
            role="group"
            aria-label="Filter sessions by mode"
            className="inline-flex items-center gap-1 p-1 rounded-md bg-[#EAE5F4] border border-[#17152D]/10 overflow-x-auto"
          >
            {modeTabs.map((tab) => {
              const active = modeFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setModeFilter(tab)}
                  className={`relative px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#FFFFFF]'
                      : 'text-[#443F63] hover:text-[#17152D]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="historyModeFilter"
                      transition={{ duration: 0.18, ease: OBSERVATORY_EASE }}
                      className="absolute inset-0 rounded bg-linear-to-r from-[#17152D] to-[#48417F]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">
                    {tab === 'all' ? 'All Modes' : MODE_LABELS[tab]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          {sessions.length === 0 ? (
            <motion.div
              key="empty-history"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.24, ease: OBSERVATORY_EASE }}
              className="py-16 px-6 text-center space-y-4 border-t border-[#17152D]/12"
            >
              <EmptyStateIllustration variant="workspace" />
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="font-display text-xl text-[#17152D]">
                  No research history yet
                </h2>
                <p className="text-sm text-[#443F63] leading-relaxed">
                  Your research sessions, questions, summaries, and comparisons
                  will appear here once you start analyzing documents.
                </p>
              </div>
              <button
                type="button"
                onClick={onCreateSession}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-linear-to-r from-[#4E9994] to-[#48417F] hover:opacity-95 text-[#FFFFFF] text-xs font-semibold transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Start First Session</span>
              </button>
            </motion.div>
          ) : filteredSessions.length === 0 ? (
            <motion.div
              key="empty-history-filter"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.22, ease: OBSERVATORY_EASE }}
              className="py-12 px-6 text-center space-y-3 border-t border-[#17152D]/12"
            >
              <EmptyStateIllustration variant="search" />
              <p className="text-sm text-[#443F63]">
                No research sessions match your current search or mode filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setModeFilter('all');
                }}
                className="px-3.5 py-1.5 rounded-md bg-[#EAE5F4] hover:bg-[#DFD8EE] text-xs font-semibold text-[#17152D] transition-colors"
              >
                Reset filters
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="populated-history"
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.22 }}
              className="divide-y divide-[#17152D]/10 border-t border-[#17152D]/10"
            >
              {filteredSessions.map((session, idx) => {
                const latestEntry =
                  session.entries.length > 0
                    ? session.entries[session.entries.length - 1]
                    : null;
                const docNames = session.selectedDocumentIds
                  .map((id) => docNameMap.get(id))
                  .filter((name): name is string => Boolean(name));

                return (
                  <motion.article
                    key={session.id}
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.24,
                      delay: Math.min(idx * 0.035, 0.2),
                      ease: OBSERVATORY_EASE,
                    }}
                    className="group py-5 px-3.5 hover:bg-[#FFFFFF]/88 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all duration-150"
                  >
                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                        <span
                          className={`font-semibold whitespace-nowrap ${
                            MODE_TEXT_COLOR[session.mode]
                          }`}
                        >
                          {MODE_LABELS[session.mode]}
                        </span>
                        <span className="text-[#7779C9]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#5C587A]">
                          {session.entries.length} exchange
                          {session.entries.length === 1 ? '' : 's'} ·{' '}
                          {session.selectedDocumentIds.length} source
                          {session.selectedDocumentIds.length === 1
                            ? ''
                            : 's'}{' '}
                          · {session.updatedAt}
                        </span>
                      </div>

                      <h2 className="font-display text-xl text-[#17152D] truncate">
                        {session.title}
                      </h2>

                      {latestEntry ? (
                        <p className="text-xs sm:text-[13.5px] text-[#443F63] line-clamp-2 leading-relaxed">
                          <span className="font-semibold text-[#17152D]">
                            Latest query:
                          </span>{' '}
                          {latestEntry.query}
                        </p>
                      ) : (
                        <p className="text-xs text-[#6B678E]">
                          Session initialized with no queries submitted yet.
                        </p>
                      )}

                      {docNames.length > 0 && (
                        <div className="text-[11.5px] font-mono text-[#5C587A] truncate">
                          Sources: {docNames.join(' · ')}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {session.entries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onExportSession(session.id)}
                          title="Export session notes as Markdown"
                          aria-label={`Export ${session.title}`}
                          className="p-2 rounded border border-[#17152D]/12 bg-[#FFFFFF] hover:bg-[#EAE5F4] text-[#17152D] transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={deletingId === session.id}
                        onClick={() => void handleDelete(session.id)}
                        title="Delete session"
                        aria-label={`Delete ${session.title}`}
                        className="p-2 rounded border border-[#17152D]/10 text-[#6B678E] hover:text-[#8C2D3D] hover:bg-[#FDF1F2] hover:border-[#E7C2C8] disabled:opacity-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectSession(session.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#B4D8D5] bg-[#E8F4F3] hover:bg-[#D7ECEA] text-[#275C58] text-xs font-semibold transition-all whitespace-nowrap"
                      >
                        <MessageSquareText className="w-3.5 h-3.5" />
                        <span>Open</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
