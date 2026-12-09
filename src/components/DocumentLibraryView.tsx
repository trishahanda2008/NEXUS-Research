import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Eye,
  FileText,
  ScanText,
  Search,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useMemo, useState } from 'react';
import {
  ExtractionStatus,
  FileFormat,
  ResearchDocument,
  UploadResult,
} from '../types/research';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { OBSERVATORY_EASE } from './ObservatoryMotion';
import { UploadDropzone } from './UploadDropzone';

interface DocumentLibraryViewProps {
  documents: ResearchDocument[];
  onFilesUploaded: (files: File[]) => Promise<UploadResult>;
  onRemoveDocument: (docId: string) => Promise<void> | void;
  onOpenInWorkspace: (docId: string) => void;
  onInspectDocument: (docId: string) => void;
}

type FormatFilter = 'ALL' | FileFormat;
type SortKey = 'date' | 'name' | 'pages';

export function renderStatusBadge(doc: ResearchDocument) {
  const status: ExtractionStatus = doc.extractionStatus || 'verified';
  if (status === 'failed') {
    return (
      <span
        title={doc.extractionNote || 'Extraction failed'}
        className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#8C2D3D] whitespace-nowrap"
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Extraction Failed</span>
      </span>
    );
  }
  if (status === 'ocr_applied') {
    return (
      <span
        title={doc.extractionNote}
        className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#48417F] whitespace-nowrap"
      >
        <ScanText className="w-3.5 h-3.5 shrink-0" />
        <span>OCR Applied</span>
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span
        title={doc.extractionNote}
        className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#7D5122] whitespace-nowrap"
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Partial</span>
      </span>
    );
  }
  return (
    <span
      title={doc.extractionNote}
      className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#275C58] whitespace-nowrap"
    >
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      <span>Verified</span>
    </span>
  );
}

export const DocumentLibraryView: React.FC<DocumentLibraryViewProps> = ({
  documents,
  onFilesUploaded,
  onRemoveDocument,
  onOpenInWorkspace,
  onInspectDocument,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('date');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = documents.filter((doc) => {
      if (formatFilter !== 'ALL' && doc.fileType !== formatFilter) {
        return false;
      }
      if (!q) return true;
      return (
        doc.name.toLowerCase().includes(q) ||
        doc.authors.toLowerCase().includes(q) ||
        doc.domain.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'pages') return b.pages - a.pages;
      return b.uploadedTimestamp - a.uploadedTimestamp;
    });
  }, [documents, searchQuery, formatFilter, sortBy]);

  const handleDelete = async (docId: string) => {
    setDeletingId(docId);
    setActionError(null);
    try {
      await onRemoveDocument(docId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete document.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const formats: FormatFilter[] = ['ALL', 'PDF', 'DOCX', 'MD', 'TXT'];

  const renderDocSubtext = (doc: ResearchDocument) => {
    if (doc.extractionStatus === 'failed') {
      return doc.extractionNote || 'Extraction failed — re-upload required';
    }
    if (doc.extractionStatus === 'ocr_applied') {
      return `OCR on ${doc.ocrPages.length} page${
        doc.ocrPages.length === 1 ? '' : 's'
      } · ${doc.fileSize}`;
    }
    if (doc.extractionStatus === 'partial') {
      return `${doc.pages - doc.failedPages.length}/${doc.pages} pages readable · ${doc.fileSize}`;
    }
    return `${doc.authors} · ${doc.fileSize}`;
  };

  return (
    <div className="flex-1 overflow-y-auto bg-cloud-atmosphere">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-9 space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#17152D]/12 pb-5">
          <div>
            <h1 className="font-display text-3xl sm:text-[34px] text-[#17152D]">
              Document Library
            </h1>
            <p className="text-sm text-[#443F63] mt-1">
              Manage uploaded papers, inspect extraction and OCR status, and
              launch grounded research sessions.
            </p>
          </div>
          <div className="text-xs text-[#5C587A] font-mono tabular-nums">
            {filteredDocuments.length} of {documents.length} documents shown
          </div>
        </div>

        <UploadDropzone onFilesUploaded={onFilesUploaded} compact />

        {actionError && (
          <div
            role="alert"
            className="px-4 py-3 rounded-md bg-[#FDF1F2] border border-[#E7C2C8] text-xs font-medium text-[#8C2D3D]"
          >
            {actionError}
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#6B678E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, author, or domain..."
                className="w-full pl-9 pr-3 py-2 rounded-md bg-[#FFFFFF] border border-[#17152D]/14 text-sm text-[#17152D] placeholder:text-[#7E7A9D] focus:outline-none focus:border-[#4E9994] focus:ring-2 focus:ring-[#4E9994]/18 transition-all"
              />
            </div>

            <div
              role="group"
              aria-label="Filter by file type"
              className="inline-flex items-center gap-1 p-1 rounded-md bg-[#EAE5F4] border border-[#17152D]/10"
            >
              {formats.map((fmt) => {
                const active = formatFilter === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormatFilter(fmt)}
                    className={`relative px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'text-[#FFFFFF]'
                        : 'text-[#443F63] hover:text-[#17152D]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="libraryFormatFilter"
                        transition={{ duration: 0.18, ease: OBSERVATORY_EASE }}
                        className="absolute inset-0 rounded bg-linear-to-r from-[#17152D] to-[#48417F]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">
                      {fmt === 'ALL' ? 'All' : fmt}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#5C587A]" />
            <label htmlFor="library-sort" className="text-xs text-[#443F63]">
              Sort by
            </label>
            <select
              id="library-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="px-3 py-1.5 rounded-md bg-[#FFFFFF] border border-[#17152D]/14 text-xs font-medium text-[#17152D] focus:outline-none focus:border-[#4E9994]"
            >
              <option value="date">Upload Date (Newest)</option>
              <option value="name">Document Name (A–Z)</option>
              <option value="pages">Page Count</option>
            </select>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {documents.length === 0 ? (
            <motion.div
              key="empty-library"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.25, ease: OBSERVATORY_EASE }}
              className="py-16 px-6 text-center space-y-4 border-t border-[#17152D]/12"
            >
              <EmptyStateIllustration variant="library" />
              <div className="space-y-1.5">
                <h2 className="font-display text-xl text-[#17152D]">
                  Your Document Library is empty
                </h2>
                <p className="text-sm text-[#443F63] max-w-md mx-auto leading-relaxed">
                  Upload a PDF, DOCX, Markdown, or text file above to store it
                  in your private account library.
                </p>
              </div>
            </motion.div>
          ) : filteredDocuments.length === 0 ? (
            <motion.div
              key="empty-filter"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.22, ease: OBSERVATORY_EASE }}
              className="py-12 px-6 text-center space-y-3 border-t border-[#17152D]/12"
            >
              <EmptyStateIllustration variant="search" />
              <p className="text-sm text-[#443F63]">
                No documents match your current search or file type filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFormatFilter('ALL');
                }}
                className="px-3.5 py-1.5 rounded-md bg-[#EAE5F4] hover:bg-[#DFD8EE] text-xs font-semibold text-[#17152D] transition-colors"
              >
                Reset filters
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="populated-library"
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.22 }}
              className="rounded-xl border border-[#17152D]/12 bg-[#FFFFFF]/92 overflow-hidden shadow-[0_10px_28px_-18px_rgba(23,21,45,0.16)]"
            >
              {/* Desktop / Tablet Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#17152D]/12 bg-[#ECE8F5] text-xs font-semibold text-[#443F63]">
                      <th className="py-3.5 pl-5 pr-3">Document</th>
                      <th className="py-3.5 px-3 whitespace-nowrap">Type</th>
                      <th className="py-3.5 px-3 whitespace-nowrap">Status</th>
                      <th className="py-3.5 px-3 whitespace-nowrap text-right">
                        Pages · Passages
                      </th>
                      <th className="py-3.5 px-3 whitespace-nowrap text-right">
                        Uploaded
                      </th>
                      <th className="py-3.5 pl-3 pr-5 whitespace-nowrap text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#17152D]/8">
                    {filteredDocuments.map((doc, idx) => (
                      <motion.tr
                        key={doc.id}
                        initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.22,
                          delay: Math.min(idx * 0.03, 0.18),
                          ease: OBSERVATORY_EASE,
                        }}
                        className="hover:bg-[#F6F4FB] transition-colors"
                      >
                        <td className="py-3.5 pl-5 pr-3 max-w-md">
                          <div className="flex items-start gap-3">
                            <div className="w-8 h-8 rounded-md bg-[#ECE8F5] flex items-center justify-center text-[#48417F] shrink-0 mt-0.5">
                              <FileText className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onInspectDocument(doc.id)}
                                className="text-left text-[13.5px] font-semibold text-[#17152D] hover:text-[#2C6B67] transition-colors line-clamp-1"
                              >
                                {doc.name}
                              </button>
                              <div className="text-xs text-[#5C587A] mt-0.5 truncate">
                                {renderDocSubtext(doc)}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className="font-mono text-xs font-semibold text-[#48417F]">
                            {doc.fileType}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {renderStatusBadge(doc)}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs text-[#443F63] tabular-nums text-right whitespace-nowrap">
                          {doc.pages}p · {doc.excerpts.length} chunks
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs text-[#5C587A] tabular-nums text-right whitespace-nowrap">
                          {doc.uploadDate}
                        </td>
                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onInspectDocument(doc.id)}
                              aria-label={`Inspect ${doc.name}`}
                              className="p-1.5 rounded text-[#5C587A] hover:text-[#17152D] hover:bg-[#EAE5F4] transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={doc.extractionStatus === 'failed'}
                              onClick={() => onOpenInWorkspace(doc.id)}
                              className="px-3 py-1 rounded border border-[#B4D8D5] bg-[#E8F4F3] hover:bg-[#D7ECEA] disabled:opacity-45 text-xs font-semibold text-[#275C58] transition-colors"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === doc.id}
                              onClick={() => void handleDelete(doc.id)}
                              aria-label={`Remove ${doc.name}`}
                              className="p-1.5 rounded text-[#6B678E] hover:text-[#8C2D3D] hover:bg-[#FDF1F2] disabled:opacity-45 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-[#17152D]/10">
                {filteredDocuments.map((doc) => (
                  <div key={doc.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onInspectDocument(doc.id)}
                          className="text-left text-sm font-semibold text-[#17152D] hover:text-[#2C6B67] line-clamp-2"
                        >
                          {doc.name}
                        </button>
                        <p className="text-xs text-[#5C587A] mt-1">
                          {renderDocSubtext(doc)}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-semibold text-[#48417F] shrink-0">
                        {doc.fileType}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {renderStatusBadge(doc)}
                        <span className="text-xs font-mono tabular-nums text-[#5C587A]">
                          {doc.pages}p · {doc.uploadDate}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectDocument(doc.id)}
                          aria-label={`Inspect ${doc.name}`}
                          className="p-2 rounded text-[#5C587A] hover:text-[#17152D] hover:bg-[#EAE5F4]"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={doc.extractionStatus === 'failed'}
                          onClick={() => onOpenInWorkspace(doc.id)}
                          className="px-3 py-1.5 rounded border border-[#B4D8D5] bg-[#E8F4F3] disabled:opacity-45 text-xs font-semibold text-[#275C58]"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === doc.id}
                          onClick={() => void handleDelete(doc.id)}
                          aria-label={`Remove ${doc.name}`}
                          className="p-2 rounded text-[#6B678E] hover:text-[#8C2D3D] hover:bg-[#FDF1F2] disabled:opacity-45"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
