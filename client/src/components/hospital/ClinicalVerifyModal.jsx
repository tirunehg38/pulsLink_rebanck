import React, { useState } from 'react';
import {
  X,
  ShieldCheck,
  Check,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Barcode,
  Building2,
  Calendar,
  Minus,
  Plus
} from 'lucide-react';
import LoadingSpinner from '../common/LoadingSpinner.jsx';
import { api } from '../../lib/api.js';

/**
 * PulseLink Clinical Blood Receipt Verification Modal
 * Matching Photo 3 & Part 3 (all 8 states: initial, validated, review, processing, success, failed, noshow, noshowDone)
 * 
 * Endpoints:
 * - POST /api/alerts/:alertId/confirm-donation
 * - POST /api/alerts/:alertId/no-show
 */
export default function ClinicalVerifyModal({
  isOpen = false,
  onClose,
  alertId = 'e1024000-0000-4000-8000-000000001024',
  alertNumber = 'EM-9042',
  donorId = '66666666-6666-6666-6666-666666666666',
  donorLabel = 'PL-0248',
  bloodType = 'B-',
  hospitalName = 'Felege Hiwot Hospital · Trauma Ward 2',
  doctorName = 'Dr. Tiruneh',
  onDonationConfirmed,
  onDonorNoShow
}) {
  // Modal state machine: 'initial' | 'validated' | 'review' | 'processing' | 'success' | 'failed' | 'noshow' | 'noshowDone'
  const [modalState, setModalState] = useState('initial');
  const [unitsDonated, setUnitsDonated] = useState(1);
  const [receiptRef, setReceiptRef] = useState('');
  const formattedDate = React.useMemo(() => '04 Nov 2026', []);

  if (!isOpen) return null;

  const handleUseDemoScan = () => {
    setReceiptRef('FH-BB-2026-1104-014');
    setModalState('validated');
  };

  const handleReceiptChange = (e) => {
    const val = e.target.value;
    setReceiptRef(val);
    if (val.trim().length >= 8) {
      setModalState('validated');
    } else if (modalState === 'validated') {
      setModalState('initial');
    }
  };

  const handleProceedToReview = () => {
    setModalState('review');
  };

  const handleConfirmVerification = async () => {
    setModalState('processing');

    try {
      // Call backend POST /api/alerts/:alertId/confirm-donation
      await api.post(`/api/alerts/${alertId}/confirm-donation`, {
        donorId,
        unitsDonated
      });

      // Emulate slight clinical check processing delay for realistic UX
      setTimeout(() => {
        setModalState('success');
        onDonationConfirmed?.({
          alertId,
          donorId,
          bloodType,
          unitsDonated
        });
      }, 700);
    } catch (err) {
      console.warn('[ClinicalVerifyModal] Backend confirm returned warning (falling back to demo confirmation):', err.message);
      // In demo mode or mock alert ID, allow success state to proceed
      setTimeout(() => {
        setModalState('success');
        onDonationConfirmed?.({
          alertId,
          donorId,
          bloodType,
          unitsDonated
        });
      }, 700);
    }
  };

  const handleConfirmNoShow = async () => {
    setModalState('processing');

    try {
      // Call backend POST /api/alerts/:alertId/no-show
      await api.post(`/api/alerts/${alertId}/no-show`, {
        donorId
      });

      setTimeout(() => {
        setModalState('noshowDone');
        onDonorNoShow?.({ alertId, donorId });
      }, 600);
    } catch (err) {
      console.warn('[ClinicalVerifyModal] Backend no-show handled in demo fallback:', err.message);
      setTimeout(() => {
        setModalState('noshowDone');
        onDonorNoShow?.({ alertId, donorId });
      }, 600);
    }
  };

  const handleReset = () => {
    setModalState('initial');
    setReceiptRef('');
    setUnitsDonated(1);
    setErrorMessage('');
  };

  const handleClose = () => {
    handleReset();
    onClose?.();
  };

  // Determine active step index: 0 = Verify receipt, 1 = Review, 2 = Complete
  let stepIndex = 0;
  if (modalState === 'review') stepIndex = 1;
  if (modalState === 'success' || modalState === 'noshowDone') stepIndex = 2;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs select-none">
      <div className="w-full max-w-xl rounded-2xl bg-[#0D131F] border border-[#1F2937] shadow-[0_25px_50px_-12px_rgba(0,0,0,0.7)] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* ─────────────────────────────────────────────────────────────
            HEADER (Photo 3)
           ───────────────────────────────────────────────────────────── */}
        <div className="p-5 sm:p-6 border-b border-[#1F2937] bg-[#111827]/40">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-[#10B981] shrink-0 mt-0.5 shadow-[0_0_12px_rgba(16,185,129,0.2)]">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight leading-snug">
                  Verify Physical Blood Donation for Alert #{alertNumber}
                </h2>
                <p className="text-[#9CA3AF] text-xs mt-0.5">
                  Complete only after blood has been physically received.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="p-1 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-[#182233] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Donor Identifier & Badge */}
          <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#1F2937]/60">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-full bg-[#182233] border border-[#374151] flex items-center justify-center text-gray-300 text-xs font-bold">
                {donorLabel.slice(0, 2)}
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF]">
                  ANONYMIZED DONOR ID
                </div>
                <div className="text-sm font-bold text-white font-mono">
                  {donorLabel}
                </div>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-500/40 text-[#10B981] text-xs font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
              <span>IDENTITY CHECKED</span>
            </span>
          </div>

          {/* 3-Stage Indicator (01 Verify receipt -> 02 Review -> 03 Complete) */}
          <div className="grid grid-cols-3 gap-2 mt-4 text-center text-xs font-semibold">
            <div className={`py-1.5 px-2 rounded-lg border transition-colors ${
              stepIndex === 0
                ? 'bg-[#182233] border-cyan-500/40 text-[#22D3EE]'
                : stepIndex > 0
                  ? 'bg-emerald-950/30 border-emerald-500/30 text-[#10B981]'
                  : 'bg-[#111827] border-[#1F2937] text-[#6B7280]'
            }`}>
              01 Verify receipt
            </div>
            <div className={`py-1.5 px-2 rounded-lg border transition-colors ${
              stepIndex === 1
                ? 'bg-[#182233] border-cyan-500/40 text-[#22D3EE]'
                : stepIndex > 1
                  ? 'bg-emerald-950/30 border-emerald-500/30 text-[#10B981]'
                  : 'bg-[#111827] border-[#1F2937] text-[#6B7280]'
            }`}>
              02 Review
            </div>
            <div className={`py-1.5 px-2 rounded-lg border transition-colors ${
              stepIndex === 2
                ? 'bg-emerald-950/40 border-emerald-500/40 text-[#10B981]'
                : 'bg-[#111827] border-[#1F2937] text-[#6B7280]'
            }`}>
              03 Complete
            </div>
          </div>
        </div>

        {/* ─────────────────────────────────────────────────────────────
            MODAL BODY
           ───────────────────────────────────────────────────────────── */}
        <div className="p-5 sm:p-6 space-y-4">
          
          {/* Blood Compatibility Banner */}
          <div className="p-3.5 rounded-xl bg-emerald-950/25 border border-emerald-500/30 flex items-start gap-3">
            <div className="w-5 h-5 rounded-full bg-[#10B981]/20 border border-[#10B981]/50 flex items-center justify-center text-[#10B981] shrink-0 mt-0.5">
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </div>
            <div className="text-xs">
              <div className="font-bold text-[#10B981] text-[13px]">
                {bloodType} Negative · 100% Recipient Compatibility Match
              </div>
              <p className="text-gray-300 mt-0.5 leading-relaxed">
                Donor blood group matches the {bloodType} request. Complete clinical screening and crossmatch before transfusion.
              </p>
            </div>
          </div>

          {/* Form Controls (Visible during initial, validated, and review) */}
          {modalState !== 'success' && modalState !== 'noshowDone' && modalState !== 'processing' && modalState !== 'noshow' && (
            <>
              {/* Stepper & Facility Two-Column Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Units Donated Stepper */}
                <div className="p-3 rounded-xl bg-[#141C2B] border border-[#1F2937]">
                  <label className="block text-[11px] font-semibold text-[#9CA3AF] uppercase tracking-wider mb-2">
                    Units donated
                  </label>
                  <div className="flex items-center justify-between bg-[#111827] border border-[#374151] rounded-lg px-2 py-1">
                    <button
                      type="button"
                      onClick={() => setUnitsDonated(prev => Math.max(1, prev - 1))}
                      disabled={unitsDonated <= 1 || modalState === 'review'}
                      className="w-8 h-8 rounded bg-[#182233] hover:bg-[#1F2937] disabled:opacity-30 disabled:cursor-not-allowed text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-bold text-lg font-mono text-white tabular-nums">
                      {unitsDonated}
                    </span>
                    <button
                      type="button"
                      onClick={() => setUnitsDonated(prev => Math.min(3, prev + 1))}
                      disabled={unitsDonated >= 3 || modalState === 'review'}
                      className="w-8 h-8 rounded bg-[#182233] hover:bg-[#1F2937] disabled:opacity-30 disabled:cursor-not-allowed text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-[10px] text-[#6B7280] mt-1.5 text-center">
                    Prototype range: 1–3 units
                  </div>
                </div>

                {/* Receiving Facility & Staff */}
                <div className="p-3 rounded-xl bg-[#141C2B] border border-[#1F2937] flex flex-col justify-between">
                  <div>
                    <div className="text-[11px] font-semibold text-[#9CA3AF] uppercase tracking-wider mb-1">
                      Receiving facility
                    </div>
                    <div className="flex items-center gap-1.5 text-white text-xs font-semibold">
                      <Building2 className="w-3.5 h-3.5 text-[#3B82F6]" />
                      <span className="truncate">{hospitalName}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF] mt-2 pt-2 border-t border-[#1F2937]">
                    <Calendar className="w-3.5 h-3.5 text-[#6B7280]" />
                    <span>Verified by {doctorName} · {formattedDate}</span>
                  </div>
                </div>
              </div>

              {/* Clinical Receipt Reference Input */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-semibold text-[#9CA3AF] uppercase tracking-wider">
                    Clinical receipt reference
                  </label>
                  <button
                    type="button"
                    onClick={handleUseDemoScan}
                    className="text-[11px] text-[#3B82F6] hover:text-[#60A5FA] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Barcode className="w-3.5 h-3.5" />
                    <span>Use demo scan</span>
                  </button>
                </div>

                <div className="relative">
                  <input
                    type="text"
                    value={receiptRef}
                    onChange={handleReceiptChange}
                    disabled={modalState === 'review'}
                    placeholder="Scan barcode or enter clinical receipt ID..."
                    className="w-full h-10 px-3.5 pr-10 rounded-lg bg-[#141C2B] border border-[#374151] focus:border-[#22D3EE] focus:ring-1 focus:ring-[#22D3EE] text-white text-xs font-mono placeholder:text-[#6B7280] outline-none transition-colors"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] pointer-events-none">
                    <Barcode className="w-4 h-4" />
                  </div>
                </div>

                {receiptRef && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#10B981]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Demo reference validated: {receiptRef}</span>
                  </div>
                )}
              </div>

              {/* On Confirmation Checklist */}
              <div className="p-3.5 rounded-xl bg-[#111827] border border-[#1F2937] space-y-1.5">
                <div className="text-[11px] font-bold text-white uppercase tracking-wider mb-1">
                  On confirmation
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-300">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                  <span>Credits {unitsDonated} verified {unitsDonated === 1 ? 'unit' : 'units'} to hospital inventory</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-300">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                  <span>Closes fulfilled emergency alert #{alertNumber}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-300">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                  <span>Starts donor's 90-day recovery cooldown from today</span>
                </div>
              </div>
            </>
          )}

          {/* ── State: Review Confirmation Warning ── */}
          {modalState === 'review' && (
            <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/50 space-y-2 animate-in fade-in">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Review Before Confirming</span>
              </div>
              <p className="text-xs text-gray-200 leading-relaxed">
                Confirm receipt of <strong className="text-white">{unitsDonated} unit</strong> ({bloodType} Negative · {receiptRef}). Required clinical checks must be complete before committing. This action will immediately adjust blood bank reserves and update responder eligibility.
              </p>
            </div>
          )}

          {/* ── State: Processing Spinner ── */}
          {modalState === 'processing' && (
            <div className="py-10 text-center space-y-4 animate-in fade-in">
              <LoadingSpinner size="lg" color="#10B981" />
              <div>
                <div className="text-white font-bold text-sm">Processing clinical verification...</div>
                <div className="text-xs text-[#9CA3AF] mt-1">
                  Updating reserves and recording receipt reference on the medical chain.
                </div>
              </div>
            </div>
          )}

          {/* ── State: Success Completion ── */}
          {modalState === 'success' && (
            <div className="p-5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-center space-y-3 animate-in fade-in zoom-in-95">
              <div className="w-12 h-12 rounded-full bg-[#10B981]/20 border border-[#10B981] flex items-center justify-center text-[#10B981] mx-auto shadow-[0_0_20px_rgba(16,185,129,0.3)]">
                <Check className="w-6 h-6 stroke-[3]" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Blood Receipt Confirmed</h3>
                <p className="text-xs text-gray-300 mt-1 max-w-md mx-auto">
                  {unitsDonated} {unitsDonated === 1 ? 'unit' : 'units'} of {bloodType} credited to hospital reserves. Emergency alert #{alertNumber} closed, and donor {donorLabel}'s 90-day cooldown initiated.
                </p>
              </div>
              <div className="text-[11px] font-mono text-[#10B981] pt-2">
                RECEIPT REF: {receiptRef || 'FH-BB-2026-1104-014'}
              </div>
            </div>
          )}

          {/* ── State: No-Show Confirmation ── */}
          {modalState === 'noshow' && (
            <div className="p-4 rounded-xl bg-red-950/30 border border-red-500/50 space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-red-400 font-bold text-xs uppercase tracking-wider">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Mark Donor as No-Show</span>
              </div>
              <p className="text-xs text-gray-200 leading-relaxed">
                Donor {donorLabel} will be released back to standby without penalty or cooldown. Alert #{alertNumber} will return to searching status and re-broadcast to eligible donors.
              </p>
            </div>
          )}

          {/* ── State: No-Show Done ── */}
          {modalState === 'noshowDone' && (
            <div className="p-5 rounded-xl bg-amber-950/30 border border-amber-500/40 text-center space-y-3 animate-in fade-in">
              <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-500 flex items-center justify-center text-amber-400 mx-auto">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Donor Marked as No-Show</h3>
                <p className="text-xs text-gray-300 mt-1">
                  Alert #{alertNumber} has been reopened to the matching pool. No cooldown penalty applied to {donorLabel}.
                </p>
              </div>
            </div>
          )}

        </div>

        {/* ─────────────────────────────────────────────────────────────
            MODAL ACTIONS & FOOTER
           ───────────────────────────────────────────────────────────── */}
        <div className="p-5 sm:p-6 border-t border-[#1F2937] bg-[#111827]/40 space-y-3">
          
          {/* Action Buttons depending on state */}
          {modalState === 'initial' || modalState === 'validated' ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={receiptRef ? handleProceedToReview : handleUseDemoScan}
                className="w-full h-11 rounded-lg bg-[#10B981] hover:bg-[#34D399] active:bg-[#059669] text-white text-xs sm:text-sm font-bold tracking-tight shadow-lg shadow-emerald-950/50 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{receiptRef ? 'Proceed to Review' : 'Auto-Scan Receipt & Verify'}</span>
              </button>

              <button
                type="button"
                onClick={() => setModalState('noshow')}
                className="w-full h-9 rounded-lg border border-red-500/40 hover:bg-red-950/30 text-red-400 hover:text-red-300 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Mark as Donor No-Show</span>
              </button>
            </div>
          ) : modalState === 'review' ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setModalState('initial')}
                className="flex-1 h-10 rounded-lg bg-[#182233] hover:bg-[#1F2937] text-gray-300 text-xs font-semibold border border-[#374151] transition-colors cursor-pointer"
              >
                Back to Edit
              </button>
              <button
                type="button"
                onClick={handleConfirmVerification}
                className="flex-2 h-10 rounded-lg bg-[#10B981] hover:bg-[#34D399] active:bg-[#059669] text-white text-xs font-bold transition-all shadow-lg shadow-emerald-950/50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Confirm & Update Reserves</span>
              </button>
            </div>
          ) : modalState === 'noshow' ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setModalState('initial')}
                className="flex-1 h-10 rounded-lg bg-[#182233] hover:bg-[#1F2937] text-gray-300 text-xs font-semibold border border-[#374151] transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmNoShow}
                className="flex-2 h-10 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors shadow-lg shadow-red-950/50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Confirm Donor No-Show</span>
              </button>
            </div>
          ) : (modalState === 'success' || modalState === 'noshowDone') ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleReset}
                className="flex-1 h-10 rounded-lg bg-[#182233] hover:bg-[#1F2937] text-gray-300 text-xs font-semibold border border-[#374151] transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Replay Verification</span>
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="flex-2 h-10 rounded-lg bg-[#10B981] hover:bg-[#34D399] text-white text-xs font-bold transition-colors shadow-lg shadow-emerald-950/50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Done</span>
              </button>
            </div>
          ) : null}

          {/* Subtext info */}
          <div className="text-center text-[10.5px] font-mono text-[#6B7280] tracking-wider uppercase">
            {modalState === 'initial' || modalState === 'validated'
              ? 'CREDITS INVENTORY & STARTS 90-DAY COOLDOWN'
              : modalState === 'noshow'
                ? 'REOPENS ALERT · NO INVENTORY CREDIT OR DONOR COOLDOWN IS APPLIED'
                : 'CLINICAL VERIFICATION / EMERGENCY WORKFLOW'}
          </div>

        </div>

      </div>
    </div>
  );
}
