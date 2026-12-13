import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Hospital, MapPin, Navigation, Radio, Send } from 'lucide-react';
import { useDonorPortal } from './portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import { googleMapsDirectionsUrl } from '../../lib/hospitalCoordinates.js';
import { estimateEtaMinutes } from '../../lib/routing.js';
import NearestHospitalFinder from '../../components/donor/NearestHospitalFinder.jsx';
import HospitalMap from './HospitalMap.jsx';

function centerTypeLabel(type) {
  if (type === 'central_blood_bank') return 'Central Blood Bank';
  if (type === 'mini_blood_bank') return 'Mini Blood Bank';
  return 'Hospital';
}

export default function FindHospitalsPage() {
  const navigate = useNavigate();
  const {
    records,
    hospitals,
    nearestCenters,
    position,
    search,
    setSearch,
    shareLocation,
    updateLocationCoordinates,
    alertNearestHospital,
    busy
  } = useDonorPortal();
  const { darkMode } = useTheme();
  const [donorHubsOnly, setDonorHubsOnly] = useState(true);
  const [focusedHospitalId, setFocusedHospitalId] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [finderOpen, setFinderOpen] = useState(false);

  const sourceList = nearestCenters && nearestCenters.length > 0 ? nearestCenters : hospitals;
  const filtered = useMemo(
    () =>
      sourceList.filter((item) => {
        const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase());
        if (!matchesSearch) return false;
        if (!donorHubsOnly) return true;
        return item.accepts_voluntary_donors || ['mini_blood_bank', 'central_blood_bank'].includes(item.facility_type);
      }),
    [sourceList, search, donorHubsOnly]
  );

  const daysRemaining = records?.daysRemaining || 0;
  const hasUpcoming = (records?.appointments || []).some(
    (item) => ['booked', 'checked_in'].includes(item.status) && Date.parse(item.scheduled_at) > Date.now()
  );

  const handleDirectAlert = async (center) => {
    const isRouteMatch = routeInfo && routeInfo.hospitalId === center.id;
    const distMeters = isRouteMatch && Number.isFinite(routeInfo.distanceKm)
      ? Math.round(routeInfo.distanceKm * 1000)
      : center.distance_meters ?? null;
    const eta = isRouteMatch && Number.isFinite(routeInfo.durationMin)
      ? routeInfo.durationMin
      : center.distance_meters != null
        ? estimateEtaMinutes(center.distance_meters / 1000)
        : 20;

    await alertNearestHospital({
      hospitalId: center.id,
      latitude: position?.[0],
      longitude: position?.[1],
      etaMinutes: eta,
      routeDistanceMeters: distMeters,
      includeHospitals: true
    });
  };

  return (
    <>
      <div className="portal-page-title">
        <h1>Find Nearest Hospital &amp; Blood Bank</h1>
        <p>Locate the closest verified Mini Blood Bank or Hospital, inspect road distance &amp; ETA, and alert them immediately.</p>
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
        <button className="donor-secondary" disabled={busy} onClick={() => shareLocation()}>
          <MapPin size={16} /> Find Nearest to My GPS
        </button>
        <button className="donor-primary" disabled={busy || !records} onClick={() => setFinderOpen(true)}>
          <Send size={16} /> Alert Nearest Hospital
        </button>
      </div>

      <div className="portal-directory">
        <div className="portal-hospital-cards">
          {filtered.map((center, index) => {
            const isNearest = index === 0 && Number.isFinite(center.distance_meters);
            const isFocused = focusedHospitalId === center.id;
            const activeRoute = isFocused && routeInfo?.hospitalId === center.id ? routeInfo : null;
            const displayDistanceKm = activeRoute
              ? activeRoute.distanceKm.toFixed(1)
              : Number.isFinite(center.distance_meters)
                ? (center.distance_meters / 1000).toFixed(1)
                : null;
            const displayEtaMin = activeRoute
              ? activeRoute.durationMin
              : Number.isFinite(center.distance_meters)
                ? estimateEtaMinutes(center.distance_meters / 1000)
                : null;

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
                    {center.activeCompatibleAlertsCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-500">
                        <Radio size={10} className="animate-pulse" /> Urgent Need ({center.topCompatibleAlert?.blood_type})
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
                  {displayDistanceKm && (
                    <small>
                      {displayDistanceKm} km away
                      {displayEtaMin ? ` · ~${displayEtaMin} min drive` : ''}
                    </small>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="donor-primary"
                      disabled={busy || daysRemaining > 0 || hasUpcoming}
                      style={{ padding: '7px 12px', fontSize: '11.5px', background: 'linear-gradient(90deg, #DC2626, #E11D48)' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDirectAlert(center);
                      }}
                    >
                      <Send size={13} /> Donate Here Now (Alert)
                    </button>
                    <button
                      type="button"
                      className="donor-secondary"
                      style={{ padding: '7px 12px', fontSize: '11.5px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/donor/appointments?facilityId=${center.id}`);
                      }}
                    >
                      <CalendarDays size={13} /> Schedule Later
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
            focusedHospitalId={focusedHospitalId || filtered[0]?.id || null}
            onSelectHospital={(center) => setFocusedHospitalId(center.id)}
            onRouteComputed={setRouteInfo}
            allowMapPick={true}
            onPickPosition={([lat, lng]) => void updateLocationCoordinates(lat, lng)}
          />
        </section>
      </div>

      <NearestHospitalFinder open={finderOpen} onClose={() => setFinderOpen(false)} />
    </>
  );
}
