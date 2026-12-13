import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeftRight,
  Plus,
  Send,
  Truck,
  CheckCircle2,
  XCircle,
  RefreshCw,
  X,
  Building2,
  Droplet,
  Clock
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { useSocket } from '../../context/SocketContext.jsx';
import { BLOOD_TYPES, COMPONENT_OPTIONS, formatComponentLabel } from '../inventory/ColdChainLedger.jsx';
import { estimateEtaMinutes, haversineKm } from '../../lib/routing.js';

function facilityTypeTag(type) {
  if (type === 'central_blood_bank') return 'Central Bank';
  if (type === 'mini_blood_bank') return 'Mini Blood Bank';
  return 'Hospital';
}

function statusBadge(status) {
  if (status === 'delivered') return { cls: 'badge-emerald', label: 'Delivered' };
  if (status === 'in_transit') return { cls: 'badge-blue', label: 'In Transit' };
  if (status === 'rejected' || status === 'cancelled') return { cls: 'badge-red', label: status };
  return { cls: 'badge-amber', label: status };
}

/**
 * Shared Inter-Facility Blood Supply & Transfer Console.
 * Used by Central Blood Bank (/admin/transfers), Mini Blood Banks, and Hospitals (/hospital/transfers).
 */
export default function TransferHub({
  facilityId,
  facilityName,
  isAdminMode = false,
  allFacilities = [],
  onChanged
}) {
  const { subscribe } = useSocket();
  const [transfers, setTransfers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierSort, setSupplierSort] = useState('hierarchy'); // 'hierarchy' | 'distance'
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [tab, setTab] = useState('all'); // 'all' | 'incoming' | 'outgoing' | 'active' | 'completed'

  // Request / Push Modal State
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqForm, setReqForm] = useState({
    requesterFacilityId: facilityId || '',
    supplierFacilityId: '',
    bloodType: 'O+',
    bloodComponent: 'whole_blood',
    unitsRequested: 2,
    urgency: 'high',
    notes: ''
  });

  // Dispatch Modal State
  const [dispatchTarget, setDispatchTarget] = useState(null);
  const [dispatchForm, setDispatchForm] = useState({
    unitsDispatched: 1,
    courierName: '',
    courierPhone: '',
    vehicleInfo: '',
    dispatchNotes: ''
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = !isAdminMode && facilityId ? `?facilityId=${facilityId}` : '';
      const supplierParams = new URLSearchParams();
      if (!isAdminMode && facilityId) supplierParams.set('facilityId', facilityId);
      supplierParams.set('sortBy', supplierSort);
      const [trRes, supRes] = await Promise.all([
        api.get(`/api/transfers${qs}`),
        api.get(`/api/transfers/suppliers?${supplierParams.toString()}`)
      ]);
      const list = trRes?.transfers || [];
      setTransfers(list);
      const sups = supRes?.suppliers || [];
      setSuppliers(sups);
      if (sups.length > 0) {
        setReqForm((prev) => (prev.supplierFacilityId ? prev : { ...prev, supplierFacilityId: sups[0].id }));
      }
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Unable to load branch transfers.' });
    } finally {
      setLoading(false);
    }
  }, [facilityId, isAdminMode, supplierSort]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!subscribe) return;
    const events = ['transfer:requested', 'transfer:dispatched', 'transfer:delivered', 'transfer:rejected', 'transfer:cancelled'];
    const unsubs = events.map((ev) => subscribe(ev, () => loadData()));
    return () => unsubs.forEach((u) => u && u());
  }, [subscribe, loadData]);

  const counts = useMemo(() => {
    const incoming = transfers.filter((t) => t.direction === 'incoming' || t.requester_facility_id === facilityId);
    const outgoing = transfers.filter((t) => t.direction === 'outgoing' || t.supplier_facility_id === facilityId);
    const active = transfers.filter((t) => ['requested', 'approved', 'in_transit'].includes(t.status));
    const inTransit = transfers.filter((t) => t.status === 'in_transit');
    const delivered = transfers.filter((t) => t.status === 'delivered');
    return { incoming: incoming.length, outgoing: outgoing.length, active: active.length, inTransit: inTransit.length, delivered: delivered.length };
  }, [transfers, facilityId]);

  const filteredTransfers = useMemo(() => {
    return transfers.filter((t) => {
      if (tab === 'incoming') return t.direction === 'incoming' || t.requester_facility_id === facilityId;
      if (tab === 'outgoing') return t.direction === 'outgoing' || t.supplier_facility_id === facilityId;
      if (tab === 'active') return ['requested', 'approved', 'in_transit'].includes(t.status);
      if (tab === 'completed') return ['delivered', 'rejected', 'cancelled'].includes(t.status);
      return true;
    });
  }, [transfers, tab, facilityId]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === reqForm.supplierFacilityId) || null,
    [suppliers, reqForm.supplierFacilityId]
  );

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const payload = {
        supplierFacilityId: reqForm.supplierFacilityId || undefined,
        bloodType: reqForm.bloodType,
        bloodComponent: reqForm.bloodComponent,
        unitsRequested: Number(reqForm.unitsRequested),
        urgency: reqForm.urgency,
        notes: reqForm.notes.trim() || undefined
      };
      if (isAdminMode && reqForm.requesterFacilityId) {
        payload.requesterFacilityId = reqForm.requesterFacilityId;
      }
      await api.post('/api/transfers', payload);
      setNotice({
        type: 'success',
        text: `Blood supply request submitted for ${reqForm.unitsRequested} unit(s) of ${reqForm.bloodType}.`
      });
      setRequestOpen(false);
      await loadData();
      if (onChanged) onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to submit transfer request.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDispatchSubmit = async (e) => {
    e.preventDefault();
    if (!dispatchTarget) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(`/api/transfers/${dispatchTarget.id}/dispatch`, {
        unitsDispatched: Number(dispatchForm.unitsDispatched),
        courierName: dispatchForm.courierName.trim() || undefined,
        courierPhone: dispatchForm.courierPhone.trim() || undefined,
        vehicleInfo: dispatchForm.vehicleInfo.trim() || undefined,
        dispatchNotes: dispatchForm.dispatchNotes.trim() || undefined
      });
      setNotice({ type: 'success', text: res?.message || 'Blood shipment dispatched.' });
      setDispatchTarget(null);
      await loadData();
      if (onChanged) onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to dispatch transfer.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeliver = async (t) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(`/api/transfers/${t.id}/deliver`);
      setNotice({ type: 'success', text: res?.message || 'Delivery confirmed and stock credited.' });
      await loadData();
      if (onChanged) onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to confirm delivery.' });
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (t) => {
    setBusy(true);
    setNotice(null);
    try {
      await api.post(`/api/transfers/${t.id}/reject`, { reason: 'Unable to fulfill supply request at this time.' });
      setNotice({ type: 'info', text: 'Transfer request declined.' });
      await loadData();
      if (onChanged) onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to reject transfer.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (t) => {
    setBusy(true);
    setNotice(null);
    try {
      await api.post(`/api/transfers/${t.id}/cancel`, { reason: 'Cancelled by facility operator.' });
      setNotice({ type: 'info', text: 'Transfer cancelled.' });
      await loadData();
      if (onChanged) onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to cancel transfer.' });
    } finally {
      setBusy(false);
    }
  };

  const openRequestModal = () => {
    const defaultRequester = isAdminMode
      ? (allFacilities.find((f) => f.id !== facilityId && f.verified)?.id || '')
      : facilityId;
    const defaultSupplier = isAdminMode
      ? (facilityId || suppliers[0]?.id || '')
      : (suppliers[0]?.id || '');
    setReqForm({
      requesterFacilityId: defaultRequester,
      supplierFacilityId: defaultSupplier,
      bloodType: 'O+',
      bloodComponent: 'whole_blood',
      unitsRequested: 2,
      urgency: 'high',
      notes: ''
    });
    setRequestOpen(true);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {notice && (
        <div className={notice.type === 'error' ? 'donor-error' : 'donor-notice'} role="status">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={16} /></button>
        </div>
      )}

      {/* 1. Transfer KPIs */}
      <div className="hospital-kpis" style={{ marginBottom: 0 }}>
        <section className="hospital-kpi health" style={{ textAlign: 'left', minHeight: '155px' }}>
          <h2 style={{ marginBottom: '10px' }}><ArrowLeftRight /> Active Orders</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block' }}>
            {loading ? '—' : counts.active}
          </strong>
          <small style={{ display: 'block', marginTop: '8px', color: '#486384', fontSize: '12px' }}>
            {counts.inTransit} currently in transit
          </small>
        </section>

        <section className="hospital-kpi" style={{ minHeight: '155px' }}>
          <h2 style={{ marginBottom: '10px' }}><Truck /> Incoming Supply</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block' }}>
            {loading ? '—' : counts.incoming}
          </strong>
          <small style={{ display: 'block', marginTop: '8px', color: '#486384', fontSize: '12px' }}>
            Requested by {isAdminMode ? 'network branches' : facilityName}
          </small>
        </section>

        <section className="hospital-kpi dispatch" style={{ minHeight: '155px' }}>
          <h2 style={{ marginBottom: '10px' }}><Send /> Outgoing Dispatches</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block' }}>
            {loading ? '—' : counts.outgoing}
          </strong>
          <small style={{ display: 'block', marginTop: '8px', color: '#7c3c47', fontSize: '12px' }}>
            Supplied from {isAdminMode ? 'Central Blood Bank' : facilityName}
          </small>
        </section>

        <section className="hospital-kpi" style={{ background: 'linear-gradient(125deg, #eefaf2, #e8f6ef)', borderColor: '#cde6dc', minHeight: '155px' }}>
          <h2 style={{ marginBottom: '10px', color: '#134728' }}><CheckCircle2 /> Delivered Transfers</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block' }}>
            {loading ? '—' : counts.delivered}
          </strong>
          <small style={{ display: 'block', marginTop: '8px', color: '#134728', fontSize: '12px' }}>
            Verified &amp; credited to cold-chain
          </small>
        </section>
      </div>

      {/* 2. Transfer Pipeline Panel */}
      <section className="donor-panel">
        <div className="donor-panel-heading" style={{ flexWrap: 'wrap' }}>
          <h2><ArrowLeftRight size={20} /> Branch Blood Supply &amp; Transfer Pipeline</h2>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button onClick={loadData} className="donor-secondary" disabled={loading} style={{ padding: '7px 12px' }}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button onClick={openRequestModal} className="hospital-blue-button" disabled={busy}>
              <Plus size={14} /> {isAdminMode ? 'Create Supply Transfer' : 'Request Blood from Bank'}
            </button>
          </div>
        </div>

        <div style={{ padding: '16px 20px' }}>
          <div className="portal-tabs" style={{ marginTop: 0, marginBottom: '18px' }}>
            {[
              ['all', `All (${transfers.length})`],
              ['active', `Active (${counts.active})`],
              ['incoming', `Incoming (${counts.incoming})`],
              ['outgoing', `Outgoing (${counts.outgoing})`],
              ['completed', 'History']
            ].map(([key, label]) => (
              <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="portal-empty">Loading inter-facility transfers…</p>
          ) : filteredTransfers.length === 0 ? (
            <div className="portal-empty" style={{ textAlign: 'center', padding: '36px 12px' }}>
              No transfers in this view. Use <strong>{isAdminMode ? 'Create Supply Transfer' : 'Request Blood from Bank'}</strong> to coordinate stock between Central Blood Bank, Mini Blood Banks, and Hospitals.
            </div>
          ) : (
            <div className="hospital-dispatch-list">
              {filteredTransfers.map((t) => {
                const badge = statusBadge(t.status);
                const stages = ['Requested', 'In Transit', 'Delivered'];
                const stageIdx = t.status === 'delivered' ? 2 : t.status === 'in_transit' ? 1 : 0;
                const canDispatch = ['requested', 'approved'].includes(t.status) && (isAdminMode || t.supplier_facility_id === facilityId);
                const canDeliver = t.status === 'in_transit' && (isAdminMode || t.requester_facility_id === facilityId);
                const canCancel = ['requested', 'approved', 'in_transit'].includes(t.status) && (isAdminMode || t.requester_facility_id === facilityId || t.supplier_facility_id === facilityId);

                return (
                  <article key={t.id}>
                    <div className="hospital-dispatch-title">
                      <span className="personal-blood-type">{t.blood_type}</span>
                      <div>
                        <h3 style={{ margin: 0 }}>
                          {t.supplierFacility?.name || 'Supplier'} → {t.requesterFacility?.name || 'Requester'}
                        </h3>
                        <small style={{ color: '#526c88', fontSize: '11.5px' }}>
                          {facilityTypeTag(t.supplierFacility?.facility_type)} → {facilityTypeTag(t.requesterFacility?.facility_type)} · {formatComponentLabel(t.blood_component)}
                          {Number.isFinite(t.distanceKm) ? ` · ~${t.distanceKm} km (~${estimateEtaMinutes(t.distanceKm, 40)} min transit)` : ''}
                        </small>
                      </div>
                      <span className={`portal-urgency ${t.urgency}`}>{t.urgency}</span>
                      <span className={`badge ${badge.cls}`}>{badge.label}</span>
                    </div>

                    <p style={{ margin: '12px 0 8px' }}>
                      Requested: <strong>{t.units_requested} unit(s)</strong>
                      {t.units_dispatched > 0 && <> · Dispatched: <strong>{t.units_dispatched} unit(s)</strong></>}
                      {t.courier_name && <> · Courier: <strong>{t.courier_name}</strong> {t.courier_phone ? `(${t.courier_phone})` : ''}</>}
                      {t.vehicle_info && <> · Vehicle: <strong>{t.vehicle_info}</strong></>}
                    </p>

                    <div className="hospital-dispatch-progress">
                      {stages.map((label, idx) => (
                        <span
                          key={label}
                          className={idx <= stageIdx && !['rejected', 'cancelled'].includes(t.status) ? 'complete' : ''}
                        >
                          {label}
                        </span>
                      ))}
                    </div>

                    {t.notes && <p style={{ fontSize: '12px', color: '#486384' }}>{t.notes}</p>}
                    {t.rejection_reason && (
                      <p style={{ fontSize: '12px', color: '#be1938' }}>Note: {t.rejection_reason}</p>
                    )}

                    <div className="hospital-dispatch-footer" style={{ flexWrap: 'wrap' }}>
                      <time style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <Clock size={12} /> {new Date(t.created_at).toLocaleString()}
                      </time>

                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {canDispatch && (
                          <>
                            <button
                              className="donor-primary"
                              style={{ padding: '7px 12px', fontSize: '11.5px' }}
                              disabled={busy}
                              onClick={() => {
                                setDispatchTarget(t);
                                setDispatchForm({
                                  unitsDispatched: t.units_requested,
                                  courierName: '',
                                  courierPhone: '',
                                  vehicleInfo: '',
                                  dispatchNotes: ''
                                });
                              }}
                            >
                              <Truck size={13} /> Approve &amp; Dispatch
                            </button>
                            <button
                              className="donor-secondary"
                              style={{ padding: '7px 12px', fontSize: '11.5px', color: '#be1938' }}
                              disabled={busy}
                              onClick={() => handleReject(t)}
                            >
                              <XCircle size={13} /> Decline
                            </button>
                          </>
                        )}

                        {canDeliver && (
                          <button
                            className="donor-primary"
                            style={{ padding: '7px 12px', fontSize: '11.5px', background: '#059669' }}
                            disabled={busy}
                            onClick={() => handleDeliver(t)}
                          >
                            <CheckCircle2 size={13} /> Confirm Delivery &amp; Credit Stock
                          </button>
                        )}

                        {canCancel && (
                          <button
                            className="donor-secondary"
                            style={{ padding: '7px 12px', fontSize: '11.5px' }}
                            disabled={busy}
                            onClick={() => handleCancel(t)}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 3. Request Blood Supply Modal */}
      {requestOpen && (
        <div className="portal-modal-backdrop">
          <section role="dialog" aria-modal="true" className="portal-modal">
            <button className="portal-close" aria-label="Close transfer modal" onClick={() => setRequestOpen(false)}>
              <X />
            </button>
            <h2>{isAdminMode ? 'Create Branch Blood Transfer' : 'Request Blood from Mini / Central Bank'}</h2>
            <form className="portal-form" onSubmit={handleCreateSubmit}>
              {isAdminMode && (
                <label>
                  Receiving Facility
                  <select
                    required
                    value={reqForm.requesterFacilityId}
                    onChange={(e) => setReqForm({ ...reqForm, requesterFacilityId: e.target.value })}
                  >
                    <option value="">Select receiving facility</option>
                    {allFacilities
                      .filter((f) => f.verified && f.status !== 'suspended')
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({facilityTypeTag(f.facilityType || f.facility_type)})
                        </option>
                      ))}
                  </select>
                </label>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '12px', fontWeight: 700 }}>Supplying Blood Bank / Facility</span>
                {!isAdminMode && (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setSupplierSort('hierarchy')}
                      className={supplierSort === 'hierarchy' ? 'donor-primary' : 'donor-secondary'}
                      style={{ padding: '4px 10px', fontSize: '11px' }}
                    >
                      Branch Priority
                    </button>
                    <button
                      type="button"
                      onClick={() => setSupplierSort('distance')}
                      className={supplierSort === 'distance' ? 'donor-primary' : 'donor-secondary'}
                      style={{ padding: '4px 10px', fontSize: '11px' }}
                    >
                      Nearest First
                    </button>
                  </div>
                )}
              </div>

              <label>
                <select
                  required
                  value={reqForm.supplierFacilityId}
                  onChange={(e) => setReqForm({ ...reqForm, supplierFacilityId: e.target.value })}
                >
                  <option value="">Select supplying facility</option>
                  {(isAdminMode
                    ? allFacilities
                        .filter((f) => f.verified && f.id !== reqForm.requesterFacilityId)
                        .map((f) => {
                          const reqFac = allFacilities.find((rf) => rf.id === reqForm.requesterFacilityId);
                          const km =
                            reqFac?.latitude && reqFac?.longitude && f.latitude && f.longitude
                              ? haversineKm([Number(reqFac.latitude), Number(reqFac.longitude)], [Number(f.latitude), Number(f.longitude)])
                              : null;
                          return { ...f, distanceKm: km !== null ? Number(km.toFixed(1)) : null };
                        })
                        .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
                    : suppliers
                  ).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({facilityTypeTag(s.facilityType || s.facility_type)})
                      {s.isParentBranch ? ' ★ Parent Branch' : ''}
                      {Number.isFinite(s.distanceKm) ? ` · ${s.distanceKm} km (~${estimateEtaMinutes(s.distanceKm, 40)}m)` : ''}
                      {s.totalUnits !== undefined ? ` — ${s.totalUnits} units` : ''}
                    </option>
                  ))}
                </select>
              </label>

              {selectedSupplier && (
                <div style={{ padding: '10px 12px', borderRadius: '9px', background: '#f0f6ff', border: '1px solid #cbd8e9', fontSize: '12px' }}>
                  <div style={{ fontWeight: 700, marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Building2 size={14} /> {selectedSupplier.name} Available Stock:
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {BLOOD_TYPES.map((bt) => (
                      <span key={bt} style={{ background: '#fff', padding: '2px 7px', borderRadius: '6px', border: '1px solid #d1ddeb' }}>
                        <strong>{bt}</strong>: {selectedSupplier.inventory?.[bt] ?? 0}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label>
                  Blood Type
                  <select
                    value={reqForm.bloodType}
                    onChange={(e) => setReqForm({ ...reqForm, bloodType: e.target.value })}
                  >
                    {BLOOD_TYPES.map((bt) => <option key={bt} value={bt}>{bt}</option>)}
                  </select>
                </label>

                <label>
                  Component
                  <select
                    value={reqForm.bloodComponent}
                    onChange={(e) => setReqForm({ ...reqForm, bloodComponent: e.target.value })}
                  >
                    {COMPONENT_OPTIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label>
                  Units Requested
                  <input
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={reqForm.unitsRequested}
                    onChange={(e) => setReqForm({ ...reqForm, unitsRequested: e.target.value })}
                  />
                </label>

                <label>
                  Urgency
                  <select
                    value={reqForm.urgency}
                    onChange={(e) => setReqForm({ ...reqForm, urgency: e.target.value })}
                  >
                    <option value="low">Low (Routine Restock)</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </label>
              </div>

              <label>
                Clinical / Logistics Notes
                <input
                  type="text"
                  placeholder="Ward / cold-box pickup instructions..."
                  value={reqForm.notes}
                  onChange={(e) => setReqForm({ ...reqForm, notes: e.target.value })}
                />
              </label>

              <div className="portal-form-actions">
                <button type="button" className="donor-secondary" onClick={() => setRequestOpen(false)}>Cancel</button>
                <button type="submit" className="donor-primary" disabled={busy}>
                  <Droplet size={14} /> {busy ? 'Submitting…' : 'Submit Supply Request'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* 4. Approve & Dispatch Modal */}
      {dispatchTarget && (
        <div className="portal-modal-backdrop">
          <section role="dialog" aria-modal="true" className="portal-modal">
            <button className="portal-close" aria-label="Close dispatch modal" onClick={() => setDispatchTarget(null)}>
              <X />
            </button>
            <h2>Dispatch Blood Shipment</h2>
            <p style={{ fontSize: '13px', color: '#526c88', marginBottom: '16px' }}>
              Allocates earliest-expiring (FIFO) <strong>{dispatchTarget.blood_type}</strong> ({formatComponentLabel(dispatchTarget.blood_component)}) bags from <strong>{dispatchTarget.supplierFacility?.name}</strong> for <strong>{dispatchTarget.requesterFacility?.name}</strong>.
            </p>
            <form className="portal-form" onSubmit={handleDispatchSubmit}>
              <label>
                Units to Dispatch (Requested: {dispatchTarget.units_requested})
                <input
                  type="number"
                  min={1}
                  max={dispatchTarget.units_requested}
                  required
                  value={dispatchForm.unitsDispatched}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, unitsDispatched: e.target.value })}
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label>
                  Courier Name
                  <input
                    type="text"
                    placeholder="Driver / Cold-Chain Officer"
                    value={dispatchForm.courierName}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, courierName: e.target.value })}
                  />
                </label>
                <label>
                  Courier Phone
                  <input
                    type="text"
                    placeholder="+251..."
                    value={dispatchForm.courierPhone}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, courierPhone: e.target.value })}
                  />
                </label>
              </div>

              <label>
                Vehicle / Cold-Box ID
                <input
                  type="text"
                  placeholder="e.g. Blood Van 02 / Box #CB-14"
                  value={dispatchForm.vehicleInfo}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, vehicleInfo: e.target.value })}
                />
              </label>

              <label>
                Dispatch Notes
                <input
                  type="text"
                  placeholder="Seal code, temperature check..."
                  value={dispatchForm.dispatchNotes}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, dispatchNotes: e.target.value })}
                />
              </label>

              <div className="portal-form-actions">
                <button type="button" className="donor-secondary" onClick={() => setDispatchTarget(null)}>Cancel</button>
                <button type="submit" className="donor-primary" disabled={busy}>
                  <Truck size={14} /> {busy ? 'Dispatching…' : 'Confirm FIFO Dispatch'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
