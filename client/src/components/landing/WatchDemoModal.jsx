import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Brain,
  Building2,
  CheckCircle2,
  GitBranch,
  HeartPulse,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
  X
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';
import { GlassTiltCard } from '../common/InteractiveUI.jsx';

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

const PORTAL_PREVIEWS = [
  {
    id: 'donor',
    label: 'Donor Portal',
    icon: HeartPulse,
    title: 'Personal Donor & Dispatch Radar',
    subtitle: '90-day recovery ring, live GPS proximity & instant alert acceptance',
    stats: [
      { label: 'Cooldown Status', value: 'Ready (0d left)' },
      { label: 'Lives Supported', value: '9 Lives' },
      { label: 'Nearest Hub', value: '1.8 km away' }
    ],
    highlights: ['Animated SVG Cooldown Ring', 'Map-Synced Emergency Requests', '3D Digital Donor Pass']
  },
  {
    id: 'hospital',
    label: 'Hospital & Mini Bank',
    icon: Building2,
    title: 'Clinical Dispatch & Cold-Chain Console',
    subtitle: 'Real-time blood matrix, AI 7/14-day demand forecast & responder check-in',
    stats: [
      { label: '24h Fulfillment', value: '94% Secured' },
      { label: 'Inventory Health', value: 'Stable' },
      { label: 'In-Flight Donors', value: '4 En Route' }
    ],
    highlights: ['Live Blood-Type Radar Filter', 'FIFO Cold-Chain Bag Ledger', 'One-Click Emergency Dispatch']
  },
  {
    id: 'admin',
    label: 'Central Blood Bank',
    icon: GitBranch,
    title: 'Regional Command & Branch Topology',
    subtitle: 'Coordinates Central Bank reserves, Mini Blood Banks & partner hospitals',
    stats: [
      { label: 'Verified Nodes', value: '18 Facilities' },
      { label: 'Central Stock', value: '420 Units' },
      { label: 'Regional Radar', value: 'Active Sync' }
    ],
    highlights: ['Collapsible Branch Topology', 'Ctrl+K Global Command Search', 'Inter-Facility Transfer Hub']
  }
];

export default function WatchDemoModal({ isOpen, onClose, onOpenAuth }) {
  const { darkMode } = useTheme();
  const [viewMode, setViewMode] = useState('portals'); // 'portals' | 'steps'
  const [stepIndex, setStepIndex] = useState(0);
  const [portalId, setPortalId] = useState('donor');
  const [demoAvailable, setDemoAvailable] = useState(true);

  if (!isOpen) return null;

  const activeStep = DEMO_STEPS[stepIndex];
  const StepIcon = activeStep.icon;
  const activePortal = PORTAL_PREVIEWS.find((p) => p.id === portalId) || PORTAL_PREVIEWS[0];
  const PortalIcon = activePortal.icon;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-2xl rounded-3xl shadow-2xl border overflow-hidden pl-modal-pop ${
          darkMode
            ? 'bg-[#111827] border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F296D] via-[#1D4ED8] to-[#1D63FF] px-6 py-5 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold leading-tight">PulseLink Interactive Platform Demo</h3>
              <p className="text-xs text-blue-100">
                Preview all 3 portals and real-time dispatch workflows
              </p>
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

        {/* Mode Switcher */}
        <div className="px-6 pt-5 flex flex-wrap items-center justify-between gap-3">
          <div
            className={`inline-flex p-1 rounded-full border ${
              darkMode ? 'bg-[#090D16] border-slate-800' : 'bg-slate-100 border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => setViewMode('portals')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'portals'
                  ? 'bg-[#1D63FF] text-white shadow-sm'
                  : darkMode
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              3-Portal Live Preview
            </button>
            <button
              type="button"
              onClick={() => setViewMode('steps')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'steps'
                  ? 'bg-[#1D63FF] text-white shadow-sm'
                  : darkMode
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dispatch Workflow
            </button>
          </div>

          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-500">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Interactive Visitor Sandbox
          </span>
        </div>

        <div className="p-6 space-y-5">
          {viewMode === 'portals' ? (
            <>
              {/* Portal Selector Tabs */}
              <div className="flex flex-wrap gap-2">
                {PORTAL_PREVIEWS.map((portal) => {
                  const Icon = portal.icon;
                  const active = portal.id === portalId;
                  return (
                    <button
                      key={portal.id}
                      type="button"
                      onClick={() => setPortalId(portal.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                        active
                          ? 'bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white border-transparent shadow-md shadow-blue-500/25'
                          : darkMode
                            ? 'bg-[#090D16] border-slate-800 text-slate-300 hover:border-slate-700'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{portal.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Interactive 3D Tilted Portal Preview Card */}
              <GlassTiltCard maxTilt={3}>
                <div
                  className={`rounded-2xl border p-5 space-y-4 transition-colors ${
                    darkMode
                      ? 'bg-[#090D16] border-slate-800'
                      : 'bg-gradient-to-br from-[#F4F8FF] via-white to-[#EDF4FF] border-blue-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-[#1D63FF]/15 text-[#1D63FF] flex items-center justify-center shrink-0">
                        <PortalIcon className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-[#1D63FF]">
                          <Sparkles className="w-3 h-3" /> {activePortal.label}
                        </span>
                        <h4 className="text-base font-extrabold mt-0.5">{activePortal.title}</h4>
                        <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                          {activePortal.subtitle}
                        </p>
                      </div>
                    </div>

                    {portalId === 'donor' && (
                      <button
                        type="button"
                        onClick={() => setDemoAvailable((prev) => !prev)}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                          demoAvailable
                            ? 'bg-emerald-500 text-white shadow-sm'
                            : 'bg-slate-700 text-slate-200'
                        }`}
                      >
                        {demoAvailable ? '● Available' : '○ Standby'}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {activePortal.stats.map((item) => (
                      <div
                        key={item.label}
                        className={`rounded-xl border p-3 ${
                          darkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200/80'
                        }`}
                      >
                        <div className={`text-[11px] font-medium ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          {item.label}
                        </div>
                        <div className="text-xs sm:text-sm font-extrabold mt-0.5">{item.value}</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {activePortal.highlights.map((tag) => (
                      <span
                        key={tag}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                          darkMode
                            ? 'bg-slate-800/80 border-slate-700 text-sky-300'
                            : 'bg-white border-blue-200 text-[#1D63FF]'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </GlassTiltCard>
            </>
          ) : (
            <>
              {/* Step Tabs */}
              <div className="flex flex-wrap gap-2">
                {DEMO_STEPS.map((step, idx) => (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setStepIndex(idx)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      idx === stepIndex
                        ? 'bg-[#1D63FF] text-white shadow-md shadow-blue-500/25'
                        : darkMode
                          ? 'bg-[#090D16] text-slate-300 hover:bg-slate-800'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {step.title.split('. ')[0]}. {step.badge}
                  </button>
                ))}
              </div>

              <div
                className={`rounded-2xl border p-5 ${
                  darkMode ? 'bg-[#090D16] border-slate-800' : 'bg-slate-50 border-slate-200/80'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-blue-500/15 text-[#1D63FF] flex items-center justify-center shrink-0">
                    <StepIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/25 text-[11px] font-semibold text-[#1D63FF] mb-1.5">
                      <CheckCircle2 className="w-3 h-3" />
                      {activeStep.badge}
                    </span>
                    <h4 className="text-lg font-bold">{activeStep.title}</h4>
                    <p className={`text-sm mt-1.5 leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                      {activeStep.description}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 mt-5">
                  {activeStep.metrics.map((m) => (
                    <div
                      key={m.label}
                      className={`rounded-xl border p-3 ${
                        darkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200/80'
                      }`}
                    >
                      <div className={`text-[11px] font-medium ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                        {m.label}
                      </div>
                      <div className="text-xs sm:text-sm font-bold mt-0.5">{m.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Modal Footer CTAs */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
            <Link
              to="/register-hospital"
              onClick={onClose}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border text-xs font-semibold transition-colors ${
                darkMode
                  ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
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
                className={`px-4 py-2.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                  darkMode
                    ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth?.('signup');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold shadow-lg shadow-blue-500/25 hover:brightness-105 transition-all cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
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
