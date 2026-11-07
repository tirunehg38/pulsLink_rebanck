import React, { useState } from 'react';
import { NavLink, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Activity, Bell, CalendarDays, ClipboardCheck, Droplet, Heart, Home, Hospital, LogOut, Menu, Search, Settings, User, X } from 'lucide-react';
import { DonorPortalProvider } from './donor/DonorPortalContext.jsx';
import { useDonorPortal } from './donor/portalContext.js';
import OverviewPage from './donor/OverviewPage.jsx';
import EmergencyAlertsPage from './donor/EmergencyAlertsPage.jsx';
import AppointmentsPage from './donor/AppointmentsPage.jsx';
import FindHospitalsPage from './donor/FindHospitalsPage.jsx';
import DonationHistoryPage from './donor/DonationHistoryPage.jsx';
import HealthScreeningPage from './donor/HealthScreeningPage.jsx';
import MyProfilePage from './donor/MyProfilePage.jsx';
import SettingsPage from './donor/SettingsPage.jsx';
import './DonorDashboard.css';
const navigation = [['', Home, 'Overview'], ['emergency', Bell, 'Emergency Alerts'], ['appointments', CalendarDays, 'Appointments'], ['hospitals', Hospital, 'Find Hospitals'], ['history', Droplet, 'Donation History'], ['health', ClipboardCheck, 'Health Screening'], ['profile', User, 'My Profile'], ['settings', Settings, 'Settings']];
function PortalLayout() {
  const { profile, records, signOut, donorLabel, search, setSearch, notice, setNotice, error, reload, loading } = useDonorPortal();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const name = profile?.fullName || 'Donor';
  const initials = name.split(/\s+/).map(part => part[0]).slice(0, 2).join('');
  const count = records?.alerts?.length || 0;
  return <div className="personal-dashboard">
    {menuOpen && <button className="donor-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
    <aside className={`donor-sidebar ${menuOpen ? 'is-open' : ''}`}>
      <NavLink className="donor-brand" to="/donor" onClick={() => setMenuOpen(false)}><span className="donor-logo"><Droplet size={54} fill="currentColor" /><Activity size={30} /></span><strong>PulseLink</strong><small>Give Blood. Save Lives.</small></NavLink>
      <nav aria-label="Donor navigation">{navigation.map(([path, Icon, label]) => <NavLink key={path} to={`/donor${path ? `/${path}` : ''}`} end onClick={() => setMenuOpen(false)}><Icon size={21} /><span>{label}</span>{path === 'emergency' && count > 0 && <b>{count}</b>}</NavLink>)}</nav>
      <div className="donor-community"><Heart size={32} fill="#ed2344" color="#ed2344" /><p>Together we can<br />save more lives.</p><Droplet size={56} color="#ed2344" fill="#ed2344" /></div>
      <button className="donor-signout" onClick={async () => { try { await signOut(); } catch (err) { setNotice(err.message); } }}><LogOut size={21} /> Sign Out</button>
    </aside>
    <div className="donor-workspace"><header className="donor-topbar"><button className="donor-menu" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu /></button><label className="donor-search"><Search size={22} /><input aria-label="Search hospitals and alerts" placeholder="Search hospitals, alerts..." value={search} onChange={event => { setSearch(event.target.value); navigate('/donor/hospitals'); }} /></label><button className="donor-notifications" aria-label={`${count} matching alerts`} onClick={() => navigate('/donor/emergency')}><Bell size={26} />{count > 0 && <b>{count}</b>}</button><div className="donor-top-availability"><span>Availability:</span><span className="donor-status"><i className={records?.donor.available ? 'available' : ''} />{records ? records.donor.available ? 'Available' : 'Unavailable' : 'Loading'}</span></div><button className="donor-account" onClick={() => navigate('/donor/profile')}><span className="donor-avatar small">{initials}</span><span><strong>{name}</strong><small>Donor ID: {donorLabel}</small></span></button></header>
      <main className="donor-main">{notice && <div className="donor-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={18} /></button></div>}{error && <div className="donor-error" role="alert">{error}<button className="donor-secondary" onClick={reload}>Retry</button></div>}{loading ? <p role="status">Loading your donor portal…</p> : <Routes><Route index element={<OverviewPage />} /><Route path="emergency" element={<EmergencyAlertsPage />} /><Route path="appointments" element={<AppointmentsPage />} /><Route path="hospitals" element={<FindHospitalsPage />} /><Route path="history" element={<DonationHistoryPage />} /><Route path="health" element={<HealthScreeningPage />} /><Route path="profile" element={<MyProfilePage />} /><Route path="settings" element={<SettingsPage />} /><Route path="*" element={<Navigate to="/donor" replace />} /></Routes>}</main>
    </div>
  </div>;
}
export default function DonorDashboard() { return <DonorPortalProvider><PortalLayout /></DonorPortalProvider>; }
