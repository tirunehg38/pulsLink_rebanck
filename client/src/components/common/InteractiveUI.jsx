import React, { useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useSpringValues } from '../landing/springPhysics.js';

/**
 * Circular Sun/Moon toggle button matching the Landing Page header control.
 */
export function ThemeToggleButton({ className = '' }) {
  const { darkMode, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={darkMode ? 'Switch to daylight mode' : 'Switch to dark mode'}
      title={darkMode ? 'Switch to daylight mode' : 'Switch to dark mode'}
      className={`w-9 h-9 rounded-full border flex items-center justify-center transition-all shadow-xs cursor-pointer shrink-0 ${
        darkMode
          ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
          : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-amber-500'
      } ${className}`}
    >
      {darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
    </button>
  );
}

/**
 * Smooth cubic-eased count-up numeral for KPI cards across all portals.
 */
export function AnimatedNumber({ value, duration = 650, suffix = '' }) {
  const numericTarget = typeof value === 'number' && Number.isFinite(value) ? value : null;
  const [display, setDisplay] = useState(numericTarget ?? 0);
  const fromRef = useRef(numericTarget ?? 0);

  useEffect(() => {
    if (numericTarget === null) return undefined;
    const startVal = fromRef.current;
    const delta = numericTarget - startVal;
    if (delta === 0) return undefined;

    let rafId = null;
    const startTime = performance.now();

    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startVal + delta * eased);
      setDisplay(next);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        fromRef.current = numericTarget;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      fromRef.current = numericTarget;
    };
  }, [numericTarget, duration]);

  if (numericTarget === null) return <>—</>;
  return (
    <span className="tabular-nums">
      {display.toLocaleString()}
      {suffix}
    </span>
  );
}

/**
 * Interactive subtle 3D spring-physics wrapper reusing landing page springPhysics.
 */
export function GlassTiltCard({ children, className = '', maxTilt = 4 }) {
  const ref = useRef(null);
  const [target, setTarget] = useState({ rx: 0, ry: 0 });
  const spring = useSpringValues({ rx: 0, ry: 0 }, target, { stiffness: 150, damping: 18, mass: 1 });

  const handleMove = (event) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    setTarget({ rx: -ny * maxTilt, ry: nx * maxTilt });
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={() => setTarget({ rx: 0, ry: 0 })}
      style={{
        perspective: '1100px',
        transform: `rotateX(${spring.rx}deg) rotateY(${spring.ry}deg)`
      }}
      className={className}
    >
      {children}
    </div>
  );
}

/**
 * Subtle fade + slide-up page/tab entrance animation.
 */
export function PageTransition({ routeKey, children, className = '' }) {
  return (
    <div key={routeKey} className={`pl-page-enter ${className}`}>
      {children}
    </div>
  );
}

/**
 * IntersectionObserver scroll-reveal container for landing and portal sections.
 */
export function RevealOnScroll({ children, className = '', delayMs = 0 }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || visible || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transition-all duration-500 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
      } ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Shimmer skeleton loader matching the 4-KPI + 2-Panel dashboard layout.
 */
export function PortalSkeleton({ label = 'Loading live portal data…' }) {
  const { darkMode } = useTheme();
  const cardBg = darkMode
    ? 'bg-[#111827] border-slate-800'
    : 'bg-white/90 border-slate-200/90 shadow-xs';
  const shimmer = darkMode ? 'pl-shimmer-dark' : 'pl-shimmer-light';

  return (
    <div role="status" aria-label={label} className="space-y-5 pl-page-enter">
      <div className={`rounded-3xl border p-6 ${cardBg}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2.5 flex-1">
            <div className={`h-4 w-36 rounded-full ${shimmer}`} />
            <div className={`h-7 w-64 max-w-full rounded-xl ${shimmer}`} />
            <div className={`h-3.5 w-80 max-w-full rounded-lg ${shimmer}`} />
          </div>
          <div className={`h-10 w-44 rounded-full ${shimmer}`} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className={`rounded-2xl border p-5 space-y-3 ${cardBg}`}>
            <div className={`h-4 w-28 rounded-lg ${shimmer}`} />
            <div className={`h-9 w-24 rounded-xl ${shimmer}`} />
            <div className={`h-3 w-full rounded-lg ${shimmer}`} />
            <div className={`h-3 w-2/3 rounded-lg ${shimmer}`} />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {[0, 1].map((idx) => (
          <div key={idx} className={`rounded-2xl border overflow-hidden ${cardBg}`}>
            <div className={`h-14 w-full ${shimmer}`} />
            <div className="p-5 space-y-3">
              <div className={`h-4 w-3/4 rounded-lg ${shimmer}`} />
              <div className={`h-36 w-full rounded-xl ${shimmer}`} />
              <div className={`h-4 w-1/2 rounded-lg ${shimmer}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
