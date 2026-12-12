import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Hospital, MapPin, Navigation } from 'lucide-react';
import { useDonorPortal } from './portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import { googleMapsDirectionsUrl } from '../../lib/hospitalCoordinates.js';
import HospitalMap from './HospitalMap.jsx';

function centerTypeLabel(type) {
  if (type === 'central_blood_bank') return 'Central Blood Bank';
  if (type === 'mini_blood_bank') return 'Mini Blood Bank';
  return 'Hospital';
}

export default function FindHospitalsPage() {
  const navigate = useNavigate();
  const { hospitals, nearestCenters, position, search, setSearch, shareLocation, busy } = useDonorPortal();
  const { darkMode } = useTheme();
  const [donorHubsOnly, setDonorHubsOnly] = useState(true);
  const [focusedHospitalId, setFocusedHospitalId] = useState(null);

  const sourceList = nearestCenters && nearestCenters.length > 0 ? nearestCenters : hospitals;
  const filtered = sourceList.filter((item) => {
    const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (!donorHubsOnly) return true;
    return item.accepts_voluntary_donors || ['mini_blood_bank', 'central_blood_bank'].includes(item.facility_type);
  });

  return (
    <>
      <div className="portal-page-title">
        <h1>Find Nearest Mini Blood Bank</h1>
        <p>Locate the closest Mini Blood Bank or Central Blood Bank to schedule a voluntary blood donation.</p>
      </div>

      <div className="portal-toolbar">
        <input
          aria-label="Search blood bank or hospital"
          placeholder="Search mini blood bank or hospital..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={donorHubsOnly}
            onChange={(event) => setDonorHubsOnly(event.target.checked)}
          />{' '}
          Voluntary Donor Hubs (Mini &amp; Central Banks)
        </label>
        <button className="donor-primary" disabled={busy} onClick={shareLocation}>
          <MapPin size={16} /> Find Nearest to My GPS
        </button>
      </div>

      <div className="portal-directory">
        <div className="portal-hospital-cards">
          {filtered.map((center, index) => {
            const isNearest = index === 0 && Number.isFinite(center.distance_meters);
            const isFocused = focusedHospitalId === center.id;
            return (
              <article
                key={center.id}
                onClick={() => setFocusedHospitalId(center.id)}
                className={`portal-hospital cursor-pointer transition-all ${
                  isFocused
                    ? darkMode
                      ? 'ring-2 ring-[#3B82F6] border-[#3B82F6]'
                      : 'ring-2 ring-[#1D63FF] border-[#1D63FF] shadow-lg'
                    : ''
                }`}
              >
                <Hospital size={27} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                    <span className="donor-health-badge" style={{ fontSize: '10px', padding: '3px 8px' }}>
                      {centerTypeLabel(center.facility_type)}
                    </span>
                    {isNearest && (
                      <span className="donor-health-badge" style={{ fontSize: '10px', padding: '3px 8px', background: '#dbeafe', color: '#1e40af' }}>
                        Nearest to you
                      </span>
                    )}
                    {isFocused && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1D63FF] text-white">
                        <Navigation size={10} /> Map Focused
                      </span>
                    )}
                  </div>
                  <h2>{center.name}</h2>
                  <p>
                    {center.verified ? 'Verified collection center' : 'Verification pending'}
                    {center.remainingSlotsToday !== null && center.remainingSlotsToday !== undefined
                      ? ` · ${center.remainingSlotsToday} slots open today`
                      : ''}
                  </p>
                  {Number.isFinite(center.distance_meters) && (
                    <small>{(center.distance_meters / 1000).toFixed(1)} km away</small>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '12px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="donor-primary"
                      style={{ padding: '7px 12px', fontSize: '11.5px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/donor/appointments?facilityId=${center.id}`);
                      }}
                    >
                      <CalendarDays size={13} /> Book Donation Here
                    </button>
                    <a
                      style={{ marginTop: 0 }}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      href={googleMapsDirectionsUrl(center)}
                    >
                      View directions →
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
          {filtered.length === 0 && (
            <p className="portal-empty">
              No donor collection centers match your search. Try unchecking &ldquo;Voluntary Donor Hubs&rdquo;.
            </p>
          )}
        </div>

        <section className="donor-panel">
          <div className="donor-panel-heading">
            <h2>
              <MapPin size={20} />
              Collection Center Radar
            </h2>
          </div>
          <HospitalMap
            hospitals={filtered}
            position={position}
            focusedHospitalId={focusedHospitalId}
            onSelectHospital={(center) => setFocusedHospitalId(center.id)}
          />
        </section>
      </div>
    </>
  );
}
