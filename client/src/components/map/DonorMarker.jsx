import React from 'react';
import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';

function createDonorIcon(isEnRoute = true, label = 'PL-0248', bloodType = 'O-') {
  if (isEnRoute) {
    const html = `
      <div class="relative flex items-center gap-2 -translate-x-1/2 -translate-y-1/2">
        <div class="w-8 h-8 rounded-lg bg-[#0F1E2E] border-2 border-[#22D3EE] flex items-center justify-center text-[#22D3EE] shadow-[0_0_14px_rgba(34,211,238,0.7)] animate-pulse-cyan">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z"></path>
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0"></path>
          </svg>
        </div>
        <div class="bg-[#111827]/95 border border-[#22D3EE]/50 shadow-xl rounded-lg px-2.5 py-1 backdrop-blur-md pointer-events-none whitespace-nowrap">
          <div class="text-[11px] font-bold text-[#22D3EE] tracking-tight">${label}</div>
          <div class="text-[9px] font-mono tracking-wider text-gray-300 uppercase">${bloodType} / EN ROUTE</div>
        </div>
      </div>
    `;
    return L.divIcon({
      className: 'custom-responder-icon',
      html,
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });
  }

  // Standby donor marker
  const html = `
    <div class="relative flex items-center justify-center -translate-x-1/2 -translate-y-1/2">
      <span class="relative flex h-3 w-3">
        <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75"></span>
        <span class="relative inline-flex rounded-full h-3 w-3 bg-[#10B981] border border-black/50"></span>
      </span>
    </div>
  `;
  return L.divIcon({
    className: 'custom-standby-donor-icon',
    html,
    iconSize: [12, 12],
    iconAnchor: [6, 6]
  });
}

export default function DonorMarker({
  position,
  label = 'PL-0248',
  bloodType = 'O-',
  isEnRoute = true,
  etaMinutes = 9,
  distanceKm = 3.8
}) {
  const icon = React.useMemo(() => {
    return createDonorIcon(isEnRoute, label, bloodType);
  }, [isEnRoute, label, bloodType]);

  return (
    <Marker position={position} icon={icon}>
      <Popup className="custom-dark-popup">
        <div className="p-2 text-xs text-white bg-[#111827] rounded-lg border border-[#1F2937]">
          <div className="font-bold text-sm text-[#22D3EE]">
            Responder {label} ({bloodType} Donor)
          </div>
          <div className="text-gray-300 mt-0.5">
            Status: <span className="text-[#22D3EE] font-semibold">{isEnRoute ? 'En Route to Felege Hiwot' : 'Standby'}</span>
          </div>
          {isEnRoute && (
            <div className="text-[#9CA3AF] mt-1">
              ETA: <strong className="text-white">{etaMinutes} min</strong> · Distance: <strong className="text-white">{distanceKm} km</strong>
            </div>
          )}
        </div>
      </Popup>
    </Marker>
  );
}
