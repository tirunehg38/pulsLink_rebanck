import React from 'react';
import LoadingSpinner from './LoadingSpinner.jsx';

/**
 * PulseLink Action Hierarchy Button (Design Spec: Section 06 & Photo 6)
 * 
 * Variants:
 * - 'emergency': Immediate broadcast action (#DC2626)
 * - 'dispatch': Coordination & map action (#2563EB)
 * - 'success': Clinical confirmation action (#10B981)
 * - 'destructive': Cancel / No-show action (Outline red / #EF4444)
 * - 'secondary': Neutral raised panel action (#182233 + #374151 border)
 * - 'ghost': Minimal transparent action
 */
export default function Button({
  children,
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  iconPosition = 'left',
  loading = false,
  disabled = false,
  fullWidth = false,
  className = '',
  type = 'button',
  onClick,
  ...rest
}) {
  const sizeStyles = {
    sm: 'h-8 px-3 text-xs gap-1.5',
    md: 'h-10 px-4 text-xs sm:text-sm gap-2',
    lg: 'h-12 px-6 text-sm font-semibold gap-2.5',
  };

  const variantStyles = {
    emergency: `
      bg-[#DC2626] text-white font-semibold
      hover:bg-[#EF4444] active:bg-[#991B1B]
      focus-visible:ring-2 focus-visible:ring-[#EF4444] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090D16]
      disabled:bg-[#1F2937] disabled:text-[#6B7280] disabled:cursor-not-allowed
      shadow-sm shadow-red-950/50
    `,
    dispatch: `
      bg-[#2563EB] text-white font-semibold
      hover:bg-[#3B82F6] active:bg-[#1D4ED8]
      focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090D16]
      disabled:bg-[#1F2937] disabled:text-[#6B7280] disabled:cursor-not-allowed
      shadow-sm shadow-blue-950/50
    `,
    success: `
      bg-[#10B981] text-white font-semibold
      hover:bg-[#34D399] active:bg-[#059669]
      focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090D16]
      disabled:bg-[#1F2937] disabled:text-[#6B7280] disabled:cursor-not-allowed
      shadow-sm shadow-emerald-950/50
    `,
    destructive: `
      bg-transparent border border-red-500/40 text-red-400 font-medium
      hover:bg-red-950/40 hover:border-red-500/70 hover:text-red-300
      active:bg-red-900/60
      focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#090D16]
      disabled:border-[#1F2937] disabled:text-[#6B7280] disabled:bg-transparent disabled:cursor-not-allowed
    `,
    secondary: `
      bg-[#182233] border border-[#374151] text-white font-medium
      hover:bg-[#1F2937] hover:border-gray-500
      active:bg-[#111827]
      focus-visible:ring-2 focus-visible:ring-blue-500
      disabled:bg-[#111827] disabled:text-[#6B7280] disabled:border-[#1F2937] disabled:cursor-not-allowed
    `,
    ghost: `
      bg-transparent text-[#9CA3AF] font-medium
      hover:text-white hover:bg-[#182233]
      active:bg-[#111827]
      disabled:text-[#6B7280] disabled:hover:bg-transparent disabled:cursor-not-allowed
    `
  };

  const isActuallyDisabled = disabled || loading;
  const dimension = sizeStyles[size] || sizeStyles.md;
  const style = variantStyles[variant] || variantStyles.secondary;

  return (
    <button
      type={type}
      disabled={isActuallyDisabled}
      onClick={onClick}
      className={`
        inline-flex items-center justify-center rounded-lg transition-all duration-150 outline-none select-none
        ${dimension}
        ${style}
        ${fullWidth ? 'w-full' : ''}
        ${className}
      `}
      {...rest}
    >
      {loading ? (
        <LoadingSpinner size="sm" color="current" />
      ) : (
        <>
          {Icon && iconPosition === 'left' && <Icon className="w-4 h-4 shrink-0 stroke-[1.8]" />}
          <span>{children}</span>
          {Icon && iconPosition === 'right' && <Icon className="w-4 h-4 shrink-0 stroke-[1.8]" />}
        </>
      )}
    </button>
  );
}
