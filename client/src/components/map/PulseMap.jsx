import React, { useState } from 'react';
import { MapContainer, TileLayer, Polyline, useMap } from 'react-leaflet';
import {
  Radio,
  Layers,
  Crosshair,
  Car,
  Phone,
  Compass
} from 'lucide-react';
import HospitalMarker from './HospitalMarker.jsx';
import DonorMarker from './DonorMarker.jsx';
import AlertEpicenter from './AlertEpicenter.jsx';

// Bahir Dar Geographic Coordinates
const BAHIR_DAR_CENTER = [11.5942, 37.3914];
const FELEGE_HIWOT_COORDS = [11.5942, 37.3914];
const GAMBY_COORDS = [11.5833, 37.3750];
const TIBEBE_GHION_COORDS = [11.6050, 37.4080];
const RESPONDER_PL0248_COORDS = [11.5720, 37.4100];
const STANDBY_DONOR_COORDS = [11.5880, 37.3950];

// Glowing route waypoints from Felege Hiwot to Responder PL-0248
const ROUTE_POLYLINE = [
  FELEGE_HIWOT_COORDS,
  [11.5880, 37.3960],
  [11.5790, 37.4020],
  RESPONDER_PL0248_COORDS
];

// Helper component to trigger map methods from external controls
function MapController({ center, zoom, recenterTrigger }) {
  const map = useMap();

  React.useEffect(() => {
    if (recenterTrigger) {
      map.flyTo(center, zoom, { duration: 1.2 });
    }
  }, [center, zoom, recenterTrigger, map]);

  return null;
}

export default function PulseMap({
  onCallResponder,
  activeFilter = 'All',
  onFilterChange,
  fullScreen = false,
  className = ''
}) {
  const [filter, setFilter] = useState(activeFilter);
  const [is3D, setIs3D] = useState(false);
  const [showTraffic, setShowTraffic] = useState(false);
  const [recenterTrigger, setRecenterTrigger] = useState(0);

  const filters = ['All', 'B-', 'O-', 'Emergency Reserves'];

  const handleFilterClick = (f) => {
    setFilter(f);
    onFilterChange?.(f);
  };

  const handleRecenter = () => {
    setRecenterTrigger(prev => prev + 1);
  };

  return (
    <div className={`relative rounded-xl bg-[#080C14] border border-[#1F2937] overflow-hidden flex flex-col select-none ${fullScreen ? 'h-[750px] w-full' : 'h-full min-h-[580px] w-full'} ${className}`}>
      
      {/* ─────────────────────────────────────────────────────────────
          MAP HEADER & OVERLAY CONTROLS (Matching Screenshot 11-10-04)
         ───────────────────────────────────────────────────────────── */}
      <div className="absolute top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        
        {/* Left: Section Title & Filter Pills */}
        <div className="flex items-center gap-2 pointer-events-auto flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827]/90 border border-[#1F2937] backdrop-blur-md text-xs font-semibold text-white shadow-lg">
            <Radio className="w-3.5 h-3.5 text-[#22D3EE] animate-pulse" />
            <span>Geographic command</span>
            <span className="text-[11px] font-normal text-[#9CA3AF]">15 km radius</span>
          </div>

          <div className="flex items-center bg-[#111827]/90 border border-[#1F2937] rounded-lg p-0.5 backdrop-blur-md shadow-lg">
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

        {/* Right: Map Controls */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={() => setIs3D(!is3D)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer shadow-lg ${
              is3D
                ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                : 'bg-[#111827]/90 border-[#1F2937] text-gray-300 hover:text-white'
            }`}
          >
            3D
          </button>

          <button
            type="button"
            onClick={() => setShowTraffic(!showTraffic)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer shadow-lg ${
              showTraffic
                ? 'bg-[#10B981] border-[#34D399] text-white'
                : 'bg-[#111827]/90 border-[#1F2937] text-gray-300 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Traffic</span>
          </button>

          <button
            type="button"
            onClick={handleRecenter}
            className="p-1.5 rounded-lg bg-[#111827]/90 border border-[#1F2937] text-[#22D3EE] hover:bg-[#182233] backdrop-blur-md transition-colors cursor-pointer shadow-lg"
            aria-label="Recenter radar"
            title="Recenter radar"
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          LEAFLET DARK RADAR CONTAINER
         ───────────────────────────────────────────────────────────── */}
      <div className="relative flex-1 w-full h-full min-h-[480px] bg-[#070B12]">
        <MapContainer
          center={BAHIR_DAR_CENTER}
          zoom={13}
          zoomControl={false}
          className="w-full h-full z-10"
        >
          {/* CARTO Dark Matter Tiles with nautical dark filter */}
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            maxZoom={19}
          />

          <MapController center={BAHIR_DAR_CENTER} zoom={13} recenterTrigger={recenterTrigger} />

          {/* 15 km Operational Zone Epicenter */}
          <AlertEpicenter center={FELEGE_HIWOT_COORDS} radiusMeters={15000} variant="emergency" />

          {/* Concentric inner radar range rings */}
          <AlertEpicenter center={FELEGE_HIWOT_COORDS} radiusMeters={5000} variant="radar" />
          <AlertEpicenter center={FELEGE_HIWOT_COORDS} radiusMeters={10000} variant="radar" />

          {/* Glowing Cyan Route Polyline connecting Felege Hiwot to Responder PL-0248 */}
          <Polyline
            positions={ROUTE_POLYLINE}
            pathOptions={{
              color: '#22D3EE',
              weight: 4,
              opacity: 0.95,
              lineCap: 'round',
              lineJoin: 'round'
            }}
          />

          {/* Hospital Markers */}
          <HospitalMarker
            position={FELEGE_HIWOT_COORDS}
            name="Felege Hiwot Hospital"
            isCommandFacility={true}
            unitsAvailable={96}
          />

          <HospitalMarker
            position={GAMBY_COORDS}
            name="GAMBY Hospital"
            isCommandFacility={false}
            unitsAvailable={14}
          />

          <HospitalMarker
            position={TIBEBE_GHION_COORDS}
            name="Tibebe Ghion"
            isCommandFacility={false}
            unitsAvailable={32}
          />

          {/* Responder PL-0248 Marker */}
          <DonorMarker
            position={RESPONDER_PL0248_COORDS}
            label="PL-0248"
            bloodType="O-"
            isEnRoute={true}
            etaMinutes={9}
            distanceKm={3.8}
          />

          {/* Standby Donor Marker */}
          <DonorMarker
            position={STANDBY_DONOR_COORDS}
            label="Standby Donor"
            bloodType="B-"
            isEnRoute={false}
          />
        </MapContainer>

        {/* ─────────────────────────────────────────────────────────────
            MAP FOOTER OVERLAYS
           ───────────────────────────────────────────────────────────── */}
        {/* Bottom Coordinates & Schematic Badge */}
        <div className="absolute bottom-3 left-4 z-20 flex items-center gap-2 pointer-events-none">
          <Compass className="w-3.5 h-3.5 text-[#9CA3AF]" />
          <span className="text-[10px] font-mono text-[#9CA3AF] tracking-wider uppercase bg-[#111827]/80 px-2 py-0.5 rounded border border-[#1F2937] backdrop-blur-xs">
            N / 11.5942° N, 37.3914° E SCHEMATIC · DEMO
          </span>
        </div>

        {/* ─────────────────────────────────────────────────────────────
            FLOATING RESPONDER OVERLAY CARD (Matching Screenshot 11-10-04)
           ───────────────────────────────────────────────────────────── */}
        <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-[500px] z-30 bg-[#111827]/95 border border-[#1F2937] hover:border-[#374151] rounded-xl p-3 sm:p-3.5 shadow-2xl backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all">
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
