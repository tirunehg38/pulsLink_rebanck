import React, { useState } from 'react';
import { Bell, Clock, MapPin, Navigation, Radio } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useDonorPortal } from './portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import HospitalMap from './HospitalMap.jsx';

export function RequestCard({ alert, isFocused = false, onFocusMap }) {
  const { records, busy, mutate } = useDonorPortal();
  const { darkMode } = useTheme();
  const [eta, setEta] = useState(15);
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
          <small>
            <Clock size={13} /> {new Date(alert.created_at).toLocaleString()}
          </small>
        </div>
      </div>

      <div className="donor-alert-actions">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold opacity-75 mr-1">ETA:</span>
          {[10, 15, 20, 30, 45, 60].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setEta(value)}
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

  const allAlerts = records?.alerts || [];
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
    );

  const activeFocusId = focusedHospitalId || alerts[0]?.hospital_id || null;
  const alertHospitalIds = alerts.map((a) => a.hospital_id).filter(Boolean);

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
          {alerts.map((alert) => (
            <RequestCard
              key={alert.id}
              alert={alert}
              isFocused={activeFocusId === alert.hospital_id}
              onFocusMap={() => setFocusedHospitalId(alert.hospital_id)}
            />
          ))}
          {alerts.length === 0 && (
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
          />
        </section>
      </div>
    </>
  );
}
