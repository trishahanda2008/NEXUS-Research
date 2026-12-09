import React from 'react';

interface EmptyStateIllustrationProps {
  variant: 'library' | 'workspace' | 'references' | 'search';
}

export const EmptyStateIllustration: React.FC<EmptyStateIllustrationProps> = ({
  variant,
}) => {
  if (variant === 'workspace') {
    return (
      <svg
        viewBox="0 0 220 128"
        fill="none"
        className="w-48 h-28 mx-auto animate-observatory-float"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="wsOrb" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#7779C9" stopOpacity="0.22" />
            <stop offset="65%" stopColor="#4E9994" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#F3F0F8" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="64" r="56" fill="url(#wsOrb)" />
        <ellipse
          cx="110"
          cy="64"
          rx="84"
          ry="28"
          transform="rotate(-14 110 64)"
          stroke="#48417F"
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />
        <ellipse
          cx="110"
          cy="64"
          rx="74"
          ry="24"
          transform="rotate(20 110 64)"
          stroke="#4E9994"
          strokeOpacity="0.38"
          strokeWidth="1.15"
          strokeDasharray="3 3"
        />
        <circle
          cx="110"
          cy="64"
          r="20"
          fill="#FFFFFF"
          stroke="#48417F"
          strokeOpacity="0.38"
          strokeWidth="1.35"
        />
        <circle cx="110" cy="64" r="7" fill="#4E9994" fillOpacity="0.85" />
        <circle cx="38" cy="82" r="4.5" fill="#7779C9" />
        <circle cx="178" cy="44" r="4.5" fill="#4E9994" />
        <circle cx="154" cy="96" r="3.5" fill="#17152D" fillOpacity="0.55" />
      </svg>
    );
  }

  if (variant === 'references') {
    return (
      <svg
        viewBox="0 0 180 110"
        fill="none"
        className="w-36 h-24 mx-auto animate-observatory-float"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="refBeam" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4E9994" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#7779C9" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        <circle cx="90" cy="55" r="40" fill="url(#refBeam)" />
        <g className="animate-orbit-slow">
          <circle
            cx="90"
            cy="55"
            r="34"
            stroke="#4E9994"
            strokeOpacity="0.45"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />
          <circle cx="90" cy="21" r="2.8" fill="#4E9994" />
        </g>
        <path
          d="M54 55H126M90 21V89"
          stroke="#48417F"
          strokeOpacity="0.22"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
        <path
          d="M70 46H110M70 55H104M70 64H96"
          stroke="#17152D"
          strokeOpacity="0.55"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="118" cy="36" r="4" fill="#4E9994" />
        <circle cx="62" cy="74" r="3.5" fill="#7779C9" />
      </svg>
    );
  }

  if (variant === 'search') {
    return (
      <svg
        viewBox="0 0 180 110"
        fill="none"
        className="w-36 h-24 mx-auto animate-observatory-float"
        aria-hidden="true"
      >
        <circle
          cx="82"
          cy="52"
          r="28"
          fill="#FFFFFF"
          stroke="#7779C9"
          strokeWidth="1.5"
        />
        <g className="animate-orbit-reverse">
          <circle
            cx="82"
            cy="52"
            r="19"
            stroke="#4E9994"
            strokeOpacity="0.5"
            strokeWidth="1.15"
            strokeDasharray="3 3"
          />
        </g>
        <path
          d="M103 73L122 92"
          stroke="#17152D"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="82" cy="52" r="4" fill="#48417F" />
      </svg>
    );
  }

  // 'library'
  return (
    <svg
      viewBox="0 0 210 120"
      fill="none"
      className="w-44 h-26 mx-auto animate-observatory-float"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="libOrb" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#4E9994" stopOpacity="0.2" />
          <stop offset="65%" stopColor="#7779C9" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#F3F0F8" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="105" cy="60" r="52" fill="url(#libOrb)" />
      <ellipse
        cx="105"
        cy="60"
        rx="74"
        ry="25"
        transform="rotate(-12 105 60)"
        stroke="#7779C9"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      <path
        d="M52 72L105 32L158 72L105 90L52 72Z"
        fill="#FFFFFF"
        fillOpacity="0.88"
        stroke="#48417F"
        strokeOpacity="0.38"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path
        d="M105 32V90"
        stroke="#4E9994"
        strokeOpacity="0.5"
        strokeWidth="1.2"
      />
      <circle cx="105" cy="32" r="4" fill="#4E9994" />
      <circle cx="158" cy="72" r="3.5" fill="#7779C9" />
      <circle cx="52" cy="72" r="3.5" fill="#17152D" />
    </svg>
  );
};
