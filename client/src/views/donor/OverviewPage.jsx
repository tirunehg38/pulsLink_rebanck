import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Droplet, ShieldCheck, MapPin, ArrowRight } from 'lucide-react';
import { useDonorPortal } from './portalContext.js';
import { RealDonationTable } from './DonationHistoryPage.jsx';
import { RequestCard } from './EmergencyAlertsPage.jsx';
import HospitalMap from './HospitalMap.jsx';
export default function OverviewPage() {
  const { profile, records, hospitals, position, busy, changeAvailability, shareLocation, now } = useDonorPortal();
  const remaining = records?.daysRemaining;
  const available = records?.donor.available;
  const next = records?.appointments?.find(item => item.status === 'booked' && Date.parse(item.scheduled_at) > now);
  const units = records?.donations?.reduce((total, item) => total + item.units_donated, 0);
  const name = profile?.fullName || 'Donor';
  const screeningStatus = records?.screening?.status;
  const screeningBadgeLabel = screeningStatus === 'cleared'
    ? 'Cleared by Blood Bank Staff'
    : screeningStatus === 'deferred'
      ? 'Deferred by Staff'
      : records?.screening
        ? 'Pending staff review'
        : 'Screening not submitted';
  return <><div className="donor-welcome"><div className="donor-welcome-copy"><span className="donor-avatar">{name.split(/\s+/).map(part => part[0]).slice(0,2).join('')}</span><div><h1>Welcome back, {name.split(' ')[0]}! 👋</h1><p>Thank you for being part of the PulseLink donor community.</p></div></div><div className="donor-controls"><div className="donor-segments"><button disabled={busy || !records} className={available ? 'selected' : ''} onClick={() => changeAvailability(true)}><i className="available" />Available</button><button disabled={busy || !records} className={!available ? 'selected' : ''} onClick={() => changeAvailability(false)}>Temporarily Unavailable</button></div><button disabled={busy || !records} className="donor-location" onClick={shareLocation}><MapPin size={18} /> GPS location: <strong>Share current GPS</strong></button></div></div><div className="donor-stats"><section className="donor-stat mint donor-recovery"><div className="donor-ring" style={{ '--progress': `${remaining === undefined ? 0 : Math.max(0, Math.min(100, (90-remaining)/90*100))}%` }}><div><strong>{remaining ?? '—'}</strong><span>Days Left</span></div></div><div><h2>90-Day<br />Cooldown Status</h2><p>{remaining === undefined ? 'Status unavailable' : remaining ? `You can donate again in ${remaining} days` : 'Recovery window complete'}</p></div></section><section className="donor-stat blue-card"><CalendarDays className="stat-icon" size={39} /><div><h2>Next Appointment</h2><strong>{next ? new Date(next.scheduled_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'No upcoming visit'}</strong><p>{next?.hospitals?.name || 'Find your nearest Mini Blood Bank.'}</p><Link className="donor-text-link" to="/donor/appointments">{next ? 'Manage appointment' : 'Book at Mini Blood Bank'} <ArrowRight size={15} /></Link></div></section><section className="donor-stat rose"><Droplet className="stat-icon" fill="currentColor" size={42} /><div><h2>Donation Impact</h2><strong className="donor-stat-number">{units ?? '—'} Units</strong><p>{records?.donations?.length ?? '—'} confirmed donations</p><small>Thank you for giving.</small></div></section><section className="donor-stat mint"><ShieldCheck className="stat-icon" size={43} /><div><h2>Eligibility & Health</h2><span className="donor-health-badge">{screeningBadgeLabel}</span><p>Blood type: <strong>{records?.donor.blood_type || '—'}</strong></p><Link className="donor-text-link" to="/donor/health">Health questionnaire <ArrowRight size={15} /></Link></div></section></div><div className="donor-content-grid"><section className="donor-panel"><div className="donor-panel-heading"><h2><Droplet size={22} />My Donation History & Receipts</h2><Link to="/donor/history">View All →</Link></div><RealDonationTable limit={4} /></section><section className="donor-panel"><div className="donor-panel-heading"><h2><MapPin size={22} />Emergency & Nearest Mini Blood Banks</h2><Link to="/donor/hospitals">Find Nearest →</Link></div>{records?.alerts?.[0] ? <div className="donor-alerts"><RequestCard alert={records.alerts[0]} /></div> : <p className="portal-empty">No active requests matched to you.</p>}<HospitalMap hospitals={hospitals} position={position} /></section></div><p className="portal-tip">Your blood bank determines final donation eligibility.</p></>;
}
