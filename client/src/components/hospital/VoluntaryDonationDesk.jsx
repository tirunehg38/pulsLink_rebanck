import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Droplet,
  RefreshCw,
  UserCheck,
  X,
  XCircle
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { useSocket } from '../../context/SocketContext.jsx';

const SCREENING_LABELS = {
  chronicIllness: 'Chronic illness reported',
  medication: 'Currently taking medication',
  recentDonation: 'Donated blood in last 3 months',
  feelingUnwell: 'Currently feeling unwell',
  recentTravel: 'Recent travel outside usual area',
  recentProcedure: 'Recent surgery or medical procedure'
};

export default function VoluntaryDonationDesk({ hospitalId, hospitalName, onChanged }) {
  const { subscribe } = useSocket();
  const [appointments, setAppointments] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [filter, setFilter] = useState('upcoming'); // 'upcoming' | 'completed' | 'all'

  // Screening Review Modal
  const [screeningModal, setScreeningModal] = useState(null);
  const [reviewNotes, setReviewNotes] = useState('');

  // Complete Voluntary Donation Modal
  const [completeModal, setCompleteModal] = useState(null);
  const [completeForm, setCompleteForm] = useState({
    unitsDonated: 1,
    bagCode: '',
    notes: ''
  });

  const loadDesk = useCallback(async () => {
    if (!hospitalId) return;
    setLoading(true);
    try {
      const res = await api.get(`/api/hospitals/${hospitalId}/voluntary-desk`);
      setAppointments(res?.appointments || []);
      setSummary(res?.summary || null);
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Unable to load voluntary donor desk.' });
    } finally {
      setLoading(false);
    }
  }, [hospitalId]);

  useEffect(() => {
    loadDesk();
  }, [loadDesk]);

  useEffect(() => {
    if (!subscribe) return;
    const unsubConfirmed = subscribe('donation:confirmed', () => loadDesk());
    const unsubPledged = subscribe('donor:pledged', () => loadDesk());
    return () => {
      unsubConfirmed && unsubConfirmed();
      unsubPledged && unsubPledged();
    };
  }, [subscribe, loadDesk]);

  const filtered = useMemo(() => {
    return appointments.filter((a) => {
      if (filter === 'upcoming') return ['booked', 'checked_in'].includes(a.status);
      if (filter === 'completed') return a.status === 'completed';
      return true;
    });
  }, [appointments, filter]);

  const handleCheckIn = async (appt) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(`/api/hospitals/${hospitalId}/appointments/${appt.id}/check-in`);
      setNotice({ type: 'success', text: res?.message || 'Donor checked in.' });
      await loadDesk();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Check-in failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleScreeningReview = async (status) => {
    if (!screeningModal?.latestScreening?.id) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(
        `/api/hospitals/${hospitalId}/screenings/${screeningModal.latestScreening.id}/review`,
        { status, reviewNotes: reviewNotes.trim() || undefined }
      );
      setNotice({ type: 'success', text: res?.message || `Screening marked ${status}.` });
      setScreeningModal(null);
      setReviewNotes('');
      await loadDesk();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Unable to save screening review.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteSubmit = async (e) => {
    e.preventDefault();
    if (!completeModal) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(`/api/hospitals/${hospitalId}/appointments/${completeModal.id}/complete`, {
        unitsDonated: Number(completeForm.unitsDonated) || 1,
        bagCode: completeForm.bagCode.trim() || undefined,
        notes: completeForm.notes.trim() || undefined
      });
      setNotice({ type: 'success', text: res?.message || 'Voluntary donation confirmed and credited to inventory.' });
      setCompleteModal(null);
      await loadDesk();
      if (onChanged) onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Unable to confirm voluntary donation.' });
    } finally {
      setBusy(false);
    }
  };

  const handleOutcome = async (appt, status) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.post(`/api/hospitals/${hospitalId}/appointments/${appt.id}/miss`, { status });
      setNotice({ type: 'info', text: res?.message || `Appointment marked ${status}.` });
      await loadDesk();
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Unable to update appointment.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {notice && (
        <div className={notice.type === 'error' ? 'donor-error' : 'donor-notice'} role="status">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={16} /></button>
        </div>
      )}

      {/* 1. Voluntary Desk KPIs */}
      <div className="hospital-kpis" style={{ marginBottom: 0 }}>
        <section className="hospital-kpi health" style={{ textAlign: 'left', minHeight: '155px' }}>
          <h2 style={{ marginBottom: '10px' }}><CalendarDays /> Scheduled Donors</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block' }}>
            {loading ? '—' : summary?.upcomingCount ?? 0}
          </strong>
          <small style={{ display: 'block', marginTop: '8px', color: '#486384', fontSize: '12px' }}>
            Daily capacity: {summary?.dailyDonorCapacity || 'Unlimited'}
          </small>
        </section>

        <section className="hospital-kpi" style={{ minHeight: '155px' }}>
          <h2 style={{ marginBottom: '10px' }}><UserCheck /> Checked In</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block' }}>
            {loading ? '—' : summary?.checkedInCount ?? 0}
          </strong>
          <small style={{ display: 'block', marginTop: '8px', color: '#486384', fontSize: '12px' }}>
            Awaiting chair / blood collection
          </small>
        </section>

        <section className="hospital-kpi dispatch" style={{ minHeight: '155px' }}>
          <h2 style={{ marginBottom: '10px' }}><ClipboardCheck /> Pending Screenings</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block' }}>
            {loading ? '—' : summary?.pendingScreeningsCount ?? 0}
          </strong>
          <small style={{ display: 'block', marginTop: '8px', color: '#7c3c47', fontSize: '12px' }}>
            Clinical staff clearance needed
          </small>
        </section>

        <section className="hospital-kpi" style={{ background: 'linear-gradient(125deg, #eefaf2, #e8f6ef)', borderColor: '#cde6dc', minHeight: '155px' }}>
          <h2 style={{ marginBottom: '10px', color: '#134728' }}><CheckCircle2 /> Completed Today</h2>
          <strong style={{ fontSize: '28px', fontWeight: 800, color: '#0b203d', display: 'block' }}>
            {loading ? '—' : summary?.completedTodayCount ?? 0}
          </strong>
          <small style={{ display: 'block', marginTop: '8px', color: '#134728', fontSize: '12px' }}>
            Credited to {hospitalName}
          </small>
        </section>
      </div>

      {/* 2. Appointments & Screening Review List */}
      <section className="donor-panel">
        <div className="donor-panel-heading" style={{ flexWrap: 'wrap' }}>
          <h2><UserCheck size={20} /> Voluntary Donor Appointments &amp; Screening Desk</h2>
          <button onClick={loadDesk} disabled={loading} className="donor-secondary" style={{ padding: '7px 12px' }}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        <div style={{ padding: '16px 20px' }}>
          <div className="portal-tabs" style={{ marginTop: 0, marginBottom: '18px' }}>
            <button className={filter === 'upcoming' ? 'active' : ''} onClick={() => setFilter('upcoming')}>
              Upcoming &amp; Checked-In
            </button>
            <button className={filter === 'completed' ? 'active' : ''} onClick={() => setFilter('completed')}>
              Completed Donations
            </button>
            <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
              All History
            </button>
          </div>

          {loading ? (
            <p className="portal-empty">Loading voluntary appointments…</p>
          ) : filtered.length === 0 ? (
            <p className="portal-empty">
              No voluntary appointments in this view. Donors who book at {hospitalName} will appear here for screening &amp; collection.
            </p>
          ) : (
            <div className="hospital-responders">
              {filtered.map((appt) => {
                const donorName = appt.donor?.fullName || 'Voluntary Donor';
                const initials = donorName.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
                const screenStatus = appt.latestScreening?.status || 'none';
                const screenLabel =
                  screenStatus === 'cleared'
                    ? 'Screening Cleared'
                    : screenStatus === 'deferred'
                      ? 'Screening Deferred'
                      : screenStatus === 'pending_review'
                        ? 'Screening Pending Review'
                        : 'No Screening Yet';

                return (
                  <article key={appt.id} style={{ flexWrap: 'wrap' }}>
                    <span className="donor-avatar small">{initials}</span>
                    <div className="hospital-responder-name">
                      <h3>{donorName}</h3>
                      <small>
                        <Clock size={11} style={{ display: 'inline', marginRight: 4 }} />
                        {new Date(appt.scheduled_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                        {appt.donor?.phoneNumber ? ` · ${appt.donor.phoneNumber}` : ''}
                      </small>
                      <small style={{ marginTop: '4px' }}>
                        {screenLabel}
                        {appt.bag_code ? ` · Bag ${appt.bag_code}` : ''}
                      </small>
                    </div>

                    <span className="personal-blood-type">{appt.donor?.blood_type || '—'}</span>

                    <div className="hospital-responder-status">
                      <span className={`hospital-status ${appt.status === 'completed' ? 'confirmed' : ''}`}>
                        {appt.status.replace('_', ' ')}
                      </span>
                      {appt.donor?.cooldownDaysRemaining > 0 && (
                        <small style={{ color: '#be1938' }}>{appt.donor.cooldownDaysRemaining}d cooldown</small>
                      )}
                    </div>

                    <div className="hospital-responder-actions" style={{ flexDirection: 'row', gap: '8px', flexWrap: 'wrap' }}>
                      {appt.latestScreening && (
                        <button
                          className="donor-secondary"
                          disabled={busy}
                          onClick={() => {
                            setScreeningModal(appt);
                            setReviewNotes(appt.latestScreening?.review_notes || '');
                          }}
                        >
                          <ClipboardCheck size={14} /> Review Screening
                        </button>
                      )}

                      {appt.status === 'booked' && (
                        <button className="donor-secondary" disabled={busy} onClick={() => handleCheckIn(appt)}>
                          <UserCheck size={14} /> Check In
                        </button>
                      )}

                      {['booked', 'checked_in'].includes(appt.status) && (
                        <>
                          <button
                            className="donor-primary"
                            style={{ padding: '8px 12px', fontSize: '11.5px' }}
                            disabled={busy}
                            onClick={() => {
                              setCompleteModal(appt);
                              setCompleteForm({ unitsDonated: 1, bagCode: '', notes: '' });
                            }}
                          >
                            <Droplet size={14} /> Confirm Donation
                          </button>
                          <button
                            className="donor-text-link"
                            disabled={busy}
                            onClick={() => handleOutcome(appt, 'missed')}
                          >
                            Mark missed
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 3. Health Screening Review Modal */}
      {screeningModal && (
        <div className="portal-modal-backdrop">
          <section role="dialog" aria-modal="true" className="portal-modal">
            <button className="portal-close" aria-label="Close screening modal" onClick={() => setScreeningModal(null)}>
              <X />
            </button>
            <h2>Review Donor Health Screening</h2>
            <p style={{ fontSize: '13px', color: '#526c88', marginBottom: '12px' }}>
              Donor: <strong>{screeningModal.donor?.fullName}</strong> ({screeningModal.donor?.blood_type}) · Submitted{' '}
              {new Date(screeningModal.latestScreening.created_at).toLocaleString()}
            </p>
            <dl className="portal-review" style={{ marginTop: 0 }}>
              {Object.entries(screeningModal.latestScreening.answers || {}).map(([key, val]) => (
                <React.Fragment key={key}>
                  <dt>{SCREENING_LABELS[key] || key}</dt>
                  <dd style={{ color: val ? '#be1938' : '#166534' }}>{val ? 'Yes' : 'No'}</dd>
                </React.Fragment>
              ))}
            </dl>
            <div className="portal-form">
              <label>
                Clinical Review Notes
                <input
                  type="text"
                  placeholder="BP, hemoglobin check, clearance or deferral notes..."
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                />
              </label>
              <div className="portal-form-actions">
                <button
                  type="button"
                  className="donor-secondary"
                  style={{ color: '#be1938' }}
                  disabled={busy}
                  onClick={() => handleScreeningReview('deferred')}
                >
                  <XCircle size={14} /> Defer Donor
                </button>
                <button
                  type="button"
                  className="donor-primary"
                  style={{ background: '#059669' }}
                  disabled={busy}
                  onClick={() => handleScreeningReview('cleared')}
                >
                  <CheckCircle2 size={14} /> Clear to Donate
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* 4. Confirm Voluntary Donation Modal */}
      {completeModal && (
        <div className="portal-modal-backdrop">
          <section role="dialog" aria-modal="true" className="portal-modal">
            <button className="portal-close" aria-label="Close confirmation modal" onClick={() => setCompleteModal(null)}>
              <X />
            </button>
            <h2>Confirm Voluntary Blood Donation</h2>
            <p style={{ fontSize: '13px', color: '#526c88', marginBottom: '14px' }}>
              Records physical collection from <strong>{completeModal.donor?.fullName}</strong> ({completeModal.donor?.blood_type}), creates a FIFO cold-chain bag at <strong>{hospitalName}</strong>, credits inventory, and starts the donor&apos;s 90-day cooldown.
            </p>
            <form className="portal-form" onSubmit={handleCompleteSubmit}>
              <label>
                Units Collected
                <input
                  type="number"
                  min={1}
                  max={4}
                  required
                  value={completeForm.unitsDonated}
                  onChange={(e) => setCompleteForm({ ...completeForm, unitsDonated: e.target.value })}
                />
              </label>
              <label>
                Cold-Chain Bag Code (Optional)
                <input
                  type="text"
                  placeholder="Auto-generated PL-VOL-... if blank"
                  value={completeForm.bagCode}
                  onChange={(e) => setCompleteForm({ ...completeForm, bagCode: e.target.value })}
                />
              </label>
              <label>
                Phlebotomy / Clinical Notes
                <input
                  type="text"
                  placeholder="Normal collection, post-donation rest completed..."
                  value={completeForm.notes}
                  onChange={(e) => setCompleteForm({ ...completeForm, notes: e.target.value })}
                />
              </label>
              <div className="portal-form-actions">
                <button type="button" className="donor-secondary" onClick={() => setCompleteModal(null)}>Cancel</button>
                <button type="submit" className="donor-primary" disabled={busy}>
                  <CheckCircle2 size={14} /> Confirm &amp; Credit Inventory
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
