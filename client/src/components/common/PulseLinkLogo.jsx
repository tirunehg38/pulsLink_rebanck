import React, { useId } from 'react';

/**
 * Signature PulseLink brand mark matching the Landing Page:
 * glossy ruby blood drop with white ECG pulse line + "PulseLink" wordmark.
 */
export default function PulseLinkLogo({
  darkMode = false,
  variant = 'auto', // 'auto' | 'light-text' | 'dark-text'
  size = 'md', // 'sm' | 'md' | 'lg'
  subtitle = ''
}) {
  const gradId = useId();
  const useLightText = variant === 'light-text' || (variant === 'auto' && darkMode);

  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-11 h-11'
  };

  const textSizes = {
    sm: 'text-lg',
    md: 'text-xl sm:text-2xl',
    lg: 'text-2xl'
  };

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span className={`relative flex items-center justify-center shrink-0 ${iconSizes[size] || iconSizes.md}`}>
        <svg viewBox="0 0 36 44" className="w-full h-full drop-shadow-md transition-transform group-hover:scale-105">
          <defs>
            <linearGradient id={gradId} x1="20%" y1="0%" x2="80%" y2="100%">
              <stop offset="0%" stopColor="#FF3B4E" />
              <stop offset="55%" stopColor="#DC2626" />
              <stop offset="100%" stopColor="#880E1B" />
            </linearGradient>
          </defs>
          <path
            d="M18 2 C18 2 4 18 4 28 C4 35.7 10.3 42 18 42 C25.7 42 32 35.7 32 28 C32 18 18 2 18 2 Z"
            fill={`url(#${gradId})`}
          />
          <polyline
            points="8,28 13,28 15.5,22 18.5,33 21,25 23,28 28,28"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className={`${textSizes[size] || textSizes.md} font-extrabold tracking-tight`}>
          <span className={useLightText ? 'text-white' : 'text-[#0F172A]'}>Pulse</span>
          <span className={useLightText ? 'text-[#60A5FA]' : 'text-[#1D63FF]'}>Link</span>
        </span>
        {subtitle ? (
          <span
            className={`text-[10.5px] font-medium tracking-tight mt-0.5 ${
              useLightText ? 'text-slate-300/85' : 'text-slate-500'
            }`}
          >
            {subtitle}
          </span>
        ) : null}
      </span>
    </span>
  );
}
