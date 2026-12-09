import {
  Check,
  Compass,
  Loader2,
  LogOut,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import {
  ResearchDocument,
  ResearchMode,
  WorkspaceSettings,
} from '../types/research';
import { OBSERVATORY_EASE } from './ObservatoryMotion';

interface SettingsViewProps {
  userEmail: string;
  settings: WorkspaceSettings;
  documents: ResearchDocument[];
  onUpdateSettings: (next: WorkspaceSettings) => Promise<void>;
  onClearWorkspaceData: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  userEmail,
  settings,
  documents,
  onUpdateSettings,
  onClearWorkspaceData,
  onLogout,
}) => {
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [llmStatus, setLlmStatus] = useState<{
    configured: boolean;
    model: string;
    state: 'ready' | 'missing_key' | 'disallowed_model';
    privacyDisclosure: string;
  } | null>(null);
  const [testingRag, setTestingRag] = useState(false);
  const [ragTestResult, setRagTestResult] = useState<{
    kind: 'success' | 'warning' | 'error';
    headline: string;
    detail: string;
  } | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    let active = true;
    api
      .getLlmStatus()
      .then((res) => {
        if (active) {
          setLlmStatus({
            configured: res.configured,
            model: res.model,
            state: res.state,
            privacyDisclosure: res.privacyDisclosure,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const readableDocs = documents.filter((d) => d.extractionStatus !== 'failed');

  const handleRunGroundedCheck = async () => {
    if (testingRag || readableDocs.length === 0) return;
    setTestingRag(true);
    setRagTestResult(null);
    try {
      const res = await api.testLlmRag({
        query: 'Summarize the core concepts and key formulas from these pages.',
        documentIds: [readableDocs[0].id],
      });
      setRagTestResult({
        kind: res.insufficientEvidence ? 'warning' : 'success',
        headline: `${res.model} · ${
          res.llmCalled
            ? 'Live Grounded Synthesis Verified'
            : 'Retrieval Guard Verified'
        }`,
        detail: `${res.summaryLead}${
          res.citations.length > 0
            ? ` (Citations verified: ${res.citations
                .map((c) => `[${c.index}] p.${c.page}`)
                .join(', ')})`
            : ''
        }`,
      });
    } catch (err) {
      setRagTestResult({
        kind: 'error',
        headline: 'AI Synthesis Not Ready',
        detail:
          err instanceof Error
            ? err.message
            : 'Unable to reach Gemini integration.',
      });
    } finally {
      setTestingRag(false);
    }
  };

  const updateField = <K extends keyof WorkspaceSettings>(
    key: K,
    value: WorkspaceSettings[K]
  ) => {
    const next = { ...settings, [key]: value };
    void onUpdateSettings(next).then(() => {
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    });
  };

  return (
    <div className="flex-1 overflow-y-auto bg-cloud-atmosphere">
      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-9 space-y-10">
        <div className="flex items-end justify-between gap-4 border-b border-[#17152D]/12 pb-5">
          <div>
            <h1 className="font-display text-3xl sm:text-[34px] text-[#17152D]">
              Workspace Settings
            </h1>
            <p className="text-sm text-[#443F63] mt-1">
              Manage your account profile, citation format, and document parsing
              defaults.
            </p>
          </div>
          <AnimatePresence>
            {savedNotice && (
              <motion.span
                initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: OBSERVATORY_EASE }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#275C58] shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Saved to account</span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        {/* Researcher Profile */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl text-[#17152D]">
              Researcher Profile
            </h2>
            <span className="text-xs font-mono text-[#5C587A]">{userEmail}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label
                htmlFor="researcher-name"
                className="block text-xs font-semibold text-[#17152D]"
              >
                Display Name
              </label>
              <input
                id="researcher-name"
                type="text"
                value={settings.researcherName}
                onChange={(e) => updateField('researcherName', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-md bg-[#FFFFFF] border border-[#17152D]/14 text-sm text-[#17152D] focus:outline-none focus:border-[#4E9994] focus:ring-2 focus:ring-[#4E9994]/18 transition-all"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="researcher-org"
                className="block text-xs font-semibold text-[#17152D]"
              >
                Laboratory / Organization
              </label>
              <input
                id="researcher-org"
                type="text"
                value={settings.organization}
                onChange={(e) => updateField('organization', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-md bg-[#FFFFFF] border border-[#17152D]/14 text-sm text-[#17152D] focus:outline-none focus:border-[#4E9994] focus:ring-2 focus:ring-[#4E9994]/18 transition-all"
              />
            </div>
          </div>
        </section>

        {/* Synthesis & Citations */}
        <section className="pt-8 border-t border-[#17152D]/10 space-y-6">
          <h2 className="font-display text-xl text-[#17152D]">
            Synthesis & Citations
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="citation-style"
                className="block text-xs font-semibold text-[#17152D]"
              >
                Citation Format
              </label>
              <select
                id="citation-style"
                value={settings.citationStyle}
                onChange={(e) =>
                  updateField(
                    'citationStyle',
                    e.target.value as WorkspaceSettings['citationStyle']
                  )
                }
                className="w-full px-3 py-2.5 rounded-md bg-[#FFFFFF] border border-[#17152D]/14 text-sm text-[#17152D] focus:outline-none focus:border-[#4E9994]"
              >
                <option value="IEEE">IEEE</option>
                <option value="APA">APA 7th</option>
                <option value="Chicago">Chicago</option>
                <option value="BibTeX">BibTeX</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="synthesis-depth"
                className="block text-xs font-semibold text-[#17152D]"
              >
                Synthesis Depth
              </label>
              <select
                id="synthesis-depth"
                value={settings.synthesisDepth}
                onChange={(e) =>
                  updateField(
                    'synthesisDepth',
                    e.target.value as WorkspaceSettings['synthesisDepth']
                  )
                }
                className="w-full px-3 py-2.5 rounded-md bg-[#FFFFFF] border border-[#17152D]/14 text-sm text-[#17152D] focus:outline-none focus:border-[#4E9994]"
              >
                <option value="Concise">Concise</option>
                <option value="Balanced">Balanced</option>
                <option value="Comprehensive">Comprehensive</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="default-mode"
                className="block text-xs font-semibold text-[#17152D]"
              >
                Default Workspace Mode
              </label>
              <select
                id="default-mode"
                value={settings.defaultMode}
                onChange={(e) =>
                  updateField('defaultMode', e.target.value as ResearchMode)
                }
                className="w-full px-3 py-2.5 rounded-md bg-[#FFFFFF] border border-[#17152D]/14 text-sm text-[#17152D] focus:outline-none focus:border-[#4E9994]"
              >
                <option value="ask">Ask</option>
                <option value="compare">Compare</option>
                <option value="summary">Summary</option>
                <option value="insights">Insights</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-[#17152D]/10 pt-1">
            {(
              [
                {
                  key: 'includePageReferences',
                  title: 'Include exact page & section provenance',
                  description:
                    'Display page numbers and section headings in the Source References panel.',
                },
                {
                  key: 'ocrScannedPdfs',
                  title: 'Enable OCR for scanned PDFs',
                  description:
                    'Automatically extract text layers from image-based archival scans upon upload.',
                },
                {
                  key: 'extractTablesAutomatically',
                  title: 'Parse structured benchmark tables',
                  description:
                    'Index numeric tables separately for side-by-side comparison mode.',
                },
              ] as const
            ).map((toggle) => {
              const checked = settings[toggle.key];
              return (
                <div
                  key={toggle.key}
                  className="flex items-center justify-between gap-4 py-4 first:pt-2 last:pb-0"
                >
                  <div>
                    <div className="text-sm font-medium text-[#17152D]">
                      {toggle.title}
                    </div>
                    <div className="text-xs text-[#5C587A] mt-0.5">
                      {toggle.description}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => updateField(toggle.key, !checked)}
                    className={`relative inline-flex h-5.5 w-10 shrink-0 cursor-pointer rounded-full border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] ${
                      checked
                        ? 'bg-linear-to-r from-[#4E9994] to-[#48417F] border-[#48417F]'
                        : 'bg-[#DFDAE9] border-[#17152D]/18'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4.5 w-4.5 transform rounded-full bg-[#FFFFFF] shadow-xs transition duration-150 ${
                        checked ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* AI Synthesis & Privacy Disclosure */}
        <section className="pt-8 border-t border-[#17152D]/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#48417F]" />
              <h2 className="font-display text-xl text-[#17152D]">
                AI Grounding & Privacy (Free-Tier Gemini)
              </h2>
            </div>
            {llmStatus && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-mono font-medium ${
                  llmStatus.state === 'ready'
                    ? 'text-[#275C58]'
                    : 'text-[#48417F]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {llmStatus.model} ·{' '}
                  {llmStatus.state === 'ready'
                    ? 'Server Ready'
                    : 'Awaiting Server Secret'}
                </span>
              </span>
            )}
          </div>

          <p className="text-xs text-[#443F63] leading-relaxed rounded-lg bg-[#FFFFFF]/80 border border-[#17152D]/10 p-4">
            {llmStatus?.privacyDisclosure ||
              'When AI synthesis is requested, only the top retrieved excerpts (not entire documents) from your selected sources are sent to Google’s Gemini API. Under Google’s Free Tier terms, submitted prompts and excerpts may be used by Google to improve its products; free-tier availability and rate limits are subject to change.'}
          </p>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs text-[#5C587A]">
              {readableDocs.length === 0
                ? 'Upload at least one readable document to test grounded AI synthesis.'
                : `Ready to test grounded retrieval + Gemini check against "${readableDocs[0].name}".`}
            </span>
            <button
              type="button"
              disabled={testingRag || readableDocs.length === 0}
              onClick={() => void handleRunGroundedCheck()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-linear-to-r from-[#4E9994] to-[#48417F] hover:opacity-95 disabled:opacity-50 text-[#FFFFFF] text-xs font-semibold transition-opacity whitespace-nowrap shrink-0"
            >
              {testingRag && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {testingRag ? 'Testing...' : 'Test Grounded AI Connection'}
              </span>
            </button>
          </div>

          <AnimatePresence>
            {ragTestResult && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0 }}
                transition={{ duration: 0.2, ease: OBSERVATORY_EASE }}
                className={`rounded-md border p-3.5 space-y-1 text-xs ${
                  ragTestResult.kind === 'success'
                    ? 'bg-[#E8F4F3] border-[#B4D8D5] text-[#275C58]'
                    : ragTestResult.kind === 'warning'
                    ? 'bg-[#FAF2E8] border-[#E3CCB2] text-[#7D5122]'
                    : 'bg-[#FDF1F2] border-[#E7C2C8] text-[#8C2D3D]'
                }`}
              >
                <div className="font-semibold">{ragTestResult.headline}</div>
                <p className="leading-relaxed">{ragTestResult.detail}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Clear Personal Data & Sign Out */}
        <section className="pt-8 border-t border-[#17152D]/10 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg text-[#17152D]">
                Clear Personal Workspace
              </h2>
              <p className="text-xs text-[#5C587A] mt-0.5">
                Permanently remove all documents and research sessions stored in
                your account.
              </p>
            </div>
            {confirmClear ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void onClearWorkspaceData();
                    setConfirmClear(false);
                  }}
                  className="px-3.5 py-1.5 rounded-md bg-[#8C2D3D] hover:bg-[#732331] text-[#FFFFFF] text-xs font-semibold transition-colors"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3.5 py-1.5 rounded-md border border-[#17152D]/14 bg-[#FFFFFF] text-[#17152D] text-xs font-medium hover:bg-[#EAE5F4] transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#E7C2C8] bg-[#FDF1F2] hover:bg-[#F9DFE3] text-xs font-semibold text-[#8C2D3D] transition-colors shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Workspace</span>
              </button>
            )}
          </div>

          <div className="pt-5 border-t border-[#17152D]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg text-[#17152D]">
                Session & Sign Out
              </h2>
              <p className="text-xs text-[#5C587A] mt-0.5">
                End your active session on this browser.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#17152D]/16 bg-[#FFFFFF] hover:bg-[#EAE5F4] text-xs font-semibold text-[#17152D] transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
