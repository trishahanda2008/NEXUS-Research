import { ArrowRight, FileText, RefreshCw, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useState } from 'react';
import { ResearchDocument, UploadResult } from '../types/research';
import { renderStatusBadge } from './DocumentLibraryView';
import { OBSERVATORY_EASE } from './ObservatoryMotion';
import { UploadDropzone } from './UploadDropzone';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onFilesUploaded: (files: File[]) => Promise<UploadResult>;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  onFilesUploaded,
}) => {
  const reducedMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-modal-title"
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-[#17152D]/55 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: OBSERVATORY_EASE }}
            className="relative z-10 w-full max-w-xl rounded-xl bg-[#F3F0F8] border border-[#17152D]/14 shadow-[0_24px_60px_-14px_rgba(23,21,45,0.4)] p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#17152D]/10">
              <div>
                <div className="text-xs font-mono text-[#48417F]">
                  Corpus Ingestion
                </div>
                <h2
                  id="upload-modal-title"
                  className="font-display text-2xl text-[#17152D]"
                >
                  Add Papers to Library
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close upload dialog"
                className="p-1.5 rounded-md text-[#443F63] hover:text-[#17152D] hover:bg-[#17152D]/8 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <UploadDropzone onFilesUploaded={onFilesUploaded} />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md border border-[#17152D]/16 bg-[#FFFFFF] text-xs font-semibold text-[#17152D] hover:bg-[#EAE6F4] transition-colors"
              >
                Done
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

interface DocumentInspectorDrawerProps {
  document: ResearchDocument | null;
  onClose: () => void;
  onOpenInWorkspace: (docId: string) => void;
  onRetryOcr?: (docId: string) => Promise<void>;
}

export const DocumentInspectorDrawer: React.FC<
  DocumentInspectorDrawerProps
> = ({ document, onClose, onOpenInWorkspace, onRetryOcr }) => {
  const reducedMotion = useReducedMotion();
  const [retryingOcr, setRetryingOcr] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const handleRetry = async () => {
    if (!document || !onRetryOcr || retryingOcr) return;
    setRetryingOcr(true);
    setOcrError(null);
    try {
      await onRetryOcr(document.id);
    } catch (err) {
      setOcrError(
        err instanceof Error ? err.message : 'Unable to retry OCR right now.'
      );
    } finally {
      setRetryingOcr(false);
    }
  };

  return (
    <AnimatePresence>
      {document && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Document details"
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-[#17152D]/55 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            initial={reducedMotion ? false : { x: 32, opacity: 0.9 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reducedMotion ? undefined : { x: 32, opacity: 0 }}
            transition={{ duration: 0.24, ease: OBSERVATORY_EASE }}
            className="relative z-10 w-full max-w-md h-full bg-[#F3F0F8] border-l border-[#17152D]/14 shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 bg-observatory-dome text-[#F3F0F8] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-8 h-8 rounded-md bg-[#FFFFFF]/12 border border-[#FFFFFF]/18 text-[#7BC5C0] flex items-center justify-center shrink-0 mt-0.5">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-lg text-[#FFFFFF] leading-snug">
                    {document.name}
                  </h2>
                  <p className="text-xs text-[#C8C4E3] mt-1 font-mono tabular-nums">
                    {document.fileType} · {document.pages} pages ·{' '}
                    {document.fileSize} · {document.uploadDate}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close inspector"
                className="p-1.5 rounded-md text-[#C8C4E3] hover:text-[#FFFFFF] hover:bg-[#FFFFFF]/12 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              <div className="pb-4 border-b border-[#17152D]/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#17152D]">
                    Extraction Provenance
                  </span>
                  {renderStatusBadge(document)}
                </div>
                {document.extractionNote && (
                  <p className="text-xs text-[#443F63] leading-relaxed">
                    {document.extractionNote}
                  </p>
                )}
                <p className="text-xs font-mono tabular-nums text-[#2C6B67]">
                  Indexed pages: {document.indexedPagesCount ?? Math.max(0, document.pages - document.failedPages.length)} / {document.pages}
                </p>
                {document.ocrPages.length > 0 && (
                  <p className="text-xs font-mono text-[#48417F]">
                    OCR pages: {document.ocrPages.join(', ')}
                  </p>
                )}
                {document.failedPages.length > 0 && (
                  <p className="text-xs font-mono text-[#8C2D3D]">
                    Unreadable pages: {document.failedPages.join(', ')}
                  </p>
                )}
                {document.missingPages && document.missingPages.length > 0 && (
                  <p className="text-xs font-mono text-[#8C2D3D]">
                    Missing chunks: {document.missingPages.join(', ')}
                  </p>
                )}
                {document.unindexedPages && document.unindexedPages.length > 0 && (
                  <p className="text-xs font-mono text-[#8C2D3D]">
                    Incomplete vector index: {document.unindexedPages.join(', ')}
                  </p>
                )}
                {ocrError && (
                  <p className="text-xs text-[#8C2D3D] font-medium">
                    {ocrError}
                  </p>
                )}
                {onRetryOcr &&
                  document.fileType === 'PDF' &&
                  (document.failedPages.length > 0 ||
                    document.extractionStatus === 'partial' ||
                    document.extractionStatus === 'failed') && (
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={retryingOcr}
                        onClick={() => void handleRetry()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#B4D8D5] bg-[#E8F4F3] hover:bg-[#D7ECEA] disabled:opacity-50 text-xs font-semibold text-[#275C58] transition-colors"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            retryingOcr ? 'animate-spin' : ''
                          }`}
                        />
                        <span>
                          {retryingOcr ? 'Retrying OCR...' : 'Retry OCR'}
                        </span>
                      </button>
                    </div>
                  )}
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-[#48417F]">
                  Opening Summary
                </h3>
                <p className="text-[13.5px] leading-relaxed text-[#322E4D]">
                  {document.abstract}
                </p>
              </div>

              {document.excerpts.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-[#48417F] font-mono tabular-nums">
                    Indexed passages · {document.excerpts.length} across{' '}
                    {document.pages} pages
                  </h3>
                  <div className="divide-y divide-[#17152D]/10">
                    {document.excerpts.slice(0, 12).map((exc) => (
                      <div key={exc.id} className="py-3.5 space-y-1.5">
                        <div className="font-mono text-xs font-medium text-[#2C6B67] tabular-nums">
                          p. {exc.page} · {exc.section}
                        </div>
                        <p className="text-[13px] text-[#322E4D] leading-relaxed">
                          "{exc.text}"
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-[#17152D]/10 bg-[#FFFFFF] flex justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-md border border-[#17152D]/14 bg-[#F3F0F8] hover:bg-[#E7E2F2] text-xs font-semibold text-[#17152D] transition-colors"
              >
                Close
              </button>
              <button
                type="button"
                disabled={document.extractionStatus === 'failed'}
                onClick={() => {
                  onOpenInWorkspace(document.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-linear-to-r from-[#4E9994] to-[#48417F] hover:opacity-95 disabled:opacity-45 text-[#FFFFFF] text-xs font-semibold transition-opacity"
              >
                <span>Open in Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
