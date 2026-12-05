import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';

/**
 * Global navigation & scroll polish:
 * 1. Top cobalt progress bar on route transitions
 * 2. Smooth scroll-to-top on route change (preserving hash targets)
 * 3. Live scroll-progress hairline + floating Back-to-Top button
 */
export default function RouteExperience() {
  const { pathname, hash } = useLocation();
  const { darkMode } = useTheme();
  const [navProgress, setNavProgress] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [showTopBtn, setShowTopBtn] = useState(false);

  // Smooth scroll-to-top + top bar pulse on route navigation
  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    const startTimer = setTimeout(() => setNavProgress(72), 16);
    const midTimer = setTimeout(() => setNavProgress(100), 220);
    const hideTimer = setTimeout(() => setNavProgress(0), 460);

    return () => {
      clearTimeout(startTimer);
      clearTimeout(midTimer);
      clearTimeout(hideTimer);
    };
  }, [pathname, hash]);

  // Track window scroll progress for Back-to-Top pill & scroll indicator
  useEffect(() => {
    const onScroll = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight =
        document.documentElement.scrollHeight - document.documentElement.clientHeight;
      const ratio = docHeight > 0 ? Math.min(100, Math.round((scrollTop / docHeight) * 100)) : 0;
      setScrollProgress(ratio);
      setShowTopBtn(scrollTop > 340);
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname]);

  return (
    <>
      {/* Top Route Transition & Scroll Progress Bar */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 z-[70] h-[3px] pointer-events-none"
      >
        {navProgress > 0 ? (
          <div
            className="h-full bg-gradient-to-r from-[#0B5FFF] via-[#38BDF8] to-[#1D63FF] shadow-[0_0_10px_rgba(29,99,255,0.65)] transition-all duration-200 ease-out"
            style={{ width: `${navProgress}%` }}
          />
        ) : (
          scrollProgress > 2 && (
            <div
              className="h-full bg-gradient-to-r from-[#0B5FFF]/80 via-[#38BDF8]/80 to-[#1D63FF]/80 transition-[width] duration-75"
              style={{ width: `${scrollProgress}%` }}
            />
          )
        )}
      </div>

      {/* Floating Scroll-to-Top Pill Button */}
      {showTopBtn && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll back to top"
          className={`fixed bottom-5 right-5 z-[60] w-10 h-10 rounded-full border backdrop-blur-xl flex items-center justify-center shadow-lg transition-all hover:-translate-y-1 cursor-pointer ${
            darkMode
              ? 'bg-slate-900/90 border-slate-700 text-sky-300 hover:bg-slate-800 shadow-black/40'
              : 'bg-white/95 border-blue-200 text-[#1D63FF] hover:bg-blue-50 shadow-blue-500/15'
          }`}
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      )}
    </>
  );
}
