import React, { useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Droplet,
  HeartPulse,
  LayoutDashboard,
  MapPin,
  Search,
  Settings,
  Users,
  ArrowRight
} from 'lucide-react';
import { useSpringValues } from './springPhysics.js';

const SIDEBAR_ITEMS = [
  { label: 'Dashboard', icon: LayoutDashboard, active: true },
  { label: 'Donors', icon: Users },
  { label: 'Hospitals', icon: Building2 },
  { label: 'Blood Banks', icon: Droplet },
  { label: 'Emergency', icon: HeartPulse },
  { label: 'Analytics', icon: BarChart3 },
  { label: 'Settings', icon: Settings }
];

const BAR_HEIGHTS = [24, 34, 42, 54, 68, 86];

export default function HeroDashboardMockup({ darkMode = false }) {
  const wrapperRef = useRef(null);
  const [targetTilt, setTargetTilt] = useState({ rx: 3, ry: 11, tx: 0, ty: 0 });

  const spring = useSpringValues(
    { rx: 3, ry: 11, tx: 0, ty: 0 },
    targetTilt,
    { stiffness: 120, damping: 16, mass: 1 }
  );

  const handleMouseMove = (event) => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    setTargetTilt({
      rx: 3 - ny * 10,
      ry: 11 + nx * 14,
      tx: nx * 12,
      ty: ny * 10
    });
  };

  const handleMouseLeave = () => {
    setTargetTilt({ rx: 3, ry: 11, tx: 0, ty: 0 });
  };

  return (
    <div
      ref={wrapperRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ perspective: '1300px' }}
      className="relative w-full max-w-[500px] mx-auto py-4 select-none"
    >
      {/* Main 3D Tilted Dashboard Tablet */}
      <div
        style={{
          transform: `rotateX(${spring.rx}deg) rotateY(${spring.ry}deg)`,
          transformStyle: 'preserve-3d'
        }}
        className={`relative rounded-2xl border overflow-hidden shadow-[0_28px_70px_rgba(15,23,42,0.18)] transition-colors ${
          darkMode
            ? 'bg-slate-900 border-slate-700/80'
            : 'bg-white border-slate-200/90'
        }`}
      >
        <div className="flex min-h-[268px] sm:min-h-[288px]">
          {/* Dark Navy Sidebar */}
          <div className="w-[116px] sm:w-[132px] bg-[#0F1B33] text-slate-300 p-3 flex flex-col shrink-0">
            <div className="flex items-center gap-1.5 mb-4 px-1">
              <span className="w-5 h-5 rounded-full bg-red-600 flex items-center justify-center shadow-sm">
                <Activity className="w-3 h-3 text-white" />
              </span>
              <span className="text-xs font-bold text-white tracking-tight">PulseLink</span>
            </div>

            <div className="space-y-1">
              {SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-[10px] font-medium transition-colors ${
                      item.active
                        ? 'bg-[#1D63FF] text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Dashboard Canvas */}
          <div className={`flex-1 p-3.5 sm:p-4 ${darkMode ? 'bg-slate-900' : 'bg-[#F8FAFC]'}`}>
            {/* Header Row */}
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className={`text-xs sm:text-sm font-bold ${darkMode ? 'text-white' : 'text-slate-800'}`}>
                  Emergency Dispatch
                </span>
                <span className="px-2 py-0.5 rounded-md bg-red-100 text-red-600 text-[9px] font-bold">
                  High Priority
                </span>
              </div>
              <div
                className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] ${
                  darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-400'
                    : 'bg-white border-slate-200 text-slate-400'
                }`}
              >
                <Search className="w-2.5 h-2.5" />
                <span>Search</span>
              </div>
            </div>

            {/* Dispatch + Map Split */}
            <div className="grid grid-cols-12 gap-2.5">
              {/* Emergency Request Card */}
              <div
                className={`col-span-6 rounded-xl border p-3 shadow-sm flex flex-col justify-between ${
                  darkMode ? 'bg-slate-800/90 border-slate-700' : 'bg-white border-slate-200/80'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-7 h-7 rounded-full bg-red-50 flex items-center justify-center">
                      <Droplet className="w-4 h-4 text-red-600 fill-red-600" />
                    </span>
                    <div>
                      <div className={`text-base font-extrabold leading-none ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                        B-
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">2 Units</div>
                    </div>
                  </div>
                  <div className={`text-[10px] font-medium leading-snug ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                    Felege Hiwot Referral Hospital
                  </div>
                </div>

                <div className="mt-3 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white text-[10px] font-semibold shadow-sm w-fit">
                  <span>Dispatch Now</span>
                  <ArrowRight className="w-2.5 h-2.5" />
                </div>
              </div>

              {/* Stylized Vector Route Map */}
              <div className="col-span-6 rounded-xl border border-slate-200/80 bg-[#EAF2FB] overflow-hidden relative min-h-[140px]">
                <svg viewBox="0 0 180 140" className="w-full h-full">
                  {/* Soft terrain & park blocks */}
                  <rect width="180" height="140" fill="#EEF4FA" />
                  <path d="M0,25 Q45,10 90,32 T180,22 L180,0 L0,0 Z" fill="#DCECFB" />
                  <path d="M125,0 C118,45 145,82 180,108 L180,0 Z" fill="#C7E2FA" opacity="0.8" />
                  <rect x="14" y="42" width="42" height="28" rx="6" fill="#DDF3E4" />
                  <rect x="64" y="84" width="38" height="32" rx="6" fill="#DDF3E4" />
                  {/* City grid roads */}
                  <path d="M0,62 L180,48 M0,98 L160,115 M52,0 L68,140 M112,0 L98,140" stroke="#FFFFFF" strokeWidth="3.5" />
                  {/* Blue dispatch route polyline */}
                  <path
                    d="M44,34 L66,60 L102,74 L132,96"
                    fill="none"
                    stroke="#1D63FF"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Origin & destination markers */}
                  <circle cx="132" cy="96" r="4.5" fill="#1D63FF" stroke="#FFFFFF" strokeWidth="2" />
                </svg>
                {/* Red GPS Pin */}
                <div className="absolute top-[14%] left-[19%] flex items-center justify-center">
                  <span className="absolute w-6 h-6 rounded-full bg-red-500/25 animate-ping" />
                  <MapPin className="w-5 h-5 text-red-600 fill-red-600 relative drop-shadow" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Pop-out Blood Inventory Card (Spring Parallax Layer) */}
      <div
        style={{
          transform: `translate3d(${spring.tx * 1.4}px, ${spring.ty * 1.4}px, 32px) rotateX(${spring.rx * 0.6}deg) rotateY(${spring.ry * 0.55}deg)`
        }}
        className={`relative sm:absolute sm:-bottom-5 sm:-right-4 mt-4 sm:mt-0 w-full sm:w-[228px] rounded-2xl border p-3.5 shadow-[0_22px_50px_rgba(15,23,42,0.18)] z-20 ${
          darkMode
            ? 'bg-slate-800/95 border-slate-700 text-white'
            : 'bg-white/98 border-slate-200/90 text-slate-900'
        }`}
      >
        <div className={`text-xs font-bold mb-2 ${darkMode ? 'text-slate-100' : 'text-slate-800'}`}>
          Blood Inventory
        </div>

        <div className="flex items-center gap-3 mb-2.5">
          {/* 78% Donut Ring */}
          <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90">
              <defs>
                <linearGradient id="invRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#10B981" />
                  <stop offset="55%" stopColor="#0EA5E9" />
                  <stop offset="100%" stopColor="#1D63FF" />
                </linearGradient>
              </defs>
              <circle
                cx="32"
                cy="32"
                r="25"
                fill="none"
                stroke={darkMode ? '#334155' : '#E2E8F0'}
                strokeWidth="7"
              />
              <circle
                cx="32"
                cy="32"
                r="25"
                fill="none"
                stroke="url(#invRingGrad)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray="157"
                strokeDashoffset="34.5"
              />
            </svg>
            <span className={`absolute text-xs font-extrabold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              78%
            </span>
          </div>

          <div>
            <div className="text-[10px] text-slate-400 font-medium">Total Units</div>
            <div className={`text-lg font-extrabold leading-tight tabular-nums ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              2,480
            </div>
            <div className="text-[10px] font-bold text-emerald-500">↑ +12%</div>
          </div>
        </div>

        {/* Mini Bar Chart */}
        <div className="flex items-end justify-between gap-1.5 h-8 pt-1">
          {BAR_HEIGHTS.map((height, idx) => (
            <div
              key={idx}
              style={{ height: `${height}%` }}
              className="flex-1 rounded-t-sm bg-gradient-to-t from-[#1D63FF] to-[#38BDF8]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
