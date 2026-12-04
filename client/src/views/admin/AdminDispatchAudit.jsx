import React, { useState, useEffect, useCallback } from 'react';
import {
  Send,
  Building2,
  Droplet,
  Users,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  Filter,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  X,
  Sliders,
  Check,
  Bot
} from 'lucide-react';
import { api } from '../../lib/api.js';

export default function AdminDispatchAudit({ onRefreshStats }) {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  // Filters & Pagination
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'in_transit' | 'fulfilled' | 'cancelled'
  const [urgencyFilter, setUrgencyFilter] = useState('all'); // 'all' | 'critical' | 'urgent' | 'normal'
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Admin Override Modal State
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [newStatus, setNewStatus] = useState('fulfilled'); // 'fulfilled' | 'cancelled'
  const [overrideReason, setOverrideReason] = useState('');
  const [overriding, setOverriding] = useState(false);
  const [overrideError, setOverrideError] = useState(null);

  // ─────────────────────────────────────────────────────────────
  // Fetch Alerts Audit Feed
  // ─────────────────────────────────────────────────────────────
  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams({
        page: String(page),
        limit: '10',
        status: statusFilter,
        urgency: urgencyFilter
      });

      const res = await api.get(`/api/admin/alerts?${queryParams.toString()}`);
      if (res?.data) {
        setAlerts(res.data);
        setTotalPages(res.pagination?.pages || 1);
        setTotalCount(res.pagination?.total || 0);
      } else if (Array.isArray(res)) {
        setAlerts(res);
        setTotalCount(res.length);
      }
    } catch (err) {
      console.warn('[AdminDispatchAudit] Failed to load alerts:', err.message);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, urgencyFilter]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  // ─────────────────────────────────────────────────────────────
  // Handlers: Admin Clinical Override
  // ─────────────────────────────────────────────────────────────
  const handleConfirmOverride = async (e) => {
    e.preventDefault();
    if (!overrideTarget) return;

    if (!overrideReason.trim()) {
      setOverrideError('A detailed reason is mandatory for clinical audit overrides.');
      return;
    }

    setOverriding(true);
    setOverrideError(null);
    try {
      await api.patch(`/api/admin/alerts/${overrideTarget.id}/override`, {
        status: newStatus,
        reason: overrideReason.trim()
      });
      setNotice({
        type: 'success',
        text: `Alert ${overrideTarget.id.slice(0, 8)} status overridden to ${newStatus.toUpperCase()}. Audit entry logged.`
      });
      setOverrideTarget(null);
      setOverrideReason('');
      fetchAlerts();
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setOverrideError(err.message);
    } finally {
      setOverriding(false);
    }
  };

  const getStatusBadge = (uiStatus) => {
    switch (uiStatus) {
      case 'Fulfilled':
        return <span className="badge badge-emerald"><CheckCircle2 size={11} /> Fulfilled</span>;
      case 'In Transit':
        return <span className="badge badge-blue"><Clock size={11} /> In Transit</span>;
      case 'Cancelled':
        return <span className="badge badge-slate"><XCircle size={11} /> Cancelled</span>;
      case 'Open':
      default:
        return <span className="badge badge-amber"><AlertTriangle size={11} /> Open Matching</span>;
    }
  };

  const getUrgencyBadge = (urgency) => {
    switch (urgency) {
      case 'critical':
        return <span className="badge badge-red" style={{ fontWeight: 800 }}>CRITICAL</span>;
      case 'urgent':
        return <span className="badge badge-amber" style={{ fontWeight: 700 }}>URGENT</span>;
      default:
        return <span className="badge badge-slate">NORMAL</span>;
    }
  };

  return (
    <div>
      {/* ─────────────────────────────────────────────────────────────
          1. HEADER
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-page-header">
        <div className="admin-page-title-group">
          <h1>Emergency Dispatch & AI Audit Log</h1>
          <p>Real-time audit trail of all regional emergency blood calls, automated matching strategies, and clinical overrides.</p>
        </div>
        <div className="admin-header-actions">
          <button
            onClick={fetchAlerts}
            className="btn-secondary"
            disabled={loading}
          >
            <RefreshCw size={14} /> Refresh Audit Feed
          </button>
        </div>
      </div>

      {notice && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: notice.type === 'error' ? '#FEF2F2' : notice.type === 'info' ? '#EFF6FF' : '#ECFDF5',
            color: notice.type === 'error' ? '#991B1B' : notice.type === 'info' ? '#1E40AF' : '#065F46',
            border: `1px solid ${notice.type === 'error' ? '#FECACA' : notice.type === 'info' ? '#BFDBFE' : '#A7F3D0'}`,
            fontSize: '13px',
            fontWeight: 500
          }}
        >
          <span>{notice.text}</span>
          <button
            onClick={() => setNotice(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          2. FILTERS
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-card" style={{ marginBottom: '20px', padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}>Filter by Status:</span>
            <div style={{ display: 'flex', gap: '6px' }}>
              {[
                ['all', 'All Dispatches'],
                ['pending', 'Open'],
                ['in_transit', 'In Transit'],
                ['fulfilled', 'Fulfilled'],
                ['cancelled', 'Cancelled']
              ].map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => {
                    setStatusFilter(val);
                    setPage(1);
                  }}
                  className={`btn-sm ${statusFilter === val ? 'btn-primary' : 'btn-secondary'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}>Urgency:</span>
            <select
              value={urgencyFilter}
              onChange={(e) => {
                setUrgencyFilter(e.target.value);
                setPage(1);
              }}
              style={{
                padding: '7px 12px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '12.5px',
                backgroundColor: '#FFFFFF'
              }}
            >
              <option value="all">All Urgencies</option>
              <option value="critical">Critical</option>
              <option value="urgent">Urgent</option>
              <option value="normal">Normal</option>
            </select>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          3. ALERTS AUDIT FEED TABLE
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
            Loading emergency dispatch audit feed…
          </div>
        ) : alerts.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748B' }}>
            <Send size={36} color="#94A3B8" style={{ margin: '0 auto 10px' }} />
            <p style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>No emergency dispatches found matching filters.</p>
          </div>
        ) : (
          <div className="admin-table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Dispatch ID & Time</th>
                  <th>Requesting Facility</th>
                  <th>Blood Group & Units</th>
                  <th>Urgency</th>
                  <th>Recorded Matching Strategy</th>
                  <th>Assigned Source</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Governance</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((alert) => {
                  const isOpen = alert.status === 'pending' || alert.status === 'matching' || alert.status === 'accepted';
                  const timeAgo = Math.round((Date.now() - new Date(alert.createdAt).getTime()) / (1000 * 60));

                  return (
                    <tr key={alert.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#0F172A', fontFamily: 'monospace' }}>
                          #{alert.id.slice(0, 8)}
                        </div>
                        <span style={{ fontSize: '11px', color: '#64748B' }}>
                          {timeAgo < 60 ? `${timeAgo}m ago` : new Date(alert.createdAt).toLocaleString()}
                        </span>
                      </td>

                      <td>
                        <div style={{ fontWeight: 700, color: '#1E293B' }}>
                          {alert.hospitalName}
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            style={{
                              fontWeight: 800,
                              fontSize: '13px',
                              color: '#EF4444',
                              backgroundColor: '#FEF2F2',
                              padding: '2px 7px',
                              borderRadius: '4px',
                              border: '1px solid #FECACA'
                            }}
                          >
                            {alert.bloodType}
                          </span>
                          <strong style={{ fontSize: '13px', color: '#0F172A' }}>
                            {alert.unitsNeeded} units
                          </strong>
                          {alert.unitsFulfilled > 0 && (
                            <span style={{ fontSize: '11px', color: '#059669' }}>
                              ({alert.unitsFulfilled} secured)
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        {getUrgencyBadge(alert.urgency)}
                      </td>

                      <td>
                        {alert.matchingStrategy ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <Bot size={13} color="#2563EB" />
                            <code style={{ fontSize: '11.5px', background: '#EFF6FF', color: '#1D4ED8', padding: '2px 6px', borderRadius: '4px', fontWeight: 600 }}>
                              {alert.matchingStrategy}
                            </code>
                          </div>
                        ) : (
                          <span style={{ fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>
                            Not recorded
                          </span>
                        )}
                      </td>

                      <td>
                        <div style={{ fontSize: '12px', color: '#475569' }}>
                          {alert.sourceHospitalName && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <Building2 size={11} color="#64748B" />
                              <span>{alert.sourceHospitalName}</span>
                            </div>
                          )}
                          {Number(alert.assignedDonorsCount || 0) > 0 && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#059669', fontWeight: 600 }}>
                              <Users size={11} />
                              <span>{alert.assignedDonorsCount} donor(s)</span>
                            </div>
                          )}
                          {!alert.sourceHospitalName && Number(alert.assignedDonorsCount || 0) === 0 && (
                            <span style={{ color: '#94A3B8' }}>—</span>
                          )}
                        </div>
                      </td>

                      <td>
                        {getStatusBadge(alert.uiStatus)}
                        {alert.overrideReason && (
                          <div style={{ fontSize: '10.5px', color: '#D97706', marginTop: '3px', fontWeight: 600 }} title={`Overridden: ${alert.overrideReason}`}>
                            Overridden by Admin
                          </div>
                        )}
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        {isOpen ? (
                          <button
                            onClick={() => {
                              setOverrideTarget(alert);
                              setNewStatus('fulfilled');
                              setOverrideReason('');
                              setOverrideError(null);
                            }}
                            className="btn-secondary btn-sm"
                            title="Force status override with clinical reason"
                          >
                            <Sliders size={12} /> Override
                          </button>
                        ) : (
                          <span style={{ fontSize: '11.5px', color: '#94A3B8' }}>
                            Finalized
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="btn-secondary btn-sm"
            >
              <ChevronLeft size={14} /> Previous
            </button>
            <span style={{ fontSize: '12px', color: '#64748B' }}>
              Page {page} of {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="btn-secondary btn-sm"
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          4. MODAL: CLINICAL OVERRIDE
         ───────────────────────────────────────────────────────────── */}
      {overrideTarget && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">Administrative Clinical Override</h3>
              <button
                onClick={() => setOverrideTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleConfirmOverride}>
              <div className="admin-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {overrideError && (
                  <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '12.5px' }}>
                    {overrideError}
                  </div>
                )}

                <div style={{ padding: '12px', borderRadius: '8px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <strong>Dispatch #{overrideTarget.id.slice(0, 8)}</strong>
                    <span className="badge badge-amber">{overrideTarget.status}</span>
                  </div>
                  <div style={{ color: '#475569' }}>
                    Hospital: <strong>{overrideTarget.hospitalName}</strong> · Needed: <strong>{overrideTarget.unitsNeeded} units {overrideTarget.bloodType}</strong>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                    Select Target Override Status *
                  </label>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => setNewStatus('fulfilled')}
                      className={`btn-sm ${newStatus === 'fulfilled' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, padding: '10px' }}
                    >
                      <CheckCircle2 size={13} /> Mark Fulfilled (Blood Received)
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewStatus('cancelled')}
                      className={`btn-sm ${newStatus === 'cancelled' ? 'btn-danger' : 'btn-secondary'}`}
                      style={{ flex: 1, padding: '10px' }}
                    >
                      <XCircle size={13} /> Cancel Dispatch
                    </button>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Mandatory Clinical Override Reason *
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="e.g. In-hospital patient stabilized via private blood bank; manual physical delivery confirmed..."
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                  <small style={{ color: '#64748B', fontSize: '11.5px', marginTop: '4px', display: 'block' }}>
                    All administrative overrides are irreversibly recorded in regional compliance audit logs with the performing admin's identity.
                  </small>
                </div>
              </div>
              <div className="admin-modal-footer">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  className="btn-secondary"
                  disabled={overriding}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={newStatus === 'cancelled' ? 'btn-danger' : 'btn-primary'}
                  disabled={overriding || !overrideReason.trim()}
                >
                  {overriding ? 'Recording…' : 'Execute Clinical Override'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
