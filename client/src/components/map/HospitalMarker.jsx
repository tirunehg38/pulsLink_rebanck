import React from 'react';
import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';

/**
 * Custom Leaflet divIcon for Felege Hiwot Command Facility
 * Includes concentric radar pulse ring and facility label
 */
function createHospitalIcon(isCommandFacility = true, name = 'Hospital') {
  if (isCommandFacility) {
    const html = `
      <div class="relative flex items-center justify-center -translate-x-1/2 -translate-y-1/2">
        <div class="absolute w-12 h-12 rounded-full bg-red-600/30 animate-ping opacity-75"></div>
        <div class="absolute w-8 h-8 rounded-full bg-red-600/40 ring-2 ring-red-500/60"></div>
        <div class="relative w-7 h-7 rounded-full bg-[#DC2626] flex items-center justify-center text-white shadow-[0_0_16px_rgba(239,68,68,0.9)] z-10 ring-2 ring-white/80">
          <svg class="w-4 h-4 stroke-[3]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </div>
        <div class="absolute left-9 top-1/2 -translate-y-1/2 bg-[#111827]/95 border border-[#374151] shadow-xl rounded-lg px-2.5 py-1 backdrop-blur-md whitespace-nowrap pointer-events-none">
          <div class="text-[11.5px] font-bold text-white tracking-tight">${name}</div>
          <div class="text-[9px] font-mono tracking-wider text-[#9CA3AF] uppercase">COMMAND FACILITY / 15 km</div>
        </div>
      </div>
    `;
    return L.divIcon({
      className: 'custom-hospital-icon',
      html,
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });
  }

  // Secondary hospital marker
  const html = `
    <div class="relative flex items-center gap-1.5 -translate-x-1/2 -translate-y-1/2">
      <div class="w-5 h-5 rounded-full bg-[#111827] border border-[#374151] flex items-center justify-center text-gray-400 shadow-sm">
        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <line x1="12" y1="5" x2="12" y2="19"></line>
          <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
      </div>
      <span class="text-[10px] font-medium text-gray-400 bg-[#090D16]/90 px-1.5 py-0.5 rounded border border-[#1F2937] whitespace-nowrap shadow-md">
        ${name}
      </span>
    </div>
  `;
  return L.divIcon({
    className: 'custom-secondary-hospital-icon',
    html,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });
}

export default function HospitalMarker({
  position,
  name,
  isCommandFacility = false,
  unitsAvailable = 96
}) {
  const icon = React.useMemo(() => {
    return createHospitalIcon(isCommandFacility, name);
  }, [isCommandFacility, name]);

  return (
    <Marker position={position} icon={icon}>
      <Popup className="custom-dark-popup">
        <div className="p-2 text-xs text-white bg-[#111827] rounded-lg border border-[#1F2937]">
          <div className="font-bold text-sm">{name}</div>
          <div className="text-[#9CA3AF] mt-0.5">
            {isCommandFacility ? 'Regional Blood Bank Command Facility' : 'Secondary Medical Center'}
          </div>
          <div className="text-[#10B981] mt-1 font-semibold">
            {unitsAvailable} Total Reserves Available
          </div>
        </div>
      </Popup>
    </Marker>
  );
}
