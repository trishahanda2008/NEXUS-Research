import {
  FolderOpen,
  History,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import React from 'react';
import {
  NavView,
  ResearchDocument,
  ResearchSession,
} from '../types/research';
import { NexusLogoMark } from './NexusMark';
import { OBSERVATORY_EASE } from './ObservatoryMotion';

interface SidebarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  onNewResearch: () => void;
  sessions: ResearchSession[];
  activeSessionId: string;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  documents: ResearchDocument[];
  researcherName: string;
  userEmail: string;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  onNewResearch,
  sessions,
  activeSessionId,
  onSelectSession,
  onDeleteSession,
  documents,
  researcherName,
  userEmail,
  onLogout,
  mobileOpen,
  onCloseMobile,
}) => {
  const initials =
    researcherName
      .split(' ')
      .filter((p) => p && !p.endsWith('.'))
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'NR';

  const navItems: Array<{
    id: NavView;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    {
      id: 'dashboard',
      label: 'Overview',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'workspace',
      label: 'Research Workspace',
      icon: <MessageSquareText className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'library',
      label: 'Document Library',
      icon: <FolderOpen className="w-4 h-4 shrink-0" />,
      count: documents.length,
    },
    {
      id: 'history',
      label: 'Research History',
      icon: <History className="w-4 h-4 shrink-0" />,
      count: sessions.length,
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-4 h-4 shrink-0" />,
    },
  ];

  const sidebarContent = (
    <aside className="flex flex-col h-full w-[264px] bg-observatory-rail border-r border-[#FFFFFF]/10 select-none text-[#F3F0F8]">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 h-15 border-b border-[#FFFFFF]/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectView('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] rounded-md py-1"
        >
          <NexusLogoMark tone="light" />
          <span className="font-display text-[17px] tracking-tight text-[#F3F0F8] whitespace-nowrap shrink-0">
            NEXUS Research
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-[#C5C1E2] hover:text-[#FFFFFF] hover:bg-[#FFFFFF]/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Action */}
      <div className="px-3.5 pt-4 pb-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewResearch();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-linear-to-r from-[#4E9994] to-[#566CA8] hover:from-[#438782] hover:to-[#4B609A] text-[#FFFFFF] text-[13px] font-semibold transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7779C9] whitespace-nowrap shadow-[0_8px_20px_-8px_rgba(78,153,148,0.55)]"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>New Research</span>
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Main navigation" className="px-3 space-y-1 shrink-0">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              className={`relative w-full flex items-center justify-between px-3 py-2 rounded-md text-[13.5px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] ${
                isActive
                  ? 'text-[#FFFFFF]'
                  : 'text-[#C5C1E2] hover:text-[#FFFFFF] hover:bg-[#FFFFFF]/6'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="sidebarNavIndicator"
                  transition={{ duration: 0.2, ease: OBSERVATORY_EASE }}
                  className="absolute inset-0 rounded-md bg-linear-to-r from-[#FFFFFF]/14 to-[#4E9994]/18 border border-[#FFFFFF]/12"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                <span
                  className={isActive ? 'text-[#7BC5C0]' : 'text-[#8F8BB6]'}
                >
                  {item.icon}
                </span>
                <span className="whitespace-nowrap truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span
                  className={`relative z-10 text-[11.5px] font-mono tabular-nums shrink-0 ${
                    isActive ? 'text-[#7BC5C0]' : 'text-[#9793BC]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Scrollable Recent Sessions */}
      <div className="flex-1 overflow-y-auto px-3.5 pt-6 pb-3">
        <div className="flex items-center justify-between px-2 mb-2 pb-1.5 border-b border-[#FFFFFF]/10">
          <span className="text-xs font-medium text-[#A9A5CC]">
            Recent Sessions
          </span>
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onSelectView('history');
                onCloseMobile();
              }}
              className="text-xs font-semibold text-[#7BC5C0] hover:text-[#FFFFFF] transition-colors whitespace-nowrap"
            >
              All
            </button>
          )}
        </div>

        {sessions.length === 0 ? (
          <p className="px-2 py-2 text-xs text-[#9D99C2] leading-relaxed">
            No sessions yet. Start a new research session above.
          </p>
        ) : (
          <ul className="space-y-1">
            {sessions.slice(0, 8).map((session) => {
              const isSelected =
                activeView === 'workspace' && session.id === activeSessionId;
              return (
                <li
                  key={session.id}
                  className="group relative flex items-center"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSession(session.id);
                      onCloseMobile();
                    }}
                    className={`w-full text-left px-3 py-2 pr-8 rounded-md transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] ${
                      isSelected
                        ? 'bg-[#FFFFFF]/12 text-[#FFFFFF] border border-[#7BC5C0]/30'
                        : 'text-[#C8C4E3] hover:text-[#FFFFFF] hover:bg-[#FFFFFF]/6 border border-transparent'
                    }`}
                  >
                    <div className="text-[13px] font-medium truncate">
                      {session.title}
                    </div>
                    <div className="text-[11px] font-mono text-[#9793BC] mt-0.5 truncate tabular-nums">
                      {session.selectedDocumentIds.length} src ·{' '}
                      {session.updatedAt}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    aria-label={`Delete session ${session.title}`}
                    className="absolute right-1.5 p-1 rounded text-[#9793BC] hover:text-[#FCA5A5] hover:bg-[#FFFFFF]/10 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Bottom Account Profile & Logout */}
      <div className="px-3.5 py-3 border-t border-[#FFFFFF]/10 shrink-0 bg-[#121024]/60">
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-linear-to-br from-[#48417F] to-[#4E9994] flex items-center justify-center font-mono text-xs font-semibold text-[#FFFFFF] shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[#F3F0F8] truncate">
                {researcherName}
              </div>
              <div className="text-[11px] font-mono text-[#A6A2C9] truncate">
                {userEmail}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onLogout();
              onCloseMobile();
            }}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 rounded text-[#A6A2C9] hover:text-[#FFFFFF] hover:bg-[#FFFFFF]/10 transition-colors shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{sidebarContent}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#17152D]/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-2xl">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
