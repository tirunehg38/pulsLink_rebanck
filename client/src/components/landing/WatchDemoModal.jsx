import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Brain,
  Building2,
  CheckCircle2,
  Droplet,
  Radio,
  ShieldCheck,
  X
} from 'lucide-react';

const DEMO_STEPS = [
  {
    id: 'alert',
    title: '1. Emergency Blood Alert Broadcast',
    badge: 'Tier 1 & Tier 2 Dispatch',
    description:
      'Hospital staff request critical units (e.g., 2 units of B-). PulseLink checks nearby Mini Blood Banks & partner hospitals within 15 km before alerting eligible donors.',
    metrics: [
      { label: 'Search Radius', value: '15 km PostGIS' },
      { label: 'Eligibility Guard', value: '90-Day Cooldown' },
      { label: 'Channel', value: 'WebSocket + SMS' }
    ],
    icon: Radio
  },
  {
    id: 'ai',
    title: '2. AI Demand & Shortage Intelligence',
    badge: '7 & 14-Day Forecast',
    description:
      'Machine learning forecasts per-hospital blood demand, flags shortage risks early, and recommends inter-facility transfers from Central and Mini Blood Banks.',
    metrics: [
      { label: 'Forecast Window', value: '7 / 14 Days' },
      { label: 'Allocation', value: 'FIFO Cold-Chain' },
      { label: 'Components', value: 'Whole / RBC / Plasma' }
    ],
    icon: Brain
  },
  {
    id: 'verify',
    title: '3. Clinical Check-In & Life Saved',
    badge: 'Verified Transfusion',
    description:
      'Donors accept with live ETA, arrive at the nearest Mini Blood Bank or hospital, pass clinical screening, and update live regional blood inventory automatically.',
    metrics: [
      { label: 'Audit Trail', value: 'Full Unit Ledger' },
      { label: 'Security', value: 'Role-Scoped RBAC' },
      { label: 'Response Time', value: 'Real-Time Sync' }
    ],
    icon: ShieldCheck
  }
];

export default function WatchDemoModal({ isOpen, onClose, onOpenAuth }) {
  const [stepIndex, setStepIndex] = useState(0);
  if (!isOpen) return null;

  const active = DEMO_STEPS[stepIndex];
  const Icon = active.icon;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-white text-slate-900 shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F296D] via-[#1D4ED8] to-[#1D63FF] px-6 py-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold leading-tight">PulseLink Interactive Platform Demo</h3>
              <p className="text-xs text-blue-100">See how donors, hospitals & blood banks coordinate in real time</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close demo"
            className="p-2 rounded-xl hover:bg-white/15 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Tabs */}
        <div className="px-6 pt-5 flex flex-wrap gap-2">
          {DEMO_STEPS.map((step, idx) => (
            <button
              key={step.id}
              type="button"
              onClick={() => setStepIndex(idx)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                idx === stepIndex
                  ? 'bg-[#1D63FF] text-white shadow-md shadow-blue-500/25'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {step.title.split('. ')[0]}. {step.badge}
            </button>
          ))}
        </div>

        {/* Active Step Content */}
        <div className="p-6 space-y-5">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-5">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-blue-100 text-[#1D63FF] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-semibold text-[#1D63FF] mb-1.5">
                  <CheckCircle2 className="w-3 h-3" />
                  {active.badge}
                </span>
                <h4 className="text-lg font-bold text-slate-900">{active.title}</h4>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{active.description}</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 mt-5">
              {active.metrics.map((m) => (
                <div key={m.label} className="rounded-xl bg-white border border-slate-200/80 p-3">
                  <div className="text-[11px] text-slate-500 font-medium">{m.label}</div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5">{m.value}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
            <Link
              to="/register-hospital"
              onClick={onClose}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Building2 className="w-4 h-4 text-[#1D63FF]" />
              Register a Hospital or Mini Bank
            </Link>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth?.('signin');
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth?.('signup');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold shadow-lg shadow-blue-500/25 hover:brightness-105 transition-all cursor-pointer"
              >
                <Droplet className="w-3.5 h-3.5 fill-white" />
                Join PulseLink
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
