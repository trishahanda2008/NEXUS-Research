import { motion, useReducedMotion } from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';

export const OBSERVATORY_EASE: [number, number, number, number] = [
  0.16, 1, 0.3, 1,
];

interface ObservatoryAmbientFieldProps {
  intensity?: 'hero' | 'panel' | 'subtle';
  showMeridian?: boolean;
}

/**
 * Slowly evolving atmospheric light domes and celestial coordinate grids.
 * Animates only GPU-composited transform and opacity layers.
 */
export const ObservatoryAmbientField: React.FC<
  ObservatoryAmbientFieldProps
> = ({ intensity = 'hero', showMeridian = true }) => {
  const glowOpacity =
    intensity === 'hero'
      ? 'opacity-100'
      : intensity === 'panel'
      ? 'opacity-80'
      : 'opacity-55';

  return (
    <div
      className={`absolute inset-0 overflow-hidden pointer-events-none select-none ${glowOpacity}`}
      aria-hidden="true"
    >
      {/* Slowly drifting periwinkle atmospheric dome */}
      <div
        className="absolute -top-1/3 -right-1/6 w-[62%] h-[78%] rounded-full animate-observatory-drift-a"
        style={{
          background:
            'radial-gradient(circle, rgba(119, 121, 201, 0.28) 0%, rgba(72, 65, 127, 0.09) 48%, transparent 72%)',
        }}
      />

      {/* Counter-drifting muted teal observatory light */}
      <div
        className="absolute -bottom-1/3 -left-1/6 w-[56%] h-[72%] rounded-full animate-observatory-drift-b"
        style={{
          background:
            'radial-gradient(circle, rgba(78, 153, 148, 0.24) 0%, rgba(44, 107, 103, 0.08) 46%, transparent 72%)',
        }}
      />

      {/* Subtle deep-blue ambient halo */}
      {intensity !== 'subtle' && (
        <div
          className="absolute top-1/4 left-1/3 w-[44%] h-[48%] rounded-full animate-observatory-drift-a"
          style={{
            animationDelay: '-8s',
            background:
              'radial-gradient(circle, rgba(86, 116, 173, 0.16) 0%, transparent 70%)',
          }}
        />
      )}

      {/* Subtle constellation particles */}
      {intensity !== 'subtle' && (
        <svg
          viewBox="0 0 1200 720"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full opacity-55"
        >
          <circle cx="148" cy="132" r="1.4" fill="#E4E0F8" className="animate-particle-twinkle" />
          <circle cx="386" cy="96" r="1.2" fill="#7BC5C0" className="animate-particle-twinkle" style={{ animationDelay: '1.2s' }} />
          <circle cx="712" cy="148" r="1.6" fill="#C8C6EB" className="animate-particle-twinkle" style={{ animationDelay: '2.4s' }} />
          <circle cx="984" cy="112" r="1.4" fill="#7BC5C0" className="animate-particle-twinkle" style={{ animationDelay: '0.7s' }} />
          <circle cx="1090" cy="342" r="1.3" fill="#E4E0F8" className="animate-particle-twinkle" style={{ animationDelay: '3.1s' }} />
          <circle cx="234" cy="492" r="1.5" fill="#9B9CE0" className="animate-particle-twinkle" style={{ animationDelay: '1.8s' }} />
          <circle cx="546" cy="588" r="1.2" fill="#7BC5C0" className="animate-particle-twinkle" style={{ animationDelay: '2.9s' }} />
          <circle cx="888" cy="542" r="1.5" fill="#E4E0F8" className="animate-particle-twinkle" style={{ animationDelay: '0.4s' }} />
        </svg>
      )}

      {/* Precision meridian and coordinate lattice */}
      {showMeridian && (
        <div className="absolute inset-0 bg-observatory-meridian opacity-55" />
      )}
      <div className="absolute inset-0 bg-celestial-coordinates opacity-45" />
    </div>
  );
};

interface ObservatoryRevealProps {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}

export const ObservatoryReveal: React.FC<ObservatoryRevealProps> = ({
  children,
  delay = 0,
  y = 14,
  className = '',
}) => {
  const reduced = useReducedMotion();

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.48, delay, ease: OBSERVATORY_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface AnimatedNumberProps {
  value: number;
  className?: string;
}

/**
 * Smoothly animates real corpus numeric counters when values change.
 * Respects prefers-reduced-motion and never fabricates figures.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  className = '',
}) => {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (reduced) {
      prevRef.current = value;
      setDisplay(value);
      return;
    }

    const start = prevRef.current;
    const end = value;
    if (start === end) {
      setDisplay(end);
      return;
    }

    let rafId = 0;
    const duration = 420;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(start + (end - start) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = end;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, reduced]);

  return <span className={`tabular-nums ${className}`}>{display}</span>;
};

interface SynthesisOrbitLoaderProps {
  modeLabel: string;
  sourceCount: number;
}

/**
 * Observatory synthesis indicator showing orbital light paths and active pipeline stages
 * while the server retrieves passages and synthesizes a grounded answer.
 */
export const SynthesisOrbitLoader: React.FC<SynthesisOrbitLoaderProps> = ({
  modeLabel,
  sourceCount,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl bg-observatory-dome text-[#F3F0F8] border border-[#7779C9]/25 p-6 sm:p-7 relative overflow-hidden shadow-[0_18px_45px_-20px_rgba(23,21,45,0.45)]"
    >
      <ObservatoryAmbientField intensity="subtle" showMeridian={false} />

      <div className="relative flex flex-col sm:flex-row sm:items-center gap-6">
        <div className="w-20 h-20 shrink-0 mx-auto sm:mx-0">
          <svg
            viewBox="0 0 96 96"
            fill="none"
            className="w-full h-full"
            aria-hidden="true"
          >
            <circle
              cx="48"
              cy="48"
              r="38"
              stroke="#7779C9"
              strokeOpacity="0.28"
              strokeWidth="1"
            />
            <g className="animate-orbit-medium">
              <circle
                cx="48"
                cy="48"
                r="38"
                stroke="#4E9994"
                strokeWidth="1.5"
                strokeDasharray="18 220"
                strokeLinecap="round"
              />
              <circle cx="48" cy="10" r="3" fill="#7BC5C0" />
            </g>
            <g className="animate-orbit-reverse">
              <ellipse
                cx="48"
                cy="48"
                rx="28"
                ry="14"
                transform="rotate(-28 48 48)"
                stroke="#9B9CE0"
                strokeOpacity="0.65"
                strokeWidth="1.2"
              />
              <circle cx="72" cy="34" r="2.5" fill="#C8C6EB" />
            </g>
            <circle
              cx="48"
              cy="48"
              r="11"
              fill="#1E1B3B"
              stroke="#4E9994"
              strokeWidth="1.4"
            />
            <circle cx="48" cy="48" r="4" fill="#4E9994" />
          </svg>
        </div>

        <div className="flex-1 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs text-[#7BC5C0]">
              {modeLabel} Synthesis · {sourceCount} source
              {sourceCount === 1 ? '' : 's'}
            </span>
            <span className="font-mono text-[11px] text-[#BEB9DC]">
              Hybrid Retrieval → Citation Audit
            </span>
          </div>

          <h3 className="font-display text-xl text-[#FFFFFF]">
            Tracing relevant excerpts and verifying page anchors...
          </h3>

          <div className="h-1 w-full rounded-full bg-[#FFFFFF]/10 overflow-hidden">
            <motion.div
              className="h-full w-1/2 rounded-full bg-linear-to-r from-[#4E9994] via-[#7779C9] to-[#7BC5C0]"
              initial={{ x: '-100%' }}
              animate={{ x: '220%' }}
              transition={{
                repeat: Infinity,
                duration: 1.8,
                ease: 'easeInOut',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
