import React, { useState, useMemo } from 'react';
import {
  Droplet,
  Plus,
  Scissors,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  RefreshCw,
  X,
  Clock,
  Layers
} from 'lucide-react';
import { api } from '../../lib/api.js';

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const COMPONENT_OPTIONS = [
  { id: 'whole_blood', label: 'Whole Blood', shelfDays: 35 },
  { id: 'red_blood_cells', label: 'Red Blood Cells (RBC)', shelfDays: 42 },
  { id: 'platelets', label: 'Platelets', shelfDays: 5 },
  { id: 'plasma', label: 'Fresh Frozen Plasma', shelfDays: 365 },
  { id: 'cryoprecipitate', label: 'Cryoprecipitate', shelfDays: 365 }
];

export function formatComponentLabel(comp) {
  return COMPONENT_OPTIONS.find((c) => c.id === comp)?.label || comp;
}

function addDays(dateStr, days) {
  const base = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return '';
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/**
 * Reusable FIFO Cold-Chain Blood Bag Ledger, Bag Intake & Component Separation Console.
 * Used by both Central Blood Bank (/admin/central-bank) and Mini Blood Banks / Hospitals (/hospital/inventory).
 */
export default function ColdChainLedger({
  facilityName,
  apiBasePath,
  inventory = {},
  byComponent = {},
  units = [],
  summary = null,
  loading = false,
  allowComponentSeparation = true,
  onChanged
}) {
  const [selectedComponentTab, setSelectedComponentTab] = useState('ALL');
  const [selectedBloodType, setSelectedBloodType] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('available');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  // Intake Modal State
  const [intakeOpen, setIntakeOpen] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [intakeForm, setIntakeForm] = useState({
    bloodType: 'O+',
    bloodComponent: 'whole_blood',
    units: 2,
    collectionDate: today,
    expiryDate: addDays(today, 35),
    bagCode: '',
    notes: ''
  });

  // Component Separation Modal State
  const [separateTarget, setSeparateTarget] = useState(null);
  const [separateChoices, setSeparateChoices] = useState({
    red_blood_cells: true,
    plasma: true,
    platelets: false,
    cryoprecipitate: false
  });

  const activeMatrix = useMemo(() => {
    if (selectedComponentTab === 'ALL') return inventory || {};
    return byComponent?.[selectedComponentTab] || {};
  }, [selectedComponentTab, inventory, byComponent]);

  const filteredUnits = useMemo(() => {
    return (units || []).filter((u) => {
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (selectedBloodType !== 'ALL' && u.blood_type !== selectedBloodType) return false;
      if (selectedComponentTab !== 'ALL' && u.blood_component !== selectedComponentTab) return false;
      return true;
    });
  }, [units, statusFilter, selectedBloodType, selectedComponentTab]);

  const openIntakeFor = (bloodType = 'O+') => {
    const comp = selectedComponentTab === 'ALL' ? 'whole_blood' : selectedComponentTab;
    const shelf = COMPONENT_OPTIONS.find((c) => c.id === comp)?.shelfDays || 35;
    setIntakeForm({
      bloodType,
      bloodComponent: comp,
      units: 1,
      collectionDate: today,
      expiryDate: addDays(today, shelf),
      bagCode: '',
      notes: ''
    });
    setIntakeOpen(true);
  };

  const handleIntakeSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(`${apiBasePath}/units`, {
        bloodType: intakeForm.bloodType,
        bloodComponent: intakeForm.bloodComponent,
        units: Number(intakeForm.units),
        collectionDate: intakeForm.collectionDate,
        expiryDate: intakeForm.expiryDate,
        bagCode: intakeForm.bagCode.trim() || undefined,
        notes: intakeForm.notes.trim() || undefined
      });
      setNotice({
        type: 'success',
        text: `Intake recorded: ${res?.unit?.bag_code || intakeForm.bloodType} (${intakeForm.units} unit(s) of ${formatComponentLabel(intakeForm.bloodComponent)}).`
      });
      setIntakeOpen(false);
      if (onChanged) await onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to record blood intake.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSeparateSubmit = async (e) => {
    e.preventDefault();
    if (!separateTarget) return;
    const targetComponents = Object.entries(separateChoices)
      .filter(([, checked]) => checked)
      .map(([key]) => key);
    if (targetComponents.length === 0) {
      setNotice({ type: 'error', text: 'Select at least one component to separate into.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(`${apiBasePath}/units/${separateTarget.id}/separate`, {
        targetComponents
      });
      setNotice({ type: 'success', text: res?.message || 'Blood bag separated into components.' });
      setSeparateTarget(null);
      if (onChanged) await onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Component separation failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (unit, nextStatus) => {
    setBusy(true);
    setNotice(null);
    try {
      await api.patch(`${apiBasePath}/units/${unit.id}/status`, { status: nextStatus });
      setNotice({
        type: 'success',
        text: `Bag ${unit.bag_code} updated to ${nextStatus.toUpperCase()}.`
      });
      if (onChanged) await onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to update bag status.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSweepExpired = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(`${apiBasePath}/units/sweep-expired`);
      setNotice({
        type: res?.expiredUnits > 0 ? 'info' : 'success',
        text: res?.message || 'Expiry sweep completed.'
      });
      if (onChanged) await onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to sweep expired batches.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {notice && (
        <div className={notice.type === 'error' ? 'donor-error' : 'donor-notice'} role="status">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss notice">
            <X size={16} />
          </button>
        </div>
      )}

      {/* 1. Cold-Chain Summary Strip */}
      <div className="hospital-kpis" style={{ marginBottom: 0 }}>
        <section className="hospital-kpi health" style={{ textAlign: 'left', minHeight: '165px' }}>
          <h2 style={{ marginBottom: '10px' }}><Droplet /> Usable Cold-Chain Stock</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block' }}>
            {loading ? '—' : `${summary?.totalAvailableUnits ?? Object.values(inventory || {}).reduce((a, b) => a + Number(b || 0), 0)} units`}
          </strong>
          <small style={{ display: 'block', marginTop: '10px', color: '#486384', fontSize: '12px' }}>
            {facilityName} · Active FIFO reserves
          </small>
        </section>

        <section className="hospital-kpi" style={{ minHeight: '165px' }}>
          <h2 style={{ marginBottom: '10px' }}><Layers /> Component Breakdown</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '12px', color: '#0b203d' }}>
            <span>Whole: <strong>{summary?.byComponent?.whole_blood?.totalUnits ?? 0}</strong></span>
            <span>RBC: <strong>{summary?.byComponent?.red_blood_cells?.totalUnits ?? 0}</strong></span>
            <span>Platelets: <strong>{summary?.byComponent?.platelets?.totalUnits ?? 0}</strong></span>
            <span>Plasma: <strong>{summary?.byComponent?.plasma?.totalUnits ?? 0}</strong></span>
          </div>
        </section>

        <section className="hospital-kpi dispatch" style={{ minHeight: '165px' }}>
          <h2 style={{ marginBottom: '10px' }}><Clock /> Expiring Within 7 Days</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: (summary?.expiringSoonCount || 0) > 0 ? '#d97706' : '#0b203d', display: 'block' }}>
            {loading ? '—' : `${summary?.expiringSoonCount ?? 0} units`}
          </strong>
          <small style={{ display: 'block', marginTop: '10px', color: '#7c3c47', fontSize: '11.5px' }}>
            Prioritize earliest-expiry bags first (FIFO)
          </small>
        </section>

        <section className="hospital-kpi" style={{ background: '#fff8f8', borderColor: '#f4cdd4', minHeight: '165px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ marginBottom: '8px', color: '#b8142c' }}><AlertTriangle /> Expired Quarantine</h2>
            <strong style={{ fontSize: '24px', fontWeight: 800, color: (summary?.expiredCount || 0) > 0 ? '#dc2626' : '#0b203d' }}>
              {loading ? '—' : `${summary?.expiredCount ?? 0} units`}
            </strong>
          </div>
          <button
            onClick={handleSweepExpired}
            disabled={busy}
            className="donor-secondary"
            style={{ width: '100%', padding: '8px 12px', fontSize: '11.5px', marginTop: '10px' }}
          >
            <RefreshCw size={13} /> Sweep Expired Units
          </button>
        </section>
      </div>

      {/* 2. Component Filter & 8-Group Stock Matrix */}
      <section className="donor-panel">
        <div className="donor-panel-heading" style={{ flexWrap: 'wrap' }}>
          <h2><Droplet size={20} fill="currentColor" /> Blood Component &amp; Group Matrix</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button onClick={() => openIntakeFor('O+')} className="hospital-blue-button" disabled={busy}>
              <Plus size={14} /> Intake Blood Bag
            </button>
          </div>
        </div>

        <div style={{ padding: '16px 20px' }}>
          <div className="portal-tabs" style={{ marginTop: 0, marginBottom: '16px' }}>
            <button
              className={selectedComponentTab === 'ALL' ? 'active' : ''}
              onClick={() => setSelectedComponentTab('ALL')}
            >
              All Components
            </button>
            {COMPONENT_OPTIONS.map((c) => (
              <button
                key={c.id}
                className={selectedComponentTab === c.id ? 'active' : ''}
                onClick={() => setSelectedComponentTab(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="hospital-stock-grid">
            {BLOOD_TYPES.map((bt) => {
              const count = Number(activeMatrix?.[bt] || 0);
              const isCritical = count <= 2;
              return (
                <article key={bt} className={isCritical ? 'critical' : ''}>
                  <strong>{bt}</strong>
                  <span>
                    {count} <i className={!isCritical ? 'available' : ''} />
                  </span>
                  <button
                    className="donor-secondary"
                    style={{ width: '100%', padding: '7px 10px', fontSize: '11.5px' }}
                    onClick={() => openIntakeFor(bt)}
                    disabled={busy}
                  >
                    <Plus size={13} /> Intake {bt}
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. FIFO Cold-Chain Bag Ledger */}
      <section className="donor-panel">
        <div className="donor-panel-heading" style={{ flexWrap: 'wrap' }}>
          <h2><Clock size={20} /> FIFO Cold-Chain Bag Ledger ({filteredUnits.length})</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select
              value={selectedBloodType}
              onChange={(e) => setSelectedBloodType(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd8e9', background: '#fff', color: '#0b203d', fontSize: '12px' }}
            >
              <option value="ALL">All Blood Types</option>
              {BLOOD_TYPES.map((bt) => <option key={bt} value={bt}>{bt}</option>)}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd8e9', background: '#fff', color: '#0b203d', fontSize: '12px' }}
            >
              <option value="available">Available (FIFO)</option>
              <option value="separated">Separated</option>
              <option value="transfused">Transfused</option>
              <option value="expired">Expired</option>
              <option value="discarded">Discarded</option>
              <option value="all">All Statuses</option>
            </select>
          </div>
        </div>

        <div style={{ padding: '16px 20px' }}>
          {loading ? (
            <p className="portal-empty">Loading cold-chain blood bags…</p>
          ) : filteredUnits.length === 0 ? (
            <div className="portal-empty" style={{ textAlign: 'center', padding: '32px 12px' }}>
              No blood bags match the current filter. Click <strong>Intake Blood Bag</strong> to record a new cold-chain batch.
            </div>
          ) : (
            <div className="admin-table-container">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Bag Code</th>
                    <th>Group &amp; Component</th>
                    <th>Units</th>
                    <th>Collected</th>
                    <th>Expiry (FIFO)</th>
                    <th>Source / Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUnits.map((u) => {
                    const days = u.days_to_expiry;
                    const urgencyBadge =
                      u.expiry_urgency === 'expired'
                        ? { cls: 'badge-red', label: 'Expired' }
                        : u.expiry_urgency === 'critical'
                          ? { cls: 'badge-red', label: `${days}d left` }
                          : u.expiry_urgency === 'expiring_soon'
                            ? { cls: 'badge-amber', label: `${days}d left` }
                            : { cls: 'badge-emerald', label: `${days}d left` };

                    return (
                      <tr key={u.id}>
                        <td>
                          <code style={{ background: '#f0f4fa', padding: '3px 7px', borderRadius: '6px', fontSize: '12px', fontWeight: 700 }}>
                            {u.bag_code}
                          </code>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span className="personal-blood-type">{u.blood_type}</span>
                            <span style={{ fontSize: '12.5px', fontWeight: 600, color: '#0b203d' }}>
                              {formatComponentLabel(u.blood_component)}
                            </span>
                          </div>
                        </td>
                        <td><strong>{u.units}</strong></td>
                        <td style={{ fontSize: '12px', color: '#526c88' }}>{u.collection_date}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '12.5px', fontWeight: 600 }}>{u.expiry_date}</span>
                            {u.status === 'available' && (
                              <span className={`badge ${urgencyBadge.cls}`} style={{ fontSize: '10px' }}>
                                {urgencyBadge.label}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <span className={`badge ${u.status === 'available' ? 'badge-emerald' : u.status === 'expired' || u.status === 'discarded' ? 'badge-red' : 'badge-blue'}`} style={{ width: 'fit-content' }}>
                              {u.status}
                            </span>
                            <small style={{ fontSize: '10.5px', color: '#64748b' }}>
                              {u.source_type?.replace(/_/g, ' ')}
                            </small>
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {u.status === 'available' && (
                            <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                              {allowComponentSeparation && u.blood_component === 'whole_blood' && u.expiry_urgency !== 'expired' && (
                                <button
                                  onClick={() => {
                                    setSeparateTarget(u);
                                    setSeparateChoices({
                                      red_blood_cells: true,
                                      plasma: true,
                                      platelets: false,
                                      cryoprecipitate: false
                                    });
                                  }}
                                  disabled={busy}
                                  className="donor-secondary"
                                  style={{ padding: '6px 10px', fontSize: '11px' }}
                                  title="Separate Whole Blood into RBC, Plasma, Platelets"
                                >
                                  <Scissors size={12} /> Separate
                                </button>
                              )}
                              <button
                                onClick={() => handleStatusChange(u, 'transfused')}
                                disabled={busy}
                                className="donor-secondary"
                                style={{ padding: '6px 10px', fontSize: '11px' }}
                              >
                                <CheckCircle2 size={12} /> Transfuse
                              </button>
                              <button
                                onClick={() => handleStatusChange(u, 'discarded')}
                                disabled={busy}
                                className="donor-secondary"
                                style={{ padding: '6px 10px', fontSize: '11px', color: '#be1938' }}
                              >
                                <Trash2 size={12} /> Discard
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 4. Intake Blood Bag Modal */}
      {intakeOpen && (
        <div className="portal-modal-backdrop">
          <section role="dialog" aria-modal="true" className="portal-modal">
            <button className="portal-close" aria-label="Close intake modal" onClick={() => setIntakeOpen(false)}>
              <X />
            </button>
            <h2>Intake Cold-Chain Blood Bag</h2>
            <form className="portal-form" onSubmit={handleIntakeSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label>
                  Blood Type
                  <select
                    value={intakeForm.bloodType}
                    onChange={(e) => setIntakeForm({ ...intakeForm, bloodType: e.target.value })}
                  >
                    {BLOOD_TYPES.map((bt) => <option key={bt} value={bt}>{bt}</option>)}
                  </select>
                </label>

                <label>
                  Blood Component
                  <select
                    value={intakeForm.bloodComponent}
                    onChange={(e) => {
                      const comp = e.target.value;
                      const shelf = COMPONENT_OPTIONS.find((c) => c.id === comp)?.shelfDays || 35;
                      setIntakeForm({
                        ...intakeForm,
                        bloodComponent: comp,
                        expiryDate: addDays(intakeForm.collectionDate, shelf)
                      });
                    }}
                  >
                    {COMPONENT_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>{c.label} ({c.shelfDays}d)</option>
                    ))}
                  </select>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label>
                  Units in Batch
                  <input
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={intakeForm.units}
                    onChange={(e) => setIntakeForm({ ...intakeForm, units: e.target.value })}
                  />
                </label>
                <label>
                  Bag / Lot Code (Optional)
                  <input
                    type="text"
                    placeholder="Auto-generated if blank"
                    value={intakeForm.bagCode}
                    onChange={(e) => setIntakeForm({ ...intakeForm, bagCode: e.target.value })}
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label>
                  Collection Date
                  <input
                    type="date"
                    required
                    value={intakeForm.collectionDate}
                    onChange={(e) => {
                      const col = e.target.value;
                      const shelf = COMPONENT_OPTIONS.find((c) => c.id === intakeForm.bloodComponent)?.shelfDays || 35;
                      setIntakeForm({
                        ...intakeForm,
                        collectionDate: col,
                        expiryDate: addDays(col, shelf)
                      });
                    }}
                  />
                </label>
                <label>
                  Expiry Date (Auto Shelf-Life)
                  <input
                    type="date"
                    required
                    value={intakeForm.expiryDate}
                    onChange={(e) => setIntakeForm({ ...intakeForm, expiryDate: e.target.value })}
                  />
                </label>
              </div>

              <label>
                Notes (Optional)
                <input
                  type="text"
                  placeholder="Donor drive, cold-box ID, refrigerator slot..."
                  value={intakeForm.notes}
                  onChange={(e) => setIntakeForm({ ...intakeForm, notes: e.target.value })}
                />
              </label>

              <div className="portal-form-actions">
                <button type="button" className="donor-secondary" onClick={() => setIntakeOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="donor-primary" disabled={busy}>
                  {busy ? 'Recording…' : 'Record Blood Bag Intake'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* 5. Component Separation Modal */}
      {separateTarget && (
        <div className="portal-modal-backdrop">
          <section role="dialog" aria-modal="true" className="portal-modal">
            <button className="portal-close" aria-label="Close separation modal" onClick={() => setSeparateTarget(null)}>
              <X />
            </button>
            <h2>Separate Whole Blood Bag</h2>
            <p style={{ fontSize: '13px', color: '#526c88', marginBottom: '16px' }}>
              Centrifuge <strong>{separateTarget.bag_code}</strong> ({separateTarget.units} unit(s) of <strong>{separateTarget.blood_type}</strong>) into component products. Clinical shelf lives are calculated automatically from collection date ({separateTarget.collection_date}).
            </p>
            <form className="portal-form" onSubmit={handleSeparateSubmit}>
              {COMPONENT_OPTIONS.filter((c) => c.id !== 'whole_blood').map((comp) => (
                <label
                  key={comp.id}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', border: '1px solid #d1ddeb', borderRadius: '10px', cursor: 'pointer' }}
                >
                  <span>
                    <strong>{comp.label}</strong>
                    <small style={{ display: 'block', color: '#64748b', fontWeight: 400 }}>
                      Shelf life: {comp.shelfDays} days (expires {addDays(separateTarget.collection_date, comp.shelfDays)})
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(separateChoices[comp.id])}
                    onChange={(e) => setSeparateChoices({ ...separateChoices, [comp.id]: e.target.checked })}
                  />
                </label>
              ))}

              <div className="portal-form-actions">
                <button type="button" className="donor-secondary" onClick={() => setSeparateTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="donor-primary" disabled={busy}>
                  <Scissors size={14} /> {busy ? 'Separating…' : 'Confirm Component Separation'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
