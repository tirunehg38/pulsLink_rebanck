import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Circle, Polyline, Popup, useMap, useMapEvents } from 'react-leaflet';
import { coordinates } from '../../lib/hospitalCoordinates.js';
import { fetchRoadRoute, haversineKm } from '../../lib/routing.js';

const DEFAULT_CENTER = [11.5942, 37.3914];

function MapBoundsController({ hospitals, position, focusedPoint, routePositions }) {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    if (!container) return;
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);

  useEffect(() => {
    if (position && focusedPoint) {
      const points = Array.isArray(routePositions) && routePositions.length > 1
        ? routePositions
        : [position, focusedPoint];
      map.fitBounds(points, { padding: [48, 48], maxZoom: 15 });
      return;
    }
    if (focusedPoint) {
      map.flyTo(focusedPoint, 14, { duration: 0.75 });
      return;
    }
    const points = hospitals.map(coordinates).filter(Boolean);
    if (position) points.push(position);
    if (points.length) {
      map.fitBounds(points, { padding: [45, 45], maxZoom: 14 });
    }
  }, [map, hospitals, position, focusedPoint, routePositions]);

  return null;
}

function MapPinPicker({ enabled, onPickPosition }) {
  useMapEvents({
    click(e) {
      if (!enabled || !onPickPosition) return;
      onPickPosition([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]);
    }
  });
  return null;
}

export default function HospitalMap({
  hospitals = [],
  position,
  focusedHospitalId = null,
  alertHospitalIds = [],
  onSelectHospital,
  onRouteComputed,
  allowMapPick = false,
  onPickPosition,
  heightClass = ''
}) {
  const focusedHospital = useMemo(
    () => hospitals.find((h) => h.id === focusedHospitalId) || null,
    [hospitals, focusedHospitalId]
  );
  const focusedPoint = useMemo(() => (focusedHospital ? coordinates(focusedHospital) : null), [focusedHospital]);
  const alertSet = useMemo(() => new Set(alertHospitalIds), [alertHospitalIds]);

  const [routeState, setRouteState] = useState(null);
  const posLat = position?.[0] ?? null;
  const posLng = position?.[1] ?? null;
  const destLat = focusedPoint?.[0] ?? null;
  const destLng = focusedPoint?.[1] ?? null;
  const routeKey = posLat != null && posLng != null && destLat != null && destLng != null
    ? `${posLat},${posLng}->${destLat},${destLng}`
    : null;

  useEffect(() => {
    if (!routeKey) {
      onRouteComputed?.(null);
      return;
    }

    const controller = new AbortController();
    let active = true;

    fetchRoadRoute([posLat, posLng], [destLat, destLng], { signal: controller.signal })
      .then((result) => {
        if (!active || !result) return;
        const next = { key: routeKey, hospitalId: focusedHospitalId, ...result };
        setRouteState(next);
        onRouteComputed?.(next);
      })
      .catch(() => {
        // Fallback already handled inside fetchRoadRoute
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [routeKey, posLat, posLng, destLat, destLng, focusedHospitalId, onRouteComputed]);

  const activeRoute = routeKey && routeState?.key === routeKey ? routeState : null;

  const focusedDistanceKm = useMemo(() => {
    if (activeRoute && Number.isFinite(activeRoute.distanceKm)) {
      return activeRoute.distanceKm.toFixed(1);
    }
    if (Number.isFinite(focusedHospital?.distance_meters)) {
      return (focusedHospital.distance_meters / 1000).toFixed(1);
    }
    const dist = haversineKm(position, focusedPoint);
    return dist !== null ? dist.toFixed(1) : null;
  }, [activeRoute, focusedHospital, position, focusedPoint]);

  const routePositions = activeRoute?.positions || (position && focusedPoint ? [position, focusedPoint] : null);

  return (
    <div className={`donor-map ${heightClass}`}>
      <MapContainer center={DEFAULT_CENTER} zoom={13} scrollWheelZoom={false}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapBoundsController
          hospitals={hospitals}
          position={position}
          focusedPoint={focusedPoint}
          routePositions={routePositions}
        />
        <MapPinPicker enabled={allowMapPick} onPickPosition={onPickPosition} />

        {/* Real OSRM road route (or dashed fallback line) between donor GPS and focused facility */}
        {routePositions && (
          <Polyline
            positions={routePositions}
            pathOptions={{
              color: '#1D63FF',
              weight: activeRoute && !activeRoute.isFallback ? 4 : 3,
              dashArray: activeRoute && !activeRoute.isFallback ? undefined : '7 7',
              opacity: 0.9
            }}
          />
        )}

        {/* Pulsing halo around active alert or focused hospital */}
        {hospitals.map((hospital) => {
          const point = coordinates(hospital);
          if (!point) return null;
          const isFocused = hospital.id === focusedHospitalId;
          const hasAlert = alertSet.has(hospital.id) || Number(hospital.activeCompatibleAlertsCount) > 0;

          return (
            <React.Fragment key={hospital.id}>
              {(isFocused || hasAlert) && (
                <Circle
                  center={point}
                  radius={isFocused ? 420 : 320}
                  pathOptions={{
                    color: hasAlert ? '#ef4444' : '#1D63FF',
                    fillColor: hasAlert ? '#ef4444' : '#1D63FF',
                    fillOpacity: isFocused ? 0.16 : 0.1,
                    weight: isFocused ? 2 : 1.2
                  }}
                />
              )}
              <CircleMarker
                center={point}
                radius={isFocused ? 13 : 10}
                eventHandlers={
                  onSelectHospital
                    ? {
                        click: () => onSelectHospital(hospital)
                      }
                    : undefined
                }
                pathOptions={{
                  color: '#ffffff',
                  fillColor: hasAlert ? '#ed2344' : isFocused ? '#1D63FF' : '#dc2626',
                  fillOpacity: 1,
                  weight: isFocused ? 3.5 : 2.5
                }}
              >
                <Popup>
                  <div style={{ fontSize: '12px', lineHeight: 1.4 }}>
                    <strong>{hospital.name}</strong>
                    {hospital.facility_type && (
                      <div style={{ color: '#475569', fontSize: '11px', textTransform: 'capitalize' }}>
                        {hospital.facility_type.replace(/_/g, ' ')}
                      </div>
                    )}
                    {position && (
                      <div style={{ color: '#1D63FF', fontWeight: 600, fontSize: '11px', marginTop: '2px' }}>
                        {isFocused && activeRoute
                          ? `${activeRoute.distanceKm.toFixed(1)} km · ~${activeRoute.durationMin} min drive`
                          : `${haversineKm(position, point)?.toFixed(1)} km from you`}
                      </div>
                    )}
                  </div>
                </Popup>
              </CircleMarker>
            </React.Fragment>
          );
        })}

        {position && (
          <>
            <Circle
              center={position}
              radius={250}
              pathOptions={{ color: '#1D63FF', fillColor: '#3B82F6', fillOpacity: 0.14, weight: 1.5 }}
            />
            <CircleMarker
              center={position}
              radius={9}
              pathOptions={{ color: '#ffffff', fillColor: '#1D63FF', fillOpacity: 1, weight: 3 }}
            >
              <Popup>
                <strong>Your location</strong>
                <div style={{ fontSize: '11px', color: '#475569' }}>
                  {position[0].toFixed(4)}° N, {position[1].toFixed(4)}° E
                </div>
              </Popup>
            </CircleMarker>
          </>
        )}
      </MapContainer>

      <div className="donor-map-key">
        <span>
          <i className="blue" /> Your location{allowMapPick ? ' (click map to adjust)' : ''}
        </span>
        <span>
          <i /> Hospital / Mini Bank
        </span>
        {focusedHospital && focusedDistanceKm && (
          <span className="font-semibold text-[#1D63FF]">
            {focusedHospital.name.split(' ').slice(0, 2).join(' ')} · {focusedDistanceKm} km
            {activeRoute?.durationMin ? ` · ~${activeRoute.durationMin} min` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
