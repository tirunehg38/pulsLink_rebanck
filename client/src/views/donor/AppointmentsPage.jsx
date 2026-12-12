import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, Clock, MapPin, Phone, Plus, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useDonorPortal } from './portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';

const TIME_SLOTS = ['08:30', '09:30', '10:30', '11:30', '14:00', '15:30'];

function toLocalInputValue(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function formatOperatingHours(hours) {
  if (!hours || typeof hours !== 'object') return null;
  const parts = [];
  if (hours.mon_fri) parts.push(`Mon–Fri: ${hours.mon_fri}`);
  if (hours.sat) parts.push(`Sat: ${hours.sat}`);
  if (hours.sun) parts.push(`Sun: ${hours.sun}`);
  return parts.length ? parts.join(' · ') : null;
}

function centerOptionLabel(center) {
  const typeTag = center.facility_type === 'mini_blood_bank'
    ? 'Mini Blood Bank'
    : center.facility_type === 'central_blood_bank'
      ? 'Central Blood Bank'
      : 'Hospital';
  const dist = Number.isFinite(center.distance_meters)
    ? ` — ${(center.distance_meters / 1000).toFixed(1)} km`
    : '';
  const slots = center.remainingSlotsToday !== null && center.remainingSlotsToday !== undefined
    ? ` (${center.remainingSlotsToday} slots today)`
    : '';
  return `${center.name} [${typeTag}]${dist}${slots}`;
}

export default function AppointmentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { records, hospitals, nearestCenters, busy, mutate, now, notice } = useDonorPortal();
  const { darkMode } = useTheme();
  const [filter, setFilter] = useState('upcoming');
  const [editing, setEditing] = useState(null);
  const [hospitalId, setHospitalId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [cancelId, setCancelId] = useState(null);

  const centerChoices = (nearestCenters && nearestCenters.length > 0 ? nearestCenters : hospitals.filter((h) => h.verified))
    .filter((c) => c.accepts_voluntary_donors || ['mini_blood_bank', 'central_blood_bank'].includes(c.facility_type) || c.id === hospitalId);

  const fallbackChoices = centerChoices.length > 0 ? centerChoices : hospitals.filter((h) => h.verified);
  const selectedCenter = useMemo(
    () => fallbackChoices.find((c) => c.id === hospitalId) || null,
    [fallbackChoices, hospitalId]
  );

  const daysRemaining = records?.daysRemaining || 0;
  const earliestEligibleDate = useMemo(() => {
    const base = new Date(Date.now() + Math.max(0, daysRemaining) * 86400000);
    if (daysRemaining === 0) {
      base.setHours(base.getHours() + 1, 0, 0, 0);
    } else {
      base.setHours(9, 0, 0, 0);
    }
    return base;
  }, [daysRemaining]);
  const minScheduledAt = toLocalInputValue(earliestEligibleDate);
  const selectedHoursLabel = formatOperatingHours(selectedCenter?.operating_hours);

  useEffect(() => {
    if (!editing && !cancelId) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setEditing(null);
        setCancelId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, cancelId]);

  useEffect(() => {
    const preselected = searchParams.get('facilityId');
    if (preselected && !editing) {
      setEditing({});
      setHospitalId(preselected);
      const tomorrow = new Date(Math.max(Date.now() + 24 * 3600000, earliestEligibleDate.getTime()));
      tomorrow.setHours(9, 30, 0, 0);
      setScheduledAt(toLocalInputValue(tomorrow));
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, editing, setSearchParams, earliestEligibleDate]);

  const items = (records?.appointments || []).filter((item) =>
    filter === 'cancelled'
      ? item.status === 'cancelled'
      : filter === 'upcoming'
        ? ['booked', 'checked_in'].includes(item.status) && Date.parse(item.scheduled_at) > now
        : item.status !== 'cancelled' && (['completed', 'missed', 'deferred'].includes(item.status) || Date.parse(item.scheduled_at) <= now)
  );

  function open(item = {}) {
    setEditing(item);
    setHospitalId(item.hospital_id || fallbackChoices[0]?.id || '');
    const date = item.scheduled_at ? new Date(item.scheduled_at) : null;
    if (date) {
      setScheduledAt(toLocalInputValue(date));
    } else {
      const defaultDate = new Date(Math.max(Date.now() + 24 * 3600000, earliestEligibleDate.getTime()));
      defaultDate.setHours(9, 30, 0, 0);
      setScheduledAt(toLocalInputValue(defaultDate));
    }
  }

  function applyTimeSlot(slot) {
    const datePart = (scheduledAt || minScheduledAt).slice(0, 10);
    setScheduledAt(`${datePart}T${slot}`);
  }

  async function save(event) {
    event.preventDefault();
    const body = { hospitalId, scheduledAt: new Date(scheduledAt).toISOString() };
    if (
      await mutate(
        () => (editing.id ? api.patch(`/api/donors/me/appointments/${editing.id}`, body) : api.post('/api/donors/me/appointments', body)),
        'Appointment saved. Your visit is booked at the blood bank; final eligibility is assessed by staff.'
      )
    ) {
      setEditing(null);
    }
  }

  return (
    <>
      <div className="portal-page-title">
        <h1>My Donation Appointments</h1>
        <p>Schedule your voluntary blood donation at the nearest Mini Blood Bank or Central Blood Bank.</p>
      </div>

      <button className="donor-primary" disabled={!records} onClick={() => open()}>
        <Plus size={18} /> Book Donation Appointment
      </button>

      <div className="portal-tabs">
        {['upcoming', 'past', 'cancelled'].map((key) => (
          <button key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>
            {key}
          </button>
        ))}
      </div>

      <div className="portal-appointments">
        {items.map((item) => (
          <article className="portal-appointment" key={item.id}>
            <CalendarDays size={34} />
            <div>
              <h2>{new Date(item.scheduled_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</h2>
              <p>{item.hospitals?.name || 'Blood Bank / Hospital'}</p>
              <span className="donor-health-badge">
                {Date.parse(item.scheduled_at) <= now && item.status === 'booked' ? 'Past visit' : item.status.replace('_', ' ')}
              </span>
              {item.bag_code && (
                <small style={{ display: 'block', marginTop: '6px', color: '#166534' }}>
                  Confirmed Bag: {item.bag_code} ({item.units_donated || 1} unit)
                </small>
              )}
              {filter === 'upcoming' && item.status === 'booked' && (
                <div className="donor-alert-actions">
                  <button className="donor-secondary" onClick={() => open(item)}>Reschedule</button>
                  <button className="donor-secondary" onClick={() => setCancelId(item.id)}>Cancel</button>
                </div>
              )}
            </div>
          </article>
        ))}
        {items.length === 0 && (
          <p className="portal-empty">{records ? `No ${filter} appointments.` : 'Appointments are unavailable.'}</p>
        )}
      </div>

      <p className="portal-tip">Please arrive 15 minutes early. Times are shown in your device’s local timezone.</p>

      {editing && (
        <div className="portal-modal-backdrop">
          <section role="dialog" aria-modal="true" aria-labelledby="appointment-title" className="portal-modal">
            <button className="portal-close" aria-label="Close booking" onClick={() => setEditing(null)}>
              <X />
            </button>
            <h2 id="appointment-title">{editing.id ? 'Reschedule appointment' : 'Book voluntary donation'}</h2>
            <form className="portal-form" onSubmit={save}>
              {notice && <p role="status">{notice}</p>}
              <label>
                Nearest Mini Blood Bank / Collection Center
                <select required value={hospitalId} onChange={(event) => setHospitalId(event.target.value)}>
                  <option value="">Choose a verified blood bank</option>
                  {fallbackChoices.map((hospital) => (
                    <option value={hospital.id} key={hospital.id}>
                      {centerOptionLabel(hospital)}
                    </option>
                  ))}
                </select>
              </label>

              {selectedCenter && (selectedCenter.address || selectedHoursLabel || selectedCenter.contact_phone) && (
                <div
                  className={`rounded-xl border p-3 text-[11.5px] space-y-1 ${
                    darkMode ? 'bg-slate-900/70 border-slate-700 text-slate-300' : 'bg-blue-50/70 border-blue-200 text-slate-700'
                  }`}
                >
                  {selectedCenter.address && (
                    <div className="flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#1D63FF] shrink-0 mt-0.5" />
                      <span>{selectedCenter.address}</span>
                    </div>
                  )}
                  {selectedHoursLabel && (
                    <div className="flex items-start gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#1D63FF] shrink-0 mt-0.5" />
                      <span>{selectedHoursLabel}</span>
                    </div>
                  )}
                  {selectedCenter.contact_phone && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#1D63FF] shrink-0" />
                      <span>{selectedCenter.contact_phone}</span>
                    </div>
                  )}
                </div>
              )}

              <label>
                Visit date &amp; time
                <input
                  type="datetime-local"
                  required
                  min={minScheduledAt}
                  value={scheduledAt}
                  onChange={(event) => setScheduledAt(event.target.value)}
                />
              </label>

              <div>
                <span className="block text-[11px] font-semibold opacity-75 mb-1.5">Quick time slots</span>
                <div className="flex flex-wrap gap-1.5">
                  {TIME_SLOTS.map((slot) => {
                    const active = scheduledAt.endsWith(`T${slot}`);
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => applyTimeSlot(slot)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                          active
                            ? 'bg-[#1D63FF] text-white border-transparent'
                            : darkMode
                              ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                              : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p>
                {daysRemaining > 0
                  ? `Your 90-day cooldown ends in ${daysRemaining} day(s). Earliest eligible date: ${earliestEligibleDate.toLocaleDateString()}.`
                  : 'You are cleared past your 90-day recovery window. One upcoming appointment is allowed at a time.'}
              </p>
              <button className="donor-primary" disabled={busy}>Save appointment</button>
            </form>
          </section>
        </div>
      )}

      {cancelId && (
        <div className="portal-modal-backdrop">
          <section className="portal-modal" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
            <h2 id="cancel-title">Cancel this appointment?</h2>
            <p>You can book another visit later.</p>
            {notice && <p role="status">{notice}</p>}
            <div className="donor-alert-actions">
              <button className="donor-secondary" onClick={() => setCancelId(null)}>Keep appointment</button>
              <button
                className="donor-primary"
                disabled={busy}
                onClick={async () => {
                  if (await mutate(() => api.delete(`/api/donors/me/appointments/${cancelId}`), 'Appointment cancelled.')) {
                    setCancelId(null);
                  }
                }}
              >
                Confirm cancellation
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
