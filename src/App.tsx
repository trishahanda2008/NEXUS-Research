import { Loader2 } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { DocumentLibraryView } from './components/DocumentLibraryView';
import { LandingPage } from './components/LandingPage';
import { OBSERVATORY_EASE } from './components/ObservatoryMotion';
import { ResearchHistoryView } from './components/ResearchHistoryView';
import { ResearchWorkspaceView } from './components/ResearchWorkspaceView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import {
  DocumentInspectorDrawer,
  UploadModal,
} from './components/WorkspaceOverlays';
import { api } from './lib/api';
import {
  AuthUser,
  NavView,
  QUICK_ACTION_PROMPTS,
  ResearchDocument,
  ResearchMode,
  ResearchSession,
  UploadResult,
  WorkspaceSettings,
} from './types/research';

type PublicRoute = 'landing' | 'login' | 'register';

const FALLBACK_SETTINGS: WorkspaceSettings = {
  researcherName: '',
  organization: 'Independent Researcher',
  citationStyle: 'IEEE',
  synthesisDepth: 'Balanced',
  includePageReferences: true,
  ocrScannedPdfs: true,
  extractTablesAutomatically: true,
  defaultMode: 'ask',
};

function getInitialPublicRoute(): PublicRoute {
  const path = window.location.pathname;
  if (path === '/login') return 'login';
  if (path === '/signup' || path === '/register') return 'register';
  return 'landing';
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [publicRoute, setPublicRoute] = useState<PublicRoute>(
    getInitialPublicRoute
  );

  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [documents, setDocuments] = useState<ResearchDocument[]>([]);
  const [sessions, setSessions] = useState<ResearchSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [settings, setSettings] = useState<WorkspaceSettings>(FALLBACK_SETTINGS);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [inspectedDocId, setInspectedDocId] = useState<string | null>(null);
  const [prefilledPrompt, setPrefilledPrompt] = useState<string | undefined>(
    undefined
  );

  const hydrateWorkspace = useCallback(
    async (
      authenticatedUser: AuthUser,
      options?: { authMode?: 'login' | 'register' }
    ) => {
      const [docsRes, sessRes, settingsRes] = await Promise.all([
        api.listDocuments(),
        api.listSessions(),
        api.getSettings(),
      ]);
      setUser(authenticatedUser);
      setDocuments(docsRes.documents);
      setSessions(sessRes.sessions);
      setActiveSessionId(sessRes.sessions[0]?.id || '');
      setSettings(settingsRes.settings);
      const shouldOpenWorkspace =
        sessRes.sessions.length > 0 || options?.authMode === 'login';
      setActiveView(shouldOpenWorkspace ? 'workspace' : 'dashboard');
      if (
        window.location.pathname === '/login' ||
        window.location.pathname === '/signup' ||
        window.location.pathname === '/register' ||
        window.location.pathname === '/'
      ) {
        window.history.replaceState(null, '', '/dashboard');
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    api
      .me()
      .then(async ({ user: me }) => {
        if (!active) return;
        await hydrateWorkspace(me);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
        if (window.location.pathname === '/dashboard') {
          window.history.replaceState(null, '', '/');
          setPublicRoute('landing');
        }
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });

    const onPopState = () => {
      setPublicRoute(getInitialPublicRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      active = false;
      window.removeEventListener('popstate', onPopState);
    };
  }, [hydrateWorkspace]);

  const navigatePublic = useCallback((route: PublicRoute) => {
    setPublicRoute(route);
    const nextPath =
      route === 'login' ? '/login' : route === 'register' ? '/signup' : '/';
    window.history.pushState(null, '', nextPath);
  }, []);

  const handleAuthenticated = useCallback(
    async (authedUser: AuthUser, authMode: 'login' | 'register') => {
      await hydrateWorkspace(authedUser, { authMode });
    },
    [hydrateWorkspace]
  );

  const handleLogout = useCallback(async () => {
    await api.logout().catch(() => {});
    setUser(null);
    setDocuments([]);
    setSessions([]);
    setActiveSessionId('');
    setSettings(FALLBACK_SETTINGS);
    setInspectedDocId(null);
    setUploadModalOpen(false);
    setPrefilledPrompt(undefined);
    setMobileMenuOpen(false);
    setActiveView('dashboard');
    navigatePublic('landing');
  }, [navigatePublic]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0] || null;

  const inspectedDocument =
    documents.find((d) => d.id === inspectedDocId) || null;

  const handleFilesUploaded = useCallback(
    async (files: File[]): Promise<UploadResult> => {
      const { documents: createdDocs, duplicates = [] } =
        await api.uploadFiles(files);
      if (createdDocs.length > 0) {
        setDocuments((prev) => [...createdDocs, ...prev]);
      }
      return { documents: createdDocs, duplicates };
    },
    []
  );

  const handleRemoveDocument = useCallback(
    async (docId: string) => {
      await api.deleteDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setSessions((prev) =>
        prev.map((s) => ({
          ...s,
          selectedDocumentIds: s.selectedDocumentIds.filter((id) => id !== docId),
        }))
      );
      setInspectedDocId((curr) => (curr === docId ? null : curr));
    },
    []
  );

  const handleRetryDocumentOcr = useCallback(async (docId: string) => {
    const { document: updated } = await api.retryDocumentOcr(docId);
    if (updated) {
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
    }
  }, []);

  const createSession = useCallback(
    async (
      title: string,
      mode: ResearchMode,
      selectedDocIds: string[],
      prompt?: string
    ) => {
      const { session: created } = await api.createSession({
        title,
        mode,
        selectedDocumentIds: selectedDocIds,
      });
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created.id);
      setPrefilledPrompt(prompt);
      setActiveView('workspace');
    },
    []
  );

  const handleNewResearch = useCallback(async () => {
    const defaultDocs = documents.slice(0, 2).map((d) => d.id);
    await createSession(
      'New Research Session',
      settings.defaultMode,
      defaultDocs
    );
  }, [createSession, documents, settings.defaultMode]);

  const handleQuickAction = useCallback(
    async (mode: ResearchMode) => {
      const modeTitleMap: Record<ResearchMode, string> = {
        ask: 'Cross-Paper Inquiry',
        compare: 'Comparative Synthesis',
        summary: 'Executive Literature Summary',
        insights: 'Key Findings Extraction',
      };
      const count = mode === 'compare' ? 3 : 2;
      const selectedIds = documents.slice(0, count).map((d) => d.id);
      await createSession(
        modeTitleMap[mode],
        mode,
        selectedIds,
        selectedIds.length > 0 ? QUICK_ACTION_PROMPTS[mode] : undefined
      );
    },
    [createSession, documents]
  );

  const handleOpenDocumentInWorkspace = useCallback(
    async (docId: string) => {
      const doc = documents.find((d) => d.id === docId);
      const cleanName = doc
        ? doc.name.replace(/\.(pdf|docx|md|txt)$/i, '')
        : 'Document Analysis';
      const title =
        cleanName.length > 42 ? `${cleanName.slice(0, 40)}...` : cleanName;
      await createSession(
        title,
        settings.defaultMode,
        [docId],
        `Summarize the primary objectives and key passages of "${
          doc?.name || 'this document'
        }".`
      );
    },
    [createSession, documents, settings.defaultMode]
  );

  const handleSelectSession = useCallback((sessionId: string) => {
    setActiveSessionId(sessionId);
    setPrefilledPrompt(undefined);
    setActiveView('workspace');
  }, []);

  const handleDeleteSession = useCallback(
    async (sessionId: string) => {
      await api.deleteSession(sessionId);
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== sessionId);
        if (activeSessionId === sessionId) {
          setActiveSessionId(remaining[0]?.id || '');
        }
        return remaining;
      });
    },
    [activeSessionId]
  );

  const handleUpdateSessionDocs = useCallback(
    async (sessionId: string, docIds: string[]) => {
      const res = await api.updateSession(sessionId, {
        selectedDocumentIds: docIds,
      });
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? { ...s, selectedDocumentIds: res.selectedDocumentIds }
            : s
        )
      );
    },
    []
  );

  const handleUpdateSessionMode = useCallback(
    async (sessionId: string, mode: ResearchMode) => {
      const res = await api.updateSession(sessionId, { mode });
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, mode: res.mode } : s))
      );
    },
    []
  );

  const handleSubmitQuery = useCallback(
    async (
      sessionId: string,
      query: string,
      mode: ResearchMode,
      readingMode?: 'rag' | 'page_by_page'
    ) => {
      const { entry, sessionMeta } = await api.runSessionQuery(sessionId, {
        query,
        mode,
        readingMode,
      });
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                title: sessionMeta.title,
                updatedAt: sessionMeta.updatedAt,
                mode: sessionMeta.mode,
                entries: [...s.entries, entry],
              }
            : s
        )
      );
    },
    []
  );

  const handleUpdateSettings = useCallback(async (next: WorkspaceSettings) => {
    setSettings(next);
    const { settings: saved } = await api.updateSettings(next);
    setSettings(saved);
    setUser((prev) =>
      prev ? { ...prev, name: saved.researcherName } : prev
    );
  }, []);

  const handleClearWorkspaceData = useCallback(async () => {
    await api.clearWorkspace();
    setDocuments([]);
    setSessions([]);
    setActiveSessionId('');
    setInspectedDocId(null);
    setActiveView('dashboard');
  }, []);

  const exportSessionMarkdown = useCallback((target: ResearchSession) => {
    if (target.entries.length === 0) return;
    const lines: string[] = [
      `# ${target.title}`,
      `Updated: ${target.updatedAt}`,
      '',
    ];

    for (const entry of target.entries) {
      lines.push(`## Query: ${entry.query}`, '');
      lines.push(entry.summaryLead, '');
      for (const sec of entry.sections) {
        if (sec.heading) lines.push(`### ${sec.heading}`);
        if (sec.paragraphs) lines.push(...sec.paragraphs, '');
        if (sec.bullets) {
          for (const b of sec.bullets) {
            lines.push(`- **${b.title}**: ${b.detail}`);
          }
          lines.push('');
        }
      }
      if (entry.citations.length > 0) {
        lines.push('### References');
        for (const c of entry.citations) {
          lines.push(
            `[${c.index}] ${c.documentName} (${c.section}, p. ${c.page}): "${c.excerpt}"`
          );
        }
        lines.push('');
      }
    }

    const blob = new Blob([lines.join('\n')], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${
      target.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'nexus-research-notes'
    }.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, []);

  const handleExportSession = useCallback(() => {
    if (!activeSession) return;
    exportSessionMarkdown(activeSession);
  }, [activeSession, exportSessionMarkdown]);

  const handleExportSessionById = useCallback(
    (sessionId: string) => {
      const target = sessions.find((s) => s.id === sessionId);
      if (target) exportSessionMarkdown(target);
    },
    [sessions, exportSessionMarkdown]
  );

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-cloud-atmosphere text-[#17152D] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-lg bg-observatory-dome text-[#F3F0F8] flex items-center justify-center shadow-lg">
            <Loader2 className="w-4 h-4 animate-spin text-[#7BC5C0]" />
          </div>
          <p className="text-xs font-mono text-[#48417F]">
            Initializing NEXUS Research...
          </p>
        </div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {!user ? (
        publicRoute === 'login' || publicRoute === 'register' ? (
          <AuthView
            initialMode={publicRoute}
            onBackToHome={() => navigatePublic('landing')}
            onModeChange={(next) => navigatePublic(next)}
            onAuthenticated={handleAuthenticated}
          />
        ) : (
          <LandingPage onOpenAuth={(mode) => navigatePublic(mode)} />
        )
      ) : (
        <div className="h-screen w-screen overflow-hidden bg-[#F3F0F8] text-[#17152D] flex">
          <Sidebar
            activeView={activeView}
            onSelectView={setActiveView}
            onNewResearch={() => void handleNewResearch()}
            sessions={sessions}
            activeSessionId={activeSession?.id || ''}
            onSelectSession={handleSelectSession}
            onDeleteSession={(id) => void handleDeleteSession(id)}
            documents={documents}
            researcherName={settings.researcherName || user.name}
            userEmail={user.email}
            onLogout={() => void handleLogout()}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />

          <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
            <TopBar
              activeView={activeView}
              sessionTitle={activeSession?.title}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              onTriggerUpload={() => setUploadModalOpen(true)}
              onExportSession={handleExportSession}
              canExport={Boolean(
                activeSession && activeSession.entries.length > 0
              )}
            />

            <main className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeView}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: OBSERVATORY_EASE }}
                  className="flex-1 flex flex-col min-h-0 overflow-hidden"
                >
                  {activeView === 'dashboard' && (
                    <DashboardView
                      researcherName={settings.researcherName || user.name}
                      documents={documents}
                      sessions={sessions}
                      onFilesUploaded={handleFilesUploaded}
                      onQuickAction={(mode) => void handleQuickAction(mode)}
                      onNewSession={() => void handleNewResearch()}
                      onOpenDocumentInWorkspace={(id) =>
                        void handleOpenDocumentInWorkspace(id)
                      }
                      onSelectSession={handleSelectSession}
                      onNavigate={setActiveView}
                    />
                  )}

                  {activeView === 'workspace' && (
                    <ResearchWorkspaceView
                      session={activeSession}
                      documents={documents}
                      settings={settings}
                      onUpdateSessionDocs={handleUpdateSessionDocs}
                      onUpdateSessionMode={handleUpdateSessionMode}
                      onSubmitQuery={handleSubmitQuery}
                      onRetryOcr={handleRetryDocumentOcr}
                      onCreateSession={handleNewResearch}
                      onTriggerUpload={() => setUploadModalOpen(true)}
                      onInspectDocument={(docId) => setInspectedDocId(docId)}
                      prefilledPrompt={prefilledPrompt}
                      onClearPrefilledPrompt={() =>
                        setPrefilledPrompt(undefined)
                      }
                    />
                  )}

                  {activeView === 'library' && (
                    <DocumentLibraryView
                      documents={documents}
                      onFilesUploaded={handleFilesUploaded}
                      onRemoveDocument={(id) => handleRemoveDocument(id)}
                      onOpenInWorkspace={(id) =>
                        void handleOpenDocumentInWorkspace(id)
                      }
                      onInspectDocument={(docId) => setInspectedDocId(docId)}
                    />
                  )}

                  {activeView === 'history' && (
                    <ResearchHistoryView
                      sessions={sessions}
                      documents={documents}
                      onSelectSession={handleSelectSession}
                      onDeleteSession={handleDeleteSession}
                      onExportSession={handleExportSessionById}
                      onCreateSession={() => void handleNewResearch()}
                    />
                  )}

                  {activeView === 'settings' && (
                    <SettingsView
                      userEmail={user.email}
                      settings={settings}
                      documents={documents}
                      onUpdateSettings={handleUpdateSettings}
                      onClearWorkspaceData={handleClearWorkspaceData}
                      onLogout={handleLogout}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>

          <UploadModal
            isOpen={uploadModalOpen}
            onClose={() => setUploadModalOpen(false)}
            onFilesUploaded={handleFilesUploaded}
          />

          <DocumentInspectorDrawer
            document={inspectedDocument}
            onClose={() => setInspectedDocId(null)}
            onOpenInWorkspace={(id) => void handleOpenDocumentInWorkspace(id)}
            onRetryOcr={handleRetryDocumentOcr}
          />
        </div>
      )}
    </MotionConfig>
  );
}
