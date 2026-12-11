import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Search,
  Filter,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Droplet,
  Phone,
  Mail,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Ban,
  Flag,
  Check,
  X,
  RefreshCw,
  UserPlus
} from 'lucide-react';
import { api } from '../../lib/api.js';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function AdminDonorDirectory({ onRefreshStats }) {
  const [donors, setDonors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [bloodTypeFilter, setBloodTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'suspended' | 'flagged'
  const [availableFilter, setAvailableFilter] = useState('all'); // 'all' | 'available' | 'unavailable'
  const [medicallyVerifiedFilter, setMedicallyVerifiedFilter] = useState('all'); // 'all' | 'verified' | 'unverified'
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Status Change Dialog State (Suspend / Flag / Restore)
  const [statusDialogTarget, setStatusDialogTarget] = useState(null);
  const [targetStatus, setTargetStatus] = useState('suspended');
  const [statusReason, setStatusReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Medical Verification Toggle Dialog State
  const [verificationTarget, setVerificationTarget] = useState(null);
  const [updatingVerification, setUpdatingVerification] = useState(false);

  // Admin Register Donor Modal State
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [donorForm, setDonorForm] = useState({
    fullName: '',
    email: '',
    password: '',
    phone: '',
    bloodType: 'O+',
    latitude: '11.5936',
    longitude: '37.3908',
    available: true,
    isMedicallyVerified: true,
    smsNotificationsEnabled: true
  });
  const [registeringDonor, setRegisteringDonor] = useState(false);
  const [registerError, setRegisterError] = useState(null);

  // ─────────────────────────────────────────────────────────────
  // Fetch Donors List
  // ─────────────────────────────────────────────────────────────
  const fetchDonors = useCallback(async () => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams({
        page: String(page),
        limit: '10',
        search: search.trim(),
        bloodType: bloodTypeFilter,
        status: statusFilter,
        available: availableFilter,
        medicallyVerified: medicallyVerifiedFilter
      });

      const res = await api.get(`/api/admin/donors?${queryParams.toString()}`);
      if (res?.data) {
        setDonors(res.data);
        setTotalPages(res.pagination?.pages || 1);
        setTotalCount(res.pagination?.total || 0);
      } else if (Array.isArray(res)) {
        setDonors(res);
        setTotalCount(res.length);
      }
    } catch (err) {
      console.warn('[AdminDonorDirectory] Failed to fetch donor directory:', err.message);
    } finally {
      setLoading(false);
    }
  }, [page, search, bloodTypeFilter, statusFilter, availableFilter, medicallyVerifiedFilter]);

  useEffect(() => {
    fetchDonors();
  }, [fetchDonors]);

  // ─────────────────────────────────────────────────────────────
  // Handlers: Update Account Status (Active / Suspended / Flagged)
  // ─────────────────────────────────────────────────────────────
  const handleConfirmStatusChange = async () => {
    if (!statusDialogTarget) return;

    if (targetStatus !== 'active' && !statusReason.trim()) {
      alert('A compliance audit reason is required when suspending or flagging an account.');
      return;
    }

    setUpdatingStatus(true);
    try {
      await api.patch(`/api/admin/donors/${statusDialogTarget.id}/status`, {
        status: targetStatus,
        reason: statusReason.trim() || undefined
      });
      setNotice({
        type: 'success',
        text: `Donor account "${statusDialogTarget.fullName || 'Donor'}" updated to ${targetStatus.toUpperCase()}.`
      });
      setStatusDialogTarget(null);
      setStatusReason('');
      fetchDonors();
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setNotice({
        type: 'error',
        text: `Status update failed: ${err.message}`
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Handlers: Toggle Medical Verification
  // ─────────────────────────────────────────────────────────────
  const handleConfirmVerificationToggle = async () => {
    if (!verificationTarget) return;
    const nextVerified = !verificationTarget.isMedicallyVerified;

    setUpdatingVerification(true);
    try {
      await api.patch(`/api/admin/donors/${verificationTarget.id}/status`, {
        isMedicallyVerified: nextVerified
      });
      setNotice({
        type: 'success',
        text: `Medical verification for ${verificationTarget.fullName || 'Donor'} is now ${nextVerified ? 'APPROVED' : 'REVOKED'}.`
      });
      setVerificationTarget(null);
      fetchDonors();
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setNotice({
        type: 'error',
        text: `Verification update failed: ${err.message}`
      });
    } finally {
      setUpdatingVerification(false);
    }
  };

  const handleRegisterDonorSubmit = async (e) => {
    e.preventDefault();
    setRegisterError(null);

    const normalizedPhone = donorForm.phone.trim().replace(/[\s\-()]/g, '');
    if (!donorForm.fullName.trim()) {
      setRegisterError('Donor full name is required.');
      return;
    }
    if (!donorForm.email.trim() || !donorForm.email.includes('@')) {
      setRegisterError('Valid email address is required.');
      return;
    }
    if (donorForm.password.length < 6) {
      setRegisterError('Password must be at least 6 characters.');
      return;
    }
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setRegisterError('Phone number must be in E.164 format (e.g. +251911223344).');
      return;
    }

    const lat = Number(donorForm.latitude);
    const lng = Number(donorForm.longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      setRegisterError('Valid latitude (-90 to 90) and longitude (-180 to 180) are required.');
      return;
    }

    setRegisteringDonor(true);
    try {
      await api.post('/api/admin/donors', {
        fullName: donorForm.fullName.trim(),
        email: donorForm.email.trim(),
        password: donorForm.password,
        phone: normalizedPhone,
        bloodType: donorForm.bloodType,
        latitude: lat,
        longitude: lng,
        available: donorForm.available,
        isMedicallyVerified: donorForm.isMedicallyVerified,
        smsNotificationsEnabled: donorForm.smsNotificationsEnabled
      });
      setNotice({
        type: 'success',
        text: `Donor "${donorForm.fullName.trim()}" (${donorForm.bloodType}) registered and ready to sign in remotely.`
      });
      setIsRegisterModalOpen(false);
      setDonorForm({
        fullName: '',
        email: '',
        password: '',
        phone: '',
        bloodType: 'O+',
        latitude: '11.5936',
        longitude: '37.3908',
        available: true,
        isMedicallyVerified: true,
        smsNotificationsEnabled: true
      });
      fetchDonors();
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setRegisterError(err.message || 'Unable to register donor.');
    } finally {
      setRegisteringDonor(false);
    }
  };

  return (
    <div>
      {/* ─────────────────────────────────────────────────────────────
          1. HEADER
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-page-header">
        <div className="admin-page-title-group">
          <h1>Donor Directory & Medical Compliance</h1>
          <p>Supervise regional blood donors, monitor 90-day donation cooldowns, and authorize clinical verifications.</p>
        </div>
        <div className="admin-header-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={() => {
              setRegisterError(null);
              setIsRegisterModalOpen(true);
            }}
            className="btn-primary"
          >
            <UserPlus size={15} /> Register Donor
          </button>
          <button
            onClick={fetchDonors}
            className="btn-secondary"
            disabled={loading}
          >
            <RefreshCw size={14} /> Refresh Directory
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
          2. FILTERS & SEARCH
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-card" style={{ marginBottom: '20px', padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: '240px', maxWidth: '380px' }}>
            <div style={{ position: 'relative', width: '100%' }}>
              <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
              <input
                type="text"
                placeholder="Search donors by name, phone, email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                style={{
                  width: '100%',
                  padding: '8px 12px 8px 36px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '13px'
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {/* Blood Type Filter */}
            <select
              value={bloodTypeFilter}
              onChange={(e) => {
                setBloodTypeFilter(e.target.value);
                setPage(1);
              }}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '12.5px',
                backgroundColor: '#FFFFFF'
              }}
            >
              <option value="all">All Blood Groups</option>
              {BLOOD_TYPES.map((bt) => (
                <option key={bt} value={bt}>{bt}</option>
              ))}
            </select>

            {/* Availability Filter */}
            <select
              value={availableFilter}
              onChange={(e) => {
                setAvailableFilter(e.target.value);
                setPage(1);
              }}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '12.5px',
                backgroundColor: '#FFFFFF'
              }}
            >
              <option value="all">All Availabilities</option>
              <option value="available">Available Ready</option>
              <option value="unavailable">Unavailable</option>
            </select>

            {/* Medical Verification Filter */}
            <select
              value={medicallyVerifiedFilter}
              onChange={(e) => {
                setMedicallyVerifiedFilter(e.target.value);
                setPage(1);
              }}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '12.5px',
                backgroundColor: '#FFFFFF'
              }}
            >
              <option value="all">All Verifications</option>
              <option value="verified">Medically Verified</option>
              <option value="unverified">Unverified</option>
            </select>

            {/* Account Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '12.5px',
                backgroundColor: '#FFFFFF'
              }}
            >
              <option value="all">All Account Statuses</option>
              <option value="active">Active Only</option>
              <option value="suspended">Suspended</option>
              <option value="flagged">Flagged</option>
            </select>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          3. DONORS TABLE
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
            Loading donor directory…
          </div>
        ) : donors.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748B' }}>
            <Users size={36} color="#94A3B8" style={{ margin: '0 auto 10px' }} />
            <p style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>No donor accounts matching your query.</p>
          </div>
        ) : (
          <div className="admin-table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Donor</th>
                  <th>Blood Group</th>
                  <th>Contact Info</th>
                  <th>Total Donations</th>
                  <th>90-Day Cooldown</th>
                  <th>Medical Verification</th>
                  <th>Account Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {donors.map((donor) => {
                  const cooldown = Number(donor.cooldownDaysRemaining || 0);
                  const isReady = donor.isEligible && cooldown === 0 && donor.status === 'active';
                  const isSuspended = donor.status === 'suspended';
                  const isFlagged = donor.status === 'flagged';

                  return (
                    <tr key={donor.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#0F172A' }}>
                          {donor.fullName || 'Anonymous Donor'}
                        </div>
                        <span style={{ fontSize: '11px', color: '#64748B' }}>
                          {donor.available ? 'Ready to respond' : 'Currently toggled off'}
                        </span>
                      </td>

                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontWeight: 800,
                            fontSize: '13px',
                            color: '#EF4444',
                            backgroundColor: '#FEF2F2',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            border: '1px solid #FECACA'
                          }}
                        >
                          <Droplet size={11} fill="#EF4444" />
                          {donor.bloodType || 'Unknown'}
                        </span>
                      </td>

                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12px', color: '#475569' }}>
                          {(donor.phoneNumber || donor.phone) && (
                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <Phone size={11} color="#64748B" /> {donor.phoneNumber || donor.phone}
                            </span>
                          )}
                          {donor.email && (
                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <Mail size={11} color="#64748B" /> {donor.email}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <strong style={{ fontSize: '14px', color: '#0F172A' }}>
                          {donor.totalDonations ?? 0}
                        </strong>
                        <span style={{ fontSize: '11px', color: '#64748B', marginLeft: '4px' }}>donations</span>
                      </td>

                      <td>
                        {cooldown > 0 ? (
                          <span className="badge badge-amber" title={`Last donated on ${donor.lastDonationDate || 'record'}. Standard recovery period is 90 days.`}>
                            <Clock size={11} /> {cooldown} days left
                          </span>
                        ) : (
                          <span className="badge badge-emerald">
                            <CheckCircle2 size={11} /> Cooldown Cleared
                          </span>
                        )}
                      </td>

                      <td>
                        {donor.isMedicallyVerified ? (
                          <span className="badge badge-emerald" title="Clinically vetted by an authorized medical institution.">
                            <ShieldCheck size={11} /> Verified
                          </span>
                        ) : (
                          <span className="badge badge-slate" title="Pending clinical verification record.">
                            Unverified
                          </span>
                        )}
                      </td>

                      <td>
                        {isSuspended ? (
                          <span className="badge badge-red">
                            <Ban size={10} /> Suspended
                          </span>
                        ) : isFlagged ? (
                          <span className="badge badge-amber">
                            <Flag size={10} /> Flagged
                          </span>
                        ) : (
                          <span className="badge badge-emerald">
                            Active
                          </span>
                        )}
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <button
                            onClick={() => setVerificationTarget(donor)}
                            className="btn-secondary btn-sm"
                            title={donor.isMedicallyVerified ? 'Revoke medical verification' : 'Grant medical verification badge'}
                          >
                            <ShieldCheck size={12} />
                            {donor.isMedicallyVerified ? 'Revoke Vetting' : 'Verify'}
                          </button>

                          <button
                            onClick={() => {
                              setStatusDialogTarget(donor);
                              setTargetStatus(isSuspended ? 'active' : 'suspended');
                              setStatusReason('');
                            }}
                            className={`btn-sm ${isSuspended ? 'btn-primary' : 'btn-danger'}`}
                          >
                            {isSuspended ? 'Restore' : 'Suspend'}
                          </button>
                        </div>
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
          4. MODAL: MEDICAL VERIFICATION TOGGLE
         ───────────────────────────────────────────────────────────── */}
      {verificationTarget && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">
                {verificationTarget.isMedicallyVerified ? 'Revoke Clinical Verification' : 'Confirm Medical Verification'}
              </h3>
              <button
                onClick={() => setVerificationTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="admin-modal-body">
              <p style={{ fontSize: '13.5px', color: '#475569', margin: '0 0 16px' }}>
                {verificationTarget.isMedicallyVerified ? (
                  <>You are about to remove the verified badge from <strong>{verificationTarget.fullName || 'this donor'}</strong>. This will unmark their clinical pre-screening record.</>
                ) : (
                  <>Granting the medical verification badge certifies that <strong>{verificationTarget.fullName || 'this donor'}</strong> has passed clinical health screening at a registered hospital facility. (Note: Medical verification does not bypass the 90-day biological cooldown.)</>
                )}
              </p>
            </div>
            <div className="admin-modal-footer">
              <button
                onClick={() => setVerificationTarget(null)}
                className="btn-secondary"
                disabled={updatingVerification}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmVerificationToggle}
                className={verificationTarget.isMedicallyVerified ? 'btn-danger' : 'btn-primary'}
                disabled={updatingVerification}
              >
                {updatingVerification ? 'Updating…' : verificationTarget.isMedicallyVerified ? 'Confirm Revoke' : 'Confirm Verification'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          5. MODAL: SUSPEND / FLAG / RESTORE ACCOUNT
         ───────────────────────────────────────────────────────────── */}
      {statusDialogTarget && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">
                Update Account Status: {statusDialogTarget.fullName || 'Donor'}
              </h3>
              <button
                onClick={() => setStatusDialogTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="admin-modal-body">
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Target Account Status *
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setTargetStatus('active')}
                    className={`btn-sm ${targetStatus === 'active' ? 'btn-primary' : 'btn-secondary'}`}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetStatus('flagged')}
                    className={`btn-sm ${targetStatus === 'flagged' ? 'btn-primary' : 'btn-secondary'}`}
                  >
                    Flagged (Under Review)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetStatus('suspended')}
                    className={`btn-sm ${targetStatus === 'suspended' ? 'btn-danger' : 'btn-secondary'}`}
                  >
                    Suspended (Excluded from Matching)
                  </button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Administrative Compliance Reason {targetStatus !== 'active' && '*'}
                </label>
                <textarea
                  rows={3}
                  placeholder="Provide audit reason for suspension or status modification..."
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>
            </div>
            <div className="admin-modal-footer">
              <button
                onClick={() => setStatusDialogTarget(null)}
                className="btn-secondary"
                disabled={updatingStatus}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmStatusChange}
                className={targetStatus === 'suspended' ? 'btn-danger' : 'btn-primary'}
                disabled={updatingStatus || (targetStatus !== 'active' && !statusReason.trim())}
              >
                {updatingStatus ? 'Updating…' : 'Save Status Change'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ─────────────────────────────────────────────────────────────
          6. MODAL: ADMIN REGISTER NEW DONOR
         ───────────────────────────────────────────────────────────── */}
      {isRegisterModalOpen && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">Register Voluntary Blood Donor</h3>
              <button
                onClick={() => setIsRegisterModalOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleRegisterDonorSubmit}>
              <div className="admin-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {registerError && (
                  <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '12.5px' }}>
                    {registerError}
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Abebe Bikila"
                    value={donorForm.fullName}
                    onChange={(e) => setDonorForm({ ...donorForm, fullName: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="donor@example.com"
                      value={donorForm.email}
                      onChange={(e) => setDonorForm({ ...donorForm, email: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Login Password *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Min. 6 characters"
                      value={donorForm.password}
                      onChange={(e) => setDonorForm({ ...donorForm, password: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Phone Number (E.164) *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="+251911223344"
                      value={donorForm.phone}
                      onChange={(e) => setDonorForm({ ...donorForm, phone: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Blood Group *
                    </label>
                    <select
                      value={donorForm.bloodType}
                      onChange={(e) => setDonorForm({ ...donorForm, bloodType: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', background: '#fff' }}
                    >
                      {BLOOD_TYPES.map((bt) => (
                        <option key={bt} value={bt}>{bt}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Latitude
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      required
                      value={donorForm.latitude}
                      onChange={(e) => setDonorForm({ ...donorForm, latitude: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Longitude
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      required
                      value={donorForm.longitude}
                      onChange={(e) => setDonorForm({ ...donorForm, longitude: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: '#F8FAFC', fontSize: '12.5px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={donorForm.available}
                      onChange={(e) => setDonorForm({ ...donorForm, available: e.target.checked })}
                    />
                    Available for Emergency Dispatch immediately
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={donorForm.isMedicallyVerified}
                      onChange={(e) => setDonorForm({ ...donorForm, isMedicallyVerified: e.target.checked })}
                    />
                    Mark as Medically Verified
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={donorForm.smsNotificationsEnabled}
                      onChange={(e) => setDonorForm({ ...donorForm, smsNotificationsEnabled: e.target.checked })}
                    />
                    Enable Emergency SMS Notifications
                  </label>
                </div>
              </div>
              <div className="admin-modal-footer">
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(false)}
                  className="btn-secondary"
                  disabled={registeringDonor}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={registeringDonor}
                >
                  {registeringDonor ? 'Registering…' : 'Register Donor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
