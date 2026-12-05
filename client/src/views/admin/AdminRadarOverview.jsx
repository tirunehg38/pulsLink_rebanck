import React, { useState, useMemo } from 'react';
import {
  Building2,
  Droplet,
  Send,
  Clock,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  X,
  Phone,
  Mail,
  MapPin,
  GitBranch,
  HeartHandshake,
  Radio
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';
import { AnimatedNumber } from '../../components/common/InteractiveUI.jsx';
import AdminMap from './AdminMap.jsx';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function facilityTypeBadge(type) {
  if (type === 'central_blood_bank') return { label: 'Central Blood Bank', cls: 'badge-red' };
  if (type === 'mini_blood_bank') return { label: 'Mini Blood Bank', cls: 'badge-blue' };
  return { label: 'Hospital', cls: 'badge-emerald' };
}

export default function AdminRadarOverview({
  stats,
  loading,
  onNavigateTab
}) {
  const { darkMode } = useTheme();
  const [selectedFacility, setSelectedFacility] = useState(null);
  const [collapsedMiniIds, setCollapsedMiniIds] = useState({});
  const [renderTime] = useState(() => Date.now());

  const hospitals = stats?.hospitals || {
    verified: 0,
    pending: 0,
    suspended: 0,
    total: 0,
    miniBloodBanks: 0,
    branchHospitals: 0
  };
  const centralBank = stats?.centralBank || null;
  const bloodReserves = stats?.bloodReserves || { totalUsableUnits: 0, groups: {}, criticalShortagesCount: 0 };
  const donors = stats?.donors || { totalRegistered: 0, activeAvailable: 0, inCooldown: 0, medicallyVerified: 0, suspended: 0 };
  const dispatches = stats?.dispatches || { activeCount: 0, last24HoursCount: 0, fulfillmentRate24h: 0, averageResponseEtaMinutes: null };
  const facilities = stats?.facilities;
  const recentAlerts = stats?.recentAlerts || [];

  const branchTree = useMemo(() => {
    const list = facilities || [];
    const miniBanks = list.filter((f) => f.facilityType === 'mini_blood_bank');
    const branchHospitals = list.filter((f) => (f.facilityType || 'hospital') === 'hospital');
    const hospitalsByParent = new Map();
    const unattachedHospitals = [];

    branchHospitals.forEach((h) => {
      if (h.parentFacilityId && miniBanks.some((m) => m.id === h.parentFacilityId)) {
        const group = hospitalsByParent.get(h.parentFacilityId) || [];
        group.push(h);
        hospitalsByParent.set(h.parentFacilityId, group);
      } else {
        unattachedHospitals.push(h);
      }
    });

    return { miniBanks, hospitalsByParent, unattachedHospitals };
  }, [facilities]);

  const toggleMiniBranch = (id) => {
    setCollapsedMiniIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const nodeCardCls = darkMode
    ? 'border-slate-700/80 bg-[#0D1526]/90 text-slate-100'
    : 'border-slate-200/90 bg-slate-50/90 text-slate-900';

  return (
    <div className="flex flex-col gap-5">
      {/* 1. UNIFIED 4-CARD KPI ROW */}
      <div className="hospital-kpis" style={{ marginBottom: 0 }}>
        <section className="hospital-kpi health" style={{ textAlign: 'left', minHeight: '205px' }}>
          <h2 style={{ marginBottom: '12px' }}>
            <Building2 /> Central Blood Bank
          </h2>
          <strong className="text-[28px] font-extrabold block leading-tight">
            {loading ? (
              '—'
            ) : (
              <>
                <AnimatedNumber value={centralBank ? centralBank.totalUnits : bloodReserves.totalUsableUnits} /> units
              </>
            )}
          </strong>
          <p className="mt-1.5 font-semibold opacity-80">
            {centralBank ? centralBank.name : 'Central Hub Standby'}
          </p>
          <div className="mt-3.5 flex items-center justify-between text-[11.5px] gap-2">
            <span
              className="font-semibold"
              style={{ color: bloodReserves.criticalShortagesCount > 0 ? '#ef4444' : '#10b981' }}
            >
              {bloodReserves.criticalShortagesCount > 0
                ? `${bloodReserves.criticalShortagesCount} group(s) low`
                : `${bloodReserves.totalUsableUnits} regional units`}
            </span>
            <button onClick={() => onNavigateTab('central-bank')} className="donor-text-link" style={{ marginTop: 0 }}>
              Manage Stock <ArrowRight size={13} />
            </button>
          </div>
        </section>

        <section className="hospital-kpi" style={{ minHeight: '205px' }}>
          <h2 style={{ marginBottom: '12px' }}>
            <GitBranch /> Branch 1: Facilities
          </h2>
          <strong className="text-[28px] font-extrabold block leading-tight">
            {loading ? '—' : <AnimatedNumber value={hospitals.verified} />}
          </strong>
          <p className="mt-1.5 text-xs opacity-80">
            <strong>{hospitals.miniBloodBanks ?? branchTree.miniBanks.length}</strong> Mini Blood Banks ·{' '}
            <strong>{hospitals.branchHospitals ?? 0}</strong> Hospitals
          </p>
          <div className="mt-3.5 flex items-center justify-between text-[11.5px]">
            <span
              className="inline-flex items-center gap-1"
              style={{ color: hospitals.pending > 0 ? '#f59e0b' : undefined, fontWeight: hospitals.pending > 0 ? 700 : 500 }}
            >
              <Clock size={12} /> {hospitals.pending} pending
            </span>
            <button onClick={() => onNavigateTab('hospitals')} className="donor-text-link" style={{ marginTop: 0 }}>
              Open Registry <ArrowRight size={13} />
            </button>
          </div>
        </section>

        <section className="hospital-kpi" style={{ minHeight: '205px' }}>
          <h2 style={{ marginBottom: '12px' }}>
            <HeartHandshake /> Branch 2: Donors
          </h2>
          <strong className="text-[28px] font-extrabold block leading-tight">
            {loading ? '—' : <AnimatedNumber value={donors.totalRegistered} />}
          </strong>
          <p className="mt-1.5 text-xs opacity-80">
            <strong>{donors.activeAvailable}</strong> ready for mini bank · <strong>{donors.inCooldown}</strong> in 90d cooldown
          </p>
          <div className="mt-3.5 flex items-center justify-between text-[11.5px]">
            <span className="opacity-75">{donors.medicallyVerified} medically verified</span>
            <button onClick={() => onNavigateTab('donors')} className="donor-text-link" style={{ marginTop: 0 }}>
              Donor Directory <ArrowRight size={13} />
            </button>
          </div>
        </section>

        <section className="hospital-kpi dispatch" style={{ minHeight: '205px' }}>
          <h2 style={{ marginBottom: '12px' }}>
            <Send /> Emergency Dispatches
          </h2>
          <strong
            className="text-[28px] font-extrabold block leading-tight"
            style={{ color: dispatches.activeCount > 0 ? '#ef4444' : undefined }}
          >
            {loading ? '—' : <AnimatedNumber value={dispatches.activeCount} />}
          </strong>
          <p className="mt-1.5 text-xs opacity-85">
            Active urgent dispatches · 24h rate: <strong>{dispatches.fulfillmentRate24h}%</strong>
          </p>
          <div className="mt-3.5 flex items-center justify-between text-[11.5px]">
            <span>
              Avg ETA:{' '}
              <strong>
                {dispatches.averageResponseEtaMinutes != null ? `${dispatches.averageResponseEtaMinutes}m` : 'N/A'}
              </strong>
            </span>
            <button onClick={() => onNavigateTab('dispatches')} className="donor-text-link" style={{ marginTop: 0 }}>
              Audit Feed <ArrowRight size={13} />
            </button>
          </div>
        </section>
      </div>

      {/* 2. TWO-BRANCH NETWORK ARCHITECTURE & REGIONAL BLOOD MATRIX */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Interactive Collapsible Branch Hierarchy Panel */}
        <section className="lg:col-span-7 donor-panel">
          <div className="donor-panel-heading">
            <h2>
              <GitBranch size={20} /> Central Hub Branch Topology
            </h2>
            <button onClick={() => onNavigateTab('hospitals')}>
              Manage Branches <ArrowRight size={14} />
            </button>
          </div>

          <div className="p-5 flex flex-col gap-3">
            {/* Central Hub Node */}
            <div
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-2.5 ${
                darkMode
                  ? 'bg-rose-950/35 border-rose-500/35'
                  : 'bg-gradient-to-r from-[#fff1f3] to-[#fff8f9] border-[#f4cdd4]'
              }`}
            >
              <div>
                <span className="badge badge-red text-[10px] mb-1">Central Blood Bank</span>
                <div className="font-bold text-sm">{centralBank?.name || 'Amhara Regional Central Blood Bank'}</div>
              </div>
              <strong className="text-sm text-rose-500 shrink-0">{centralBank?.totalUnits ?? 0} units</strong>
            </div>

            {branchTree.miniBanks.length === 0 && branchTree.unattachedHospitals.length === 0 ? (
              <div className="portal-empty py-4">
                No Mini Blood Banks or Hospitals registered yet. Add a branch in Mini Banks &amp; Hospitals.
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {branchTree.miniBanks.map((mini) => {
                  const childHospitals = branchTree.hospitalsByParent.get(mini.id) || [];
                  const isCollapsed = Boolean(collapsedMiniIds[mini.id]);
                  const isSelected = selectedFacility?.id === mini.id;

                  return (
                    <div
                      key={mini.id}
                      className={`rounded-xl border p-3.5 transition-all ${nodeCardCls} ${
                        isSelected ? 'ring-2 ring-[#1D63FF] border-[#1D63FF]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          {childHospitals.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleMiniBranch(mini.id)}
                              aria-label={isCollapsed ? 'Expand connected hospitals' : 'Collapse connected hospitals'}
                              className="p-1 rounded-md hover:bg-blue-500/15 cursor-pointer"
                            >
                              {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                            </button>
                          )}
                          <span className="badge badge-blue text-[10px]">Mini Blood Bank</span>
                          <button
                            type="button"
                            onClick={() => setSelectedFacility(mini)}
                            className="font-bold text-[13.5px] text-left hover:text-[#1D63FF] cursor-pointer"
                          >
                            {mini.name}
                          </button>
                          {mini.acceptsVoluntaryDonors && (
                            <span className="badge badge-emerald text-[10px]">Donor Hub</span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedFacility(mini)}
                          className="donor-text-link font-semibold shrink-0"
                          style={{ marginTop: 0 }}
                        >
                          {mini.totalUnits ?? 0} units →
                        </button>
                      </div>

                      {!isCollapsed && childHospitals.length > 0 && (
                        <div className="mt-2.5 pl-3.5 border-l-2 border-blue-400/50 flex flex-col gap-1.5">
                          {childHospitals.map((h) => (
                            <div
                              key={h.id}
                              className={`flex items-center justify-between text-xs rounded-lg px-2 py-1 transition-colors ${
                                selectedFacility?.id === h.id
                                  ? 'bg-blue-500/15 font-semibold'
                                  : 'hover:bg-blue-500/10'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedFacility(h)}
                                className="text-left cursor-pointer hover:text-[#1D63FF]"
                              >
                                ↳ {h.name}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedFacility(h)}
                                className="text-[#1D63FF] font-semibold text-[11.5px] cursor-pointer"
                              >
                                {h.totalUnits ?? 0} units
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {branchTree.unattachedHospitals.length > 0 && (
                  <div className={`rounded-xl border p-3.5 ${nodeCardCls}`}>
                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-70 mb-2">
                      Direct Central-Linked Hospitals ({branchTree.unattachedHospitals.length})
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {branchTree.unattachedHospitals.slice(0, 6).map((h) => (
                        <div key={h.id} className="flex items-center justify-between text-xs py-0.5">
                          <button
                            type="button"
                            onClick={() => setSelectedFacility(h)}
                            className="flex items-center gap-2 text-left cursor-pointer hover:text-[#1D63FF]"
                          >
                            <span className={`badge ${h.verified ? 'badge-emerald' : 'badge-amber'} text-[9.5px]`}>
                              {h.verified ? 'Hospital' : 'Pending'}
                            </span>
                            <span>{h.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedFacility(h)}
                            className="text-[#1D63FF] font-semibold text-[11.5px] cursor-pointer"
                          >
                            {h.totalUnits ?? 0} units
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Regional 8-Group Blood Matrix with Live Fill Bars */}
        <section className="lg:col-span-5 donor-panel">
          <div className="donor-panel-heading">
            <h2>
              <Droplet size={20} fill="currentColor" /> Regional Blood Reserve Matrix
            </h2>
            <span className="text-[11px] opacity-85">Target: &gt;5 units/type</span>
          </div>
          <div className="p-4 sm:p-5">
            <div className="hospital-stock-grid admin-reserve-grid">
              {BLOOD_TYPES.map((type) => {
                const groupData = bloodReserves.groups?.[type] || { units: 0, threshold: 5 };
                const units = Number(groupData.units || 0);
                const threshold = Number(groupData.threshold || 5);
                const isCritical = units <= 2;
                const isWarning = units > 2 && units <= threshold;
                const fillPct = Math.min(100, Math.round((units / Math.max(threshold * 3, 15)) * 100));

                return (
                  <article key={type} className={isCritical ? 'critical' : ''} style={{ padding: '12px 8px' }}>
                    <strong style={{ fontSize: '17px' }}>{type}</strong>
                    <span style={{ fontSize: '20px', margin: '6px 0 6px' }}>
                      <i
                        className={!isCritical && !isWarning ? 'available' : isCritical ? 'animate-pulse' : ''}
                        style={isWarning ? { background: '#f59e0b' } : undefined}
                      />
                      {loading ? '—' : <AnimatedNumber value={units} />}
                    </span>
                    <div className="w-full h-1 rounded-full bg-slate-200/80 dark:bg-slate-700/80 overflow-hidden mb-1.5">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(units ? 10 : 0, fillPct)}%`,
                          background: isCritical ? '#ef4444' : isWarning ? '#f59e0b' : '#10b981'
                        }}
                      />
                    </div>
                    <small style={{ fontSize: '10.5px', color: isCritical ? '#ef4444' : undefined }}>
                      {isCritical ? 'Critical' : isWarning ? 'Low' : 'Stable'}
                    </small>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* 3. INTERACTIVE NETWORK MAP & LIVE DISPATCH FEED */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7">
          <AdminMap
            facilities={facilities || []}
            onSelectFacility={setSelectedFacility}
            selectedFacilityId={selectedFacility?.id}
          />
        </div>

        <section className="xl:col-span-5 donor-panel">
          <div className="donor-panel-heading">
            <h2>
              <Send size={19} /> Live Network Dispatches
            </h2>
            <button onClick={() => onNavigateTab('dispatches')}>
              View All <ArrowRight size={14} />
            </button>
          </div>
          <div className="p-4">
            {recentAlerts.length === 0 ? (
              <div className="py-8 px-3 text-center text-xs opacity-75">
                <CheckCircle2 size={32} color="#10B981" className="mx-auto mb-2" />
                <p className="font-semibold m-0">No active emergency dispatches</p>
                <span>All branches operating normally.</span>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {recentAlerts.slice(0, 5).map((alert) => {
                  const isUrgent = alert.urgency === 'critical' || alert.urgency === 'urgent';
                  const timeAgo = Math.max(
                    0,
                    Math.round((renderTime - new Date(alert.created_at).getTime()) / (1000 * 60))
                  );
                  return (
                    <div
                      key={alert.id}
                      className={`p-3 rounded-xl border flex flex-col gap-1.5 transition-colors ${
                        isUrgent
                          ? darkMode
                            ? 'border-red-500/40 bg-red-950/30'
                            : 'border-red-200 bg-rose-50/80'
                          : darkMode
                            ? 'border-slate-700/80 bg-[#0D1526]'
                            : 'border-slate-200 bg-slate-50/80'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`badge ${isUrgent ? 'badge-red' : 'badge-amber'} inline-flex items-center gap-1`}>
                          <Radio size={10} className="animate-pulse" />
                          {alert.urgency.toUpperCase()}
                        </span>
                        <span className="text-[11px] opacity-70">
                          {timeAgo <= 1 ? 'Just now' : `${timeAgo}m ago`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-bold">{alert.hospitals?.name || 'Network Facility'}</span>
                        <span className="text-[13px] font-extrabold text-rose-500 shrink-0">
                          {alert.blood_type} ({alert.units_needed}u)
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11.5px] opacity-80">
                        <span>
                          Status: <strong className="capitalize">{alert.status}</strong>
                        </span>
                        <span>
                          Strategy: <strong>{alert.matching_strategy || 'Direct'}</strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 4. FROSTED FACILITY TELEMETRY DRAWER */}
      {selectedFacility && (
        <>
          <div
            className="admin-modal-backdrop backdrop-blur-md bg-slate-950/60"
            onClick={() => setSelectedFacility(null)}
          />
          <div className="admin-drawer pl-page-enter">
            <div className="admin-drawer-header">
              <div className="flex items-center gap-2.5">
                <Building2 size={22} className="text-[#1D63FF]" />
                <div>
                  <h3 className="text-sm font-extrabold m-0">
                    {facilityTypeBadge(selectedFacility.facilityType).label}
                  </h3>
                  <span
                    className={`badge ${selectedFacility.verified ? 'badge-emerald' : 'badge-amber'} mt-1`}
                  >
                    {selectedFacility.verified ? 'Verified Node' : 'Pending Verification'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close facility drawer"
                onClick={() => setSelectedFacility(null)}
                className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="admin-drawer-body">
              <h2 className="text-lg font-extrabold m-0 mb-1.5">{selectedFacility.name}</h2>
              {selectedFacility.parentFacilityName && (
                <div className="text-xs text-[#1D63FF] font-semibold mb-2.5">
                  Connected to: {selectedFacility.parentFacilityName}
                </div>
              )}

              <div className="flex flex-col gap-1.5 text-xs opacity-80 mb-4">
                {selectedFacility.phone && (
                  <span className="flex items-center gap-2">
                    <Phone size={14} /> {selectedFacility.phone}
                  </span>
                )}
                {selectedFacility.email && (
                  <span className="flex items-center gap-2">
                    <Mail size={14} /> {selectedFacility.email}
                  </span>
                )}
                {selectedFacility.latitude && selectedFacility.longitude && (
                  <span className="flex items-center gap-2">
                    <MapPin size={14} />
                    {Number(selectedFacility.latitude).toFixed(4)}° N,{' '}
                    {Number(selectedFacility.longitude).toFixed(4)}° E
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 mb-5">
                <div className={`p-3 rounded-xl border ${nodeCardCls}`}>
                  <span className="text-[10.5px] font-bold uppercase opacity-70">Voluntary Donors</span>
                  <div className="mt-1 text-xs font-bold">
                    {selectedFacility.acceptsVoluntaryDonors
                      ? `Open (${selectedFacility.dailyDonorCapacity || 30}/day)`
                      : 'Not a Donor Hub'}
                  </div>
                </div>
                <div className={`p-3 rounded-xl border ${nodeCardCls}`}>
                  <span className="text-[10.5px] font-bold uppercase opacity-70">Total Units</span>
                  <div className="text-lg font-extrabold mt-0.5">{selectedFacility.totalUnits ?? 0} units</div>
                </div>
              </div>

              {selectedFacility.inventory && (
                <div className="mb-5">
                  <h4 className="text-xs font-bold uppercase tracking-wider opacity-75 mb-2.5">
                    Blood Group Inventory Breakdown
                  </h4>
                  <div className="grid grid-cols-4 gap-2">
                    {BLOOD_TYPES.map((bt) => {
                      const count = Number(selectedFacility.inventory[bt] || 0);
                      return (
                        <div
                          key={bt}
                          className={`p-2 rounded-xl border text-center ${
                            count <= 2
                              ? darkMode
                                ? 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                                : 'bg-rose-50 border-rose-200 text-rose-600'
                              : nodeCardCls
                          }`}
                        >
                          <div className="text-xs font-extrabold">{bt}</div>
                          <div className="text-sm font-bold">{count}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFacility(null);
                    onNavigateTab('hospitals');
                  }}
                  className="hospital-blue-button w-full justify-center"
                >
                  Manage in Registry
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
