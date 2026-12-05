/**
 * PulseLink Central Blood Bank Command Center
 * Deployed for System Admin as the Central Blood Bank hub branching to:
 *   1. Mini Blood Banks & Connected Hospitals
 *   2. Voluntary Blood Donors
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  Droplet,
  Users,
  Send,
  ShieldCheck,
  RefreshCw,
  LogOut,
  Menu,
  AlertCircle,
  Heart,
  Brain,
  GitBranch,
  ArrowLeftRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import PulseLinkLogo from '../components/common/PulseLinkLogo.jsx';
import { PageTransition, PortalSkeleton } from '../components/common/InteractiveUI.jsx';
import PortalQuickNav from '../components/common/PortalQuickNav.jsx';
import { api } from '../lib/api.js';

import AdminRadarOverview from './admin/AdminRadarOverview.jsx';
import AdminCentralInventory from './admin/AdminCentralInventory.jsx';
import AdminTransfersPanel from './admin/AdminTransfersPanel.jsx';
import AdminRegionalIntelligence from './admin/AdminRegionalIntelligence.jsx';
import AdminHospitalRegistry from './admin/AdminHospitalRegistry.jsx';
import AdminStaffManagement from './admin/AdminStaffManagement.jsx';
import AdminDonorDirectory from './admin/AdminDonorDirectory.jsx';
import AdminDispatchAudit from './admin/AdminDispatchAudit.jsx';
import AdminGlobalSearch from './admin/AdminGlobalSearch.jsx';
import './DonorDashboard.css';
import './HospitalDashboard.css';
import './AdminDashboard.css';
import '../styles/portal-theme.css';

const NAVIGATION_ITEMS = [
  { id: 'overview', label: 'Central Radar', icon: Activity },
  { id: 'central-bank', label: 'Central Bank Stock', icon: Droplet },
  { id: 'transfers', label: 'Branch Transfers', icon: ArrowLeftRight },
  { id: 'ai-engine', label: 'Regional AI Engine', icon: Brain },
  { id: 'hospitals', label: 'Mini Banks & Hospitals', icon: GitBranch, hasPendingBadge: true },
  { id: 'staff', label: 'Staff & Roles', icon: ShieldCheck },
  { id: 'donors', label: 'Voluntary Donors', icon: Users },
  { id: 'dispatches', label: 'Emergency Dispatches', icon: Send }
];

export default function AdminDashboard() {
  const { profile, user, signOut } = useAuth();
  const { isConnected, subscribe } = useSocket();
  const { darkMode } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [activeTab, setActiveTab] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null);

  const socketDebounceRef = useRef(null);

  useEffect(() => {
    const path = location.pathname.replace(/^\/admin\/?/, '');
    if (path && NAVIGATION_ITEMS.some((item) => item.id === path)) {
      setActiveTab(path);
    }
  }, [location.pathname]);

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
    navigate(`/admin/${tabId === 'overview' ? '' : tabId}`, { replace: true });
  };

  const loadDashboardStats = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    setError(null);
    try {
      const data = await api.get('/api/admin/dashboard-stats');
      if (data) {
        setStats(data);
        setLastRefreshedAt(new Date());
      }
    } catch (err) {
      console.warn('[AdminDashboard] Stats load failed:', err.message);
      setError(err.message || 'Failed to load central blood bank telemetry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardStats();
  }, [loadDashboardStats]);

  useEffect(() => {
    if (!subscribe) return;

    const triggerDebouncedRefresh = () => {
      if (socketDebounceRef.current) clearTimeout(socketDebounceRef.current);
      socketDebounceRef.current = setTimeout(() => {
        loadDashboardStats();
      }, 500);
    };

    const unsubAlertCreated = subscribe('alert:created', triggerDebouncedRefresh);
    const unsubAlertFulfilled = subscribe('alert:fulfilled', triggerDebouncedRefresh);
    const unsubAlertCancelled = subscribe('alert:cancelled', triggerDebouncedRefresh);
    const unsubAlertStatus = subscribe('alert:status_change', triggerDebouncedRefresh);
    const unsubStockUpdated = subscribe('stock:updated', triggerDebouncedRefresh);
    const unsubHospitalApproved = subscribe('hospital:approved', triggerDebouncedRefresh);
    const unsubHospitalStatus = subscribe('hospital:status_changed', triggerDebouncedRefresh);
    const unsubDonationConfirmed = subscribe('donation:confirmed', triggerDebouncedRefresh);

    return () => {
      if (socketDebounceRef.current) clearTimeout(socketDebounceRef.current);
      if (unsubAlertCreated) unsubAlertCreated();
      if (unsubAlertFulfilled) unsubAlertFulfilled();
      if (unsubAlertCancelled) unsubAlertCancelled();
      if (unsubAlertStatus) unsubAlertStatus();
      if (unsubStockUpdated) unsubStockUpdated();
      if (unsubHospitalApproved) unsubHospitalApproved();
      if (unsubHospitalStatus) unsubHospitalStatus();
      if (unsubDonationConfirmed) unsubDonationConfirmed();
    };
  }, [subscribe, loadDashboardStats]);

  const pendingHospitalsCount = stats?.hospitals?.pending || 0;
  const centralBank = stats?.centralBank || profile?.centralFacility || null;
  const centralBankName = centralBank?.name || 'Amhara Regional Central Blood Bank';
  const centralBankUnits = centralBank?.totalUnits ?? null;
  const userInitials = (profile?.fullName || user?.email || 'CB')
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className={`personal-dashboard admin-portal portal-shell ${darkMode ? 'portal-dark' : ''}`}>
      {mobileMenuOpen && (
        <div
          className="admin-modal-backdrop"
          style={{ zIndex: 35 }}
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Unified Navy Sidebar matching Mini Blood Bank & Donor Portals */}
      <aside className={`admin-sidebar ${mobileMenuOpen ? 'is-open' : ''}`}>
        <div className="admin-sidebar-header">
          <Link to="/admin" className="admin-brand-link group" onClick={() => setMobileMenuOpen(false)}>
            <PulseLinkLogo variant="light-text" size="md" subtitle="Central Blood Bank Hub" />
          </Link>
        </div>

        <div className="admin-central-card">
          <Building2 size={26} />
          <div>
            <span>Central Command</span>
            <strong>{centralBankName}</strong>
            <small>
              {centralBankUnits !== null
                ? `${centralBankUnits} central units · ${stats?.hospitals?.miniBloodBanks ?? 0} mini banks`
                : 'Regional Blood Network'}
            </small>
          </div>
        </div>

        <nav className="admin-nav" aria-label="Central Blood Bank navigation">
          {NAVIGATION_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const showBadge = item.hasPendingBadge && pendingHospitalsCount > 0;

            return (
              <button
                key={item.id}
                onClick={() => handleSelectTab(item.id)}
                className={`admin-nav-item ${isActive ? 'active' : ''}`}
              >
                <div className="admin-nav-item-content">
                  <Icon size={18} />
                  <span>{item.label}</span>
                </div>
                {showBadge && (
                  <span className="admin-nav-badge" title={`${pendingHospitalsCount} facility registrations pending review`}>
                    {pendingHospitalsCount}
                  </span>
                )}
              </button>
            );
          })}
          <PortalQuickNav
            portal="admin"
            variant="sidebar"
            onSelectAdminTab={handleSelectTab}
            onNavigate={() => setMobileMenuOpen(false)}
          />
        </nav>

        <div style={{ padding: '0 10px' }}>
          <button
            onClick={async () => {
              try {
                await signOut();
                navigate('/login');
              } catch (err) {
                console.error('[AdminDashboard] Sign out error:', err);
              }
            }}
            className="donor-signout"
            style={{ width: '100%' }}
          >
            <LogOut size={20} /> Logout
          </button>

          <div className="donor-community" style={{ margin: '10px 0 8px' }}>
            <Heart fill="#ed2344" color="#ed2344" size={30} />
            <p>Together we can<br />save more lives.</p>
            <Activity size={64} color="#2984c2" />
          </div>
        </div>
      </aside>

      {/* Light Workspace & Topbar matching Mini Blood Bank & Donor Portals */}
      <div className="admin-workspace">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              className="admin-menu-toggle"
              aria-label="Open sidebar navigation"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu size={20} />
            </button>

            <AdminGlobalSearch
              onSelectResult={(tab) => {
                handleSelectTab(tab);
              }}
            />
          </div>

          <div className="admin-topbar-right">
            <PortalQuickNav portal="admin" onSelectAdminTab={handleSelectTab} />

            <div className="hospital-sync">
              <span className={isConnected ? 'online' : ''}>
                <i className={isConnected ? 'available' : ''} />
                {isConnected ? 'System Online' : 'Live updates offline'}
              </span>
              <small>
                {lastRefreshedAt
                  ? `Updated ${lastRefreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : 'Syncing…'}
              </small>
              <button
                onClick={() => loadDashboardStats(true)}
                disabled={refreshing || loading}
                aria-label="Refresh central blood bank telemetry"
                title="Refresh telemetry"
              >
                <RefreshCw size={18} className={refreshing ? 'admin-refresh-spinning' : ''} />
              </button>
            </div>

            <div className="donor-account admin-topbar-account">
              <span className="donor-avatar small">{userInitials}</span>
              <span>
                <strong>{profile?.fullName || 'Central Director'}</strong>
                <small>Central Blood Bank Admin</small>
              </span>
            </div>
          </div>
        </header>

        <main className="admin-main">
          {activeTab === 'overview' && (
            <div className="hospital-page-heading" style={{ marginBottom: '22px' }}>
              <div>
                <Building2 size={44} />
                <div>
                  <h1>Central Blood Bank Command Center</h1>
                  <p>
                    {centralBankName} — coordinating Mini Blood Banks, Hospitals, and Voluntary Blood Donors
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  onClick={() => handleSelectTab('hospitals')}
                  className="donor-secondary"
                >
                  <GitBranch size={15} /> Manage Branches
                </button>
                <button
                  onClick={() => handleSelectTab('central-bank')}
                  className="hospital-blue-button"
                >
                  <Droplet size={15} /> Central Bank Stock &amp; FIFO
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="donor-error" role="alert">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <AlertCircle size={18} />
                <span>{error}</span>
              </div>
              <button
                onClick={() => loadDashboardStats(true)}
                className="donor-secondary"
              >
                Retry
              </button>
            </div>
          )}

          {loading && !stats ? (
            <PortalSkeleton label="Loading Central Blood Bank command center…" />
          ) : (
            <PageTransition routeKey={activeTab}>
              {activeTab === 'overview' && (
                <AdminRadarOverview
                  stats={stats}
                  loading={loading}
                  onNavigateTab={handleSelectTab}
                  onRefresh={() => loadDashboardStats(true)}
                />
              )}

              {activeTab === 'central-bank' && (
                <AdminCentralInventory
                  onRefreshStats={() => loadDashboardStats()}
                />
              )}

              {activeTab === 'transfers' && (
                <AdminTransfersPanel
                  centralBank={centralBank}
                  facilities={stats?.facilities || []}
                  onRefreshStats={() => loadDashboardStats()}
                />
              )}

              {activeTab === 'ai-engine' && (
                <AdminRegionalIntelligence
                  onRefreshStats={() => loadDashboardStats()}
                />
              )}

              {activeTab === 'hospitals' && (
                <AdminHospitalRegistry
                  onRefreshStats={() => loadDashboardStats()}
                  pendingCount={pendingHospitalsCount}
                />
              )}

              {activeTab === 'staff' && (
                <AdminStaffManagement
                  onRefreshStats={() => loadDashboardStats()}
                />
              )}

              {activeTab === 'donors' && (
                <AdminDonorDirectory
                  onRefreshStats={() => loadDashboardStats()}
                />
              )}

              {activeTab === 'dispatches' && (
                <AdminDispatchAudit
                  onRefreshStats={() => loadDashboardStats()}
                />
              )}
            </PageTransition>
          )}
        </main>
      </div>
    </div>
  );
}
