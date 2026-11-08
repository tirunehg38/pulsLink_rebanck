import React, { useState } from 'react';
import {
  MapPin,
  ShieldCheck,
  Shield
} from 'lucide-react';
import { api } from '../../lib/api.js';

/**
 * PulseLink Donor Availability & GPS Broadcast Cards
 * Backed by PATCH /api/donors/me/availability
 */
export default function AvailabilityToggle({
  isResting = true,
  initialAvailable = true,
  onAvailabilityChange,
  variant = 'desktop', // 'desktop' | 'mobile'
  className = ''
}) {
  const [available, setAvailable] = useState(initialAvailable);
  const [gpsActive, setGpsActive] = useState(false);

  const handleToggleAvailability = async () => {
    const nextVal = !available;
    setAvailable(nextVal);
    onAvailabilityChange?.(nextVal);

    try {
      await api.patch('/api/donors/me/availability', {
        available: nextVal
      });
    } catch (err) {
      console.warn('[AvailabilityToggle] Availability updated locally:', err.message);
    }
  };

  const handleToggleGps = () => {
    setGpsActive(!gpsActive);
  };

  if (variant === 'mobile') {
    return (
      <div className={`space-y-4 select-none ${className}`}>
        {/* Emergency Availability Card */}
        <div className="rounded-2xl bg-[#111827] border border-[#1F2937] p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-white tracking-tight">
              Emergency Availability
            </h3>
            <div className={`text-xs font-semibold ${available ? 'text-[#10B981]' : 'text-[#9CA3AF]'}`}>
              {available ? 'Available for eligible requests' : 'Unavailable / Resting'}
            </div>
            <p className="text-[11px] text-[#6B7280] leading-relaxed pt-1">
              Ready to receive eligible emergency requests. Availability does not override your cooldown.
            </p>
          </div>

          {/* Large Cyan Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={available}
            onClick={handleToggleAvailability}
            className={`w-14 h-8 rounded-full transition-colors p-1 cursor-pointer shrink-0 focus:outline-none ${
              available ? 'bg-[#10B981]' : 'bg-[#1F2937]'
            }`}
          >
            <div
              className={`w-6 h-6 rounded-full bg-[#090D16] transition-transform ${
                available ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Location Privacy Card */}
        <div className="rounded-2xl bg-[#111827] border border-[#1F2937] p-5 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#182233] border border-[#374151] flex items-center justify-center text-[#22D3EE] shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-white tracking-tight">
              Your location stays yours.
            </h3>
          </div>

          <p className="text-xs text-[#9CA3AF] leading-relaxed">
            GPS paused · permission not granted. Visible only during active matching within 15 km. No continuous location sharing.
          </p>

          <button
            type="button"
            onClick={handleToggleGps}
            className="w-full h-10 rounded-xl bg-[#141C2B] hover:bg-[#182233] text-white border border-[#374151] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>Manage location access</span>
          </button>
        </div>
      </div>
    );
  }

  // Desktop View Card (Photo 4)
  return (
    <div className={`p-5 sm:p-6 rounded-xl bg-[#111827] border border-[#1F2937] flex flex-col justify-between select-none ${className}`}>
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="w-8 h-8 rounded-lg bg-[#182233] border border-[#374151] flex items-center justify-center text-[#3B82F6]">
            <MapPin className="w-4 h-4" />
          </div>

          {/* Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={gpsActive}
            onClick={handleToggleGps}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer focus:outline-none ${
              gpsActive ? 'bg-[#3B82F6]' : 'bg-[#1F2937]'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white transition-transform ${
                gpsActive ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <h3 className="text-sm font-bold text-white tracking-tight">
          Live GPS broadcast
        </h3>
        <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
          {isResting
            ? "Off while resting. Your location is private and you won't be matched to emergency alerts."
            : "Live telemetry active. Your coordinates are securely relayed within 15 km dispatch zones."}
        </p>
      </div>

      <div className="flex items-center gap-1.5 text-xs text-[#10B981] font-medium pt-3 mt-3 border-t border-[#1F2937]">
        <ShieldCheck className="w-4 h-4 shrink-0" />
        <span>You control when you're visible</span>
      </div>
    </div>
  );
}
