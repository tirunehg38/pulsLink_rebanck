import React, { useState } from 'react';
import { NavLink, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { Activity, ArrowLeftRight, Bell, Box, Building2, CalendarDays, Check, Droplet, Heart, LayoutDashboard, LogOut, MapPin, Menu, Plus, RefreshCw, Search, Send, Settings, TrendingUp, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import PulseLinkLogo from '../components/common/PulseLinkLogo.jsx';
import { AnimatedNumber, PageTransition, PortalSkeleton } from '../components/common/InteractiveUI.jsx';
import PortalQuickNav from '../components/common/PortalQuickNav.jsx';
import useHospitalOperations from './hospital/useHospitalOperations.js';
import { InventoryPanel, RespondersPanel, DispatchesPanel } from './hospital/HospitalPanels.jsx';
import HospitalDialogs from './hospital/HospitalDialogs.jsx';
import HospitalNetworkMap from '../components/hospital/HospitalNetworkMap.jsx';
import DemandPredictionPanel from '../components/hospital/DemandPredictionPanel.jsx';
import ColdChainLedger from '../components/inventory/ColdChainLedger.jsx';
import TransferHub from '../components/transfers/TransferHub.jsx';
import VoluntaryDonationDesk from '../components/hospital/VoluntaryDonationDesk.jsx';
import '../views/DonorDashboard.css';
import './HospitalDashboard.css';
import '../styles/portal-theme.css';

const navigation = [
  ['', LayoutDashboard, 'Dashboard'],
  ['dispatches', Send, 'Dispatches'],
  ['donor-desk', CalendarDays, 'Donor Desk'],
  ['transfers', ArrowLeftRight, 'Supply & Transfers'],
  ['inventory', Box, 'Inventory'],
  ['predictions', TrendingUp, 'Demand Prediction'],
  ['donors', Users, 'Verified Donors'],
  ['settings', Settings, 'Settings']
];

function FulfillmentRing({ percentage, available }) {
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percentage || 0));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative w-[118px] h-[118px] shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 118 118" className="w-full h-full -rotate-90">
        <defs>
          <linearGradient id="hospitalFulfillGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F43F5E" />
            <stop offset="100%" stopColor="#DC2626" />
          </linearGradient>
        </defs>
        <circle
          cx="59"
          cy="59"
          r={radius}
          fill="none"
          stroke="currentColor"
          className="text-rose-200/60 dark:text-slate-700"
          strokeWidth="11"
        />
        <circle
          cx="59"
          cy="59"
          r={radius}
          fill="none"
          stroke="url(#hospitalFulfillGrad)"
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={available ? strokeDashoffset : circumference}
          style={{ transition: 'stroke-dashoffset 0.85s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <strong className="text-2xl font-extrabold leading-none">
          {available ? <AnimatedNumber value={percentage} suffix="%" /> : '—%'}
        </strong>
        <span className="text-[11px] font-medium opacity-75 mt-1">Fulfilled</span>
      </div>
    </div>
  );
}

function InventoryHealthGauge({ isLow, hasInventory }) {
  const radius = 72;
  const arcLength = Math.PI * radius;
  const fillFraction = !hasInventory ? 0.12 : isLow ? 0.82 : 0.35;
  const strokeDashoffset = arcLength - fillFraction * arcLength;

  return (
    <div className="relative w-[190px] h-[100px] mx-auto mt-4 flex items-end justify-center">
      <svg viewBox="0 0 180 100" className="w-full h-full overflow-visible">
        <defs>
          <linearGradient id="hospitalHealthGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#EF4444" />
          </linearGradient>
        </defs>
        <path
          d="M 18 90 A 72 72 0 0 1 162 90"
          fill="none"
          stroke="currentColor"
          className="text-blue-100 dark:text-slate-700"
          strokeWidth="16"
          strokeLinecap="round"
        />
        <path
          d="M 18 90 A 72 72 0 0 1 162 90"
          fill="none"
          stroke="url(#hospitalHealthGrad)"
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={strokeDashoffset}
          style={{ transition: 'stroke-dashoffset 0.85s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
    </div>
  );
}

function MonthlyChart({ alerts, responses }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [months] = useState(() =>
    Array.from({ length: 4 }, (_, index) => {
      const date = new Date();
      return new Date(date.getFullYear(), date.getMonth() - 3 + index, 1);
    })
  );

  const values = months.map((month) => {
    const key = `${month.getFullYear()}-${month.getMonth()}`;
    const match = (value) => {
      const date = new Date(value);
      return `${date.getFullYear()}-${date.getMonth()}` === key;
    };
    return {
      month: month.toLocaleString([], { month: 'short' }),
      collection: responses
        .filter((item) => item.donation_status === 'confirmed' && match(item.confirmed_at))
        .reduce((sum, item) => sum + item.units_donated, 0),
      requested: alerts
        .filter((item) => item.status !== 'cancelled' && match(item.created_at))
        .reduce((sum, item) => sum + item.units_needed, 0)
    };
  });

  const max = Math.max(1, ...values.flatMap((item) => [item.collection, item.requested]));

  return (
    <>
      <div className="hospital-chart-legend">
        <span>
          <i className="collection" />
          Collection
        </span>
        <span>
          <i className="requested" />
          Requested
        </span>
      </div>
      <div
        className="hospital-chart"
        role="img"
        aria-label={values
          .map((item) => `${item.month}: ${item.collection} collected units, ${item.requested} requested units`)
          .join('; ')}
      >
        {values.map((item, idx) => (
          <div
            key={item.month}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            className="group cursor-pointer"
          >
            {hoveredIdx === idx && (
              <div className="absolute top-1 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-lg bg-slate-900 text-white px-2 py-0.5 text-[10px] font-semibold shadow-lg pointer-events-none">
                {item.collection} col · {item.requested} req
              </div>
            )}
            <div className="hospital-chart-bars">
              <span
                title={`${item.collection} units collected`}
                style={{
                  height: `${(item.collection / max) * 100}%`,
                  transition: 'height 0.6s cubic-bezier(0.22, 1, 0.36, 1), filter 0.15s ease',
                  filter: hoveredIdx === idx ? 'brightness(1.15)' : 'none'
                }}
              />
              <span
                title={`${item.requested} units requested`}
                style={{
                  height: `${(item.requested / max) * 100}%`,
                  transition: 'height 0.6s cubic-bezier(0.22, 1, 0.36, 1), filter 0.15s ease',
                  filter: hoveredIdx === idx ? 'brightness(1.15)' : 'none'
                }}
              />
            </div>
            <small className={hoveredIdx === idx ? 'font-bold text-[#1D63FF]' : ''}>{item.month}</small>
          </div>
        ))}
      </div>
    </>
  );
}

export default function HospitalDashboard() {
  const { hospitalId, profile, user, isAdmin, isMiniBankStaff, signOut } = useAuth();
  const { isConnected } = useSocket();
  const { darkMode } = useTheme();
  const [adminHospitalId, setAdminHospitalId] = useState('');
  const selectedId = isAdmin ? adminHospitalId : hospitalId;
  const operations = useHospitalOperations(selectedId);
  const {
    data,
    inventory,
    byComponent,
    unitsLedger,
    hospitals,
    directoryAvailable,
    loading,
    busy,
    error,
    notice,
    setNotice,
    updatedAt,
    reload,
    mutate
  } = operations;

  const [dispatchResult, setDispatchResult] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null);
  const [filter, setFilter] = useState('active');
  const [target, setTarget] = useState('All');
  const { pathname } = useLocation();

  const title =
    navigation.find(([path]) =>
      path ? pathname.endsWith(`/${path}`) : pathname === '/hospital' || pathname === '/hospital/'
    )?.[2] || 'Dashboard';
  const facilityType =
    data?.hospital?.facility_type ||
    profile?.staff?.facilityType ||
    (isMiniBankStaff ? 'mini_blood_bank' : 'hospital');
  const facilityTypeLabel =
    facilityType === 'central_blood_bank'
      ? 'Central Blood Bank'
      : facilityType === 'mini_blood_bank'
        ? 'Mini Blood Bank'
        : 'Hospital';
  const roleDisplayLabel = isAdmin
    ? 'Central Bank Admin'
    : facilityType === 'mini_blood_bank'
      ? 'Mini Bank Staff'
      : 'Hospital Staff';
  const hospitalName =
    data?.hospital.name || profile?.staff?.hospitalName || `Assigned ${facilityTypeLabel}`;

  const alerts = data?.alerts || [];
  const responses = data?.responses || [];
  const activeAlerts = alerts.filter((alert) => ['pending', 'matching'].includes(alert.status));
  const pending = responses.filter(
    (response) =>
      response.donation_status === 'pending' &&
      activeAlerts.some((alert) => alert.id === response.alert_id)
  );
  const confirmed = responses.filter((response) => response.donation_status === 'confirmed');
  const matching = (item) =>
    `${item.donors?.profiles?.full_name || ''} ${item.donors?.blood_type || ''}`
      .toLowerCase()
      .includes(search.toLowerCase());
  const low = inventory
    ? Object.entries(inventory)
        .filter(([, value]) => value <= 2)
        .map(([type]) => type)
    : [];
  const totalRequested = alerts
    .filter((alert) => alert.status !== 'cancelled')
    .reduce((total, alert) => total + alert.units_needed, 0);
  const fulfilled = alerts
    .filter((alert) => alert.status !== 'cancelled')
    .reduce((total, alert) => total + Math.min(alert.units_fulfilled || 0, alert.units_needed), 0);
  const percentage = totalRequested ? Math.round((fulfilled / totalRequested) * 100) : 0;

  const create = (bloodType) => {
    setNotice('');
    setDialog({ kind: 'create', bloodType });
  };
  const open = (next) => {
    setNotice('');
    setDialog(next);
  };
  const responderProps = {
    responses: pending.filter(matching),
    busy,
    onVerify: (response) => open({ kind: 'verify', response }),
    onNoShow: (response) => open({ kind: 'no-show', response })
  };
  const inventoryProps = { inventory, busy, hospitalId: selectedId, mutate, onCreate: create };
  const displayAlerts = alerts.filter(
    (alert) =>
      (filter === 'all' ||
        (filter === 'active' ? ['pending', 'matching'].includes(alert.status) : alert.status === filter)) &&
      `${alert.blood_type} ${alert.id} ${alert.notes || ''}`
        .toLowerCase()
        .includes(search.toLowerCase())
  );

  const filteredActiveForMap = activeAlerts.filter(
    (alert) => target === 'All' || alert.blood_type === target
  );

  const mapPanel = (
    <section className="donor-panel hospital-map-panel" style={{ gridColumn: '1 / -1' }}>
      <div className="donor-panel-heading">
        <h2>
          <MapPin size={23} />
          Hospital Network
        </h2>
        <button
          className="hospital-blue-button"
          disabled={!data || busy}
          onClick={() => create(target === 'All' ? undefined : target)}
        >
          <Plus size={15} />
          Dispatch Emergency Call
        </button>
      </div>

      {/* Interactive Blood-Type Filter Pills */}
      <div className="hospital-map-tools flex-wrap gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold mr-1 opacity-75">Filter type:</span>
          {['All', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setTarget(type)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                target === type
                  ? 'bg-[#1D63FF] text-white border-transparent shadow-xs'
                  : darkMode
                    ? 'bg-[#090D16] border-slate-700 text-slate-300 hover:border-slate-500'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
        <span className="font-semibold">
          {filteredActiveForMap.length} active request(s)
        </span>
      </div>

      {filteredActiveForMap.slice(0, 1).map((alert) => (
        <Link className="hospital-urgent-banner" to="/hospital/dispatches" key={alert.id}>
          <Bell size={20} className="animate-pulse" />
          {alert.urgency.toUpperCase()}: {alert.blood_type} needed · {alert.units_needed} units{' '}
          <span>View request →</span>
        </Link>
      ))}

      <HospitalNetworkMap
        hospitals={hospitals}
        directoryAvailable={directoryAvailable}
        operations={data}
        inventory={inventory}
        updatedAt={updatedAt}
        dispatchResult={dispatchResult}
      />
    </section>
  );

  const overview = (
    <>
      <div className="hospital-kpis">
        <section className="hospital-kpi dispatch">
          <h2>
            <Send />
            Emergency Dispatches
          </h2>
          <div className="hospital-fulfillment">
            <FulfillmentRing percentage={percentage} available={Boolean(data)} />
            <div>
              <strong>
                {data ? <AnimatedNumber value={fulfilled} /> : '—'} of{' '}
                {data ? <AnimatedNumber value={totalRequested} /> : '—'}
              </strong>
              <span>Units Secured</span>
            </div>
          </div>
          <small>
            <AnimatedNumber value={activeAlerts.length} /> active dispatches
          </small>
        </section>

        <section className="hospital-kpi health">
          <h2>
            <Droplet fill="currentColor" />
            Blood Inventory Health
          </h2>
          <InventoryHealthGauge isLow={low.length > 0} hasInventory={Boolean(inventory)} />
          <strong className="hospital-health-label" style={{ marginTop: '-12px' }}>
            {!inventory ? 'Unavailable' : low.length ? 'Critical' : 'Stable'}
          </strong>
          <p>
            {!inventory
              ? 'Waiting for stock records'
              : low.length
                ? `${low.join(', ')} low`
                : 'All groups above low-stock threshold'}
          </p>
        </section>

        <section className="hospital-kpi">
          <h2>
            <Box />
            Unit Status Matrix
          </h2>
          <InventoryPanel {...inventoryProps} compact />
        </section>

        <section className="hospital-kpi chart">
          <h2>
            <Activity />
            Monthly Collection &amp; Requests
          </h2>
          <MonthlyChart alerts={alerts} responses={responses} />
        </section>
      </div>

      <div className="hospital-content-grid">
        <section className="donor-panel">
          <div className="donor-panel-heading">
            <h2>
              <Users size={23} />
              Recent In-Flight Responders
            </h2>
            <Link to="/hospital/dispatches">View All →</Link>
          </div>
          <RespondersPanel {...responderProps} responses={responderProps.responses.slice(0, 4)} />
        </section>

        {mapPanel}

        <section className="donor-panel" style={{ gridColumn: '1 / -1' }}>
          <DemandPredictionPanel
            hospitalId={selectedId}
            hospitalName={hospitalName}
            onCreateAlert={create}
          />
        </section>
      </div>
    </>
  );

  return (
    <div className={`personal-dashboard hospital-portal portal-shell ${darkMode ? 'portal-dark' : ''}`}>
      {menuOpen && (
        <button
          className="donor-backdrop"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside className={`donor-sidebar ${menuOpen ? 'is-open' : ''}`}>
        <NavLink className="donor-brand group" to="/hospital" onClick={() => setMenuOpen(false)}>
          <PulseLinkLogo variant="light-text" size="md" subtitle="Save Lives. Together." />
        </NavLink>
        <div className="hospital-staff-card">
          <Building2 size={31} />
          <div>
            <span>{roleDisplayLabel}</span>
            <strong>{hospitalName}</strong>
            <small style={{ display: 'block', fontSize: '10px', opacity: 0.85, marginTop: '2px' }}>
              {facilityTypeLabel}
              {data?.hospital?.accepts_voluntary_donors ? ' · Donor Hub' : ''}
            </small>
          </div>
        </div>

        <nav aria-label="Hospital navigation">
          {navigation.map(([path, Icon, label]) => (
            <NavLink
              end
              key={path}
              to={`/hospital${path ? `/${path}` : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={22} />
              <span>{label}</span>
              {path === 'dispatches' && activeAlerts.length > 0 && <b>{activeAlerts.length}</b>}
            </NavLink>
          ))}
          {isAdmin && <Link to="/admin">Central Blood Bank →</Link>}
          <PortalQuickNav
            portal="hospital"
            variant="sidebar"
            onCreateDispatch={() => create()}
            onNavigate={() => setMenuOpen(false)}
          />
        </nav>

        <button
          className="donor-signout"
          onClick={async () => {
            try {
              await signOut();
            } catch (err) {
              setNotice(err.message);
            }
          }}
        >
          <LogOut size={22} />
          Logout
        </button>

        <div className="donor-community">
          <Heart fill="#ed2344" color="#ed2344" size={35} />
          <p>
            Together we can
            <br />
            save more lives.
          </p>
          <Activity size={75} color="#2984c2" />
        </div>
      </aside>

      <div className="donor-workspace">
        <header className="donor-topbar">
          <button
            className="donor-menu"
            aria-label="Open navigation"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Menu />
          </button>

          <label className="donor-search">
            <Search size={23} />
            <input
              placeholder="Search donors, blood types..."
              aria-label="Search hospital operations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <PortalQuickNav portal="hospital" onCreateDispatch={() => create()} />

          <Link
            className="donor-notifications"
            aria-label={`${activeAlerts.length} active dispatches`}
            to="/hospital/dispatches"
          >
            <Bell size={26} />
            {activeAlerts.length > 0 && <b>{activeAlerts.length}</b>}
          </Link>

          <div className="hospital-selector">
            <Building2 size={21} />
            {isAdmin ? (
              <select
                aria-label="Select hospital"
                value={adminHospitalId}
                onChange={(event) => {
                  setAdminHospitalId(event.target.value);
                  setDialog(null);
                }}
              >
                <option value="">Select hospital</option>
                {hospitals.map((hospital) => (
                  <option key={hospital.id} value={hospital.id}>
                    {hospital.name}
                  </option>
                ))}
              </select>
            ) : (
              <strong>{hospitalName}</strong>
            )}
          </div>

          <Link className="donor-account" to="/hospital/settings">
            <span className="donor-avatar small">
              {(profile?.fullName || 'Staff')
                .split(/\s+/)
                .map((part) => part[0])
                .slice(0, 2)
                .join('')}
            </span>
            <span>
              <strong>{profile?.fullName}</strong>
              <small>{roleDisplayLabel}</small>
            </span>
          </Link>
        </header>

        <main className="donor-main">
          <div className="hospital-page-heading">
            <div>
              <Building2 size={48} />
              <div>
                <h1>{title === 'Dashboard' ? `${facilityTypeLabel} Operations Dashboard` : title}</h1>
                <p>Real-time blood dispatch, branch coordination, and inventory management</p>
              </div>
            </div>

            <div className="hospital-sync">
              <span className={isConnected ? 'online' : ''}>
                <i className={isConnected ? 'available' : ''} />
                {isConnected ? 'System Online' : 'Live updates offline'}
              </span>
              <small>
                {updatedAt
                  ? `Last updated: ${new Date(updatedAt).toLocaleString()}`
                  : 'Waiting for records'}
              </small>
              <button aria-label="Refresh hospital data" disabled={busy} onClick={reload}>
                <RefreshCw size={20} className={busy ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {notice && (
            <div className="donor-notice" role="status">
              {notice}
              <button aria-label="Dismiss message" onClick={() => setNotice('')}>
                <X size={18} />
              </button>
            </div>
          )}

          {error && (
            <div className="donor-error" role="alert">
              {error}
              <button className="donor-secondary" onClick={reload}>
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <PortalSkeleton label="Loading hospital records…" />
          ) : !selectedId ? (
            <div className="donor-detail">
              <h2>Select a hospital</h2>
              <p>Choose a hospital from the header to view its operations.</p>
            </div>
          ) : (
            <PageTransition routeKey={pathname}>
              <Routes>
                <Route index element={overview} />
                <Route
                  path="dispatches"
                  element={
                    <>
                      <div className="hospital-section-actions">
                        <h2>Emergency Dispatches</h2>
                        <button
                          className="hospital-blue-button"
                          disabled={busy || !data}
                          onClick={() => create()}
                        >
                          <Plus size={17} />
                          Create Dispatch
                        </button>
                      </div>
                      <div className="portal-tabs">
                        {['active', 'fulfilled', 'cancelled', 'all'].map((value) => (
                          <button
                            key={value}
                            className={filter === value ? 'active' : ''}
                            onClick={() => setFilter(value)}
                          >
                            {value}
                          </button>
                        ))}
                      </div>
                      <DispatchesPanel
                        alerts={displayAlerts}
                        responses={responses}
                        busy={busy}
                        onCancel={(alert) => open({ kind: 'cancel', alert })}
                      />
                      <section className="donor-panel hospital-responders-section">
                        <div className="donor-panel-heading">
                          <h2>
                            <Users size={22} />
                            Pending Clinical Verification
                          </h2>
                        </div>
                        <RespondersPanel {...responderProps} />
                      </section>
                    </>
                  }
                />
                <Route
                  path="donor-desk"
                  element={
                    <VoluntaryDonationDesk
                      hospitalId={selectedId}
                      hospitalName={hospitalName}
                      onChanged={reload}
                    />
                  }
                />
                <Route
                  path="transfers"
                  element={
                    <TransferHub
                      facilityId={selectedId}
                      facilityName={hospitalName}
                      isAdminMode={false}
                      allFacilities={hospitals}
                      onChanged={reload}
                    />
                  }
                />
                <Route
                  path="inventory"
                  element={
                    <>
                      <div className="hospital-section-actions">
                        <div>
                          <h2>Blood Inventory &amp; Cold-Chain Ledger</h2>
                          <p>
                            Manage blood group reserves, bag expiry (FIFO), and component batches for{' '}
                            {hospitalName}.
                          </p>
                        </div>
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <Link to="/hospital/transfers" className="donor-secondary">
                            <ArrowLeftRight size={15} /> Request from Mini / Central Bank
                          </Link>
                          <button
                            className="hospital-blue-button"
                            disabled={busy || !inventory}
                            onClick={() => create()}
                          >
                            <Plus size={17} />
                            Emergency Dispatch
                          </button>
                        </div>
                      </div>
                      <InventoryPanel {...inventoryProps} search={search} />
                      <p className="portal-tip">
                        A stock level of 2 units or fewer is flagged as low. Changes are saved to your
                        assigned facility.
                      </p>
                      <div style={{ marginTop: '24px' }}>
                        <ColdChainLedger
                          facilityName={hospitalName}
                          apiBasePath={`/api/hospitals/${selectedId}`}
                          inventory={inventory || {}}
                          byComponent={byComponent || {}}
                          units={unitsLedger?.units || []}
                          summary={unitsLedger?.summary || null}
                          loading={loading}
                          allowComponentSeparation={facilityType !== 'hospital'}
                          onChanged={reload}
                        />
                      </div>
                    </>
                  }
                />
                <Route
                  path="predictions"
                  element={
                    <div className="donor-panel" style={{ width: '100%' }}>
                      <DemandPredictionPanel
                        hospitalId={selectedId}
                        hospitalName={hospitalName}
                        onCreateAlert={create}
                      />
                    </div>
                  }
                />
                <Route
                  path="donors"
                  element={
                    <section className="donor-panel">
                      <div className="donor-panel-heading">
                        <h2>
                          <Check size={22} />
                          Hospital-Verified Donations
                        </h2>
                      </div>
                      <RespondersPanel responses={confirmed.filter(matching)} verified />
                    </section>
                  }
                />
                <Route
                  path="settings"
                  element={
                    <section className="donor-detail">
                      <Settings size={35} />
                      <h2>Hospital &amp; Staff Information</h2>
                      <dl>
                        <dt>Hospital</dt>
                        <dd>{hospitalName}</dd>
                        <dt>Verification</dt>
                        <dd>{data?.hospital.verified ? 'Verified facility' : 'Verification pending'}</dd>
                        <dt>Staff member</dt>
                        <dd>{profile?.fullName}</dd>
                        <dt>Email</dt>
                        <dd>{user?.email}</dd>
                        <dt>Access</dt>
                        <dd>{isAdmin ? 'System administrator' : profile?.staff?.staffRole || 'Hospital staff'}</dd>
                      </dl>
                      <p>Your facility assignment is managed by the system administrator.</p>
                      <button className="donor-secondary" onClick={reload}>
                        Refresh connection and records
                      </button>
                    </section>
                  }
                />
                <Route path="*" element={<Navigate to="/hospital" replace />} />
              </Routes>
            </PageTransition>
          )}
        </main>
      </div>

      {dialog && (
        <HospitalDialogs
          key={`${dialog.kind}-${dialog.response?.id || dialog.alert?.id || dialog.bloodType || ''}`}
          dialog={dialog}
          onCreated={setDispatchResult}
          onClose={() => setDialog(null)}
          hospitalId={selectedId}
          hospitalName={hospitalName}
          busy={busy}
          mutate={mutate}
          notice={notice}
        />
      )}
    </div>
  );
}
