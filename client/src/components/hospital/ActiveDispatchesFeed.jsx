import React, { useState } from 'react';
import {
  Droplet,
  Building2,
  Navigation,
  Phone,
  X
} from 'lucide-react';
import ConfirmDialog from '../common/ConfirmDialog.jsx';

const STAGES = ['Broadcasted', 'Accepted', 'En Route', 'Bedside Verification'];

/**
 * PulseLink Active Emergency Dispatches Feed
 * Directly matching Screenshot 11-10-04.png
 * 
 * Features:
 * - Real-time dispatch cards with O- / B- blood badges
 * - 4-stage visual progress stepper (Broadcasted -> Accepted -> En Route -> Bedside Verification)
 * - Actions: Track on Radar, Call Responder, Cancel Dispatch
 * - Destruction confirmation dialog
 */
export default function ActiveDispatchesFeed({
  dispatches = [],
  onTrackOnRadar,
  onCallResponder,
  onCancelDispatch,
  className = ''
}) {
  const [cancelTarget, setCancelTarget] = useState(null);
  const [callToast, setCallToast] = useState(null);

  const handleConfirmCancel = () => {
    if (cancelTarget) {
      onCancelDispatch?.(cancelTarget.id || cancelTarget.rawId);
      setCancelTarget(null);
    }
  };

  const handleCall = (dispatch) => {
    onCallResponder?.(dispatch);
    const phone = dispatch.responder?.phone || '+251 91 122 3344';
    const name = dispatch.responder?.name || 'Assigned Responder';
    setCallToast(`Calling ${name} (${phone})...`);
    setTimeout(() => setCallToast(null), 3000);
  };

  const activeCountFormatted = String(dispatches.length).padStart(2, '0');

  return (
    <div className={`rounded-xl bg-[#111827] border border-[#1F2937] p-4 sm:p-5 flex flex-col justify-between ${className}`}>
      {/* Toast Notification */}
      {callToast && (
        <div className="mb-3 px-3.5 py-2 rounded-lg bg-[#182233] border border-[#3B82F6]/50 text-xs text-[#3B82F6] flex items-center justify-between animate-in fade-in">
          <span className="flex items-center gap-2">
            <Phone className="w-3.5 h-3.5 animate-bounce" />
            <span>{callToast}</span>
          </span>
          <button type="button" onClick={() => setCallToast(null)} className="text-[#9CA3AF] hover:text-white">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between mb-3.5">
        <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
          Active emergency dispatches
        </h2>
        <span className="text-xs font-bold tracking-wider uppercase text-[#22D3EE] font-mono">
          {activeCountFormatted} ACTIVE
        </span>
      </div>

      {/* Dispatches List */}
      <div className="space-y-3 flex-1">
        {dispatches.length === 0 ? (
          <div className="py-8 text-center text-[#9CA3AF] text-xs">
            No active dispatches currently in progress.
          </div>
        ) : (
          dispatches.map((dispatch) => {
            const stageIdx = dispatch.stageIndex ?? 0;
            const progressPercent = stageIdx === 0 ? 0 : stageIdx === 1 ? 33 : stageIdx === 2 ? 66 : 100;

            let statusLabel = 'En route';
            let statusDotColor = 'bg-[#22D3EE]';
            let statusTextColor = 'text-[#22D3EE]';

            if (stageIdx === 0) {
              statusLabel = 'Broadcasted';
              statusDotColor = 'bg-[#F59E0B]';
              statusTextColor = 'text-[#F59E0B]';
            } else if (stageIdx === 1) {
              statusLabel = 'Accepted';
              statusDotColor = 'bg-[#3B82F6]';
              statusTextColor = 'text-[#3B82F6]';
            } else if (stageIdx === 3) {
              statusLabel = 'Bedside Verification';
              statusDotColor = 'bg-[#10B981]';
              statusTextColor = 'text-[#10B981]';
            }

            return (
              <div
                key={dispatch.id}
                className="p-3.5 sm:p-4 rounded-xl bg-[#182233]/40 border border-[#1F2937] hover:border-[#374151] transition-all space-y-3"
              >
                {/* Line 1: Dispatch ID, Blood badge, Status */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-white font-mono tracking-tight">
                      {dispatch.id}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-950/40 border border-red-500/40 text-red-400 text-[11px] font-bold">
                      <Droplet className="w-3 h-3 fill-red-400/20" />
                      <span>{dispatch.bloodType} {dispatch.unitsNeeded} {dispatch.unitsNeeded === 1 ? 'unit' : 'units'}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${statusDotColor} animate-pulse`} />
                    <span className={`text-xs font-semibold ${statusTextColor}`}>
                      {statusLabel}
                    </span>
                  </div>
                </div>

                {/* Line 2: Hospital facility & ward */}
                <div className="flex items-center gap-1.5 text-xs text-gray-300">
                  <Building2 className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                  <span className="truncate">{dispatch.facility}</span>
                </div>

                {/* Line 3: Responder identifier & Created time */}
                <div className="flex items-center justify-between text-[11.5px] text-[#9CA3AF]">
                  <span>
                    {dispatch.responder?.id} · {dispatch.responder?.name}
                  </span>
                  <span className="font-mono text-[#6B7280] tracking-wider uppercase text-[10.5px]">
                    CREATED {dispatch.createdTime}
                  </span>
                </div>

                {/* Line 4: 4-Stage Stepper Progress */}
                <div className="pt-1 pb-1">
                  {/* Stepper Labels */}
                  <div className="flex items-center justify-between text-[10.5px] mb-1.5">
                    {STAGES.map((stageName, idx) => {
                      const isReached = idx <= stageIdx;
                      const isCurrent = idx === stageIdx;
                      return (
                        <span
                          key={stageName}
                          className={`${
                            isCurrent
                              ? 'text-[#22D3EE] font-bold'
                              : isReached
                                ? 'text-white font-medium'
                                : 'text-[#6B7280]'
                          }`}
                        >
                          {stageName}
                        </span>
                      );
                    })}
                  </div>

                  {/* Stepper Bar */}
                  <div className="relative w-full h-1 bg-[#1F2937] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#22D3EE] transition-all duration-300 rounded-full shadow-[0_0_8px_rgba(34,211,238,0.6)]"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>

                {/* Line 5: Action Buttons */}
                <div className="flex items-center justify-between pt-1 text-xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onTrackOnRadar?.(dispatch)}
                      className="flex items-center gap-1 text-[#3B82F6] hover:text-[#60A5FA] font-medium transition-colors cursor-pointer py-1 px-1 rounded hover:bg-blue-950/30"
                    >
                      <Navigation className="w-3.5 h-3.5 rotate-45" />
                      <span>Track on Radar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCall(dispatch)}
                      className="flex items-center gap-1 text-gray-300 hover:text-white font-medium transition-colors cursor-pointer py-1 px-1 rounded hover:bg-[#182233]"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#9CA3AF]" />
                      <span>Call Responder</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCancelTarget(dispatch)}
                    className="flex items-center gap-1 text-[#EF4444] hover:text-red-300 font-medium transition-colors cursor-pointer py-1 px-1 rounded hover:bg-red-950/30"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Dispatch</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="pt-3 mt-3 border-t border-[#1F2937] text-center text-[10.5px] font-semibold tracking-wider uppercase text-[#6B7280]">
        SIMULATED FEED · NO CLINICAL OR DONOR DATA
      </div>

      {/* Cancel Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title="Cancel Emergency Dispatch?"
        description={`Are you sure you want to cancel dispatch ${cancelTarget?.id} for ${cancelTarget?.bloodType} blood? This will notify assigned responders and return the emergency request to cancelled status.`}
        confirmText="Confirm Cancellation"
        cancelText="Keep Active"
        variant="danger"
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
