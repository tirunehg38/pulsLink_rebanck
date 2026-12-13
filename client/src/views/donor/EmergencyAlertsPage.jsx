import React, { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, Clock, ExternalLink, MapPin, Navigation, Phone, Radio } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useDonorPortal } from './portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import { coordinates, googleMapsDirectionsUrl } from '../../lib/hospitalCoordinates.js';
import { estimateEtaMinutes, haversineKm } from '../../lib/routing.js';
import HospitalMap from './HospitalMap.jsx';

export function ActiveDispatchCard({ dispatch, isFocused = false, onFocusMap }) {
  const { darkMode } = useTheme();
  const hospital = dispatch?.hospitals || {};
  const directionsHref = googleMapsDirectionsUrl(
    { ...hospital, id: dispatch?.hospital_id },
    hospital.name || 'Hospital'
  );

  return (
    <article
      className={`rounded-2xl border p-4 transition-all ${
        isFocused
          ? 'ring-2 ring-emerald-500 border-emerald-500 shadow-lg'
          : darkMode
            ? 'bg-emerald-950/35 border-emerald-500/40'
            : 'bg-emerald-50/85 border-emerald-300'
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-600 text-white">
          <CheckCircle2 className="w-3.5 h-3.5" />
          En Route · Accepted Dispatch
        </span>

        {onFocusMap && dispatch?.hospital_id && (
          <button
            type="button"
            onClick={onFocusMap}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
              isFocused
                ? 'bg-emerald-600 text-white border-transparent'
                : darkMode
                  ? 'bg-slate-800 border-slate-700 text-emerald-300 hover:bg-slate-700'
                  : 'bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            <Navigation className="w-3 h-3" />
            <span>{isFocused ? 'Focused on Map' : 'Focus on Map'}</span>
          </button>
        )}
      </div>

      <div className="portal-request-body">
        <strong className="portal-blood">{dispatch.blood_type}</strong>
        <div className="min-w-0 flex-1">
          <h2>{hospital.name || 'Hospital'}</h2>
          <p>
            {dispatch.units_needed} unit(s) requested
            {Number.isFinite(dispatch.eta_minutes) && dispatch.eta_minutes > 0
              ? ` · Committed ETA: ${dispatch.eta_minutes} min`
              : ''}
          </p>
          {hospital.address && (
            <small className="block opacity-85 mt-0.5">
              <MapPin size={12} className="inline mr-1" />
              {hospital.address}
            </small>
          )}
          <small className="block opacity-75 mt-0.5">
            <Clock size={12} className="inline mr-1" />
            Requested {new Date(dispatch.created_at).toLocaleString()}
          </small>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-emerald-500/20">
        <a
          href={directionsHref}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold no-underline"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Get Directions
        </a>
        {hospital.contact_phone && (
          <a
            href={`tel:${hospital.contact_phone}`}
            className="donor-secondary no-underline"
          >
            <Phone className="w-3.5 h-3.5" />
            Call {hospital.contact_phone}
          </a>
        )}
        <span className="text-[11px] opacity-80 ml-auto">
          Report to hospital blood bank desk upon arrival.
        </span>
      </div>
    </article>
  );
}

const ETA_CHOICES = [10, 15, 20, 30, 45, 60];

function nearestEtaChoice(minutes) {
  if (!Number.isFinite(minutes)) return 15;
  return ETA_CHOICES.reduce((best, curr) =>
    Math.abs(curr - minutes) < Math.abs(best - minutes) ? curr : best
  );
}

export function RequestCard({ alert, isFocused = false, onFocusMap, distanceKm = null, computedRouteEta = null }) {
  const { records, busy, mutate } = useDonorPortal();
  const { darkMode } = useTheme();
  const [etaOverride, setEtaOverride] = useState(null);
  const autoEta = computedRouteEta ?? (distanceKm !== null ? estimateEtaMinutes(distanceKm) : 15);
  const eta = etaOverride ?? nearestEtaChoice(autoEta);
  const canAccept = records && records.donor.available && records.daysRemaining === 0;

  return (
    <article
      className={`portal-request transition-all ${
        isFocused
          ? darkMode
            ? 'ring-2 ring-[#3B82F6] border-[#3B82F6]'
            : 'ring-2 ring-[#1D63FF] border-[#1D63FF] shadow-lg'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
        <div className={`portal-urgency ${alert.urgency}`} style={{ marginBottom: 0 }}>
          <span className="inline-flex items-center gap-1.5">
            <Radio className="w-3 h-3 animate-pulse" />
            {alert.urgency || 'Emergency'}
          </span>
        </div>

        {onFocusMap && alert.hospital_id && (
          <button
            type="button"
            onClick={onFocusMap}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
              isFocused
                ? 'bg-[#1D63FF] text-white border-transparent shadow-xs'
                : darkMode
                  ? 'bg-slate-800 border-slate-700 text-sky-300 hover:bg-slate-700'
                  : 'bg-blue-50 border-blue-200 text-[#1D63FF] hover:bg-blue-100'
            }`}
          >
            <Navigation className="w-3 h-3" />
            <span>{isFocused ? 'Focused on Map' : 'Focus on Map'}</span>
          </button>
        )}
      </div>

      <div className="portal-request-body">
        <strong className="portal-blood">{alert.blood_type}</strong>
        <div>
          <h2>{alert.hospitals?.name || 'Hospital'}</h2>
          <p>{alert.units_needed} units requested</p>
          {distanceKm !== null && (
            <small className="block font-semibold text-[#1D63FF] mt-0.5">
              <MapPin size={12} className="inline mr-1" />
              {distanceKm.toFixed(1)} km away · ~{autoEta} min estimated drive
            </small>
          )}
          <small>
            <Clock size={13} /> {new Date(alert.created_at).toLocaleString()}
          </small>
        </div>
      </div>

      <div className="donor-alert-actions">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold opacity-75 mr-1">ETA:</span>
          {ETA_CHOICES.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setEtaOverride(value)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                eta === value
                  ? 'bg-[#1D63FF] text-white border-transparent shadow-xs'
                  : darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {value}m
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
          <button
            className="donor-primary flex-1 sm:flex-initial"
            disabled={busy || !canAccept}
            onClick={() =>
              mutate(
                () => api.post(`/api/alerts/${alert.id}/accept`, { etaMinutes: eta }),
                'Request accepted. Your hospital has been notified.'
              )
            }
          >
            Accept Alert
          </button>
          <button
            className="donor-secondary flex-1 sm:flex-initial"
            disabled={busy}
            onClick={() =>
              mutate(
                () => api.post(`/api/donors/me/alerts/${alert.id}/decline`, {}),
                'Request declined.'
              )
            }
          >
            Decline
          </button>
        </div>
      </div>

      {!canAccept && (
        <small>Set yourself available after your recovery window to accept a request.</small>
      )}
    </article>
  );
}

export default function EmergencyAlertsPage() {
  const { records, search, hospitals, position } = useDonorPortal();
  const [filter, setFilter] = useState('all');
  const [focusedHospitalId, setFocusedHospitalId] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);

  const hospitalById = useMemo(() => new Map((hospitals || []).map((h) => [h.id, h])), [hospitals]);

  const distanceForHospital = (hospitalId, embeddedHospital) => {
    if (!position) return null;
    const hosp = hospitalById.get(hospitalId) || embeddedHospital;
    const pt = hosp ? coordinates(hosp) : null;
    return pt ? haversineKm(position, pt) : null;
  };

  const allAlerts = records?.alerts || [];
  const activeDispatches = (records?.activeDispatches || []).filter((item) =>
    `${item.blood_type} ${item.hospitals?.name}`.toLowerCase().includes(search.toLowerCase())
  );
  const alerts = allAlerts
    .filter((alert) =>
      `${alert.blood_type} ${alert.hospitals?.name}`.toLowerCase().includes(search.toLowerCase())
    )
    .filter((alert) =>
      filter === 'urgent'
        ? ['critical', 'high'].includes(alert.urgency)
        : filter === 'type'
          ? alert.blood_type === records?.donor.blood_type
          : true
    )
    .map((alert) => ({
      ...alert,
      _distanceKm: distanceForHospital(alert.hospital_id, alert.hospitals)
    }))
    .sort((a, b) => {
      if (a._distanceKm !== null && b._distanceKm !== null) return a._distanceKm - b._distanceKm;
      if (a._distanceKm !== null) return -1;
      if (b._distanceKm !== null) return 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  const activeFocusId = focusedHospitalId || activeDispatches[0]?.hospital_id || alerts[0]?.hospital_id || null;
  const alertHospitalIds = [...activeDispatches, ...alerts].map((a) => a.hospital_id).filter(Boolean);

  useEffect(() => {
    setRouteInfo(null);
  }, [activeFocusId]);

  return (
    <>
      <div className="portal-page-title">
        <h1>Emergency Blood Requests</h1>
        <p>Respond to requests matched to you by the hospital dispatch system.</p>
      </div>

      <div className="portal-tabs">
        {[
          ['all', 'All matches'],
          ['urgent', 'Urgent'],
          ['type', 'My blood type']
        ].map(([key, label]) => (
          <button
            key={key}
            className={filter === key ? 'active' : ''}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 portal-request-list">
          {activeDispatches.map((dispatch) => (
            <ActiveDispatchCard
              key={dispatch.id}
              dispatch={dispatch}
              isFocused={activeFocusId === dispatch.hospital_id}
              onFocusMap={() => setFocusedHospitalId(dispatch.hospital_id)}
            />
          ))}
          {alerts.map((alert) => (
            <RequestCard
              key={alert.id}
              alert={alert}
              distanceKm={
                routeInfo && routeInfo.hospitalId === alert.hospital_id
                  ? routeInfo.distanceKm
                  : alert._distanceKm
              }
              computedRouteEta={
                routeInfo && routeInfo.hospitalId === alert.hospital_id
                  ? routeInfo.durationMin
                  : null
              }
              isFocused={activeFocusId === alert.hospital_id}
              onFocusMap={() => setFocusedHospitalId(alert.hospital_id)}
            />
          ))}
          {alerts.length === 0 && activeDispatches.length === 0 && (
            <div className="donor-detail">
              <Bell size={32} />
              <h2>No matching requests</h2>
              <p>
                {records
                  ? 'New matched requests will appear here automatically.'
                  : 'Emergency requests could not be loaded.'}
              </p>
            </div>
          )}
        </div>

        <section className="xl:col-span-5 donor-panel">
          <div className="donor-panel-heading">
            <h2>
              <MapPin size={20} />
              Live Dispatch Radar
            </h2>
          </div>
          <HospitalMap
            hospitals={hospitals}
            position={position}
            focusedHospitalId={activeFocusId}
            alertHospitalIds={alertHospitalIds}
            onSelectHospital={(h) => setFocusedHospitalId(h.id)}
            onRouteComputed={setRouteInfo}
          />
        </section>
      </div>
    </>
  );
}
