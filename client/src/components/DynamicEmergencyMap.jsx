import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Polyline, Popup, TileLayer, ZoomControl, useMap } from 'react-leaflet';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIconRetina from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import 'leaflet/dist/leaflet.css';
import { coordinates } from '../lib/hospitalCoordinates.js';

// Resolve bundled assets explicitly to prevent missing marker icon bugs in Vite/Webpack
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIconRetina,
  shadowUrl: markerShadow,
});

// Custom SVG Pin Generator avoiding Leaflet divIcon square background bug
const createPinIcon = (fillColor, strokeColor = '#ffffff') =>
  L.divIcon({
    className: 'custom-leaflet-marker-pin',
    html: `
      <div style="filter: drop-shadow(0 2px 5px rgba(0,0,0,0.35)); display: flex; align-items: center; justify-content: center;">
        <svg width="32" height="42" viewBox="0 0 32 42" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M16 41C16 41 2 26.5 2 16C2 8.26801 8.26801 2 16 2C23.732 2 30 8.26801 30 16C30 26.5 16 41 16 41Z" fill="${fillColor}" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="16" cy="16" r="6" fill="white"/>
        </svg>
      </div>
    `,
    iconSize: [32, 42],
    iconAnchor: [16, 41],
    popupAnchor: [0, -38],
  });

const icons = {
  origin: createPinIcon('#dc2626'),    // Red pin
  target: createPinIcon('#2563eb'),    // Blue pin
  candidate: createPinIcon('#64748b'), // Gray pin
};

// Haversine direct calculation fallback if routing service is offline
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Dynamic Auto-Centering / FlyTo controller using useMap hook:
 * - When targetHospital is null, center the map on originHospital (zoom level 13).
 * - When targetHospital is provided, calculate the bounding box L.latLngBounds
 *   containing both origin and destination coordinates, and call map.fitBounds(bounds, { padding: [60, 60], maxZoom: 15 }) with a smooth transition.
 */
function MapCamera({ originLat, originLng, destLat, destLng }) {
  const map = useMap();
  const prevCoordsRef = useRef({ originLat: null, originLng: null, destLat: null, destLng: null });

  // Handle container resizing smoothly without resetting map center
  useEffect(() => {
    const container = map.getContainer();
    if (!container) return;
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);

  // Handle dynamic auto-centering / flyTo transitions
  useEffect(() => {
    if (originLat == null || originLng == null) return;

    const prev = prevCoordsRef.current;
    const originChanged = prev.originLat !== originLat || prev.originLng !== originLng;
    const destChanged = prev.destLat !== destLat || prev.destLng !== destLng;

    if (!originChanged && !destChanged) return;
    prevCoordsRef.current = { originLat, originLng, destLat, destLng };

    map.stop();

    if (destLat != null && destLng != null) {
      const bounds = L.latLngBounds([
        [originLat, originLng],
        [destLat, destLng],
      ]);
      map.fitBounds(bounds, {
        padding: [60, 60],
        maxZoom: 15,
        animate: true,
        duration: 1.2,
      });
    } else {
      map.flyTo([originLat, originLng], 13, {
        animate: true,
        duration: 1.2,
      });
    }
  }, [map, originLat, originLng, destLat, destLng]);

  return null;
}

export default function DynamicEmergencyMap({
  originHospital,
  targetHospital = null,
  allCandidates = [],
  onSelectHospital,
}) {
  // Bahir Dar / Felege Hiwot Hospital default: lat 11.5936, lng 37.3916
  const origin = originHospital ? coordinates(originHospital) || [11.5936, 37.3916] : [11.5936, 37.3916];
  const destination = targetHospital ? coordinates(targetHospital) : null;

  const [originLat, originLng] = origin;
  const [destLat, destLng] = destination || [];

  const [routeData, setRouteData] = useState(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [routeError, setRouteError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  const routeKey = origin && destination ? `${originLng},${originLat};${destLng},${destLat}` : null;

  useEffect(() => {
    if (!routeKey || destLat == null || destLng == null) {
      setRouteData(null);
      setRouteError(null);
      setIsLoadingRoute(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setIsLoadingRoute(true);
    setRouteError(null);

    const timeout = setTimeout(() => controller.abort(), 12000);

    async function fetchRoute() {
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${routeKey}?overview=full&geometries=geojson`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`Routing service returned HTTP ${res.status}`);

        const data = await res.json();
        const route = data.routes?.[0];

        if (
          data.code !== 'Ok' ||
          !route ||
          !route.geometry?.coordinates ||
          route.geometry.coordinates.length < 2 ||
          !Number.isFinite(route.distance) ||
          !Number.isFinite(route.duration)
        ) {
          throw new Error('No driving route found between facilities.');
        }

        // Convert GeoJSON [lng, lat] coordinates to Leaflet [lat, lng]
        const positions = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        const distanceKm = route.distance / 1000;
        const durationMin = route.duration / 60;

        if (active) {
          setRouteData({
            key: routeKey,
            positions,
            distance: distanceKm,
            duration: durationMin,
            isFallback: false,
          });
          setIsLoadingRoute(false);
        }
      } catch (err) {
        if (!active) return;
        // Resilient fallback: straight-line path with estimated city road distance/ETA
        const directDist = haversineKm(originLat, originLng, destLat, destLng) * 1.35;
        const estimatedDuration = Math.max(2, (directDist / 35) * 60);

        setRouteData({
          key: routeKey,
          positions: [
            [originLat, originLng],
            [destLat, destLng],
          ],
          distance: directDist,
          duration: estimatedDuration,
          isFallback: true,
        });
        setRouteError(
          err.name === 'AbortError'
            ? 'Routing timed out. Showing direct route estimate.'
            : 'Road path service unavailable; showing direct route.'
        );
        setIsLoadingRoute(false);
      } finally {
        clearTimeout(timeout);
      }
    }

    void fetchRoute();

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [routeKey, originLat, originLng, destLat, destLng, retryCount]);

  const originName = originHospital?.name || 'Felege Hiwot Comprehensive Specialized Hospital';
  const targetName = targetHospital?.name;
  const compatibleStock =
    targetHospital?.compatible_stock ??
    targetHospital?.units_available ??
    targetHospital?.compatibleStock;

  return (
    <div
      className="relative isolate h-[450px] w-full overflow-hidden rounded-b-xl bg-slate-100 sm:h-[520px]"
      aria-label="Emergency hospital routing map"
    >
      <style>{`
        .custom-leaflet-marker-pin {
          background: transparent !important;
          border: none !important;
        }
      `}</style>

      <MapContainer
        center={origin}
        zoom={13}
        zoomControl={false}
        className="h-full w-full"
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        <ZoomControl position="bottomright" />

        <MapCamera
          originLat={originLat}
          originLng={originLng}
          destLat={destLat}
          destLng={destLng}
        />

        {/* Origin Hospital Marker (Red Pin) */}
        <Marker position={origin} icon={icons.origin} title={originName}>
          <Popup>
            <div className="p-1 text-xs">
              <strong className="block text-sm font-bold text-red-600">{originName}</strong>
              <span className="font-medium text-slate-600">Emergency Origin & Command Center</span>
              <div className="mt-1 text-[11px] text-slate-500">
                GPS: {originLat.toFixed(4)}, {originLng.toFixed(4)}
              </div>
            </div>
          </Popup>
        </Marker>

        {/* Selected Target Hospital Marker (Blue Pin) */}
        {destination && (
          <Marker position={destination} icon={icons.target} title={targetName}>
            <Popup>
              <div className="p-1 text-xs">
                <strong className="block text-sm font-bold text-blue-600">{targetName}</strong>
                <span className="font-semibold text-slate-700">
                  {compatibleStock != null ? `${compatibleStock} compatible units` : 'Compatible blood stock available'}
                </span>
                <div className="mt-1 text-[11px] text-slate-500">
                  GPS: {destLat.toFixed(4)}, {destLng.toFixed(4)}
                </div>
              </div>
            </Popup>
          </Marker>
        )}

        {/* Secondary Candidate Hospitals in Bahir Dar (Gray Pins) */}
        {allCandidates
          .filter((item) => {
            const isOrigin =
              (originHospital?.id && item.id === originHospital.id) ||
              (originHospital?.name && item.name === originHospital.name);
            const isTarget = targetHospital?.id && item.id === targetHospital.id;
            return !isOrigin && !isTarget;
          })
          .map((item) => {
            const point = coordinates(item);
            if (!point) return null;
            return (
              <Marker
                key={item.id || item.name}
                position={point}
                icon={icons.candidate}
                title={item.name}
              >
                <Popup>
                  <div className="p-1 text-xs">
                    <strong className="block text-sm font-semibold text-slate-800">{item.name}</strong>
                    <span className="text-slate-500">Registered candidate hospital</span>
                    {onSelectHospital && (
                      <button
                        type="button"
                        onClick={() => onSelectHospital(item)}
                        className="mt-2 block w-full rounded bg-blue-600 px-2 py-1 text-center font-medium text-white shadow-sm hover:bg-blue-700 active:scale-95 transition-all"
                      >
                        Route to this facility
                      </button>
                    )}
                  </div>
                </Popup>
              </Marker>
            );
          })}

        {/* Two-layer route polyline: Soft glow background polyline + Crisp dashed driving line */}
        {routeData?.positions && (
          <>
            <Polyline
              positions={routeData.positions}
              pathOptions={{
                color: '#2563eb',
                weight: 8,
                opacity: 0.3,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
            <Polyline
              positions={routeData.positions}
              pathOptions={{
                color: '#3b82f6',
                weight: 4,
                opacity: 0.95,
                dashArray: '10, 8',
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
          </>
        )}
      </MapContainer>

      {/* Floating HUD Badge (Top-Left over Map) */}
      <div
        className="absolute left-3 top-3 z-[1000] max-w-[calc(100%-24px)] rounded-xl border border-slate-200/90 bg-white/95 p-3.5 shadow-xl backdrop-blur-sm sm:max-w-sm transition-all"
        role="status"
        aria-live="polite"
      >
        {targetHospital && destination ? (
          <div>
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-blue-600" />
              </span>
              <p className="truncate text-sm font-bold text-slate-900">{targetName}</p>
              <span className="ml-auto shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-blue-700">
                ACTIVE ROUTE
              </span>
            </div>

            {isLoadingRoute ? (
              <p className="mt-2 text-xs font-medium text-slate-500 animate-pulse">
                Calculating road path via OSRM…
              </p>
            ) : routeData ? (
              <div className="mt-2">
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-700">
                  <span className="flex items-center gap-1 text-slate-900">
                    🛣️ {routeData.distance.toFixed(1)} km
                  </span>
                  <span className="flex items-center gap-1 text-blue-600">
                    ⏱️ {Math.max(1, Math.round(routeData.duration))} min ETA
                  </span>
                  {compatibleStock != null && (
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      💉 {compatibleStock} units
                    </span>
                  )}
                </div>
                {routeError && (
                  <p className="mt-1 text-[11px] text-amber-600">
                    {routeError}
                    <button
                      type="button"
                      onClick={() => setRetryCount((c) => c + 1)}
                      className="ml-2 font-bold underline hover:text-amber-700"
                    >
                      Retry
                    </button>
                  </p>
                )}
              </div>
            ) : null}
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
              <p className="truncate text-sm font-semibold text-slate-800">{originName}</p>
              <span className="ml-auto shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                STANDBY
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Select a destination hospital or trigger an emergency dispatch to calculate driving route.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
