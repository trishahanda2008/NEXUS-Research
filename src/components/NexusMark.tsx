import React, { useState } from 'react';

interface NexusLogoMarkProps {
  className?: string;
  tone?: 'dark' | 'light';
}

export const NexusLogoMark: React.FC<NexusLogoMarkProps> = ({
  className = 'w-8 h-8',
  tone = 'dark',
}) => (
  <span
    className={`group/mark inline-flex items-center justify-center rounded-lg shrink-0 transition-transform duration-200 hover:scale-[1.04] ${
      tone === 'light'
        ? 'bg-[#FFFFFF]/12 border border-[#FFFFFF]/22 text-[#F3F0F8] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
        : 'bg-linear-to-br from-[#17152D] via-[#2C275B] to-[#264E54] border border-[#48417F]/40 text-[#F3F0F8]'
    } ${className}`}
    aria-hidden="true"
  >
    <svg viewBox="0 0 24 24" fill="none" className="w-[18px] h-[18px]">
      <circle
        cx="12"
        cy="12"
        r="8.75"
        stroke="#7779C9"
        strokeWidth="1.15"
        strokeOpacity="0.65"
      />
      <ellipse
        cx="12"
        cy="12"
        rx="8.75"
        ry="3.6"
        transform="rotate(-28 12 12)"
        stroke="#4E9994"
        strokeWidth="1.1"
        strokeOpacity="0.85"
      />
      <path
        d="M8.5 16L12 7L15.5 16L12 13.5L8.5 16Z"
        stroke="#F3F0F8"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="7" r="1.4" fill="#4E9994" />
      <circle cx="17.8" cy="8.7" r="1.15" fill="#7779C9" />
    </svg>
  </span>
);

interface SectionCoordinateHeaderProps {
  index: string;
  label: string;
  rightLabel?: string;
  dark?: boolean;
}

export const SectionCoordinateHeader: React.FC<SectionCoordinateHeaderProps> = ({
  index,
  label,
  rightLabel,
  dark = false,
}) => (
  <div
    className={`flex items-center justify-between gap-4 pb-3 border-b ${
      dark ? 'border-[#FFFFFF]/14' : 'border-[#17152D]/10'
    }`}
  >
    <div className="flex items-center gap-3 min-w-0">
      <span
        className={`font-mono text-xs font-medium tabular-nums shrink-0 ${
          dark ? 'text-[#7BC5C0]' : 'text-[#48417F]'
        }`}
      >
        {index}
      </span>
      <span
        className={`h-3 w-px ${dark ? 'bg-[#FFFFFF]/20' : 'bg-[#17152D]/16'}`}
        aria-hidden="true"
      />
      <span
        className={`text-[13px] font-medium truncate ${
          dark ? 'text-[#D6D2EA]' : 'text-[#443F63]'
        }`}
      >
        {label}
      </span>
    </div>
    {rightLabel && (
      <span
        className={`font-mono text-xs tabular-nums whitespace-nowrap shrink-0 ${
          dark ? 'text-[#A8A5CE]' : 'text-[#5C587A]'
        }`}
      >
        {rightLabel}
      </span>
    )}
  </div>
);

interface OrbitStageInfo {
  id: 'papers' | 'explore' | 'answers' | 'sources';
  step: string;
  label: string;
  summary: string;
  cx: number;
  cy: number;
  tx: number;
  ty: number;
  anchor: 'start' | 'end';
  color: string;
}

const ORBIT_STAGES: OrbitStageInfo[] = [
  {
    id: 'papers',
    step: '01',
    label: 'Your Papers',
    summary: 'Bring PDFs, Word documents, and study notes together in one private library.',
    cx: 120,
    cy: 102,
    tx: -14,
    ty: -12,
    anchor: 'end',
    color: '#9B9CE0',
  },
  {
    id: 'explore',
    step: '02',
    label: 'Explore Information',
    summary: 'NEXUS organizes every page so key concepts and passages are easy to discover.',
    cx: 344,
    cy: 112,
    tx: 14,
    ty: -10,
    anchor: 'start',
    color: '#7BC5C0',
  },
  {
    id: 'answers',
    step: '03',
    label: 'Get Clear Answers',
    summary: 'Ask questions, summarize long chapters, compare papers, and uncover insights.',
    cx: 132,
    cy: 226,
    tx: -14,
    ty: 18,
    anchor: 'end',
    color: '#7779C9',
  },
  {
    id: 'sources',
    step: '04',
    label: 'Check Your Sources',
    summary: 'Trace every answer directly back to exact page references in your documents.',
    cx: 336,
    cy: 222,
    tx: 14,
    ty: 18,
    anchor: 'start',
    color: '#4E9994',
  },
];

/**
 * Custom animated orbital visual for the Landing Hero representing the research journey:
 * Your Papers -> Explore Information -> Get Clear Answers -> Check Your Sources.
 */
export const OrbitalPipelineDiagram: React.FC = () => {
  const [selectedStageId, setSelectedStageId] =
    useState<OrbitStageInfo['id']>('papers');
  const activeStage =
    ORBIT_STAGES.find((s) => s.id === selectedStageId) || ORBIT_STAGES[0];

  return (
    <div className="space-y-3.5">
      <svg
        viewBox="0 0 460 324"
        fill="none"
        className="w-full h-auto select-none"
        role="img"
        aria-label="Animated orbital visual showing the four stages of exploring your research: Your Papers, Explore Information, Get Clear Answers, and Check Your Sources"
      >
        <defs>
          <radialGradient id="obsGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#7779C9" stopOpacity="0.42" />
            <stop offset="48%" stopColor="#4E9994" stopOpacity="0.2" />
            <stop offset="80%" stopColor="#5674AD" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#121026" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="coreLuminance" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="42%" stopColor="#7BC5C0" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#7779C9" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="orbitStroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#9B9CE0" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#7BC5C0" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#5674AD" stopOpacity="0.38" />
          </linearGradient>
          <linearGradient id="trailGradient" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7779C9" stopOpacity="0.2" />
            <stop offset="50%" stopColor="#7BC5C0" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#9B9CE0" stopOpacity="0.25" />
          </linearGradient>
        </defs>

        {/* Ambient multi-hue core halo */}
        <circle cx="230" cy="162" r="152" fill="url(#obsGlow)" />

        {/* Background subtle stars */}
        <g opacity="0.6">
          <circle cx="66" cy="54" r="1.3" fill="#E4E0F8" className="animate-particle-twinkle" />
          <circle cx="394" cy="48" r="1.5" fill="#7BC5C0" className="animate-particle-twinkle" style={{ animationDelay: '1.1s' }} />
          <circle cx="48" cy="272" r="1.2" fill="#9B9CE0" className="animate-particle-twinkle" style={{ animationDelay: '2.2s' }} />
          <circle cx="410" cy="278" r="1.4" fill="#E4E0F8" className="animate-particle-twinkle" style={{ animationDelay: '0.6s' }} />
          <circle cx="230" cy="24" r="1.2" fill="#7BC5C0" className="animate-particle-twinkle" style={{ animationDelay: '2.8s' }} />
        </g>

        {/* Subtle axis reticles */}
        <path
          d="M36 162H424M230 18V306"
          stroke="#FFFFFF"
          strokeOpacity="0.09"
          strokeWidth="1"
          strokeDasharray="3 6"
        />

        {/* Outer rotating orbital ring with drifting glowing nodes */}
        <g className="animate-orbit-slow">
          <circle
            cx="230"
            cy="162"
            r="130"
            stroke="#9B9CE0"
            strokeOpacity="0.26"
            strokeWidth="1"
            strokeDasharray="2 6"
          />
          <circle cx="230" cy="32" r="3" fill="#7BC5C0" fillOpacity="0.9" />
          <circle cx="360" cy="162" r="2.3" fill="#9B9CE0" fillOpacity="0.82" />
          <circle cx="138" cy="254" r="2.2" fill="#C8C6EB" fillOpacity="0.72" />
        </g>

        {/* Middle orbital path with counter-rotating travelers */}
        <g className="animate-orbit-reverse">
          <circle
            cx="230"
            cy="162"
            r="90"
            stroke="#4E9994"
            strokeOpacity="0.34"
            strokeWidth="1.1"
            strokeDasharray="5 7"
          />
          <circle cx="230" cy="72" r="2.8" fill="#4E9994" />
          <circle cx="140" cy="162" r="2.3" fill="#7779C9" />
          <circle cx="294" cy="226" r="2" fill="#7BC5C0" fillOpacity="0.85" />
        </g>

        {/* Inner light orbit */}
        <g className="animate-orbit-medium">
          <circle
            cx="230"
            cy="162"
            r="54"
            stroke="#5674AD"
            strokeOpacity="0.35"
            strokeWidth="1"
            strokeDasharray="12 18"
          />
          <circle cx="284" cy="162" r="2.2" fill="#E4E0F8" fillOpacity="0.85" />
        </g>

        {/* Tilted orbital ellipses */}
        <ellipse
          cx="230"
          cy="162"
          rx="148"
          ry="56"
          transform="rotate(-21 230 162)"
          stroke="url(#orbitStroke)"
          strokeWidth="1.25"
        />
        <ellipse
          cx="230"
          cy="162"
          rx="132"
          ry="47"
          transform="rotate(24 230 162)"
          stroke="#C8C6EB"
          strokeOpacity="0.24"
          strokeWidth="1"
        />

        {/* Knowledge chord paths linking the 4 stages */}
        <path
          d="M120 102L230 162L344 112M132 226L230 162L336 222"
          stroke="#7BC5C0"
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />
        <path
          d="M120 102L230 162L344 112M132 226L230 162L336 222"
          stroke="url(#trailGradient)"
          strokeWidth="1.7"
          strokeDasharray="10 38"
          strokeLinecap="round"
          className="animate-light-trail"
        />

        {/* Central luminous research core */}
        <g className="animate-core-breathe">
          <circle cx="230" cy="162" r="34" fill="url(#coreLuminance)" opacity="0.45" />
        </g>
        <circle
          cx="230"
          cy="162"
          r="26"
          fill="#17152D"
          stroke="#7BC5C0"
          strokeOpacity="0.72"
          strokeWidth="1.4"
        />
        <circle
          cx="230"
          cy="162"
          r="16"
          stroke="#9B9CE0"
          strokeOpacity="0.55"
          strokeWidth="1"
        />
        <circle cx="230" cy="162" r="7.5" fill="#4E9994" />
        <circle cx="230" cy="162" r="3.2" fill="#FFFFFF" />

        {/* Interactive Four Stage Nodes */}
        {ORBIT_STAGES.map((stage) => {
          const active = selectedStageId === stage.id;
          return (
            <g
              key={stage.id}
              transform={`translate(${stage.cx}, ${stage.cy})`}
              onMouseEnter={() => setSelectedStageId(stage.id)}
              onFocus={() => setSelectedStageId(stage.id)}
              onClick={() => setSelectedStageId(stage.id)}
              tabIndex={0}
              role="button"
              aria-label={`${stage.label}: ${stage.summary}`}
              aria-pressed={active}
              className="cursor-pointer focus:outline-none"
            >
              <circle
                r={active ? 18 : 12}
                fill={stage.color}
                fillOpacity={active ? 0.24 : 0.08}
                className="transition-all duration-200"
              />
              <circle
                r={active ? 9 : 7}
                fill="#121026"
                stroke={stage.color}
                strokeWidth={active ? 2 : 1.5}
                className="transition-all duration-200"
              />
              <circle r="3" fill={stage.color} />
              <text
                x={stage.tx}
                y={stage.ty}
                fill={active ? '#FFFFFF' : '#E4E0F4'}
                fontSize="11.5"
                fontWeight={active ? 600 : 500}
                fontFamily="Plus Jakarta Sans, sans-serif"
                textAnchor={stage.anchor}
              >
                {stage.label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Interactive stage explanation bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#FFFFFF]/6 border border-[#FFFFFF]/12 text-xs">
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-[11px] text-[#7BC5C0] tabular-nums">
            {activeStage.step}
          </span>
          <span className="font-semibold text-[#FFFFFF]">
            {activeStage.label}
          </span>
        </div>
        <span className="text-[#D2CEE9] leading-snug sm:text-right">
          {activeStage.summary}
        </span>
      </div>

      {/* Quick touch/keyboard pills for switching stages on small screens */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
        {ORBIT_STAGES.map((stage) => {
          const active = selectedStageId === stage.id;
          return (
            <button
              key={stage.id}
              type="button"
              onClick={() => setSelectedStageId(stage.id)}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0] ${
                active
                  ? 'bg-[#FFFFFF]/14 text-[#FFFFFF] border border-[#7BC5C0]/45'
                  : 'bg-[#FFFFFF]/4 text-[#C2BEE0] border border-[#FFFFFF]/8 hover:text-[#FFFFFF]'
              }`}
            >
              {stage.step} · {stage.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
