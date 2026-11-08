import React, { useState, useEffect } from 'react';
import {
  Radio,
  Lock,
  AlertCircle
} from 'lucide-react';

/**
 * PulseLink Donor Emergency Notice / Dispatch Card
 * Matching Photo 4 (Desktop) and Part 4 (Mobile)
 */
export default function EmergencyBanner({
  variant = 'desktop', // 'desktop' | 'mobile'
  hospitalName = 'Felege Hiwot Comprehensive Specialized Hospital',
  bloodType = 'B-',
  distanceKm = 3.4,
  etaMinutes = 15,
  daysUntilEligible = 28,
  unitsNeeded = 2,
  department = 'Trauma Ward 2',
  onAccept,
  onDecline,
  className = ''
}) {
  // Mobile live countdown timer (starts at 02:06)
  const [secondsRemaining, setSecondsRemaining] = useState(126);

  useEffect(() => {
    if (secondsRemaining <= 0) return;
    const interval = setInterval(() => {
      setSecondsRemaining(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [secondsRemaining]);

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const timerStr = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  if (variant === 'mobile') {
    return (
      <div className={`rounded-2xl bg-gradient-to-br from-[#240C12] to-[#16070B] border border-pink-900/50 p-4 sm:p-5 space-y-3.5 shadow-xl select-none ${className}`}>
        {/* Incoming Dispatch Badge */}
        <div className="flex items-center gap-1.5 text-pink-400 font-bold text-xs uppercase tracking-wider">
          <AlertCircle className="w-4 h-4 text-pink-500 shrink-0" />
          <span>INCOMING DISPATCH</span>
        </div>

        {/* Title & Facility */}
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            {bloodType} Negative needed
          </h2>
          <p className="text-xs text-gray-300 mt-1 leading-snug">
            {hospitalName}
          </p>
        </div>

        {/* Meta details */}
        <div className="flex items-center justify-between text-xs text-[#9CA3AF] pt-1">
          <span className="font-semibold text-white">{unitsNeeded} units requested</span>
          <span>{department}</span>
        </div>

        {/* Countdown Timer */}
        <div className="text-xs font-semibold text-pink-300">
          Accept within <span className="font-mono tabular-nums text-white font-bold">{timerStr}</span>
        </div>

        {/* Cooldown disclaimer */}
        <p className="text-[11px] text-pink-200/70 leading-relaxed">
          Example alert. Donation is on hold until your eligibility is cleared.
        </p>

        {/* Dual Actions */}
        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onAccept}
            className="flex-1 h-11 rounded-xl bg-[#E11D48] hover:bg-[#F43F5E] active:bg-[#BE123C] text-white text-xs sm:text-sm font-bold shadow-lg shadow-pink-950/50 transition-colors flex items-center justify-center cursor-pointer"
          >
            Accept Dispatch
          </button>
          <button
            type="button"
            onClick={onDecline}
            className="h-11 px-5 rounded-xl bg-[#111827] hover:bg-[#182233] text-gray-300 hover:text-white border border-[#374151] text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            Decline
          </button>
        </div>
      </div>
    );
  }

  // Desktop View Banner (Photo 4)
  return (
    <div className={`rounded-xl bg-[#1D090E] border border-[#3E1118] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl select-none ${className}`}>
      {/* Left: Radio Icon & Urgent Text */}
      <div className="flex items-start sm:items-center gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-[#DC2626]/20 border border-[#DC2626]/40 flex items-center justify-center text-[#EF4444] shrink-0">
          <Radio className="w-5 h-5 animate-pulse" />
        </div>
        <div>
          <div className="text-sm sm:text-base font-bold text-white tracking-tight">
            URGENT: {bloodType} Blood Needed at Felege Hiwot Hospital ({distanceKm} km away)
          </div>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Notice only. You're resting and eligible to donate again in {daysUntilEligible} days.
          </p>
        </div>
      </div>

      {/* Right: ETA & Locked CTA */}
      <div className="flex items-center gap-4 self-end md:self-center shrink-0">
        <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
          <span className="font-mono text-[11px] uppercase tracking-wider text-[#6B7280]">ETA</span>
          <span className="px-2 py-0.5 rounded bg-[#111827] border border-[#374151] font-mono font-bold text-white tabular-nums">
            {etaMinutes}
          </span>
          <span className="text-[11px]">Minutes to Arrive</span>
        </div>

        <button
          type="button"
          disabled={true}
          className="h-10 px-4 rounded-lg bg-[#182233] border border-[#374151] text-[#6B7280] text-xs font-semibold flex items-center gap-2 cursor-not-allowed select-none opacity-80"
          title="Donation is currently on hold due to active 90-day cooldown"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Accept Emergency Call</span>
        </button>
      </div>
    </div>
  );
}
