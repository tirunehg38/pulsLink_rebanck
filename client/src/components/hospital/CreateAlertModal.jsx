import React, { useState } from 'react';
import { X, Radio, Send } from 'lucide-react';

const BLOOD_TYPES = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
const URGENCY_LEVELS = [
  { id: 'critical', label: 'Critical (Immediate)', color: 'border-red-500 text-red-400 bg-red-950/30' },
  { id: 'high', label: 'High Urgency', color: 'border-amber-500 text-amber-400 bg-amber-950/30' },
  { id: 'medium', label: 'Standard Emergency', color: 'border-blue-500 text-blue-400 bg-blue-950/30' }
];

export default function CreateAlertModal({ isOpen, onClose, onSubmit }) {
  const [bloodType, setBloodType] = useState('B-');
  const [unitsNeeded, setUnitsNeeded] = useState(2);
  const [urgency, setUrgency] = useState('critical');
  const [department, setDepartment] = useState('Trauma Ward 2');
  const [clinicalNotes, setClinicalNotes] = useState('Severe trauma resuscitation. Direct whole blood or packed RBC needed.');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setTimeout(() => {
      onSubmit?.({
        bloodType,
        unitsNeeded,
        urgency,
        department,
        clinicalNotes
      });
      setIsSubmitting(false);
      onClose();
    }, 400);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-[#111827] border border-[#1F2937] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1F2937] bg-[#182233]/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#DC2626]/20 border border-[#DC2626]/40 flex items-center justify-center text-[#EF4444]">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h2 className="text-white text-base font-semibold leading-tight">
                Create Emergency Dispatch
              </h2>
              <p className="text-[#9CA3AF] text-xs">
                Felege Hiwot Comprehensive Specialized Hospital
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-[#1F2937] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Blood Type Selection */}
          <div>
            <label className="block text-xs font-semibold text-[#9CA3AF] uppercase tracking-wider mb-2">
              Required Blood Type
            </label>
            <div className="grid grid-cols-4 gap-2">
              {BLOOD_TYPES.map((type) => (
                <button
                  type="button"
                  key={type}
                  onClick={() => setBloodType(type)}
                  className={`py-2 px-3 rounded-lg text-sm font-bold border transition-all ${
                    bloodType === type
                      ? 'bg-red-600 text-white border-red-500 shadow-[0_0_12px_rgba(220,38,38,0.5)]'
                      : 'bg-[#182233] text-gray-300 border-[#374151] hover:border-gray-400'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          {/* Units Needed & Urgency */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#9CA3AF] uppercase tracking-wider mb-2">
                Units Needed
              </label>
              <div className="flex items-center rounded-lg border border-[#374151] bg-[#182233] px-2 py-1">
                <button
                  type="button"
                  onClick={() => setUnitsNeeded(Math.max(1, unitsNeeded - 1))}
                  className="w-8 h-8 rounded text-gray-300 hover:text-white hover:bg-[#1F2937] font-bold text-lg"
                >
                  -
                </button>
                <div className="flex-1 text-center font-bold text-white text-base">
                  {unitsNeeded} {unitsNeeded === 1 ? 'Unit' : 'Units'}
                </div>
                <button
                  type="button"
                  onClick={() => setUnitsNeeded(unitsNeeded + 1)}
                  className="w-8 h-8 rounded text-gray-300 hover:text-white hover:bg-[#1F2937] font-bold text-lg"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9CA3AF] uppercase tracking-wider mb-2">
                Receiving Department
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full h-[42px] px-3 rounded-lg border border-[#374151] bg-[#182233] text-white text-sm focus:border-red-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Urgency Level */}
          <div>
            <label className="block text-xs font-semibold text-[#9CA3AF] uppercase tracking-wider mb-2">
              Urgency Level
            </label>
            <div className="grid grid-cols-3 gap-2">
              {URGENCY_LEVELS.map((lvl) => (
                <button
                  type="button"
                  key={lvl.id}
                  onClick={() => setUrgency(lvl.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold border text-center transition-all ${
                    urgency === lvl.id
                      ? `${lvl.color} ring-1 ring-current`
                      : 'bg-[#182233] text-gray-400 border-[#374151] hover:text-gray-200'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Clinical Notes */}
          <div>
            <label className="block text-xs font-semibold text-[#9CA3AF] uppercase tracking-wider mb-2">
              Clinical Context & Bedside Notes
            </label>
            <textarea
              rows={2}
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
              className="w-full p-2.5 rounded-lg border border-[#374151] bg-[#182233] text-white text-xs focus:border-red-500 focus:outline-none resize-none"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#1F2937]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#9CA3AF] hover:text-white hover:bg-[#1F2937] rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold text-xs tracking-wide rounded-lg flex items-center gap-2 shadow-[0_0_14px_rgba(220,38,38,0.4)] transition-all cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Broadcasting Alert...' : 'Broadcast Dispatch to Donors'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
