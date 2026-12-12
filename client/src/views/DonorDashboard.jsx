import React, { useState } from 'react';
import { NavLink, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Bell, CalendarDays, ClipboardCheck, Droplet, Heart, Home, Hospital, LogOut, Menu, Search, Settings, User, X } from 'lucide-react';
import { DonorPortalProvider } from './donor/DonorPortalContext.jsx';
import { useDonorPortal } from './donor/portalContext.js';
import { useTheme } from '../context/ThemeContext.jsx';
import PulseLinkLogo from '../components/common/PulseLinkLogo.jsx';
import { PageTransition, PortalSkeleton } from '../components/common/InteractiveUI.jsx';
import PortalQuickNav from '../components/common/PortalQuickNav.jsx';
import ProfileAvatarMenu from '../components/common/ProfileAvatarMenu.jsx';
import OverviewPage from './donor/OverviewPage.jsx';
import EmergencyAlertsPage from './donor/EmergencyAlertsPage.jsx';
import AppointmentsPage from './donor/AppointmentsPage.jsx';
import FindHospitalsPage from './donor/FindHospitalsPage.jsx';
import DonationHistoryPage from './donor/DonationHistoryPage.jsx';
import HealthScreeningPage from './donor/HealthScreeningPage.jsx';
import MyProfilePage from './donor/MyProfilePage.jsx';
import SettingsPage from './donor/SettingsPage.jsx';
import './DonorDashboard.css';
import '../styles/portal-theme.css';
const navigation = [['', Home, 'Overview'], ['emergency', Bell, 'Emergency Alerts'], ['appointments', CalendarDays, 'Appointments'], ['hospitals', Hospital, 'Find Hospitals'], ['history', Droplet, 'Donation History'], ['health', ClipboardCheck, 'Health Screening'], ['profile', User, 'My Profile'], ['settings', Settings, 'Settings']];
function PortalLayout() {
  const { records, signOut, search, setSearch, notice, noticeType, setNotice, error, reload, loading } = useDonorPortal();
  const { darkMode } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const count = records?.alerts?.length || 0;
  const activeCount = records?.activeDispatches?.length || 0;
  const badgeCount = count + activeCount;
  const handleSearchChange = (event) => {
    const value = event.target.value;
    setSearch(value);
    if (!pathname.startsWith('/donor/hospitals') && !pathname.startsWith('/donor/emergency')) {
      navigate('/donor/hospitals');
    }
  };
  return <div className={`personal-dashboard portal-shell ${darkMode ? 'portal-dark' : ''}`}>
    {menuOpen && <button className="donor-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
    <aside className={`donor-sidebar ${menuOpen ? 'is-open' : ''}`}>
      <NavLink className="donor-brand group" to="/donor" onClick={() => setMenuOpen(false)}>
        <PulseLinkLogo variant="light-text" size="md" subtitle="Give Blood. Save Lives." />
      </NavLink>
      <nav aria-label="Donor navigation">{navigation.map(([path, Icon, label]) => <NavLink key={path} to={`/donor${path ? `/${path}` : ''}`} end onClick={() => setMenuOpen(false)}><Icon size={21} /><span>{label}</span>{path === 'emergency' && badgeCount > 0 && <b>{badgeCount}</b>}</NavLink>)}<PortalQuickNav portal="donor" variant="sidebar" onNavigate={() => setMenuOpen(false)} /></nav>
      <div className="donor-community"><Heart size={32} fill="#ed2344" color="#ed2344" /><p>Together we can<br />save more lives.</p><Droplet size={56} color="#ed2344" fill="#ed2344" /></div>
      <button className="donor-signout" onClick={async () => { try { await signOut(); } catch (err) { setNotice(err.message, 'error'); } }}><LogOut size={21} /> Sign Out</button>
    </aside>
    <div className="donor-workspace"><header className="donor-topbar"><button className="donor-menu" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu /></button><label className="donor-search"><Search size={22} /><input aria-label="Search hospitals and alerts" placeholder="Search hospitals, alerts..." value={search} onChange={handleSearchChange} /></label><PortalQuickNav portal="donor" /><button className="donor-notifications" aria-label={`${badgeCount} matching alerts`} onClick={() => navigate('/donor/emergency')}><Bell size={26} />{badgeCount > 0 && <b>{badgeCount}</b>}</button><div className="donor-top-availability"><span>Availability:</span><span className="donor-status"><i className={records?.donor.available ? 'available' : ''} />{records ? records.donor.available ? 'Available' : 'Unavailable' : 'Loading'}</span></div><ProfileAvatarMenu settingsRoute="/donor/settings" settingsLabel="Profile & Settings" profileRoute="/donor/profile" profileRouteLabel="Digital Donor Pass" /></header>
      <main className="donor-main">{notice && <div className={noticeType === 'error' ? 'donor-error' : 'donor-notice'} role={noticeType === 'error' ? 'alert' : 'status'}>{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={18} /></button></div>}{error && <div className="donor-error" role="alert">{error}<button className="donor-secondary" onClick={reload}>Retry</button></div>}{loading ? <PortalSkeleton label="Loading your donor portal…" /> : <PageTransition routeKey={pathname}><Routes><Route index element={<OverviewPage />} /><Route path="emergency" element={<EmergencyAlertsPage />} /><Route path="appointments" element={<AppointmentsPage />} /><Route path="hospitals" element={<FindHospitalsPage />} /><Route path="history" element={<DonationHistoryPage />} /><Route path="health" element={<HealthScreeningPage />} /><Route path="profile" element={<MyProfilePage />} /><Route path="settings" element={<SettingsPage />} /><Route path="*" element={<Navigate to="/donor" replace />} /></Routes></PageTransition>}</main>
    </div>
  </div>;
}
export default function DonorDashboard() { return <DonorPortalProvider><PortalLayout /></DonorPortalProvider>; }
