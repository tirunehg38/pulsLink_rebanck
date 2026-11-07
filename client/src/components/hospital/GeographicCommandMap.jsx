import React, { useState } from 'react';
import {
  Radio,
  Layers,
  Plus,
  Minus,
  Crosshair,
  Car,
  Phone,
  Compass
} from 'lucide-react';

/**
 * PulseLink Geographic Command Map (15 km Radius)
 * Directly matching Screenshot 11-10-04.png
 * 
 * Includes:
 * - Nautical dark schematic of Lake Tana & Bahir Dar metropolitan zones
 * - Concentric radar range rings (15 km operational zone)
 * - Felege Hiwot Hospital command facility with red pulsing radar emitter
 * - Secondary medical facilities (GAMBY Hospital, Tibebe Ghion)
 * - Cyan glowing route polyline to Responder PL-0248
 * - Floating Responder Telemetry card with Distance, ETA, and direct call action
 */
export default function GeographicCommandMap({
  onCallResponder,
  activeFilter = 'All',
  onFilterChange,
  className = ''
}) {
  const [filter, setFilter] = useState(activeFilter);
  const [is3D, setIs3D] = useState(false);
  const [showTraffic, setShowTraffic] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(13);

  const filters = ['All', 'B-', 'O-', 'Emergency Reserves'];

  const handleFilterClick = (f) => {
    setFilter(f);
    onFilterChange?.(f);
  };

  return (
    <div className={`relative rounded-xl bg-[#080C14] border border-[#1F2937] overflow-hidden flex flex-col select-none ${className}`}>
      {/* ─────────────────────────────────────────────────────────────
          MAP HEADER & OVERLAY CONTROLS
         ───────────────────────────────────────────────────────────── */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        
        {/* Left: Section Title & Filter Pills */}
        <div className="flex items-center gap-2 pointer-events-auto flex-wrap">
          {/* Title Chip */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827]/90 border border-[#1F2937] backdrop-blur-md text-xs font-semibold text-white">
            <Radio className="w-3.5 h-3.5 text-[#22D3EE] animate-pulse" />
            <span>Geographic command</span>
            <span className="text-[11px] font-normal text-[#9CA3AF]">15 km radius</span>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center bg-[#111827]/90 border border-[#1F2937] rounded-lg p-0.5 backdrop-blur-md">
            {filters.map((item) => {
              const isActive = filter === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleFilterClick(item)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#182233] text-white shadow-xs'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Map View Controls */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {/* 3D View Toggle */}
          <button
            type="button"
            onClick={() => setIs3D(!is3D)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer ${
              is3D
                ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                : 'bg-[#111827]/90 border-[#1F2937] text-gray-300 hover:text-white'
            }`}
          >
            3D
          </button>

          {/* Traffic Toggle */}
          <button
            type="button"
            onClick={() => setShowTraffic(!showTraffic)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer ${
              showTraffic
                ? 'bg-[#10B981] border-[#34D399] text-white'
                : 'bg-[#111827]/90 border-[#1F2937] text-gray-300 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Traffic</span>
          </button>

          {/* Zoom In */}
          <button
            type="button"
            onClick={() => setZoomLevel(prev => Math.min(18, prev + 1))}
            className="p-1.5 rounded-lg bg-[#111827]/90 border border-[#1F2937] text-gray-300 hover:text-white hover:bg-[#182233] backdrop-blur-md transition-colors cursor-pointer"
            aria-label="Zoom in"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {/* Zoom Out */}
          <button
            type="button"
            onClick={() => setZoomLevel(prev => Math.max(10, prev - 1))}
            className="p-1.5 rounded-lg bg-[#111827]/90 border border-[#1F2937] text-gray-300 hover:text-white hover:bg-[#182233] backdrop-blur-md transition-colors cursor-pointer"
            aria-label="Zoom out"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          {/* Target Center */}
          <button
            type="button"
            onClick={() => setZoomLevel(13)}
            className="p-1.5 rounded-lg bg-[#111827]/90 border border-[#1F2937] text-[#22D3EE] hover:bg-[#182233] backdrop-blur-md transition-colors cursor-pointer"
            aria-label="Recenter radar"
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          DARK RADAR CANVAS & VECTOR MAP
         ───────────────────────────────────────────────────────────── */}
      <div
        className="relative flex-1 w-full h-full min-h-[480px] bg-[#070B12] overflow-hidden transition-transform duration-200"
        style={{ transform: `scale(${1 + (zoomLevel - 13) * 0.05})` }}
      >
        {/* Stylized Nautical Background Grid */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            {/* Subtle schematic grid */}
            <pattern id="radarGrid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#162032" strokeWidth="0.6" strokeDasharray="2,2" />
            </pattern>
            {/* Lake Tana Water Gradient */}
            <linearGradient id="lakeTanaGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0B1A2C" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#06101E" stopOpacity="0.4" />
            </linearGradient>
            {/* Route Polyline Glow */}
            <filter id="routeGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#22D3EE" floodOpacity="0.9" />
            </filter>
            {/* Red Pulse Glow */}
            <filter id="hospitalGlow" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="8" floodColor="#EF4444" floodOpacity="0.8" />
            </filter>
          </defs>

          {/* Grid background */}
          <rect width="100%" height="100%" fill="url(#radarGrid)" />

          {/* Lake Tana Silhouette Water Contour */}
          <path
            d="M 80 0 C 150 40, 260 60, 380 40 C 490 20, 560 70, 680 50 C 780 30, 850 60, 950 0 L 950 0 L 80 0 Z"
            fill="url(#lakeTanaGrad)"
            stroke="#162A45"
            strokeWidth="1.2"
          />

          {/* Abay River Basin subtle curve */}
          <path
            d="M 520 220 Q 550 320 535 480 Q 520 560 540 650"
            fill="none"
            stroke="#0F243B"
            strokeWidth="14"
            strokeLinecap="round"
          />

          {/* Road Network Schematics */}
          <g stroke="#142136" strokeWidth="1.5" fill="none">
            {/* Major Arterial Roads */}
            <path d="M 0 350 L 950 240" />
            <path d="M 220 0 L 260 600" />
            <path d="M 120 480 L 600 120" />
            <path d="M 400 150 L 450 500" strokeDasharray="4,4" />
          </g>

          {/* Concentric 15 km Radar Range Rings centered on Felege Hiwot Hospital (250, 260) */}
          <g fill="none" stroke="#162A45" strokeWidth="0.8" strokeDasharray="3,3">
            <circle cx="250" cy="260" r="90" />
            <circle cx="250" cy="260" r="180" />
            <circle cx="250" cy="260" r="280" />
          </g>

          {/* Live Cyan Glowing Route Polyline from Felege Hiwot Hospital (250, 260) to Responder PL-0248 (400, 350) */}
          <path
            d="M 250 260 L 340 265 L 365 350 L 400 350"
            fill="none"
            stroke="#22D3EE"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#routeGlow)"
          />
        </svg>

        {/* ── Geographic Labels ── */}
        <div className="absolute top-16 left-1/3 text-xs font-bold tracking-[0.2em] text-[#2C486F]/60 uppercase pointer-events-none">
          LAKE TANA
        </div>
        <div className="absolute top-44 left-12 text-[10px] font-semibold tracking-wider text-[#1F3352]/70 uppercase pointer-events-none">
          ZONE 01 / WEST
        </div>
        <div className="absolute top-36 right-1/3 text-[10px] font-semibold tracking-wider text-[#1F3352]/70 uppercase pointer-events-none">
          ZONE 02 / CENTRAL
        </div>
        <div className="absolute bottom-24 right-1/3 text-[10px] font-semibold tracking-wider text-[#1F3352]/70 uppercase pointer-events-none">
          Abay basin
        </div>
        <div className="absolute bottom-28 left-16 text-sm font-bold tracking-[0.16em] text-[#1E304B]/60 uppercase pointer-events-none">
          BAHIR DAR
        </div>
        <div className="absolute top-64 left-1/3 text-[9px] font-mono text-[#1F3352]/50 pointer-events-none">
          Giorgis Road
        </div>

        {/* ── Secondary Hospital Marker: GAMBY Hospital ── */}
        <div className="absolute top-[310px] left-[130px] flex items-center gap-1.5 z-10">
          <div className="w-5 h-5 rounded-full bg-[#111827] border border-[#374151] flex items-center justify-center text-gray-400 shadow-sm">
            <Plus className="w-3 h-3" />
          </div>
          <span className="text-[10px] font-medium text-gray-400 bg-[#090D16]/80 px-1.5 py-0.5 rounded border border-[#1F2937]">
            GAMBY Hospital
          </span>
        </div>

        {/* ── Secondary Hospital Marker: Tibebe Ghion ── */}
        <div className="absolute top-[240px] right-[260px] flex items-center gap-1.5 z-10">
          <div className="w-5 h-5 rounded-full bg-[#111827] border border-[#374151] flex items-center justify-center text-gray-400 shadow-sm">
            <Plus className="w-3 h-3" />
          </div>
          <span className="text-[10px] font-medium text-gray-400 bg-[#090D16]/80 px-1.5 py-0.5 rounded border border-[#1F2937]">
            Tibebe Ghion
          </span>
        </div>

        {/* ── Standby Donor Marker (Green Dot) ── */}
        <div className="absolute bottom-40 left-[295px] z-10 group cursor-pointer">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-60"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-[#10B981] border border-black/40"></span>
          </span>
        </div>

        {/* ── Primary Facility Marker: Felege Hiwot Hospital (With Pulsing Radar Rings) ── */}
        <div className="absolute top-[238px] left-[228px] z-20 flex items-center gap-2">
          {/* Concentric Radar Pulse Ring */}
          <div className="relative flex items-center justify-center">
            <div className="absolute w-12 h-12 rounded-full bg-red-600/30 animate-ping opacity-75" />
            <div className="absolute w-8 h-8 rounded-full bg-red-600/40 ring-2 ring-red-500/60" />
            <div className="relative w-7 h-7 rounded-full bg-[#DC2626] flex items-center justify-center text-white shadow-[0_0_16px_rgba(239,68,68,0.9)] z-10 ring-2 ring-white/80">
              <Plus className="w-4 h-4 stroke-[3]" />
            </div>
          </div>

          {/* Facility Name Card */}
          <div className="bg-[#111827]/95 border border-[#374151] shadow-xl rounded-lg px-2.5 py-1 backdrop-blur-md">
            <div className="text-[11.5px] font-bold text-white tracking-tight">
              Felege Hiwot Hospital
            </div>
            <div className="text-[9px] font-mono tracking-wider text-[#9CA3AF] uppercase">
              COMMAND FACILITY / 15 km
            </div>
          </div>
        </div>

        {/* ── Active Responder Marker: PL-0248 ── */}
        <div className="absolute top-[330px] left-[390px] z-20 flex items-center gap-2">
          {/* Responder Vehicle Icon */}
          <div className="w-8 h-8 rounded-lg bg-[#0F1E2E] border-2 border-[#22D3EE] flex items-center justify-center text-[#22D3EE] shadow-[0_0_12px_rgba(34,211,238,0.7)]">
            <Car className="w-4 h-4" />
          </div>

          {/* Responder Label */}
          <div className="bg-[#111827]/95 border border-[#22D3EE]/50 shadow-xl rounded-lg px-2.5 py-1 backdrop-blur-md">
            <div className="text-[11px] font-bold text-[#22D3EE] tracking-tight">
              PL-0248
            </div>
            <div className="text-[9px] font-mono tracking-wider text-gray-300 uppercase">
              O- / EN ROUTE
            </div>
          </div>
        </div>

        {/* ─────────────────────────────────────────────────────────────
            MAP FOOTER OVERLAYS
           ───────────────────────────────────────────────────────────── */}
        {/* Bottom Coordinates & Schematic Badge */}
        <div className="absolute bottom-3 left-4 z-10 flex items-center gap-2 pointer-events-none">
          <Compass className="w-3.5 h-3.5 text-[#9CA3AF]" />
          <span className="text-[10px] font-mono text-[#9CA3AF] tracking-wider uppercase">
            N / 11.5942° N, 37.3914° E SCHEMATIC · DEMO
          </span>
        </div>

        {/* ─────────────────────────────────────────────────────────────
            FLOATING RESPONDER OVERLAY CARD (Matching Screenshot 11-10-04)
           ───────────────────────────────────────────────────────────── */}
        <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-[500px] z-20 bg-[#111827]/95 border border-[#1F2937] hover:border-[#374151] rounded-xl p-3 sm:p-3.5 shadow-2xl backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all">
          {/* Left Info: Identifier & Destination */}
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#182233] border border-[#374151] flex items-center justify-center text-[#22D3EE] shrink-0">
              <Car className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-white text-xs font-bold">
                  Responder PL-0248
                </span>
                <span className="text-[11px] font-semibold text-[#22D3EE]">
                  O- DONOR
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#22D3EE]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22D3EE] animate-pulse" />
                  <span>En route</span>
                </span>
              </div>
              <div className="text-[11px] text-[#9CA3AF] mt-0.5">
                <span className="text-[#6B7280] uppercase tracking-wider text-[9.5px]">DESTINATION</span> Felege Hiwot Hospital
              </div>
            </div>
          </div>

          {/* Right Info: Distance, ETA, and Action */}
          <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#1F2937]">
            <div className="text-right">
              <div className="text-[9.5px] uppercase tracking-wider text-[#6B7280]">DISTANCE</div>
              <div className="text-xs font-bold text-white tabular-nums">3.8 km</div>
            </div>

            <div className="text-right">
              <div className="text-[9.5px] uppercase tracking-wider text-[#6B7280]">ETA</div>
              <div className="text-xs font-bold text-[#22D3EE] tabular-nums">9 min</div>
            </div>

            <button
              type="button"
              onClick={() => onCallResponder?.({ id: 'PL-0248', name: 'D. Tadesse', phone: '+251 91 122 3344' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#182233] hover:bg-[#1F2937] text-white text-xs font-semibold border border-[#374151] transition-colors cursor-pointer shrink-0"
            >
              <Phone className="w-3.5 h-3.5 text-[#9CA3AF]" />
              <span>Call responder</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
