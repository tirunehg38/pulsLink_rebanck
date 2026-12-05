import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Droplet,
  ShieldCheck,
  MapPin,
  ArrowRight,
  Crosshair,
  HeartPulse,
  Sparkles
} from 'lucide-react';
import { useDonorPortal } from './portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import { AnimatedNumber, GlassTiltCard } from '../../components/common/InteractiveUI.jsx';
import { RealDonationTable } from './DonationHistoryPage.jsx';
import { RequestCard } from './EmergencyAlertsPage.jsx';
import HospitalMap from './HospitalMap.jsx';

function RecoveryArc({ remaining }) {
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const progress =
    remaining === undefined ? 0 : Math.max(0, Math.min(100, ((90 - remaining) / 90) * 100));
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  return (
    <div className="relative w-[116px] h-[116px] shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 116 116" className="w-full h-full -rotate-90">
        <defs>
          <linearGradient id="donorRecoveryGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#1D63FF" />
          </linearGradient>
        </defs>
        <circle
          cx="58"
          cy="58"
          r={radius}
          fill="none"
          stroke="currentColor"
          className="text-emerald-200/70 dark:text-slate-700"
          strokeWidth="10"
        />
        <circle
          cx="58"
          cy="58"
          r={radius}
          fill="none"
          stroke="url(#donorRecoveryGrad)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          style={{ transition: 'stroke-dashoffset 0.85s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <strong className="text-2xl font-extrabold leading-none">
          {remaining === undefined ? '—' : <AnimatedNumber value={remaining} />}
        </strong>
        <span className="text-[11px] font-medium opacity-75 mt-1">Days Left</span>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const { profile, records, hospitals, position, busy, changeAvailability, shareLocation, now, donorLabel } =
    useDonorPortal();
  const { darkMode } = useTheme();
  const [focusedHospitalId, setFocusedHospitalId] = useState(null);

  const remaining = records?.daysRemaining;
  const available = records?.donor.available;
  const next = records?.appointments?.find(
    (item) => item.status === 'booked' && Date.parse(item.scheduled_at) > now
  );
  const units = records?.donations?.reduce((total, item) => total + item.units_donated, 0);
  const name = profile?.fullName || 'Donor';
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('');

  const screeningStatus = records?.screening?.status;
  const screeningBadgeLabel =
    screeningStatus === 'cleared'
      ? 'Cleared by Blood Bank Staff'
      : screeningStatus === 'deferred'
        ? 'Deferred by Staff'
        : records?.screening
          ? 'Pending staff review'
          : 'Screening not submitted';

  const activeAlerts = records?.alerts || [];
  const alertHospitalIds = activeAlerts.map((a) => a.hospital_id).filter(Boolean);

  return (
    <>
      {/* Interactive Frosted Hero Banner matching Landing Page */}
      <section
        className={`relative overflow-hidden rounded-3xl border p-5 sm:p-7 mb-6 transition-colors ${
          darkMode
            ? 'bg-gradient-to-br from-[#0F172A]/95 via-[#111827]/95 to-[#0B2256]/70 border-slate-800 shadow-2xl'
            : 'bg-gradient-to-br from-white via-[#F4F8FF] to-[#E6F0FF] border-blue-100 shadow-[0_14px_40px_rgba(29,99,255,0.08)]'
        }`}
      >
        <div className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-[#1D63FF]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-12 w-56 h-56 rounded-full bg-rose-500/10 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4 sm:gap-5">
            <div className="relative shrink-0">
              <span className="donor-avatar shadow-lg">{initials}</span>
              <span
                className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-white ${
                  available ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                }`}
                title={available ? 'Available for emergency dispatch' : 'Temporarily unavailable'}
              />
            </div>
            <div>
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold mb-2 border ${
                  darkMode
                    ? 'bg-blue-500/15 border-blue-500/30 text-sky-300'
                    : 'bg-white/90 border-blue-200 text-[#1D63FF]'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Donor ID: {donorLabel} · Blood Group {records?.donor.blood_type || '—'}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                Welcome back, {name.split(' ')[0]}!
              </h1>
              <p className={`text-xs sm:text-sm mt-1 ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                Thank you for powering Bahir Dar’s real-time emergency blood response network.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 w-full lg:w-auto">
            <div
              className={`grid grid-cols-2 sm:inline-flex rounded-full p-1 border w-full sm:w-auto ${
                darkMode ? 'bg-[#090D16] border-slate-700' : 'bg-white/95 border-slate-200 shadow-xs'
              }`}
            >
              <button
                type="button"
                disabled={busy || !records}
                onClick={() => changeAvailability(true)}
                className={`inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  available
                    ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-md shadow-emerald-500/25'
                    : darkMode
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${available ? 'bg-white animate-pulse' : 'bg-emerald-500'}`} />
                Available
              </button>
              <button
                type="button"
                disabled={busy || !records}
                onClick={() => changeAvailability(false)}
                className={`inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer truncate ${
                  available === false
                    ? 'bg-slate-800 text-white shadow-sm'
                    : darkMode
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Unavailable
              </button>
            </div>

            <button
              type="button"
              disabled={busy || !records}
              onClick={shareLocation}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 text-white text-xs font-semibold shadow-md shadow-blue-500/25 transition-all cursor-pointer disabled:opacity-60 w-full sm:w-auto"
            >
              <Crosshair className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>{position ? 'Refresh GPS Location' : 'Share Current GPS'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Interactive 4-Card KPI Row */}
      <div className="donor-stats">
        <section className="donor-stat mint donor-recovery">
          <RecoveryArc remaining={remaining} />
          <div>
            <h2>
              90-Day
              <br />
              Cooldown Status
            </h2>
            <p>
              {remaining === undefined
                ? 'Status unavailable'
                : remaining
                  ? `You can donate again in ${remaining} days`
                  : 'Recovery window complete'}
            </p>
          </div>
        </section>

        <section className="donor-stat blue-card">
          <CalendarDays className="stat-icon" size={38} />
          <div>
            <h2>Next Appointment</h2>
            <strong>
              {next
                ? new Date(next.scheduled_at).toLocaleString([], {
                    dateStyle: 'medium',
                    timeStyle: 'short'
                  })
                : 'No upcoming visit'}
            </strong>
            <p>{next?.hospitals?.name || 'Find your nearest Mini Blood Bank.'}</p>
            <Link className="donor-text-link" to="/donor/appointments">
              {next ? 'Manage appointment' : 'Book at Mini Blood Bank'} <ArrowRight size={15} />
            </Link>
          </div>
        </section>

        <GlassTiltCard maxTilt={5} className="h-full">
          <section className="donor-stat rose h-full">
            <Droplet className="stat-icon" fill="currentColor" size={40} />
            <div>
              <h2>Donation Impact</h2>
              <strong className="donor-stat-number">
                <AnimatedNumber value={units ?? null} /> Units
              </strong>
              <p>
                <HeartPulse className="w-3.5 h-3.5 shrink-0" />
                <span>
                  <AnimatedNumber value={records?.donations?.length ?? null} /> confirmed donations
                </span>
              </p>
              <small>
                {units ? `Up to ${units * 3} lives potentially supported.` : 'Thank you for giving.'}
              </small>
            </div>
          </section>
        </GlassTiltCard>

        <section className="donor-stat mint">
          <ShieldCheck className="stat-icon" size={40} />
          <div>
            <h2>Eligibility &amp; Health</h2>
            <span className="donor-health-badge">{screeningBadgeLabel}</span>
            <p>
              Blood type: <strong>{records?.donor.blood_type || '—'}</strong>
            </p>
            <Link className="donor-text-link" to="/donor/health">
              Health questionnaire <ArrowRight size={15} />
            </Link>
          </div>
        </section>
      </div>

      {/* Content Grid: History + Live Interactive Map */}
      <div className="donor-content-grid">
        <section className="donor-panel">
          <div className="donor-panel-heading">
            <h2>
              <Droplet size={22} />
              My Donation History &amp; Receipts
            </h2>
            <Link to="/donor/history">View All →</Link>
          </div>
          <RealDonationTable limit={4} />
        </section>

        <section className="donor-panel">
          <div className="donor-panel-heading">
            <h2>
              <MapPin size={22} />
              Emergency &amp; Nearest Mini Blood Banks
            </h2>
            <Link to="/donor/hospitals">Find Nearest →</Link>
          </div>
          {activeAlerts[0] ? (
            <div className="donor-alerts">
              <RequestCard
                alert={activeAlerts[0]}
                isFocused={focusedHospitalId === activeAlerts[0].hospital_id}
                onFocusMap={() =>
                  setFocusedHospitalId((prev) =>
                    prev === activeAlerts[0].hospital_id ? null : activeAlerts[0].hospital_id
                  )
                }
              />
            </div>
          ) : (
            <p className="portal-empty">No active requests matched to you.</p>
          )}
          <HospitalMap
            hospitals={hospitals}
            position={position}
            focusedHospitalId={focusedHospitalId}
            alertHospitalIds={alertHospitalIds}
            onSelectHospital={(h) => setFocusedHospitalId(h.id)}
          />
        </section>
      </div>

      <p className="portal-tip">Your blood bank determines final donation eligibility.</p>
    </>
  );
}
