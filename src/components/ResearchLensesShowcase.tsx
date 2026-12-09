import {
  ArrowRight,
  BookOpen,
  FileText,
  GitCompareArrows,
  Info,
  Lightbulb,
  MessageSquareText,
  Sigma,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useRef, useState } from 'react';
import { ResearchMode } from '../types/research';
import { SectionCoordinateHeader } from './NexusMark';
import { OBSERVATORY_EASE, ObservatoryAmbientField } from './ObservatoryMotion';

interface ResearchLensesShowcaseProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
}

interface TabMeta {
  id: ResearchMode;
  label: string;
  tagline: string;
  icon: React.ReactNode;
}

const LENS_TABS: TabMeta[] = [
  {
    id: 'ask',
    label: 'Ask',
    tagline:
      'Ask questions about your uploaded papers and receive answers with page references.',
    icon: <MessageSquareText className="w-3.5 h-3.5" />,
  },
  {
    id: 'summary',
    label: 'Summary',
    tagline: 'Understand lengthy documents through structured summaries.',
    icon: <BookOpen className="w-3.5 h-3.5" />,
  },
  {
    id: 'compare',
    label: 'Compare',
    tagline:
      'Compare concepts, arguments and information across selected documents.',
    icon: <GitCompareArrows className="w-3.5 h-3.5" />,
  },
  {
    id: 'insights',
    label: 'Insights',
    tagline:
      'Discover recurring ideas, important findings and connections in your research.',
    icon: <Lightbulb className="w-3.5 h-3.5" />,
  },
];

/* Generic capability blueprints only — no hardcoded test documents, page numbers, or live queries */
const ASK_BLUEPRINT = {
  promptLabel: 'Your Question',
  promptText: 'Ask anything across the papers you choose for your session.',
  leadText:
    'NEXUS synthesizes a clear explanation using only passages found inside your selected documents, keeping every claim attached to an inspectable reference.',
  claims: [
    {
      id: 'c1',
      index: 1,
      text: 'Direct answers highlight the key reasoning from your primary reading and link inline to the supporting source passage.',
      sourceLabel: 'Selected Paper A',
      sectionLabel: 'Matching section & page reference',
      excerptText:
        'When you click or hover reference [1], the workspace opens the exact paragraph and page from your uploaded document so you can verify the wording.',
    },
    {
      id: 'c2',
      index: 2,
      text: 'Additional viewpoints from companion papers appear alongside their own numbered references for quick cross-checking.',
      sourceLabel: 'Selected Paper B',
      sectionLabel: 'Companion passage & page reference',
      excerptText:
        'Each numbered marker stays bound to its own source file, helping you trace where supporting details and examples originate.',
    },
  ],
};

const SUMMARY_BLUEPRINT = {
  coverageSpans: [
    { label: 'Beginning', range: 'Introduction & Aims' },
    { label: 'Middle', range: 'Core Ideas & Methods' },
    { label: 'End', range: 'Findings & Conclusions' },
  ],
  concepts: [
    'Clear Section Headings',
    'Core Definitions',
    'Preserved Key Formulas',
  ],
  sections: [
    {
      num: '01',
      title: 'Purpose & Context',
      detail:
        'Captures what the paper sets out to examine and frames the main research question clearly.',
    },
    {
      num: '02',
      title: 'Key Concepts & Approach',
      detail:
        'Breaks long, dense chapters into concise thematic points so essential ideas are easy to follow.',
    },
    {
      num: '03',
      title: 'Conclusions & Scope',
      detail:
        'Distills primary takeaways alongside any stated boundaries or limitations from the original text.',
    },
  ],
  notationCard: {
    heading: 'Key Terminology & Notation',
    expression: 'y = f(x)  ·  Core Relationships Preserved',
    caption:
      'Important equations, definitions, and technical expressions stay intact instead of being lost in generic prose.',
    notes: [
      'Balanced coverage from opening pages to final conclusions',
      'Direct section links back to your uploaded paper',
    ],
  },
};

const COMPARE_BLUEPRINT = {
  sources: [
    {
      index: 1,
      label: 'Document A',
      title: 'First Selected Source',
      meta: 'Your chosen file',
    },
    {
      index: 2,
      label: 'Document B',
      title: 'Second Selected Source',
      meta: 'Your chosen file',
    },
  ],
  rows: [
    {
      dimension: 'Main Focus',
      sourceA:
        'Summarizes the central thesis and primary scope of your first paper [1]',
      sourceB:
        'Places the second paper’s focus right beside it for immediate contrast [2]',
    },
    {
      dimension: 'Method or Argument',
      sourceA:
        'Highlights the evidence, design, or reasoning used in Document A [1]',
      sourceB:
        'Highlights how Document B approaches the same question differently [2]',
    },
    {
      dimension: 'Agreements & Gaps',
      sourceA:
        'Points out where both sources align or emphasize different conclusions [1]',
      sourceB:
        'Marks subtle differences and unanswered questions with source links [2]',
    },
  ],
};

const INSIGHTS_BLUEPRINT = {
  evidence: [
    {
      id: 'ev1',
      index: 1,
      source: 'Directly Stated in Your Sources',
      statement:
        'Explicit results, definitions, and claims found directly inside your uploaded papers stay clearly grouped as source facts.',
    },
    {
      id: 'ev2',
      index: 2,
      source: 'Observed Across Multiple Papers',
      statement:
        'Shared patterns or recurring observations across different documents are linked back to each contributing file.',
    },
  ],
  interpretations: [
    {
      id: 'in1',
      citations: [1, 2],
      title: 'Recurring Themes & Connections',
      detail:
        'Discover how ideas from separate papers connect, reinforce each other, or reveal an emerging thread across your library.',
    },
    {
      id: 'in2',
      citations: [2],
      title: 'Important Takeaways & Open Questions',
      detail:
        'Separate what the papers explicitly state from broader synthesis and potential directions for further reading.',
    },
  ],
};

export const ResearchLensesShowcase: React.FC<ResearchLensesShowcaseProps> = ({
  onOpenAuth,
}) => {
  const [activeMode, setActiveMode] = useState<ResearchMode>('ask');
  const [activeAskCite, setActiveAskCite] = useState<string>('c1');
  const [activeInsightLink, setActiveInsightLink] = useState<string>('in1');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const reducedMotion = useReducedMotion();

  const activeTabMeta =
    LENS_TABS.find((t) => t.id === activeMode) || LENS_TABS[0];

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % LENS_TABS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + LENS_TABS.length) % LENS_TABS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = LENS_TABS.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      setActiveMode(LENS_TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <section
      id="explore"
      className="scroll-mt-20 relative overflow-hidden bg-observatory-aurora text-[#F3F0F8] py-20 lg:py-24"
    >
      <ObservatoryAmbientField intensity="panel" showMeridian={false} />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-8 space-y-9">
        {/* Section Header & Mode Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-7">
          <div className="space-y-3 max-w-2xl">
            <SectionCoordinateHeader
              index="02"
              label="Research Modes"
              rightLabel="Four Core Tools"
              dark
            />
            <h2 className="font-display text-3xl sm:text-4xl text-[#FFFFFF] leading-tight text-balance">
              Four ways to explore your papers
            </h2>
            <p className="text-[15px] text-[#D2CEE9] leading-relaxed max-w-xl">
              Switch between four focused modes in one workspace — whether you
              need a quick answer, a clear summary, a side-by-side comparison, or
              deeper connections across your reading.
            </p>
          </div>

          <div className="space-y-2 w-full sm:w-auto self-start lg:self-auto">
            <div
              role="tablist"
              aria-label="Four ways to explore your papers"
              className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#110F24]/85 border border-[#FFFFFF]/14 backdrop-blur-md shadow-[0_12px_30px_-14px_rgba(8,7,20,0.65)]"
            >
              {LENS_TABS.map((tab, idx) => {
                const active = activeMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    id={`lens-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls={`lens-panel-${tab.id}`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setActiveMode(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`relative inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0] ${
                      active
                        ? 'text-[#FFFFFF]'
                        : 'text-[#C6C2E2] hover:text-[#FFFFFF]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="lensShowcaseTab"
                        transition={
                          reducedMotion
                            ? { duration: 0.01 }
                            : { type: 'spring', stiffness: 340, damping: 30 }
                        }
                        className="absolute inset-0 rounded-lg bg-linear-to-r from-[#4E9994] via-[#5179A2] to-[#5F66AD] shadow-[0_6px_18px_-6px_rgba(78,153,148,0.6)]"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`relative z-10 ${
                        active ? 'text-[#FFFFFF]' : 'text-[#9793BC]'
                      }`}
                    >
                      {tab.icon}
                    </span>
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Showcase Frame */}
        <div className="relative rounded-2xl bg-linear-to-b from-[#FFFFFF]/16 via-[#7779C9]/18 to-[#4E9994]/16 p-px shadow-[0_28px_72px_-24px_rgba(7,6,18,0.8)]">
          <div className="rounded-[15px] bg-[#121026]/92 backdrop-blur-md overflow-hidden">
            {/* Showcase Meta Bar */}
            <div className="px-5 sm:px-7 py-4 border-b border-[#FFFFFF]/10 flex flex-wrap items-center justify-between gap-3 bg-[#17152D]/65">
              <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-[13px]">
                <span className="font-semibold text-[#7BC5C0]">
                  {activeTabMeta.label}
                </span>
                <span className="text-[#7779C9]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[#E6E2F6]">{activeTabMeta.tagline}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 text-[11.5px] font-mono text-[#B7B3D6]">
                <Info className="w-3.5 h-3.5 text-[#7BC5C0] shrink-0" />
                <span>Interface preview — works with your uploaded papers</span>
              </div>
            </div>

            {/* Mode-Specific Animated Stage */}
            <div
              id={`lens-panel-${activeMode}`}
              role="tabpanel"
              aria-labelledby={`lens-tab-${activeMode}`}
              className="p-5 sm:p-8 min-h-[410px] flex flex-col justify-between gap-6"
            >
              <AnimatePresence mode="wait">
                {activeMode === 'ask' && (
                  <motion.div
                    key="ask"
                    initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.24, ease: OBSERVATORY_EASE }}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch relative"
                  >
                    {/* Answer Synthesis Column */}
                    <div className="lg:col-span-7 rounded-xl bg-[#1A1736]/85 border border-[#FFFFFF]/12 p-6 space-y-5 flex flex-col justify-between">
                      <div className="space-y-4">
                        <div className="space-y-1.5 pb-4 border-b border-[#FFFFFF]/10">
                          <div className="font-mono text-[11px] text-[#7BC5C0]">
                            {ASK_BLUEPRINT.promptLabel}
                          </div>
                          <h3 className="font-display text-xl sm:text-2xl text-[#FFFFFF] leading-snug">
                            {ASK_BLUEPRINT.promptText}
                          </h3>
                        </div>

                        <p className="text-[14px] leading-relaxed text-[#DCD8F0]">
                          {ASK_BLUEPRINT.leadText}
                        </p>

                        <ul className="space-y-3 pt-1">
                          {ASK_BLUEPRINT.claims.map((claim, i) => {
                            const linked = activeAskCite === claim.id;
                            return (
                              <motion.li
                                key={claim.id}
                                initial={
                                  reducedMotion ? false : { opacity: 0, x: -6 }
                                }
                                animate={{ opacity: 1, x: 0 }}
                                transition={{
                                  duration: 0.28,
                                  delay: 0.06 + i * 0.08,
                                  ease: OBSERVATORY_EASE,
                                }}
                                onMouseEnter={() => setActiveAskCite(claim.id)}
                                className={`rounded-lg p-3.5 border transition-all duration-200 flex items-start justify-between gap-3 ${
                                  linked
                                    ? 'bg-[#FFFFFF]/8 border-[#7BC5C0]/45'
                                    : 'bg-[#FFFFFF]/3 border-[#FFFFFF]/8 hover:border-[#FFFFFF]/18'
                                }`}
                              >
                                <span className="text-[13.5px] leading-relaxed text-[#E9E5F8]">
                                  {claim.text}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveAskCite(claim.id)}
                                  aria-label={`Highlight source passage [${claim.index}]`}
                                  className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold tabular-nums shrink-0 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0] ${
                                    linked
                                      ? 'bg-linear-to-r from-[#4E9994] to-[#7779C9] text-[#FFFFFF] shadow-[0_0_16px_rgba(123,197,192,0.55)]'
                                      : 'bg-[#FFFFFF]/10 text-[#7BC5C0] hover:bg-[#FFFFFF]/18'
                                  }`}
                                >
                                  [{claim.index}]
                                </button>
                              </motion.li>
                            );
                          })}
                        </ul>
                      </div>

                      <div className="pt-3 border-t border-[#FFFFFF]/10 flex items-center justify-between text-[11.5px] font-mono text-[#A8A4CC]">
                        <span>Select [1] or [2] to trace the source passage</span>
                        <span className="text-[#7BC5C0]">
                          Linked page references
                        </span>
                      </div>
                    </div>

                    {/* Evidence Connection Lines + Source Excerpts Column */}
                    <div className="lg:col-span-5 relative flex flex-col justify-between gap-4">
                      <svg
                        viewBox="0 0 60 220"
                        fill="none"
                        className="hidden lg:block absolute -left-6 top-1/2 -translate-y-1/2 w-6 h-52 pointer-events-none"
                        aria-hidden="true"
                      >
                        <path
                          d="M0 64 C28 64, 32 56, 60 56"
                          stroke={activeAskCite === 'c1' ? '#7BC5C0' : '#7779C9'}
                          strokeOpacity={activeAskCite === 'c1' ? 0.9 : 0.25}
                          strokeWidth={activeAskCite === 'c1' ? 1.8 : 1.1}
                          strokeDasharray={activeAskCite === 'c1' ? '4 4' : undefined}
                          className={
                            activeAskCite === 'c1' && !reducedMotion
                              ? 'animate-light-trail'
                              : ''
                          }
                        />
                        <path
                          d="M0 154 C28 154, 32 166, 60 166"
                          stroke={activeAskCite === 'c2' ? '#7BC5C0' : '#7779C9'}
                          strokeOpacity={activeAskCite === 'c2' ? 0.9 : 0.25}
                          strokeWidth={activeAskCite === 'c2' ? 1.8 : 1.1}
                          strokeDasharray={activeAskCite === 'c2' ? '4 4' : undefined}
                          className={
                            activeAskCite === 'c2' && !reducedMotion
                              ? 'animate-light-trail'
                              : ''
                          }
                        />
                      </svg>

                      {ASK_BLUEPRINT.claims.map((claim, i) => {
                        const linked = activeAskCite === claim.id;
                        return (
                          <motion.button
                            key={claim.id}
                            type="button"
                            initial={
                              reducedMotion ? false : { opacity: 0, y: 8 }
                            }
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.3,
                              delay: 0.1 + i * 0.08,
                              ease: OBSERVATORY_EASE,
                            }}
                            onClick={() => setActiveAskCite(claim.id)}
                            className={`flex-1 text-left rounded-xl p-5 border transition-all duration-200 cursor-pointer flex flex-col justify-between gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0] ${
                              linked
                                ? 'bg-linear-to-br from-[#1F2C3D]/90 via-[#1B193A]/95 to-[#17152D] border-[#7BC5C0]/60 shadow-[0_10px_28px_-14px_rgba(78,153,148,0.45)]'
                                : 'bg-[#FFFFFF]/5 border-[#FFFFFF]/10 hover:border-[#FFFFFF]/22'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold tabular-nums ${
                                    linked
                                      ? 'bg-[#7BC5C0] text-[#17152D]'
                                      : 'bg-[#FFFFFF]/10 text-[#C8C4E3]'
                                  }`}
                                >
                                  [{claim.index}]
                                </span>
                                <span className="text-xs font-semibold text-[#FFFFFF] truncate">
                                  {claim.sourceLabel}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] text-[#7BC5C0] shrink-0">
                                Source Excerpt
                              </span>
                            </div>

                            <p className="text-[13px] leading-relaxed text-[#D8D4EE]">
                              {claim.excerptText}
                            </p>

                            <div className="text-[11px] font-mono text-[#A8A4CC]">
                              {claim.sectionLabel}
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {activeMode === 'summary' && (
                  <motion.div
                    key="summary"
                    initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.24, ease: OBSERVATORY_EASE }}
                    className="space-y-6"
                  >
                    {/* Full-Document Reading Track */}
                    <div className="rounded-xl bg-[#1A1736]/80 border border-[#FFFFFF]/12 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                        <span className="text-[#7BC5C0]">
                          Full-Document Coverage
                        </span>
                        <span className="text-[#B7B3D6]">
                          Reads from beginning to end, not just opening paragraphs
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {SUMMARY_BLUEPRINT.coverageSpans.map((span, idx) => (
                          <div
                            key={span.label}
                            className="rounded-lg bg-[#FFFFFF]/5 border border-[#FFFFFF]/10 px-3.5 py-2.5 flex items-center justify-between gap-2"
                          >
                            <span className="font-mono text-[11px] text-[#7BC5C0]">
                              0{idx + 1} · {span.label}
                            </span>
                            <span className="text-xs text-[#E5E1F6]">
                              {span.range}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Structured Sections + Key Concepts */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                      <div className="lg:col-span-7 rounded-xl bg-[#1A1736]/85 border border-[#FFFFFF]/12 p-5 flex flex-col justify-between gap-4">
                        <div className="divide-y divide-[#FFFFFF]/10">
                          {SUMMARY_BLUEPRINT.sections.map((sec, i) => (
                            <motion.div
                              key={sec.num}
                              initial={
                                reducedMotion ? false : { opacity: 0, y: 6 }
                              }
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: 0.26,
                                delay: 0.06 + i * 0.06,
                                ease: OBSERVATORY_EASE,
                              }}
                              className="py-3.5 first:pt-1 last:pb-1 flex items-start gap-3.5"
                            >
                              <span className="font-mono text-xs text-[#7BC5C0] mt-0.5 tabular-nums shrink-0">
                                {sec.num}
                              </span>
                              <div className="space-y-1">
                                <h3 className="text-sm font-semibold text-[#FFFFFF]">
                                  {sec.title}
                                </h3>
                                <p className="text-[13px] text-[#D2CEE9] leading-relaxed">
                                  {sec.detail}
                                </p>
                              </div>
                            </motion.div>
                          ))}
                        </div>

                        <div className="pt-3 border-t border-[#FFFFFF]/10 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                          <span className="font-mono text-[11px] text-[#7BC5C0]">
                            Included
                          </span>
                          {SUMMARY_BLUEPRINT.concepts.map((concept) => (
                            <span
                              key={concept}
                              className="text-[#DCD8F0] font-medium"
                            >
                              {concept}
                            </span>
                          ))}
                        </div>
                      </div>

                      <motion.div
                        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.3,
                          delay: 0.14,
                          ease: OBSERVATORY_EASE,
                        }}
                        className="lg:col-span-5 rounded-xl bg-linear-to-br from-[#1C2A3B]/90 via-[#1A1838]/95 to-[#17152D] border border-[#7BC5C0]/35 p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-xs font-mono text-[#7BC5C0]">
                            <span className="inline-flex items-center gap-1.5">
                              <Sigma className="w-3.5 h-3.5" />
                              <span>{SUMMARY_BLUEPRINT.notationCard.heading}</span>
                            </span>
                            <span>Preserved</span>
                          </div>
                          <div className="rounded-lg bg-[#110F24]/85 border border-[#FFFFFF]/12 px-4 py-5 text-center font-mono text-sm sm:text-base text-[#FFFFFF] tracking-wide">
                            {SUMMARY_BLUEPRINT.notationCard.expression}
                          </div>
                          <p className="text-xs text-[#C8C4E3] leading-relaxed">
                            {SUMMARY_BLUEPRINT.notationCard.caption}
                          </p>
                        </div>

                        <ul className="pt-3 border-t border-[#FFFFFF]/10 space-y-1.5 text-xs text-[#B7B3D6]">
                          {SUMMARY_BLUEPRINT.notationCard.notes.map((note) => (
                            <li key={note}>{note}</li>
                          ))}
                        </ul>
                      </motion.div>
                    </div>
                  </motion.div>
                )}

                {activeMode === 'compare' && (
                  <motion.div
                    key="compare"
                    initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.24, ease: OBSERVATORY_EASE }}
                    className="space-y-6"
                  >
                    {/* Two Sources Converging Header */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 relative">
                      {COMPARE_BLUEPRINT.sources.map((src, i) => (
                        <motion.div
                          key={src.label}
                          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.28,
                            delay: 0.04 + i * 0.07,
                            ease: OBSERVATORY_EASE,
                          }}
                          className="rounded-xl bg-[#1A1736]/85 border border-[#FFFFFF]/12 p-4 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                                i === 0
                                  ? 'bg-[#7779C9]/18 border-[#7779C9]/45 text-[#C8C6EB]'
                                  : 'bg-[#4E9994]/18 border-[#4E9994]/45 text-[#7BC5C0]'
                              }`}
                            >
                              <FileText className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[11px] font-mono text-[#7BC5C0]">
                                {src.label} · [{src.index}]
                              </div>
                              <div className="text-sm font-semibold text-[#FFFFFF] truncate">
                                {src.title}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-mono text-[#B7B3D6] whitespace-nowrap hidden sm:inline">
                            {src.meta}
                          </span>
                        </motion.div>
                      ))}
                    </div>

                    {/* Convergence Connector */}
                    <div
                      className="md:hidden h-px w-full bg-linear-to-r from-[#7779C9]/45 via-[#7BC5C0]/80 to-[#4E9994]/45"
                      aria-hidden="true"
                    />
                    <div className="hidden md:block -my-2" aria-hidden="true">
                      <svg
                        viewBox="0 0 800 32"
                        fill="none"
                        className="w-full h-7 pointer-events-none"
                        preserveAspectRatio="none"
                      >
                        <path
                          d="M200 2 C200 18, 360 14, 400 30"
                          stroke="#7779C9"
                          strokeOpacity="0.65"
                          strokeWidth="1.4"
                          strokeDasharray="4 4"
                          className={!reducedMotion ? 'animate-light-trail' : ''}
                        />
                        <path
                          d="M600 2 C600 18, 440 14, 400 30"
                          stroke="#7BC5C0"
                          strokeOpacity="0.7"
                          strokeWidth="1.4"
                          strokeDasharray="4 4"
                          className={!reducedMotion ? 'animate-light-trail' : ''}
                        />
                        <circle cx="400" cy="27" r="3.5" fill="#7BC5C0" />
                      </svg>
                    </div>

                    {/* Side-by-Side Comparison Matrix */}
                    <div className="overflow-x-auto rounded-xl border border-[#FFFFFF]/12 bg-[#17152D]/70">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#FFFFFF]/12 bg-[#FFFFFF]/5 text-xs font-mono text-[#7BC5C0]">
                            <th className="py-3 px-4 font-semibold">Topic</th>
                            <th className="py-3 px-4 font-semibold">
                              First Selected Source
                            </th>
                            <th className="py-3 px-4 font-semibold">
                              Second Selected Source
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#FFFFFF]/10 text-[13.5px]">
                          {COMPARE_BLUEPRINT.rows.map((row, idx) => (
                            <motion.tr
                              key={row.dimension}
                              initial={
                                reducedMotion ? false : { opacity: 0, x: -6 }
                              }
                              animate={{ opacity: 1, x: 0 }}
                              transition={{
                                duration: 0.25,
                                delay: 0.1 + idx * 0.06,
                                ease: OBSERVATORY_EASE,
                              }}
                              className="hover:bg-[#FFFFFF]/4 transition-colors"
                            >
                              <td className="py-3.5 px-4 font-semibold text-[#FFFFFF] align-top whitespace-nowrap">
                                {row.dimension}
                              </td>
                              <td className="py-3.5 px-4 text-[#DAD6EE] align-top leading-relaxed">
                                {row.sourceA}
                              </td>
                              <td className="py-3.5 px-4 text-[#DAD6EE] align-top leading-relaxed">
                                {row.sourceB}
                              </td>
                            </motion.tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                )}

                {activeMode === 'insights' && (
                  <motion.div
                    key="insights"
                    initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.24, ease: OBSERVATORY_EASE }}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
                  >
                    {/* Direct Stated Evidence Column */}
                    <div className="lg:col-span-5 space-y-3 flex flex-col">
                      <div className="font-mono text-xs text-[#7BC5C0] pb-1 border-b border-[#FFFFFF]/10">
                        01 · From Your Sources
                      </div>
                      <div className="flex-1 flex flex-col justify-between gap-3">
                        {INSIGHTS_BLUEPRINT.evidence.map((ev, i) => {
                          const linkedInterpretation =
                            INSIGHTS_BLUEPRINT.interpretations.find(
                              (item) => item.id === activeInsightLink
                            );
                          const isHighlighted =
                            linkedInterpretation?.citations.includes(ev.index);
                          return (
                            <motion.div
                              key={ev.id}
                              initial={
                                reducedMotion ? false : { opacity: 0, x: -6 }
                              }
                              animate={{ opacity: 1, x: 0 }}
                              transition={{
                                duration: 0.28,
                                delay: 0.05 + i * 0.07,
                                ease: OBSERVATORY_EASE,
                              }}
                              className={`flex-1 rounded-xl p-4 border transition-all duration-200 flex flex-col justify-between gap-2 ${
                                isHighlighted
                                  ? 'bg-[#FFFFFF]/8 border-[#7BC5C0]/50'
                                  : 'bg-[#FFFFFF]/4 border-[#FFFFFF]/10'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] text-[#B7B3D6] truncate">
                                  {ev.source}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-[#4E9994]/25 text-[#7BC5C0] font-mono text-[11px] font-semibold tabular-nums">
                                  [{ev.index}]
                                </span>
                              </div>
                              <p className="text-[13.5px] text-[#E6E2F6] leading-relaxed">
                                {ev.statement}
                              </p>
                            </motion.div>
                          );
                        })}
                      </div>
                    </div>

                    {/* SVG Bridge Column (Desktop LG+) */}
                    <div
                      className="hidden lg:flex lg:col-span-2 items-center justify-center"
                      aria-hidden="true"
                    >
                      <svg
                        viewBox="0 0 120 180"
                        fill="none"
                        className="w-full h-44"
                      >
                        <path
                          d="M4 42 C56 42, 64 56, 116 56"
                          stroke="#7BC5C0"
                          strokeOpacity={
                            activeInsightLink === 'in1' ? 0.9 : 0.3
                          }
                          strokeWidth="1.6"
                          strokeDasharray="4 4"
                          className={
                            !reducedMotion ? 'animate-light-trail' : ''
                          }
                        />
                        <path
                          d="M4 138 C56 138, 64 56, 116 56"
                          stroke="#7779C9"
                          strokeOpacity={
                            activeInsightLink === 'in1' ? 0.85 : 0.3
                          }
                          strokeWidth="1.5"
                          strokeDasharray="4 4"
                          className={
                            !reducedMotion ? 'animate-light-trail' : ''
                          }
                        />
                        <path
                          d="M4 138 C56 138, 64 132, 116 132"
                          stroke="#7BC5C0"
                          strokeOpacity={
                            activeInsightLink === 'in2' ? 0.9 : 0.3
                          }
                          strokeWidth="1.6"
                          strokeDasharray="4 4"
                          className={
                            !reducedMotion && activeInsightLink === 'in2'
                              ? 'animate-light-trail'
                              : ''
                          }
                        />
                        <circle
                          cx="60"
                          cy="90"
                          r="14"
                          fill="#17152D"
                          stroke="#7779C9"
                          strokeOpacity="0.6"
                          strokeWidth="1.2"
                        />
                        <circle cx="60" cy="90" r="4" fill="#7BC5C0" />
                      </svg>
                    </div>

                    {/* Connections & Takeaways Column */}
                    <div className="lg:col-span-5 space-y-3 flex flex-col">
                      <div className="font-mono text-xs text-[#C8C6EB] pb-1 border-b border-[#FFFFFF]/10">
                        02 · Connections & Findings
                      </div>
                      <div className="flex-1 flex flex-col justify-between gap-3">
                        {INSIGHTS_BLUEPRINT.interpretations.map((item, i) => {
                          const selected = activeInsightLink === item.id;
                          return (
                            <motion.button
                              key={item.id}
                              type="button"
                              initial={
                                reducedMotion ? false : { opacity: 0, x: 6 }
                              }
                              animate={{ opacity: 1, x: 0 }}
                              transition={{
                                duration: 0.28,
                                delay: 0.08 + i * 0.07,
                                ease: OBSERVATORY_EASE,
                              }}
                              onClick={() => setActiveInsightLink(item.id)}
                              onMouseEnter={() => setActiveInsightLink(item.id)}
                              className={`flex-1 text-left rounded-xl p-4 border transition-all duration-200 flex flex-col justify-between gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0] ${
                                selected
                                  ? 'bg-linear-to-br from-[#231F48]/95 to-[#18283A]/95 border-[#7779C9]/65 shadow-[0_10px_28px_-14px_rgba(119,121,201,0.45)]'
                                  : 'bg-[#FFFFFF]/4 border-[#FFFFFF]/10 hover:border-[#FFFFFF]/22'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 w-full">
                                <span className="text-sm font-semibold text-[#FFFFFF]">
                                  {item.title}
                                </span>
                                <span className="font-mono text-[11px] text-[#7BC5C0] tabular-nums">
                                  [{item.citations.join(', ')}]
                                </span>
                              </div>
                              <p className="text-[13.5px] text-[#D8D4EE] leading-relaxed">
                                {item.detail}
                              </p>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Showcase Bottom Action Footer */}
              <div className="pt-4 border-t border-[#FFFFFF]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <span className="text-[#B7B3D6]">
                  All four modes work inside your private account using your own
                  uploaded papers.
                </span>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#7BC5C0] hover:text-[#FFFFFF] transition-colors whitespace-nowrap self-start sm:self-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0] rounded-sm"
                >
                  <span>Create your workspace</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
