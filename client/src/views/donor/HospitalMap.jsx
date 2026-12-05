import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Circle, Polyline, Popup, useMap } from 'react-leaflet';
import { coordinates } from '../../lib/hospitalCoordinates.js';

const DEFAULT_CENTER = [11.5942, 37.3914];

function haversineKm(a, b) {
  if (!a || !b) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function MapBoundsController({ hospitals, position, focusedPoint }) {
  const map = useMap();

  useEffect(() => {
    if (focusedPoint) {
      map.flyTo(focusedPoint, 14, { duration: 0.75 });
      return;
    }
    const points = hospitals.map(coordinates).filter(Boolean);
    if (position) points.push(position);
    if (points.length) {
      map.fitBounds(points, { padding: [45, 45], maxZoom: 14 });
    }
  }, [map, hospitals, position, focusedPoint]);

  return null;
}

export default function HospitalMap({
  hospitals = [],
  position,
  focusedHospitalId = null,
  alertHospitalIds = [],
  onSelectHospital
}) {
  const focusedHospital = useMemo(
    () => hospitals.find((h) => h.id === focusedHospitalId) || null,
    [hospitals, focusedHospitalId]
  );
  const focusedPoint = useMemo(() => (focusedHospital ? coordinates(focusedHospital) : null), [focusedHospital]);
  const alertSet = useMemo(() => new Set(alertHospitalIds), [alertHospitalIds]);

  const focusedDistanceKm = useMemo(() => {
    if (Number.isFinite(focusedHospital?.distance_meters)) {
      return (focusedHospital.distance_meters / 1000).toFixed(1);
    }
    const dist = haversineKm(position, focusedPoint);
    return dist !== null ? dist.toFixed(1) : null;
  }, [focusedHospital, position, focusedPoint]);

  return (
    <div className="donor-map">
      <MapContainer center={DEFAULT_CENTER} zoom={13} scrollWheelZoom={false}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapBoundsController hospitals={hospitals} position={position} focusedPoint={focusedPoint} />

        {/* Dashed route guide between donor GPS and focused facility */}
        {position && focusedPoint && (
          <Polyline
            positions={[position, focusedPoint]}
            pathOptions={{
              color: '#1D63FF',
              weight: 3,
              dashArray: '7 7',
              opacity: 0.85
            }}
          />
        )}

        {/* Pulsing halo around active alert or focused hospital */}
        {hospitals.map((hospital) => {
          const point = coordinates(hospital);
          if (!point) return null;
          const isFocused = hospital.id === focusedHospitalId;
          const hasAlert = alertSet.has(hospital.id);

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
                        {haversineKm(position, point)?.toFixed(1)} km from you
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
                <strong>Your shared location</strong>
              </Popup>
            </CircleMarker>
          </>
        )}
      </MapContainer>

      <div className="donor-map-key">
        <span>
          <i className="blue" /> Your shared location
        </span>
        <span>
          <i /> Hospital / Mini Bank
        </span>
        {focusedHospital && focusedDistanceKm && (
          <span className="font-semibold text-[#1D63FF]">
            {focusedHospital.name.split(' ').slice(0, 2).join(' ')} · {focusedDistanceKm} km
          </span>
        )}
      </div>
    </div>
  );
}
