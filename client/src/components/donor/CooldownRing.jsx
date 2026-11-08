import React from 'react';

/**
 * PulseLink Cooldown Circular SVG Gauge
 * Supports both Desktop (Photo 4) and Mobile (Part 4) viewports.
 * 
 * Math:
 * - Circumference = 2 * PI * r
 * - StrokeDashoffset = Circumference - (progress * Circumference)
 */
export default function CooldownRing({
  daysElapsed = 62,
  totalDays = 90,
  daysRemaining = 28,
  variant = 'desktop', // 'desktop' | 'mobile'
  className = ''
}) {
  const radius = variant === 'mobile' ? 84 : 76;
  const strokeWidth = variant === 'mobile' ? 10 : 8;
  const size = (radius + strokeWidth) * 2 + 10;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;

  const progress = Math.min(1, Math.max(0, daysElapsed / totalDays));
  // In mobile view, progress indicates remaining days or elapsed
  const strokeDashoffset = circumference - (progress * circumference);

  if (variant === 'mobile') {
    return (
      <div className={`relative flex flex-col items-center justify-center ${className}`}>
        <svg width={size} height={size} className="rotate-[-90deg]">
          {/* Background Track */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke="#131D2D"
            strokeWidth={strokeWidth}
          />
          {/* Active Cyan Progress Arc with Glow */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke="#22D3EE"
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            style={{
              filter: 'drop-shadow(0 0 8px rgba(34, 211, 238, 0.6))',
              transition: 'stroke-dashoffset 0.8s ease'
            }}
          />
        </svg>

        {/* Center Text inside ring */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none select-none">
          <span className="text-4xl sm:text-5xl font-extrabold text-[#22D3EE] font-mono tracking-tight leading-none">
            {daysRemaining}
          </span>
          <span className="text-[11px] font-bold text-white tracking-wider uppercase mt-1">
            DAYS REMAINING
          </span>
          <span className="text-[10px] text-[#9CA3AF] mt-0.5 font-medium">
            {daysElapsed} of {totalDays} days elapsed
          </span>
        </div>
      </div>
    );
  }

  // Desktop View Gauge (Photo 4)
  return (
    <div className={`relative flex flex-col items-center justify-center shrink-0 ${className}`}>
      <svg width={size} height={size} className="rotate-[-90deg]">
        {/* Background Track */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="transparent"
          stroke="#182233"
          strokeWidth={strokeWidth}
        />
        {/* Active Blue/Cyan Arc */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="transparent"
          stroke="#3B82F6"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          style={{
            filter: 'drop-shadow(0 0 6px rgba(59, 130, 246, 0.5))',
            transition: 'stroke-dashoffset 0.8s ease'
          }}
        />
      </svg>

      {/* Center Text */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none select-none">
        <span className="text-3xl sm:text-4xl font-extrabold text-white font-mono tracking-tight leading-none">
          {daysElapsed}
        </span>
        <span className="text-[11px] text-[#9CA3AF] font-medium mt-0.5">
          of {totalDays} days
        </span>
      </div>
    </div>
  );
}
