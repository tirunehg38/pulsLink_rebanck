import React, { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, Circle, Popup, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Droplet,
  AlertTriangle,
  Phone,
  Mail,
  ExternalLink,
  GitBranch,
  Navigation
} from 'lucide-react';
import { estimateEtaMinutes, haversineKm } from '../../lib/routing.js';

const BAHIR_DAR_CENTER = [11.5936, 37.3908];

const createAdminPinIcon = (fillColor, strokeColor = '#ffffff', size = 32) =>
  L.divIcon({
    className: 'admin-custom-marker-pin',
    html: `
      <div style="filter: drop-shadow(0 3px 6px rgba(0,0,0,0.35)); display: flex; align-items: center; justify-content: center; transform: translate(-50%, -100%);">
        <svg width="${size}" height="${Math.round(size * 1.3)}" viewBox="0 0 32 42" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M16 41C16 41 2 26.5 2 16C2 8.26801 8.26801 2 16 2C23.732 2 30 8.26801 30 16C30 26.5 16 41 16 41Z" fill="${fillColor}" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="16" cy="16" r="6" fill="white"/>
        </svg>
      </div>
    `,
    iconSize: [size, Math.round(size * 1.3)],
    iconAnchor: [size / 2, Math.round(size * 1.3)],
    popupAnchor: [0, -Math.round(size * 1.15)]
  });

const PIN_ICONS = {
  central: createAdminPinIcon('#be123c', '#fde047', 38),   // Central Blood Bank Hub
  miniBank: createAdminPinIcon('#0868ee', '#ffffff', 34),  // Mini Blood Bank Branch
  emergency: createAdminPinIcon('#EF4444'),                // Active Emergency
  suspended: createAdminPinIcon('#64748B'),                // Suspended
  pending: createAdminPinIcon('#F59E0B'),                  // Pending Approval
  healthy: createAdminPinIcon('#10B981')                   // Operational Hospital
};

function MapCameraBounds({ validFacilities, selectedFacility }) {
  const map = useMap();

  useEffect(() => {
    if (selectedFacility) {
      const lat = Number(selectedFacility.latitude);
      const lon = Number(selectedFacility.longitude);
      if (!isNaN(lat) && !isNaN(lon)) {
        map.flyTo([lat, lon], 15, { duration: 0.75 });
        return;
      }
    }

    if (!validFacilities || validFacilities.length === 0) {
      map.setView(BAHIR_DAR_CENTER, 13);
      return;
    }

    if (validFacilities.length === 1) {
      map.setView([validFacilities[0].latitude, validFacilities[0].longitude], 14);
      return;
    }

    const bounds = L.latLngBounds(
      validFacilities.map((f) => [Number(f.latitude), Number(f.longitude)])
    );

    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
  }, [map, validFacilities, selectedFacility]);

  useEffect(() => {
    const container = map.getContainer();
    if (!container) return;
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);

  return null;
}

export default function AdminMap({
  facilities = [],
  onSelectFacility,
  selectedFacilityId
}) {
  const { validFacilities, missingCoordinatesCount, branchLines } = useMemo(() => {
    let missing = 0;
    const valid = [];
    const byId = new Map();

    (facilities || []).forEach((f) => {
      const lat = Number(f.latitude);
      const lon = Number(f.longitude);

      if (!isNaN(lat) && !isNaN(lon) && lat >= 3 && lat <= 15 && lon >= 33 && lon <= 48) {
        valid.push(f);
        byId.set(f.id, f);
      } else {
        missing++;
      }
    });

    const lines = [];
    valid.forEach((f) => {
      if (f.parentFacilityId && byId.has(f.parentFacilityId)) {
        const parent = byId.get(f.parentFacilityId);
        lines.push({
          id: `${parent.id}-${f.id}`,
          isMiniBankLink: f.facilityType === 'mini_blood_bank',
          positions: [
            [Number(parent.latitude), Number(parent.longitude)],
            [Number(f.latitude), Number(f.longitude)]
          ]
        });
      }
    });

    return { validFacilities: valid, missingCoordinatesCount: missing, branchLines: lines };
  }, [facilities]);

  const selectedFacility = useMemo(
    () => validFacilities.find((f) => f.id === selectedFacilityId) || null,
    [validFacilities, selectedFacilityId]
  );

  const nearestBackups = useMemo(() => {
    if (!selectedFacility) return [];
    const origin = [Number(selectedFacility.latitude), Number(selectedFacility.longitude)];
    return validFacilities
      .filter((f) => f.id !== selectedFacility.id && f.verified && f.status !== 'suspended')
      .map((f) => {
        const km = haversineKm(origin, [Number(f.latitude), Number(f.longitude)]);
        return {
          ...f,
          distanceKm: km !== null ? Number(km.toFixed(1)) : null,
          etaMin: km !== null ? estimateEtaMinutes(km, 40) : null
        };
      })
      .filter((f) => f.distanceKm !== null)
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 3);
  }, [selectedFacility, validFacilities]);

  const getFacilityStatusInfo = (facility) => {
    const type = facility.facilityType || 'hospital';
    const hasEmergency = Number(facility.activeAlerts || facility.activeAlertsCount || 0) > 0;
    const isSuspended = facility.status === 'suspended';
    const isPending = !facility.verified;

    if (type === 'central_blood_bank') {
      return {
        status: 'central',
        label: 'Central Blood Bank',
        icon: PIN_ICONS.central,
        badgeClass: 'badge-red'
      };
    }
    if (hasEmergency) {
      return {
        status: 'emergency',
        label: 'Active Emergency',
        icon: PIN_ICONS.emergency,
        badgeClass: 'badge-red'
      };
    }
    if (isSuspended) {
      return {
        status: 'suspended',
        label: 'Facility Suspended',
        icon: PIN_ICONS.suspended,
        badgeClass: 'badge-slate'
      };
    }
    if (isPending) {
      return {
        status: 'pending',
        label: 'Pending Approval',
        icon: PIN_ICONS.pending,
        badgeClass: 'badge-amber'
      };
    }
    if (type === 'mini_blood_bank') {
      return {
        status: 'miniBank',
        label: 'Mini Blood Bank',
        icon: PIN_ICONS.miniBank,
        badgeClass: 'badge-blue'
      };
    }
    return {
      status: 'healthy',
      label: 'Connected Hospital',
      icon: PIN_ICONS.healthy,
      badgeClass: 'badge-emerald'
    };
  };

  return (
    <div className="donor-panel" style={{ overflow: 'hidden' }}>
      <div className="donor-panel-heading" style={{ flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0 }}>
            <GitBranch size={19} /> Central Blood Bank & Branch Network Radar
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', fontSize: '11px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#be123c', border: '1.5px solid #fde047' }} />
            Central Bank
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#0868ee' }} />
            Mini Blood Bank
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#10B981' }} />
            Hospital
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#F59E0B' }} />
            Pending
          </span>
          {missingCoordinatesCount > 0 && (
            <span className="badge badge-amber" title={`${missingCoordinatesCount} facility records lack valid coordinates.`}>
              <AlertTriangle size={11} /> {missingCoordinatesCount} unmapped
            </span>
          )}
        </div>
      </div>

      <div className="admin-map-container admin-radar-map-box">
        <MapContainer
          center={BAHIR_DAR_CENTER}
          zoom={13}
          style={{ height: '100%', width: '100%' }}
          zoomControl={true}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapCameraBounds validFacilities={validFacilities} selectedFacility={selectedFacility} />

          {selectedFacility && (
            <Circle
              center={[Number(selectedFacility.latitude), Number(selectedFacility.longitude)]}
              radius={450}
              pathOptions={{
                color: '#1D63FF',
                fillColor: '#3B82F6',
                fillOpacity: 0.16,
                weight: 2.5
              }}
            />
          )}

          {branchLines.map((line) => (
            <Polyline
              key={line.id}
              positions={line.positions}
              pathOptions={{
                color: line.isMiniBankLink ? '#0868ee' : '#10B981',
                weight: line.isMiniBankLink ? 2.5 : 1.75,
                dashArray: '6, 6',
                opacity: 0.7
              }}
            />
          ))}

          {validFacilities.map((facility) => {
            const statusInfo = getFacilityStatusInfo(facility);
            const totalUnits = facility.totalUnits ?? (facility.inventory ? Object.values(facility.inventory).reduce((a, b) => a + Number(b || 0), 0) : '—');
            const isSelected = selectedFacilityId === facility.id;

            return (
              <Marker
                key={facility.id}
                position={[Number(facility.latitude), Number(facility.longitude)]}
                icon={statusInfo.icon}
                opacity={isSelected ? 1 : 0.95}
                eventHandlers={{
                  click: () => {
                    if (onSelectFacility) onSelectFacility(facility);
                  }
                }}
              >
                <Popup className="admin-leaflet-popup">
                  <div style={{ minWidth: '220px', padding: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
                      <span className={`badge ${statusInfo.badgeClass}`} style={{ fontSize: '10px' }}>
                        {statusInfo.label}
                      </span>
                      {Number(facility.activeAlerts || 0) > 0 && (
                        <span className="badge badge-red" style={{ fontSize: '10px' }}>
                          {facility.activeAlerts} active alerts
                        </span>
                      )}
                    </div>

                    <h3 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 6px', color: '#0F172A', lineHeight: 1.3 }}>
                      {facility.name}
                    </h3>

                    {facility.parentFacilityName && (
                      <p style={{ margin: '4px 0', fontSize: '11px', color: '#0868ee', fontWeight: 600 }}>
                        Branch of: {facility.parentFacilityName}
                      </p>
                    )}

                    {facility.phone && (
                      <p style={{ margin: '4px 0', fontSize: '11.5px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Phone size={12} /> {facility.phone}
                      </p>
                    )}

                    {facility.email && (
                      <p style={{ margin: '4px 0', fontSize: '11.5px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Mail size={12} /> {facility.email}
                      </p>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #E2E8F0', fontSize: '12px' }}>
                      <span style={{ color: '#64748B' }}>Usable Stock:</span>
                      <strong style={{ color: '#0F172A', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Droplet size={13} fill="#EF4444" color="#EF4444" />
                        {totalUnits} units
                      </strong>
                    </div>

                    {onSelectFacility && (
                      <button
                        onClick={() => onSelectFacility(facility)}
                        className="btn-primary btn-sm"
                        style={{ width: '100%', marginTop: '10px', padding: '6px' }}
                      >
                        <ExternalLink size={12} /> View Details
                      </button>
                    )}
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
      </div>

      {selectedFacility && nearestBackups.length > 0 && (
        <div
          style={{
            padding: '12px 18px',
            borderTop: '1px solid rgba(148, 163, 184, 0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            fontSize: '12px'
          }}
        >
          <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Navigation size={14} color="#1D63FF" />
            Nearest Backup Facilities to {selectedFacility.name}:
          </span>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {nearestBackups.map((backup) => (
              <button
                key={backup.id}
                type="button"
                onClick={() => onSelectFacility?.(backup)}
                className="badge badge-blue"
                style={{ cursor: 'pointer', border: 'none', padding: '5px 10px' }}
              >
                {backup.name} · {backup.distanceKm} km (~{backup.etaMin}m)
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
