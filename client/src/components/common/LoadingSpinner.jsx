import React from 'react';

/**
 * Standardized SVG Loading Spinner
 * Styled with 1.7px outline stroke matching Photo 5 Design System Iconography.
 */
export default function LoadingSpinner({
  size = 'md',
  color = 'current',
  className = '',
  label
}) {
  const sizeMap = {
    xs: 'w-3.5 h-3.5',
    sm: 'w-4 h-4',
    md: 'w-5 h-5',
    lg: 'w-7 h-7',
    xl: 'w-10 h-10',
  };

  const colorMap = {
    current: 'text-current',
    white: 'text-white',
    emerald: 'text-[#10B981]',
    cyan: 'text-[#22D3EE]',
    red: 'text-[#EF4444]',
    blue: 'text-[#2563EB]',
  };

  const dimension = sizeMap[size] || sizeMap.md;
  const strokeColor = colorMap[color] || colorMap.current;

  return (
    <div className={`inline-flex items-center gap-2 ${className}`} role="status">
      <svg
        className={`animate-spin ${dimension} ${strokeColor}`}
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="2.5"
        />
        <path
          className="opacity-90"
          fill="currentColor"
          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
        />
      </svg>
      {label && <span className="text-xs text-inherit">{label}</span>}
      <span className="sr-only">{label || 'Loading...'}</span>
    </div>
  );
}
