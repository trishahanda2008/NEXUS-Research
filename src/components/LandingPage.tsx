import {
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  Layers,
  Lock,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  NexusLogoMark,
  OrbitalPipelineDiagram,
  SectionCoordinateHeader,
} from './NexusMark';
import {
  OBSERVATORY_EASE,
  ObservatoryAmbientField,
  ObservatoryReveal,
} from './ObservatoryMotion';
import { ResearchLensesShowcase } from './ResearchLensesShowcase';
import { NavBar, NavItem } from './TubelightNavbar';

const LANDING_NAV_ITEMS: NavItem[] = [
  {
    name: 'Features',
    url: '#features',
    icon: BookOpen,
    id: 'features',
  },
  {
    name: 'Modes',
    url: '#explore',
    icon: Compass,
    id: 'explore',
  },
  {
    name: 'How It Works',
    url: '#how-it-works',
    icon: Workflow,
    id: 'how-it-works',
  },
  {
    name: 'Our Approach',
    url: '#approach',
    icon: ShieldCheck,
    id: 'approach',
  },
];

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenAuth }) => {
  const [activeSection, setActiveSection] = useState<string>(() => {
    const hash = window.location.hash;
    const match = LANDING_NAV_ITEMS.find((item) => item.url === hash);
    return match ? match.name : LANDING_NAV_ITEMS[0].name;
  });
  const reducedMotion = useReducedMotion();
  const manualScrollLockUntil = useRef<number>(0);

  const scrollToSectionById = useCallback(
    (sectionId: string) => {
      const target = document.getElementById(sectionId);
      if (!target) return;
      manualScrollLockUntil.current = Date.now() + 650;
      target.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    },
    [reducedMotion]
  );

  const handleNavSelect = useCallback(
    (item: NavItem) => {
      setActiveSection(item.name);
      if (window.location.hash !== item.url) {
        window.history.pushState(null, '', item.url);
      }
      if (item.id) {
        scrollToSectionById(item.id);
      }
    },
    [scrollToSectionById]
  );

  const handleBrandClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      e.preventDefault();
      manualScrollLockUntil.current = Date.now() + 650;
      setActiveSection(LANDING_NAV_ITEMS[0].name);
      if (window.location.hash) {
        window.history.pushState(null, '', '/');
      }
      window.scrollTo({
        top: 0,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    },
    [reducedMotion]
  );

  useEffect(() => {
    const initialHash = window.location.hash;
    const initialMatch = LANDING_NAV_ITEMS.find(
      (item) => item.url === initialHash
    );
    if (initialMatch?.id) {
      window.requestAnimationFrame(() => {
        scrollToSectionById(initialMatch.id!);
      });
    }

    const sectionElements = LANDING_NAV_ITEMS.map((item) =>
      item.id ? document.getElementById(item.id) : null
    ).filter((el): el is HTMLElement => Boolean(el));

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < manualScrollLockUntil.current) return;
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) =>
              Math.abs(a.boundingClientRect.top) -
              Math.abs(b.boundingClientRect.top)
          );
        if (visible.length > 0) {
          const matched = LANDING_NAV_ITEMS.find(
            (item) => item.id === visible[0].target.id
          );
          if (matched) {
            setActiveSection(matched.name);
          }
        }
      },
      {
        rootMargin: '-22% 0px -55% 0px',
        threshold: [0.05, 0.25, 0.5],
      }
    );

    for (const el of sectionElements) {
      observer.observe(el);
    }

    const handleScrollBounds = () => {
      if (Date.now() < manualScrollLockUntil.current) return;
      if (window.scrollY < 140) {
        setActiveSection(LANDING_NAV_ITEMS[0].name);
        return;
      }
      const nearBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 48;
      if (nearBottom) {
        setActiveSection(
          LANDING_NAV_ITEMS[LANDING_NAV_ITEMS.length - 1].name
        );
      }
    };

    const handleHistorySync = () => {
      const hash = window.location.hash;
      const match = LANDING_NAV_ITEMS.find((item) => item.url === hash);
      if (match?.id) {
        setActiveSection(match.name);
        scrollToSectionById(match.id);
      } else if (!hash && window.location.pathname === '/') {
        manualScrollLockUntil.current = Date.now() + 650;
        setActiveSection(LANDING_NAV_ITEMS[0].name);
        window.scrollTo({
          top: 0,
          behavior: reducedMotion ? 'auto' : 'smooth',
        });
      }
    };

    window.addEventListener('scroll', handleScrollBounds, { passive: true });
    window.addEventListener('hashchange', handleHistorySync);
    window.addEventListener('popstate', handleHistorySync);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', handleScrollBounds);
      window.removeEventListener('hashchange', handleHistorySync);
      window.removeEventListener('popstate', handleHistorySync);
    };
  }, [reducedMotion, scrollToSectionById]);

  const features = [
    {
      index: '01',
      title: 'Bring Every Document Together',
      detail:
        'Upload PDFs, Word documents, Markdown, and plain-text notes into one organized library. Even scanned pages are read carefully so nothing important gets skipped.',
      meta: 'PDF · Word · Markdown · Scans',
      accentClass: 'from-[#48417F] to-[#7779C9]',
      spanClass: 'md:col-span-7',
    },
    {
      index: '02',
      title: 'Find What Matters Faster',
      detail:
        'Search across the papers you choose by idea and phrasing together — helping you locate relevant sections without skimming dozens of pages manually.',
      meta: 'Meaning + Keyword Search',
      accentClass: 'from-[#4E9994] to-[#7779C9]',
      spanClass: 'md:col-span-5',
    },
    {
      index: '03',
      title: 'Four Distinct Ways to Read',
      detail:
        'Move seamlessly between asking questions, summarizing long papers, comparing documents side by side, and uncovering recurring themes in your research.',
      meta: 'Ask · Summary · Compare · Insights',
      accentClass: 'from-[#7779C9] to-[#4E9994]',
      spanClass: 'md:col-span-5',
    },
    {
      index: '04',
      title: 'Always Check the Original Page',
      detail:
        'Every synthesized response includes clear reference markers linked directly to the underlying excerpts and page numbers from your own uploaded files.',
      meta: 'Direct Page References',
      accentClass: 'from-[#17152D] to-[#48417F]',
      spanClass: 'md:col-span-7',
    },
  ];

  const workflowSteps = [
    {
      step: 'Step 01',
      title: 'Upload your papers.',
      body: 'Add PDFs, Word documents, Markdown, or study notes—including scanned pages—to your personal library.',
    },
    {
      step: 'Step 02',
      title: 'NEXUS processes and explores their content.',
      body: 'Each document is organized page by page so key concepts, sections, and supporting passages are ready whenever you need them.',
    },
    {
      step: 'Step 03',
      title:
        'Ask questions, generate summaries, compare ideas and discover insights.',
      body: 'Choose the reading mode that matches your task—from direct Q&A to structured chapter outlines and cross-paper comparisons.',
    },
    {
      step: 'Step 04',
      title:
        'Verify answers using page references from your original documents.',
      body: 'Inspect the exact matching excerpt alongside every answer so you can always confirm the original wording yourself.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F3F0F8] text-[#17152D] flex flex-col">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#FFFFFF]/10 bg-[#121026]/92 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          <a
            href="#top"
            onClick={handleBrandClick}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0] rounded-md"
          >
            <NexusLogoMark tone="light" />
            <span className="font-display text-lg tracking-tight text-[#F3F0F8]">
              NEXUS Research
            </span>
          </a>

          <div className="hidden md:flex items-center justify-center">
            <NavBar
              items={LANDING_NAV_ITEMS}
              activeTab={activeSection}
              onSelectItem={handleNavSelect}
              layoutId="nexus-tubelight-desktop"
              compactMobile={false}
              className="[&_span]:hidden lg:[&_span]:inline"
            />
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="text-[13px] font-semibold text-[#E7E3F5] hover:text-[#FFFFFF] border border-[#FFFFFF]/16 hover:border-[#FFFFFF]/30 bg-[#FFFFFF]/5 hover:bg-[#FFFFFF]/10 transition-all whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0] rounded-md px-3 sm:px-3.5 py-2"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-3.5 sm:px-4 py-2 rounded-md bg-linear-to-r from-[#4E9994] to-[#5674AD] hover:from-[#438782] hover:to-[#4A669C] text-[#FFFFFF] text-[13px] font-semibold transition-all whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7779C9] shadow-[0_8px_22px_-8px_rgba(78,153,148,0.55)]"
            >
              Create Account
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Full-Screen Immersive Hero */}
        <section className="relative overflow-hidden bg-observatory-dome text-[#F3F0F8] min-h-[calc(100vh-4rem)] flex items-center">
          <ObservatoryAmbientField intensity="hero" />

          {/* Subtle horizon luminance rim */}
          <div
            className="absolute bottom-0 inset-x-0 h-px bg-linear-to-r from-transparent via-[#7BC5C0]/35 to-transparent pointer-events-none"
            aria-hidden="true"
          />

          <div className="relative max-w-7xl mx-auto w-full px-4 sm:px-8 py-14 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
              <div className="lg:col-span-6 space-y-7">
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, ease: OBSERVATORY_EASE }}
                  className="inline-flex items-center gap-2 text-xs text-[#C6C3E4]"
                >
                  <Layers className="w-3.5 h-3.5 text-[#7BC5C0]" />
                  <span>Personal Academic Research Studio</span>
                </motion.div>

                <motion.h1
                  initial={reducedMotion ? false : { opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.56,
                    delay: 0.08,
                    ease: OBSERVATORY_EASE,
                  }}
                  className="font-display text-[clamp(2.45rem,4.5vw,3.95rem)] leading-[1.06] tracking-tight text-[#FFFFFF] text-balance"
                >
                  Your research, made easier to explore.
                </motion.h1>

                <motion.p
                  initial={reducedMotion ? false : { opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.52,
                    delay: 0.16,
                    ease: OBSERVATORY_EASE,
                  }}
                  className="text-[16px] sm:text-[17px] leading-[1.68] text-[#D4D0EA] max-w-xl"
                >
                  Bring your papers together, ask questions, understand complex
                  topics and explore your sources — all in one workspace.
                </motion.p>

                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.48,
                    delay: 0.24,
                    ease: OBSERVATORY_EASE,
                  }}
                  className="flex flex-wrap items-center gap-3.5 pt-2"
                >
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="group inline-flex items-center gap-2 px-5 py-3 rounded-md bg-linear-to-r from-[#4E9994] to-[#5674AD] hover:from-[#428883] hover:to-[#4A669C] text-[#FFFFFF] text-sm font-semibold transition-all duration-150 whitespace-nowrap shadow-[0_14px_34px_-10px_rgba(78,153,148,0.55)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0]"
                  >
                    <span>Create Account</span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-md border border-[#FFFFFF]/24 bg-[#FFFFFF]/7 hover:bg-[#FFFFFF]/14 text-[#F3F0F8] text-sm font-semibold transition-all duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0]"
                  >
                    <span>Sign In</span>
                  </button>
                </motion.div>

                <motion.div
                  initial={reducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{
                    duration: 0.5,
                    delay: 0.34,
                    ease: OBSERVATORY_EASE,
                  }}
                  className="pt-6 border-t border-[#FFFFFF]/14 flex flex-wrap items-center gap-x-7 gap-y-2.5 text-xs text-[#C5C2E2]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-[#7BC5C0]" />
                    <span>Upload PDFs, Word & notes</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-[#7BC5C0]" />
                    <span>Answers linked to source pages</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-[#7BC5C0]" />
                    <span>Private account workspace</span>
                  </span>
                </motion.div>
              </div>

              {/* Layered Animated Orbital Journey Visual */}
              <motion.div
                initial={
                  reducedMotion ? false : { opacity: 0, scale: 0.97, y: 14 }
                }
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{
                  duration: 0.62,
                  delay: 0.18,
                  ease: OBSERVATORY_EASE,
                }}
                className="lg:col-span-6"
              >
                <div className="relative rounded-xl bg-linear-to-b from-[#FFFFFF]/14 to-[#FFFFFF]/4 p-px shadow-[0_30px_70px_-24px_rgba(8,7,20,0.75)]">
                  <div className="rounded-[11px] bg-[#121026]/88 backdrop-blur-sm p-5 sm:p-7 space-y-4">
                    <div className="flex items-center justify-between text-xs text-[#B5B2D6] border-b border-[#FFFFFF]/10 pb-3">
                      <span className="font-medium text-[#E5E1F6]">
                        Your Research Journey
                      </span>
                      <span className="font-mono text-[11px] text-[#7BC5C0]">
                        Papers → Answers → Sources
                      </span>
                    </div>
                    <OrbitalPipelineDiagram />
                    <p className="text-xs text-[#B6B2D8] leading-relaxed border-t border-[#FFFFFF]/10 pt-3">
                      Hover, focus, or select any node above to see how NEXUS
                      helps you move smoothly from uploaded papers to clear,
                      verifiable answers.
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section
          id="features"
          className="scroll-mt-20 bg-cloud-atmosphere py-20 lg:py-24 border-b border-[#17152D]/10"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-14">
            <ObservatoryReveal>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
                <div className="lg:col-span-7 space-y-4">
                  <SectionCoordinateHeader
                    index="01"
                    label="Features"
                    rightLabel="Built for Focused Reading"
                  />
                  <h2 className="font-display text-3xl sm:text-4xl text-[#17152D] leading-[1.12] text-balance">
                    Everything you need to explore your research
                  </h2>
                </div>
                <div className="lg:col-span-5">
                  <p className="text-[15.5px] text-[#443F63] leading-[1.68]">
                    Whether you are preparing a literature review, studying dense
                    chapters, or comparing findings across papers, NEXUS keeps
                    every explanation clear and traceable.
                  </p>
                </div>
              </div>
            </ObservatoryReveal>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-x-12 gap-y-10 pt-2">
              {features.map((feat, idx) => (
                <ObservatoryReveal
                  key={feat.index}
                  delay={idx * 0.06}
                  className={feat.spanClass}
                >
                  <article className="group h-full pt-6 border-t border-[#17152D]/14 hover:border-[#4E9994]/55 transition-colors duration-200 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <span
                          className={`h-1.5 w-8 group-hover:w-12 rounded-full bg-linear-to-r transition-all duration-200 ${feat.accentClass}`}
                          aria-hidden="true"
                        />
                        <span className="font-mono text-xs font-medium text-[#48417F] tabular-nums">
                          {feat.index}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-[#5C587A]">
                        {feat.meta}
                      </span>
                    </div>
                    <h3 className="font-display text-2xl text-[#17152D]">
                      {feat.title}
                    </h3>
                    <p className="text-[15px] text-[#443F63] leading-[1.68]">
                      {feat.detail}
                    </p>
                  </article>
                </ObservatoryReveal>
              ))}
            </div>
          </div>
        </section>

        {/* Interactive Four-Tab Research Modes Showcase */}
        <ResearchLensesShowcase onOpenAuth={onOpenAuth} />

        {/* How NEXUS Works Section */}
        <section
          id="how-it-works"
          className="scroll-mt-20 bg-[#F3F0F8] py-20 lg:py-24 border-b border-[#17152D]/10"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-12">
            <ObservatoryReveal>
              <div className="max-w-2xl space-y-3">
                <SectionCoordinateHeader
                  index="03"
                  label="How It Works"
                  rightLabel="Four Simple Steps"
                />
                <h2 className="font-display text-3xl sm:text-4xl text-[#17152D] leading-tight text-balance">
                  How NEXUS works
                </h2>
                <p className="text-[15px] text-[#443F63] leading-relaxed">
                  From uploading your readings to verifying page references, every
                  step stays clear and under your control.
                </p>
              </div>
            </ObservatoryReveal>

            {/* Connected Progress Track (Desktop LG+) */}
            <div className="relative pt-2">
              <div
                className="hidden lg:block absolute top-8 left-8 right-8 h-px bg-linear-to-r from-[#7779C9]/45 via-[#4E9994]/65 to-[#48417F]/45 pointer-events-none"
                aria-hidden="true"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 relative">
                {workflowSteps.map((item, idx) => (
                  <ObservatoryReveal key={item.step} delay={idx * 0.08}>
                    <div className="group h-full pt-4 lg:pt-0 space-y-4">
                      <div className="flex items-center justify-between lg:justify-start lg:gap-3">
                        <span className="w-8 h-8 rounded-full bg-[#17152D] text-[#FFFFFF] font-mono text-xs font-semibold flex items-center justify-center shadow-[0_6px_18px_-6px_rgba(23,21,45,0.45)] group-hover:bg-[#2C6B67] transition-colors tabular-nums relative z-10">
                          0{idx + 1}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#2C6B67]">
                          {item.step}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-[#48417F]/18 lg:border-t-0 space-y-2">
                        <h3 className="font-display text-xl text-[#17152D] leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-[14.5px] text-[#443F63] leading-[1.68]">
                          {item.body}
                        </p>
                      </div>
                    </div>
                  </ObservatoryReveal>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Our Approach / Private Space Closing Band */}
        <section id="approach" className="scroll-mt-20 bg-[#F3F0F8] py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-8">
            <ObservatoryReveal>
              <div className="relative overflow-hidden rounded-xl bg-observatory-dome text-[#F3F0F8] p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8 border border-[#48417F]/35">
                <ObservatoryAmbientField intensity="subtle" showMeridian={false} />
                <div className="relative space-y-3 max-w-2xl">
                  <div className="inline-flex items-center gap-2 font-mono text-xs text-[#7BC5C0]">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Our Approach</span>
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl text-[#FFFFFF] text-balance">
                    Your own research space
                  </h2>
                  <p className="text-sm sm:text-[15.5px] text-[#CECAE7] leading-relaxed">
                    Every account begins clean and stays completely private. Your
                    uploaded papers, saved research sessions, and personal notes
                    belong strictly to you — never shared across accounts or mixed
                    with anyone else’s library.
                  </p>
                </div>
                <div className="relative flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="px-4 py-2.5 rounded-md border border-[#FFFFFF]/24 text-[#F3F0F8] hover:bg-[#FFFFFF]/10 text-xs font-semibold transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0]"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="px-5 py-2.5 rounded-md bg-linear-to-r from-[#4E9994] to-[#5674AD] hover:from-[#428883] hover:to-[#4A669C] text-[#FFFFFF] text-xs font-semibold transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0]"
                  >
                    Create Account
                  </button>
                </div>
              </div>
            </ObservatoryReveal>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#17152D]/10 bg-[#F3F0F8] pt-7 pb-22 md:pb-7">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5C587A]">
          <span className="font-medium text-[#443F63]">
            NEXUS Research · Your personal workspace for deeper reading
          </span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-[#17152D] transition-colors"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="hover:text-[#17152D] transition-colors"
            >
              Create Account
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Tubelight Bottom Navigation Dock */}
      <div className="md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40">
        <NavBar
          items={LANDING_NAV_ITEMS}
          activeTab={activeSection}
          onSelectItem={handleNavSelect}
          layoutId="nexus-tubelight-mobile"
          compactMobile
        />
      </div>
    </div>
  );
};
