import { AlertTriangle, CheckCircle2, FileUp, Loader2 } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useRef, useState } from 'react';
import { UploadResult } from '../types/research';
import { OBSERVATORY_EASE } from './ObservatoryMotion';

interface UploadDropzoneProps {
  onFilesUploaded: (files: File[]) => Promise<UploadResult>;
  compact?: boolean;
}

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({
  onFilesUploaded,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<{
    kind: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const reducedMotion = useReducedMotion();

  const processFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || uploading) return;
    const files = Array.from(fileList);

    setUploading(true);
    setNotice(null);

    try {
      const { documents: created, duplicates } = await onFilesUploaded(files);
      const failedCount = created.filter(
        (d) => d.extractionStatus === 'failed'
      ).length;
      const ocrDocs = created.filter((d) => d.ocrPages.length > 0);
      const totalOcrPages = ocrDocs.reduce(
        (sum, d) => sum + d.ocrPages.length,
        0
      );

      if (created.length === 0 && duplicates.length > 0) {
        const names = duplicates.map((d) => `"${d.name}"`).join(', ');
        setNotice({
          kind: 'warning',
          text:
            duplicates.length === 1
              ? `Skipped duplicate: ${names} is already in your library.`
              : `Skipped ${duplicates.length} duplicate files already in your library (${names}).`,
        });
      } else if (failedCount === created.length && created.length > 0) {
        setNotice({
          kind: 'error',
          text:
            created[0]?.extractionNote ||
            'Extraction failed: no readable text could be recovered from the uploaded file(s).',
        });
      } else if (failedCount > 0) {
        setNotice({
          kind: 'warning',
          text: `Indexed ${created.length - failedCount} file(s); ${failedCount} failed text extraction${
            duplicates.length > 0
              ? `; skipped ${duplicates.length} duplicate(s)`
              : ''
          }.`,
        });
      } else if (duplicates.length > 0) {
        setNotice({
          kind: 'warning',
          text: `Indexed ${created.length} file(s); skipped ${duplicates.length} duplicate(s) already in your library.`,
        });
      } else if (totalOcrPages > 0) {
        setNotice({
          kind: 'success',
          text: `Indexed ${created.length} file(s) with local OCR applied to ${totalOcrPages} scanned page${
            totalOcrPages === 1 ? '' : 's'
          }.`,
        });
      } else {
        const totalPages = created.reduce((sum, d) => sum + d.pages, 0);
        setNotice({
          kind: 'success',
          text: `Extracted and verified ${created.length} file${
            created.length === 1 ? '' : 's'
          } (${totalPages} page${totalPages === 1 ? '' : 's'}).`,
        });
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to upload documents.',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void processFiles(e.dataTransfer.files);
      }}
      className={`relative overflow-hidden rounded-xl border transition-all duration-200 ${
        isDragging
          ? 'border-[#4E9994] bg-linear-to-r from-[#E6F2F1] via-[#FFFFFF] to-[#EAE7F8] shadow-[0_14px_34px_-16px_rgba(78,153,148,0.4)]'
          : 'border-[#48417F]/20 bg-linear-to-r from-[#FFFFFF] via-[#FAF9FD] to-[#EEF2F7] hover:border-[#7779C9]/65'
      } ${compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.doc,.md,.txt,.csv"
        onChange={(e) => {
          void processFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-linear-to-br from-[#17152D] to-[#48417F] flex items-center justify-center text-[#FFFFFF] shrink-0 shadow-xs">
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#7BC5C0]" />
            ) : (
              <FileUp className="w-4 h-4 text-[#7BC5C0]" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg text-[#17152D]">
              Ingest manuscripts & notes
            </h2>
            <p className="text-[13.5px] text-[#443F63] mt-0.5 max-w-xl leading-relaxed">
              {uploading
                ? 'Extracting text page by page, validating readability, and applying OCR where needed...'
                : 'Drag and drop PDF, DOCX, Markdown, or text files. Passages are parsed and embedded locally under your account.'}
            </p>
            <AnimatePresence>
              {notice && (
                <motion.p
                  initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: 0.2, ease: OBSERVATORY_EASE }}
                  role="status"
                  className={`mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-xs font-medium ${
                    notice.kind === 'success'
                      ? 'bg-[#E8F4F3] border-[#B4D8D5] text-[#275C58]'
                      : notice.kind === 'warning'
                      ? 'bg-[#FAF2E8] border-[#E3CCB2] text-[#7D5122]'
                      : 'bg-[#FDF1F2] border-[#E7C2C8] text-[#8C2D3D]'
                  }`}
                >
                  {notice.kind === 'success' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{notice.text}</span>
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-linear-to-r from-[#4E9994] to-[#466E8C] hover:from-[#438782] hover:to-[#3D607B] disabled:opacity-60 text-[#FFFFFF] text-xs font-semibold transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#17152D]"
          >
            <span>{uploading ? 'Processing File...' : 'Browse Files'}</span>
          </button>
        </div>
      </div>

      {uploading && (
        <div className="absolute bottom-0 inset-x-0 h-0.5 bg-[#E5E0F0] overflow-hidden">
          <motion.div
            className="h-full w-1/3 bg-linear-to-r from-[#4E9994] to-[#7779C9]"
            initial={{ x: '-100%' }}
            animate={{ x: '340%' }}
            transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
          />
        </div>
      )}
    </div>
  );
};
