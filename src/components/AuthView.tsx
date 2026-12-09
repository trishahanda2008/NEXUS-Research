import { ArrowLeft, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { AuthUser } from '../types/research';
import { NexusLogoMark } from './NexusMark';
import { OBSERVATORY_EASE, ObservatoryAmbientField } from './ObservatoryMotion';

interface AuthViewProps {
  initialMode: 'login' | 'register';
  onBackToHome: () => void;
  onModeChange?: (mode: 'login' | 'register') => void;
  onAuthenticated: (user: AuthUser, authMode: 'login' | 'register') => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode,
  onBackToHome,
  onModeChange,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    setMode(initialMode);
    setError(null);
  }, [initialMode]);

  const switchMode = (next: 'login' | 'register') => {
    if (next === mode) return;
    setMode(next);
    setError(null);
    setConfirmPassword('');
    onModeChange?.(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (mode === 'register' && trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !emailPattern.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match. Please re-enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const result =
        mode === 'register'
          ? await api.register({
              name: trimmedName,
              email: trimmedEmail,
              password,
            })
          : await api.login({
              email: trimmedEmail,
              password,
            });
      onAuthenticated(result.user, mode);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to authenticate. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 md:grid-cols-12 bg-[#FAF9FD] text-[#17152D]">
      {/* LEFT PANEL — Immersive NEXUS Orbital & Glass Atmospheric Visual */}
      <aside className="md:col-span-5 lg:col-span-6 bg-observatory-dome text-[#F3F0F8] relative overflow-hidden flex flex-col justify-between p-6 sm:p-10 lg:p-14 md:min-h-screen">
        <ObservatoryAmbientField intensity="hero" />

        {/* Subtle Abstract Glowing Orbital & Glass Forms */}
        <div
          className="hidden md:flex items-center justify-center absolute inset-0 pointer-events-none select-none"
          aria-hidden="true"
        >
          {/* Frosted subtle glass ring layer */}
          <div className="relative w-[420px] h-[420px] lg:w-[500px] lg:h-[500px] flex items-center justify-center">
            <div className="absolute inset-8 rounded-full border border-[#FFFFFF]/10 bg-linear-to-br from-[#FFFFFF]/[0.045] to-transparent backdrop-blur-[2px]" />
            <div className="absolute inset-24 rounded-full border border-[#7BC5C0]/16 bg-linear-to-tr from-[#4E9994]/[0.06] via-transparent to-[#7779C9]/[0.08]" />

            <svg
              viewBox="0 0 420 420"
              fill="none"
              className="w-full h-full opacity-85"
            >
              <defs>
                <radialGradient id="authOrbGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#7BC5C0" stopOpacity="0.45" />
                  <stop offset="50%" stopColor="#7779C9" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#121026" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="authOrbitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#9B9CE0" stopOpacity="0.7" />
                  <stop offset="50%" stopColor="#7BC5C0" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#5674AD" stopOpacity="0.25" />
                </linearGradient>
              </defs>

              <circle cx="210" cy="210" r="140" fill="url(#authOrbGlow)" />

              <g className="animate-orbit-slow">
                <circle
                  cx="210"
                  cy="210"
                  r="176"
                  stroke="#9B9CE0"
                  strokeOpacity="0.24"
                  strokeWidth="1"
                  strokeDasharray="3 7"
                />
                <circle cx="210" cy="34" r="3.2" fill="#7BC5C0" />
                <circle cx="386" cy="210" r="2.4" fill="#9B9CE0" />
                <circle cx="84" cy="334" r="2" fill="#E4E0F8" fillOpacity="0.75" />
              </g>

              <g className="animate-orbit-reverse">
                <ellipse
                  cx="210"
                  cy="210"
                  rx="162"
                  ry="66"
                  transform="rotate(-26 210 210)"
                  stroke="url(#authOrbitGrad)"
                  strokeWidth="1.2"
                />
                <circle cx="356" cy="140" r="2.8" fill="#4E9994" />
                <circle cx="64" cy="280" r="2.2" fill="#C8C6EB" />
              </g>

              <g className="animate-orbit-medium">
                <circle
                  cx="210"
                  cy="210"
                  r="88"
                  stroke="#4E9994"
                  strokeOpacity="0.32"
                  strokeWidth="1"
                  strokeDasharray="10 14"
                />
                <circle cx="298" cy="210" r="2.4" fill="#7BC5C0" />
              </g>

              <g className="animate-core-breathe">
                <circle cx="210" cy="210" r="26" fill="#17152D" fillOpacity="0.88" stroke="#7BC5C0" strokeOpacity="0.6" strokeWidth="1.2" />
                <circle cx="210" cy="210" r="7" fill="#7BC5C0" />
                <circle cx="210" cy="210" r="2.8" fill="#FFFFFF" />
              </g>
            </svg>
          </div>
        </div>

        {/* Left Panel Header: Brand + Back Home */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <NexusLogoMark tone="light" className="w-8 h-8" />
            <span className="font-display text-lg tracking-tight text-[#FFFFFF] whitespace-nowrap">
              NEXUS Research
            </span>
          </div>

          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D6D2EA] hover:text-[#FFFFFF] px-3 py-1.5 rounded-md border border-[#FFFFFF]/14 bg-[#FFFFFF]/6 hover:bg-[#FFFFFF]/12 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Home</span>
          </button>
        </div>

        {/* Left Panel Editorial Statement */}
        <div className="relative z-10 my-6 md:my-auto max-w-md space-y-4">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: OBSERVATORY_EASE }}
            className="space-y-3"
          >
            <div className="font-mono text-xs text-[#7BC5C0]">
              Your Research Studio
            </div>
            <h2 className="font-display text-2xl sm:text-3xl lg:text-[2.35rem] leading-[1.14] text-[#FFFFFF] text-balance">
              Every great discovery begins with a question.
            </h2>
            <p className="text-sm sm:text-[15px] text-[#CECAE7] leading-relaxed">
              Keep your readings, notes, and source-grounded answers together in
              one calm, private space.
            </p>
          </motion.div>
        </div>

        {/* Quiet Left Panel Footer */}
        <div className="relative z-10 hidden md:flex items-center justify-between gap-4 pt-5 border-t border-[#FFFFFF]/12 text-xs text-[#BEB9DC]">
          <span>Private library per account</span>
          <span className="text-[#7BC5C0]">Direct page references</span>
        </div>
      </aside>

      {/* RIGHT PANEL — Clean, Spacious Light Authentication Surface */}
      <main className="md:col-span-7 lg:col-span-6 flex flex-col justify-center px-5 py-8 sm:px-10 sm:py-12 lg:px-16 bg-[#FAF9FD]">
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: OBSERVATORY_EASE }}
          className="w-full max-w-[430px] mx-auto space-y-7"
        >
          {/* Mode Switcher */}
          <div
            role="tablist"
            aria-label="Account access mode"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EFEBF7] border border-[#17152D]/10"
          >
            {(['login', 'register'] as const).map((tab) => {
              const active = mode === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchMode(tab)}
                  className={`relative px-4 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] ${
                    active
                      ? 'text-[#17152D]'
                      : 'text-[#48417F] hover:text-[#17152D]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="authModeIndicator"
                      transition={
                        reducedMotion
                          ? { duration: 0.01 }
                          : { duration: 0.22, ease: OBSERVATORY_EASE }
                      }
                      className="absolute inset-0 rounded-md bg-[#FFFFFF] shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">
                    {tab === 'login' ? 'Sign In' : 'Create Account'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Form Heading */}
          <AnimatePresence mode="wait">
            <motion.div
              key={mode}
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: OBSERVATORY_EASE }}
              className="space-y-1.5"
            >
              <h1 className="font-display text-3xl sm:text-[34px] leading-tight text-[#17152D]">
                {mode === 'login'
                  ? 'Welcome back.'
                  : 'Start your research journey.'}
              </h1>
              <p className="text-[14.5px] text-[#4C476B] leading-relaxed">
                {mode === 'login'
                  ? 'Continue your research journey.'
                  : 'Create your personal space to explore and understand research.'}
              </p>
            </motion.div>
          </AnimatePresence>

          {/* Authentication Form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  role="alert"
                  className="p-3.5 rounded-lg bg-[#FDF1F2] border border-[#E7C2C8] text-xs font-medium text-[#8C2D3D]"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence initial={false}>
              {mode === 'register' && (
                <motion.div
                  key="register-name-field"
                  initial={reducedMotion ? false : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: OBSERVATORY_EASE }}
                  className="space-y-1.5"
                >
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-semibold text-[#17152D]"
                  >
                    Name
                  </label>
                  <div className="relative group">
                    <User className="w-4 h-4 text-[#6B678E] group-focus-within:text-[#2C6B67] transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#FFFFFF] border border-[#17152D]/16 text-sm text-[#17152D] placeholder:text-[#8681A5] transition-all duration-150 focus:outline-none focus:border-[#4E9994] focus:ring-2 focus:ring-[#4E9994]/20"
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-[#17152D]"
              >
                Email address
              </label>
              <div className="relative group">
                <Mail className="w-4 h-4 text-[#6B678E] group-focus-within:text-[#2C6B67] transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#FFFFFF] border border-[#17152D]/16 text-sm text-[#17152D] placeholder:text-[#8681A5] transition-all duration-150 focus:outline-none focus:border-[#4E9994] focus:ring-2 focus:ring-[#4E9994]/20"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-[#17152D]"
              >
                Password
              </label>
              <div className="relative group">
                <Lock className="w-4 h-4 text-[#6B678E] group-focus-within:text-[#2C6B67] transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 8 : undefined}
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === 'register'
                      ? 'Minimum 8 characters'
                      : 'Enter your password'
                  }
                  className="w-full pl-10 pr-10 py-2.5 rounded-lg bg-[#FFFFFF] border border-[#17152D]/16 text-sm text-[#17152D] placeholder:text-[#8681A5] transition-all duration-150 focus:outline-none focus:border-[#4E9994] focus:ring-2 focus:ring-[#4E9994]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B678E] hover:text-[#17152D] p-1.5 rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994]"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <AnimatePresence initial={false}>
              {mode === 'register' && (
                <motion.div
                  key="register-confirm-password-field"
                  initial={reducedMotion ? false : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: OBSERVATORY_EASE }}
                  className="space-y-1.5"
                >
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-semibold text-[#17152D]"
                  >
                    Confirm password
                  </label>
                  <div className="relative group">
                    <Lock className="w-4 h-4 text-[#6B678E] group-focus-within:text-[#2C6B67] transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-lg bg-[#FFFFFF] border border-[#17152D]/16 text-sm text-[#17152D] placeholder:text-[#8681A5] transition-all duration-150 focus:outline-none focus:border-[#4E9994] focus:ring-2 focus:ring-[#4E9994]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={
                        showConfirmPassword
                          ? 'Hide confirmation password'
                          : 'Show confirmation password'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B678E] hover:text-[#17152D] p-1.5 rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994]"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-linear-to-r from-[#17152D] via-[#342E68] to-[#2C6B67] hover:opacity-95 disabled:opacity-60 text-[#FFFFFF] text-sm font-semibold transition-all duration-150 mt-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] focus-visible:ring-offset-2"
            >
              {submitting
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </button>

            <div className="pt-3 text-center text-xs text-[#5C587A]">
              {mode === 'login' ? (
                <>
                  New to NEXUS Research?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-semibold text-[#2C6B67] hover:text-[#17152D] underline decoration-[#4E9994] underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] rounded-xs"
                  >
                    Create Account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[#2C6B67] hover:text-[#17152D] underline decoration-[#4E9994] underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4E9994] rounded-xs"
                  >
                    Sign In
                  </button>
                </>
              )}
            </div>
          </form>
        </motion.div>
      </main>
    </div>
  );
};
