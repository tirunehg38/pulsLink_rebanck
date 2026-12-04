import React, { useState, useMemo } from 'react';
import {
  Building2,
  Droplet,
  Users,
  Send,
  Clock,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  X,
  Phone,
  Mail,
  MapPin,
  GitBranch,
  HeartHandshake
} from 'lucide-react';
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
  const [selectedFacility, setSelectedFacility] = useState(null);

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
  const facilities = stats?.facilities || [];
  const recentAlerts = stats?.recentAlerts || [];

  const branchTree = useMemo(() => {
    const miniBanks = facilities.filter((f) => f.facilityType === 'mini_blood_bank');
    const branchHospitals = facilities.filter((f) => (f.facilityType || 'hospital') === 'hospital');
    const hospitalsByParent = new Map();
    const unattachedHospitals = [];

    branchHospitals.forEach((h) => {
      if (h.parentFacilityId && miniBanks.some((m) => m.id === h.parentFacilityId)) {
        const list = hospitalsByParent.get(h.parentFacilityId) || [];
        list.push(h);
        hospitalsByParent.set(h.parentFacilityId, list);
      } else {
        unattachedHospitals.push(h);
      }
    });

    return { miniBanks, hospitalsByParent, unattachedHospitals };
  }, [facilities]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
      {/* 1. UNIFIED 4-CARD KPI ROW (matching Donor & Mini Blood Bank Portals) */}
      <div className="hospital-kpis" style={{ marginBottom: 0 }}>
        <section className="hospital-kpi health" style={{ textAlign: 'left', minHeight: '205px' }}>
          <h2 style={{ marginBottom: '12px' }}>
            <Building2 /> Central Blood Bank
          </h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block', lineHeight: 1.2 }}>
            {loading ? '—' : `${centralBank ? centralBank.totalUnits : bloodReserves.totalUsableUnits} units`}
          </strong>
          <p style={{ marginTop: '6px', color: '#486384', fontWeight: 600 }}>
            {centralBank ? centralBank.name : 'Central Hub Standby'}
          </p>
          <div style={{ marginTop: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11.5px', gap: '8px' }}>
            <span style={{ color: bloodReserves.criticalShortagesCount > 0 ? '#d61937' : '#139646', fontWeight: 600 }}>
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
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block', lineHeight: 1.2 }}>
            {loading ? '—' : hospitals.verified}
          </strong>
          <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#486384' }}>
            <strong>{hospitals.miniBloodBanks ?? branchTree.miniBanks.length}</strong> Mini Blood Banks ·{' '}
            <strong>{hospitals.branchHospitals ?? 0}</strong> Hospitals
          </p>
          <div style={{ marginTop: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11.5px' }}>
            <span style={{ color: hospitals.pending > 0 ? '#b45309' : '#5d7189', fontWeight: hospitals.pending > 0 ? 700 : 500, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Clock size={12} /> {hospitals.pending} pending
            </span>
            <button onClick={() => onNavigateTab('hospitals')} className="donor-text-link" style={{ marginTop: 0 }}>
              Open Registry <ArrowRight size={13} />
            </button>
          </div>
        </section>

        <section className="hospital-kpi" style={{ background: 'linear-gradient(125deg, #eefaf2, #e8f6ef)', borderColor: '#cde6dc', minHeight: '205px' }}>
          <h2 style={{ marginBottom: '12px', color: '#134728' }}>
            <HeartHandshake /> Branch 2: Donors
          </h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block', lineHeight: 1.2 }}>
            {loading ? '—' : donors.totalRegistered}
          </strong>
          <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#134728' }}>
            <strong>{donors.activeAvailable}</strong> ready for nearest mini bank · <strong>{donors.inCooldown}</strong> in 90d cooldown
          </p>
          <div style={{ marginTop: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11.5px' }}>
            <span style={{ color: '#486384' }}>{donors.medicallyVerified} medically verified</span>
            <button onClick={() => onNavigateTab('donors')} className="donor-text-link" style={{ marginTop: 0 }}>
              Donor Directory <ArrowRight size={13} />
            </button>
          </div>
        </section>

        <section className="hospital-kpi dispatch" style={{ minHeight: '205px' }}>
          <h2 style={{ marginBottom: '12px' }}>
            <Send /> Emergency Dispatches
          </h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: dispatches.activeCount > 0 ? '#d61937' : '#0b203d', display: 'block', lineHeight: 1.2 }}>
            {loading ? '—' : dispatches.activeCount}
          </strong>
          <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#7c3c47' }}>
            Active urgent dispatches · 24h rate: <strong>{dispatches.fulfillmentRate24h}%</strong>
          </p>
          <div style={{ marginTop: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11.5px' }}>
            <span style={{ color: '#7c3c47' }}>
              Avg ETA: <strong>{dispatches.averageResponseEtaMinutes != null ? `${dispatches.averageResponseEtaMinutes}m` : 'N/A'}</strong>
            </span>
            <button onClick={() => onNavigateTab('dispatches')} className="donor-text-link" style={{ marginTop: 0, color: '#b8142c' }}>
              Audit Feed <ArrowRight size={13} />
            </button>
          </div>
        </section>
      </div>

      {/* 2. TWO-BRANCH NETWORK ARCHITECTURE & REGIONAL BLOOD MATRIX */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: '20px', alignItems: 'start' }}>
        {/* Branch Hierarchy Panel */}
        <section className="donor-panel">
          <div className="donor-panel-heading">
            <h2><GitBranch size={20} /> Central Hub Branch Topology</h2>
            <button onClick={() => onNavigateTab('hospitals')}>
              Manage Branches <ArrowRight size={14} />
            </button>
          </div>
          <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Central Hub Node */}
            <div style={{ padding: '12px 14px', borderRadius: '11px', background: 'linear-gradient(120deg, #fff1f3, #fff8f9)', border: '1px solid #f4cdd4', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <div>
                <span className="badge badge-red" style={{ fontSize: '10px', marginBottom: '4px' }}>Central Blood Bank</span>
                <div style={{ fontWeight: 750, fontSize: '14px', color: '#0b203d' }}>
                  {centralBank?.name || 'Amhara Regional Central Blood Bank'}
                </div>
              </div>
              <strong style={{ fontSize: '14px', color: '#be1938' }}>
                {centralBank?.totalUnits ?? 0} units
              </strong>
            </div>

            {/* Branch 1: Mini Blood Banks & Linked Hospitals */}
            {branchTree.miniBanks.length === 0 && branchTree.unattachedHospitals.length === 0 ? (
              <div className="portal-empty" style={{ padding: '18px 6px' }}>
                No Mini Blood Banks or Hospitals registered yet. Add a branch in Mini Banks & Hospitals.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {branchTree.miniBanks.map((mini) => {
                  const childHospitals = branchTree.hospitalsByParent.get(mini.id) || [];
                  return (
                    <div key={mini.id} style={{ border: '1px solid #d1ddeb', borderRadius: '11px', padding: '12px 14px', background: '#f8fbff' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span className="badge badge-blue" style={{ fontSize: '10px' }}>Mini Blood Bank</span>
                          <strong style={{ fontSize: '13.5px', color: '#0b203d' }}>{mini.name}</strong>
                          {mini.acceptsVoluntaryDonors && (
                            <span className="badge badge-emerald" style={{ fontSize: '10px' }}>Donor Hub</span>
                          )}
                        </div>
                        <button
                          onClick={() => setSelectedFacility(mini)}
                          className="donor-text-link"
                          style={{ marginTop: 0, fontWeight: 600 }}
                        >
                          {mini.totalUnits ?? 0} units
                        </button>
                      </div>

                      {childHospitals.length > 0 && (
                        <div style={{ marginTop: '10px', paddingLeft: '14px', borderLeft: '2px solid #bfdbfe', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {childHospitals.map((h) => (
                            <div key={h.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px', color: '#334e6e' }}>
                              <span>↳ {h.name}</span>
                              <button
                                onClick={() => setSelectedFacility(h)}
                                style={{ background: 'none', border: 'none', color: '#075fc5', fontWeight: 600, cursor: 'pointer', fontSize: '11.5px' }}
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
                  <div style={{ border: '1px solid #dbe4ef', borderRadius: '11px', padding: '12px 14px', background: '#ffffff' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#526c88', textTransform: 'uppercase', marginBottom: '8px' }}>
                      Direct Central-Linked Hospitals ({branchTree.unattachedHospitals.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {branchTree.unattachedHospitals.slice(0, 6).map((h) => (
                        <div key={h.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12.5px', color: '#0b203d' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className={`badge ${h.verified ? 'badge-emerald' : 'badge-amber'}`} style={{ fontSize: '9.5px' }}>
                              {h.verified ? 'Hospital' : 'Pending'}
                            </span>
                            {h.name}
                          </span>
                          <button
                            onClick={() => setSelectedFacility(h)}
                            style={{ background: 'none', border: 'none', color: '#075fc5', fontWeight: 600, cursor: 'pointer', fontSize: '11.5px' }}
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

        {/* Regional 8-Group Blood Matrix */}
        <section className="donor-panel">
          <div className="donor-panel-heading">
            <h2><Droplet size={20} fill="currentColor" /> Regional Blood Reserve Matrix</h2>
            <span style={{ fontSize: '11px', opacity: 0.85 }}>Target: &gt;5 units/type</span>
          </div>
          <div style={{ padding: '18px 20px' }}>
            <div className="hospital-stock-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '10px' }}>
              {BLOOD_TYPES.map((type) => {
                const groupData = bloodReserves.groups?.[type] || { units: 0, threshold: 5 };
                const units = Number(groupData.units || 0);
                const threshold = Number(groupData.threshold || 5);
                const isCritical = units <= 2;
                const isWarning = units > 2 && units <= threshold;
                return (
                  <article key={type} className={isCritical ? 'critical' : ''} style={{ padding: '12px 8px' }}>
                    <strong style={{ fontSize: '17px' }}>{type}</strong>
                    <span style={{ fontSize: '20px', margin: '6px 0 4px' }}>
                      <i className={!isCritical && !isWarning ? 'available' : ''} style={isWarning ? { background: '#f59e0b' } : undefined} />
                      {loading ? '—' : units}
                    </span>
                    <small style={{ fontSize: '10.5px', color: isCritical ? '#d61937' : '#526c88' }}>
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
      <div style={{ display: 'grid', gridTemplateColumns: '1.65fr 1fr', gap: '20px', alignItems: 'start' }}>
        <AdminMap
          facilities={facilities}
          onSelectFacility={setSelectedFacility}
          selectedFacilityId={selectedFacility?.id}
        />

        <section className="donor-panel">
          <div className="donor-panel-heading">
            <h2><Send size={19} /> Live Network Dispatches</h2>
            <button onClick={() => onNavigateTab('dispatches')}>
              View All <ArrowRight size={14} />
            </button>
          </div>
          <div style={{ padding: '16px 18px' }}>
            {recentAlerts.length === 0 ? (
              <div style={{ padding: '32px 12px', textAlign: 'center', color: '#5d7189', fontSize: '13px' }}>
                <CheckCircle2 size={32} color="#10B981" style={{ margin: '0 auto 8px' }} />
                <p style={{ margin: 0, fontWeight: 600 }}>No active emergency dispatches</p>
                <span style={{ fontSize: '12px' }}>All branches operating normally.</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {recentAlerts.slice(0, 5).map((alert) => {
                  const isUrgent = alert.urgency === 'critical' || alert.urgency === 'urgent';
                  const timeAgo = Math.round((Date.now() - new Date(alert.created_at).getTime()) / (1000 * 60));
                  return (
                    <div
                      key={alert.id}
                      style={{
                        padding: '12px',
                        borderRadius: '10px',
                        border: `1px solid ${isUrgent ? '#FECACA' : '#d1ddeb'}`,
                        backgroundColor: isUrgent ? '#FFF5F5' : '#f8fbff',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span className={`badge ${isUrgent ? 'badge-red' : 'badge-amber'}`}>
                          {alert.urgency.toUpperCase()}
                        </span>
                        <span style={{ fontSize: '11px', color: '#64748B' }}>
                          {timeAgo <= 1 ? 'Just now' : `${timeAgo}m ago`}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: '#0b203d' }}>
                          {alert.hospitals?.name || 'Network Facility'}
                        </span>
                        <span style={{ fontSize: '13px', fontWeight: 800, color: '#e52244' }}>
                          {alert.blood_type} ({alert.units_needed}u)
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11.5px', color: '#526c88' }}>
                        <span>Status: <strong style={{ color: '#0b203d', textTransform: 'capitalize' }}>{alert.status}</strong></span>
                        <span>Strategy: <strong style={{ color: '#0b203d' }}>{alert.matching_strategy || 'Direct'}</strong></span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 4. FACILITY DETAIL DRAWER */}
      {selectedFacility && (
        <>
          <div className="admin-modal-backdrop" onClick={() => setSelectedFacility(null)} />
          <div className="admin-drawer">
            <div className="admin-drawer-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Building2 size={22} color="#0868ee" />
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: '#0b203d' }}>
                    {facilityTypeBadge(selectedFacility.facilityType).label}
                  </h3>
                  <span className={`badge ${selectedFacility.verified ? 'badge-emerald' : 'badge-amber'}`} style={{ marginTop: '2px' }}>
                    {selectedFacility.verified ? 'Verified Node' : 'Pending Verification'}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedFacility(null)}
                style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="admin-drawer-body">
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 6px', color: '#0b203d' }}>
                {selectedFacility.name}
              </h2>
              {selectedFacility.parentFacilityName && (
                <div style={{ fontSize: '12px', color: '#0868ee', fontWeight: 600, marginBottom: '10px' }}>
                  Connected to: {selectedFacility.parentFacilityName}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', color: '#475569', marginBottom: '18px' }}>
                {selectedFacility.phone && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Phone size={14} color="#64748B" /> {selectedFacility.phone}
                  </span>
                )}
                {selectedFacility.email && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Mail size={14} color="#64748B" /> {selectedFacility.email}
                  </span>
                )}
                {selectedFacility.latitude && selectedFacility.longitude && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <MapPin size={14} color="#64748B" />
                    {Number(selectedFacility.latitude).toFixed(4)}° N, {Number(selectedFacility.longitude).toFixed(4)}° E
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
                <div style={{ padding: '12px', borderRadius: '10px', background: '#f8fbff', border: '1px solid #d1ddeb' }}>
                  <span style={{ fontSize: '11px', color: '#526c88', fontWeight: 600, textTransform: 'uppercase' }}>
                    Voluntary Donors
                  </span>
                  <div style={{ marginTop: '4px', fontSize: '13px', fontWeight: 700, color: '#0b203d' }}>
                    {selectedFacility.acceptsVoluntaryDonors
                      ? `Open (${selectedFacility.dailyDonorCapacity || 30}/day)`
                      : 'Not a Donor Hub'}
                  </div>
                </div>
                <div style={{ padding: '12px', borderRadius: '10px', background: '#f8fbff', border: '1px solid #d1ddeb' }}>
                  <span style={{ fontSize: '11px', color: '#526c88', fontWeight: 600, textTransform: 'uppercase' }}>
                    Total Units
                  </span>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: '#0b203d', marginTop: '4px' }}>
                    {selectedFacility.totalUnits ?? 0} units
                  </div>
                </div>
              </div>

              {selectedFacility.inventory && (
                <div style={{ marginBottom: '20px' }}>
                  <h4 style={{ fontSize: '13px', fontWeight: 700, margin: '0 0 10px', color: '#0b203d' }}>
                    Blood Group Inventory Breakdown
                  </h4>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                    {BLOOD_TYPES.map((bt) => {
                      const count = Number(selectedFacility.inventory[bt] || 0);
                      return (
                        <div key={bt} style={{ padding: '8px', borderRadius: '8px', border: '1px solid #d1ddeb', textAlign: 'center', background: count <= 2 ? '#FFF5F5' : '#FFFFFF' }}>
                          <div style={{ fontSize: '12px', fontWeight: 800, color: count <= 2 ? '#DC2626' : '#0b203d' }}>{bt}</div>
                          <div style={{ fontSize: '15px', fontWeight: 700, color: count <= 2 ? '#DC2626' : '#0b203d' }}>{count}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', marginTop: '24px' }}>
                <button
                  onClick={() => {
                    setSelectedFacility(null);
                    onNavigateTab('hospitals');
                  }}
                  className="btn-primary"
                  style={{ flex: 1 }}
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
