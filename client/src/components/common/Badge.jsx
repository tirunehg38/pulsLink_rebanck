import React from 'react';

/**
 * PulseLink Operational Status Badge (Design System Spec: Section 04)
 * 
 * Semantic Variants:
 * - 'critical': Red dot, immediate blood request
 * - 'en_route': Cyan/blue dot, donor approaching
 * - 'verified': Green dot, physical receipt confirmed
 * - 'restock_needed': Amber/red dot, stock <= 2 units
 * - 'resting': Slate dot, 90-day cooldown active
 * - 'connected': Emerald dot, socket healthy
 * - 'simulation': Amber outline/text pill
 * - 'demo': Cyan/blue outline/text pill
 * - 'neutral': Gray border & subtle background
 */
export default function Badge({
  children,
  variant = 'neutral',
  size = 'sm',
  dot = false,
  pulse = false,
  icon: Icon,
  className = ''
}) {
  const sizeStyles = {
    xs: 'text-[10px] px-1.5 py-0.5 leading-none',
    sm: 'text-xs px-2.5 py-0.5',
    md: 'text-xs px-3 py-1 font-medium',
  };

  const variantStyles = {
    critical: {
      container: 'bg-red-950/40 text-red-400 border border-red-500/30',
      dot: 'bg-red-500',
    },
    en_route: {
      container: 'bg-cyan-950/40 text-[#22D3EE] border border-cyan-500/30',
      dot: 'bg-[#22D3EE]',
    },
    verified: {
      container: 'bg-emerald-950/40 text-[#10B981] border border-emerald-500/30',
      dot: 'bg-[#10B981]',
    },
    restock_needed: {
      container: 'bg-red-950/50 text-red-400 border border-red-500/50',
      dot: 'bg-red-500',
    },
    resting: {
      container: 'bg-[#182233] text-[#9CA3AF] border border-[#374151]',
      dot: 'bg-[#6B7280]',
    },
    connected: {
      container: 'bg-emerald-950/30 text-emerald-400 border border-emerald-500/30',
      dot: 'bg-[#10B981]',
    },
    simulation: {
      container: 'bg-amber-950/30 text-amber-400 border border-amber-500/40 font-semibold',
      dot: 'bg-amber-400',
    },
    demo: {
      container: 'bg-blue-950/30 text-[#3B82F6] border border-blue-500/30 font-semibold',
      dot: 'bg-[#3B82F6]',
    },
    occupied: {
      container: 'bg-amber-950/40 text-amber-300 border border-amber-600/30',
      dot: 'bg-amber-400',
    },
    neutral: {
      container: 'bg-[#111827] text-[#9CA3AF] border border-[#1F2937]',
      dot: 'bg-[#6B7280]',
    },
  };

  const style = variantStyles[variant] || variantStyles.neutral;
  const dimension = sizeStyles[size] || sizeStyles.sm;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium tracking-tight whitespace-nowrap transition-colors ${dimension} ${style.container} ${className}`}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot} ${pulse ? 'animate-pulse' : ''}`}
        />
      )}
      {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
      <span>{children}</span>
    </span>
  );
}
