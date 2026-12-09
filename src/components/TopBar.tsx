import { Download, Menu, Upload } from 'lucide-react';
import React from 'react';
import { NavView } from '../types/research';

interface TopBarProps {
  activeView: NavView;
  sessionTitle?: string;
  onOpenMobileMenu: () => void;
  onTriggerUpload: () => void;
  onExportSession?: () => void;
  canExport?: boolean;
}

const VIEW_LABELS: Record<NavView, string> = {
  dashboard: 'Overview',
  workspace: 'Research Workspace',
  library: 'Document Library',
  history: 'Research History',
  settings: 'Settings',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  sessionTitle,
  onOpenMobileMenu,
  onTriggerUpload,
  onExportSession,
  canExport = false,
}) => {
  const viewLabel = VIEW_LABELS[activeView];

  return (
    <header className="h-15 px-4 sm:px-7 border-b border-[#17152D]/10 bg-[#F3F0F8]/88 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
      {/* Left: Mobile Menu + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 rounded-md text-[#17152D] hover:bg-[#17152D]/8 transition-colors"
        >
          <Menu className="w-4 h-4" />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-sm min-w-0"
        >
          <span className="text-[#5C587A] font-medium whitespace-nowrap shrink-0">
            {viewLabel}
          </span>
          {activeView === 'workspace' && sessionTitle && (
            <>
              <span className="text-[#7779C9] font-mono" aria-hidden="true">
                /
              </span>
              <span className="text-[#17152D] font-semibold truncate max-w-[180px] sm:max-w-[380px]">
                {sessionTitle}
              </span>
            </>
          )}
        </nav>
      </div>

      {/* Right: Single-Line Actions */}
      <div className="flex items-center gap-2.5 shrink-0">
        {activeView === 'workspace' && canExport && onExportSession && (
          <button
            type="button"
            onClick={onExportSession}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#17152D]/15 bg-[#FFFFFF]/85 hover:bg-[#FFFFFF] text-[#17152D] text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#2C6B67]" />
            <span>Export Notes</span>
          </button>
        )}

        <button
          type="button"
          onClick={onTriggerUpload}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-linear-to-r from-[#17152D] to-[#3B356B] hover:from-[#211E42] hover:to-[#48417F] text-[#FFFFFF] text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] shadow-[0_6px_16px_-8px_rgba(23,21,45,0.5)]"
        >
          <Upload className="w-3.5 h-3.5 text-[#7BC5C0]" />
          <span>Upload Paper</span>
        </button>
      </div>
    </header>
  );
};
