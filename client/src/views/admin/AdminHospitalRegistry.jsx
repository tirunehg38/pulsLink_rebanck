import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  CheckCircle2,
  XCircle,
  Clock,
  Plus,
  Search,
  Filter,
  ShieldCheck,
  Ban,
  Phone,
  Mail,
  MapPin,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  X,
  Droplet,
  Users,
  Eye,
  Check
} from 'lucide-react';
import { api } from '../../lib/api.js';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function AdminHospitalRegistry({
  onRefreshStats,
  pendingCount = 0
}) {
  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'verified'
  const [notice, setNotice] = useState(null);

  // ─────────────────────────────────────────────────────────────
  // Pending Applications State
  // ─────────────────────────────────────────────────────────────
  const [pendingHospitals, setPendingHospitals] = useState([]);
  const [loadingPending, setLoadingPending] = useState(false);
  const [actionHospitalId, setActionHospitalId] = useState(null);

  // Reject Dialog State
  const [rejectDialogTarget, setRejectDialogTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  // ─────────────────────────────────────────────────────────────
  // Verified Hospitals Directory State
  // ─────────────────────────────────────────────────────────────
  const [verifiedHospitals, setVerifiedHospitals] = useState([]);
  const [parentHubOptions, setParentHubOptions] = useState([]);
  const [loadingVerified, setLoadingVerified] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'suspended'
  const [facilityTypeFilter, setFacilityTypeFilter] = useState('all'); // 'all' | 'central_blood_bank' | 'mini_blood_bank' | 'hospital'
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Suspend / Activate Dialog State
  const [statusDialogTarget, setStatusDialogTarget] = useState(null);
  const [statusReason, setStatusReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Add Facility Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    name: '',
    facilityType: 'mini_blood_bank',
    parentFacilityId: '',
    acceptsVoluntaryDonors: true,
    dailyDonorCapacity: '30',
    licenseNumber: '',
    phone: '',
    email: '',
    address: '',
    latitude: '11.5942',
    longitude: '37.3914',
    staffFullName: '',
    staffEmail: '',
    staffPassword: ''
  });
  const [addingHospital, setAddingHospital] = useState(false);
  const [addError, setAddError] = useState(null);

  // Hospital Detail Drawer State
  const [detailDrawerHospital, setDetailDrawerHospital] = useState(null);

  // ─────────────────────────────────────────────────────────────
  // Data Fetching: Pending Applications
  // ─────────────────────────────────────────────────────────────
  const fetchPendingHospitals = useCallback(async () => {
    setLoadingPending(true);
    try {
      const res = await api.get('/api/admin/hospitals?verified=false&limit=50');
      if (res?.data) {
        setPendingHospitals(res.data);
      } else if (Array.isArray(res)) {
        setPendingHospitals(res);
      }
    } catch (err) {
      console.warn('[AdminHospitalRegistry] Failed to fetch pending facilities:', err.message);
    } finally {
      setLoadingPending(false);
    }
  }, []);

  // ─────────────────────────────────────────────────────────────
  // Data Fetching: Verified Hospitals
  // ─────────────────────────────────────────────────────────────
  const fetchVerifiedHospitals = useCallback(async () => {
    setLoadingVerified(true);
    try {
      const queryParams = new URLSearchParams({
        verified: 'true',
        page: String(page),
        limit: '10',
        search: searchQuery,
        status: statusFilter,
        facilityType: facilityTypeFilter
      });
      const res = await api.get(`/api/admin/hospitals?${queryParams.toString()}`);
      if (res?.data) {
        setVerifiedHospitals(res.data);
        setTotalPages(res.pagination?.pages || res.pagination?.totalPages || 1);
        setTotalCount(res.pagination?.total || 0);
      }
    } catch (err) {
      console.warn('[AdminHospitalRegistry] Failed to fetch verified facilities:', err.message);
    } finally {
      setLoadingVerified(false);
    }
  }, [page, searchQuery, statusFilter, facilityTypeFilter]);

  const fetchParentHubs = useCallback(async () => {
    try {
      const res = await api.get('/api/admin/hospitals?verified=true&limit=100');
      const rows = res?.data || (Array.isArray(res) ? res : []);
      const hubs = rows.filter((h) => ['central_blood_bank', 'mini_blood_bank'].includes(h.facilityType || h.facility_type));
      setParentHubOptions(hubs);
      const central = hubs.find((h) => (h.facilityType || h.facility_type) === 'central_blood_bank');
      if (central) {
        setAddForm((prev) => (prev.parentFacilityId ? prev : { ...prev, parentFacilityId: central.id }));
      }
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    fetchPendingHospitals();
    fetchParentHubs();
  }, [fetchPendingHospitals, fetchParentHubs]);

  useEffect(() => {
    fetchVerifiedHospitals();
  }, [fetchVerifiedHospitals]);

  // ─────────────────────────────────────────────────────────────
  // Handlers: Approve Facility
  // ─────────────────────────────────────────────────────────────
  const handleApprove = async (hospital) => {
    setActionHospitalId(hospital.id);
    try {
      await api.post(`/api/admin/hospitals/${hospital.id}/approve`);
      setNotice({
        type: 'success',
        text: `Facility "${hospital.name}" verified successfully! 8-blood-type inventory initialized and staff role granted.`
      });
      fetchPendingHospitals();
      fetchVerifiedHospitals();
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setNotice({
        type: 'error',
        text: `Approval failed: ${err.message}`
      });
    } finally {
      setActionHospitalId(null);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Handlers: Reject Facility
  // ─────────────────────────────────────────────────────────────
  const handleConfirmReject = async () => {
    if (!rejectDialogTarget) return;
    if (!rejectReason.trim()) {
      alert('A rejection reason is required for administrative audit logs.');
      return;
    }

    setRejecting(true);
    try {
      await api.delete(`/api/admin/hospitals/${rejectDialogTarget.id}/reject`, {
        body: { reason: rejectReason.trim() }
      });
      setNotice({
        type: 'info',
        text: `Application for "${rejectDialogTarget.name}" was rejected. Audit record logged.`
      });
      setRejectDialogTarget(null);
      setRejectReason('');
      fetchPendingHospitals();
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setNotice({
        type: 'error',
        text: `Rejection failed: ${err.message}`
      });
    } finally {
      setRejecting(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Handlers: Toggle Status (Suspend / Activate)
  // ─────────────────────────────────────────────────────────────
  const handleConfirmStatusChange = async () => {
    if (!statusDialogTarget) return;
    const nextStatus = statusDialogTarget.status === 'suspended' ? 'active' : 'suspended';

    setUpdatingStatus(true);
    try {
      await api.patch(`/api/admin/hospitals/${statusDialogTarget.id}/status`, {
        status: nextStatus,
        reason: statusReason.trim() || undefined
      });
      setNotice({
        type: 'success',
        text: `Facility "${statusDialogTarget.name}" is now marked as ${nextStatus.toUpperCase()}.`
      });
      setStatusDialogTarget(null);
      setStatusReason('');
      fetchVerifiedHospitals();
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
  // Handlers: Manual Add Hospital
  // ─────────────────────────────────────────────────────────────
  const handleAddHospitalSubmit = async (e) => {
    e.preventDefault();
    setAddError(null);

    const lat = parseFloat(addForm.latitude);
    const lon = parseFloat(addForm.longitude);

    if (!addForm.name.trim() || !addForm.licenseNumber.trim()) {
      setAddError('Facility name and MOH license number are required.');
      return;
    }
    if (!addForm.email.trim() || !addForm.email.includes('@')) {
      setAddError('Valid official email is required.');
      return;
    }
    if (!addForm.phone.trim()) {
      setAddError('Contact phone number is required.');
      return;
    }
    if (isNaN(lat) || isNaN(lon) || lat < 3 || lat > 15 || lon < 33 || lon > 48) {
      setAddError('Please provide valid geographic coordinates inside Ethiopia (Lat: 3-15°N, Lon: 33-48°E).');
      return;
    }

    const wantsStaffAccount = Boolean(
      addForm.staffFullName.trim() || addForm.staffEmail.trim() || addForm.staffPassword
    );
    if (wantsStaffAccount) {
      if (!addForm.staffFullName.trim()) {
        setAddError('Manager full name is required when creating a login account.');
        return;
      }
      if (!addForm.staffEmail.trim() || !addForm.staffEmail.includes('@')) {
        setAddError('Valid manager login email is required.');
        return;
      }
      if (addForm.staffPassword.length < 6) {
        setAddError('Manager login password must be at least 6 characters.');
        return;
      }
    }

    setAddingHospital(true);
    try {
      await api.post('/api/admin/hospitals', {
        name: addForm.name.trim(),
        facilityType: addForm.facilityType,
        parentFacilityId: addForm.parentFacilityId || null,
        acceptsVoluntaryDonors: Boolean(addForm.acceptsVoluntaryDonors),
        dailyDonorCapacity: addForm.acceptsVoluntaryDonors ? Number(addForm.dailyDonorCapacity) || 30 : 0,
        licenseNumber: addForm.licenseNumber.trim(),
        phone: addForm.phone.trim(),
        officialEmail: addForm.email.trim(),
        address: addForm.address.trim() || 'Bahir Dar, Ethiopia',
        latitude: lat,
        longitude: lon,
        ...(wantsStaffAccount
          ? {
              staffFullName: addForm.staffFullName.trim(),
              staffEmail: addForm.staffEmail.trim(),
              staffPassword: addForm.staffPassword
            }
          : {})
      });
      setNotice({
        type: 'success',
        text: `${addForm.facilityType === 'mini_blood_bank' ? 'Mini Blood Bank' : 'Hospital'} "${addForm.name}" created and verified${wantsStaffAccount ? ' with staff login account' : ''}!`
      });
      setIsAddModalOpen(false);
      const central = parentHubOptions.find((h) => (h.facilityType || h.facility_type) === 'central_blood_bank');
      setAddForm({
        name: '',
        facilityType: 'mini_blood_bank',
        parentFacilityId: central?.id || '',
        acceptsVoluntaryDonors: true,
        dailyDonorCapacity: '30',
        licenseNumber: '',
        phone: '',
        email: '',
        address: '',
        latitude: '11.5942',
        longitude: '37.3914',
        staffFullName: '',
        staffEmail: '',
        staffPassword: ''
      });
      fetchVerifiedHospitals();
      fetchParentHubs();
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAddingHospital(false);
    }
  };

  return (
    <div>
      {/* ─────────────────────────────────────────────────────────────
          1. HEADER & SUB-TABS
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-page-header">
        <div className="admin-page-title-group">
          <h1>Mini Blood Banks &amp; Hospitals Registry</h1>
          <p>Approve branches under the Central Blood Bank, configure voluntary donor hubs, and govern facility status.</p>
        </div>
        <div className="admin-header-actions">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="btn-primary"
          >
            <Plus size={16} /> Add Mini Bank / Hospital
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

      {/* Navigation Sub-Tabs */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid #E2E8F0', marginBottom: '24px' }}>
        <button
          onClick={() => setActiveTab('pending')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            fontSize: '14px',
            fontWeight: 700,
            cursor: 'pointer',
            borderBottom: activeTab === 'pending' ? '2px solid #2563EB' : '2px solid transparent',
            color: activeTab === 'pending' ? '#2563EB' : '#64748B',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Clock size={16} />
          <span>Pending Verification Queue</span>
          {pendingHospitals.length > 0 && (
            <span className="admin-nav-badge">{pendingHospitals.length}</span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('verified')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            fontSize: '14px',
            fontWeight: 700,
            cursor: 'pointer',
            borderBottom: activeTab === 'verified' ? '2px solid #2563EB' : '2px solid transparent',
            color: activeTab === 'verified' ? '#2563EB' : '#64748B',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <ShieldCheck size={16} />
          <span>Verified Network Directory</span>
          <span style={{ fontSize: '11px', color: '#94A3B8' }}>({totalCount})</span>
        </button>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          2. TAB CONTENT: PENDING QUEUE
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'pending' && (
        <div className="admin-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 2px', color: '#0F172A' }}>
                Pending Facility Applications
              </h2>
              <p style={{ fontSize: '12.5px', color: '#64748B', margin: 0 }}>
                Review legal MOH licenses and registrant details before provisioning network nodes.
              </p>
            </div>
            <button
              onClick={fetchPendingHospitals}
              className="btn-secondary btn-sm"
              disabled={loadingPending}
            >
              Refresh Queue
            </button>
          </div>

          {loadingPending ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
              Loading pending verification queue…
            </div>
          ) : pendingHospitals.length === 0 ? (
            <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748B' }}>
              <CheckCircle2 size={40} color="#10B981" style={{ margin: '0 auto 12px' }} />
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0F172A', margin: '0 0 4px' }}>
                All clear! No pending hospital registrations
              </h3>
              <p style={{ fontSize: '13px', margin: 0 }}>
                New facility submissions will appear here for administrative verification.
              </p>
            </div>
          ) : (
            <div className="admin-table-container">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Facility Information</th>
                    <th>MOH License</th>
                    <th>Official Contact</th>
                    <th>Coordinates</th>
                    <th>Registrant</th>
                    <th>Submitted</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingHospitals.map((hospital) => {
                    const isBusy = actionHospitalId === hospital.id;
                    const fType = hospital.facilityType || hospital.facility_type || 'hospital';
                    const lic = hospital.licenseNumber || hospital.license_number || 'Pending verification';
                    const phone = hospital.phone || hospital.contactPhone || hospital.contact_phone;
                    const email = hospital.email || hospital.officialEmail || hospital.official_email;
                    const lat = hospital.latitude ?? hospital.location?.latitude;
                    const lng = hospital.longitude ?? hospital.location?.longitude;
                    const applicantName = hospital.applicant_name || hospital.applicant?.fullName || 'Facility Representative';

                    return (
                      <tr key={hospital.id}>
                        <td>
                          <div style={{ fontWeight: 700, color: '#0F172A' }}>{hospital.name}</div>
                          <div style={{ display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                            <span className={`badge ${fType === 'mini_blood_bank' ? 'badge-blue' : 'badge-emerald'}`}>
                              {fType === 'mini_blood_bank' ? 'Mini Blood Bank' : 'Hospital'}
                            </span>
                            <span className="badge badge-amber">
                              Awaiting MOH Review
                            </span>
                          </div>
                        </td>
                        <td>
                          <code style={{ background: '#F1F5F9', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>
                            {lic}
                          </code>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12px', color: '#475569' }}>
                            {phone && <span><Phone size={11} style={{ display: 'inline', marginRight: 4 }} />{phone}</span>}
                            {email && <span><Mail size={11} style={{ display: 'inline', marginRight: 4 }} />{email}</span>}
                          </div>
                        </td>
                        <td>
                          <span style={{ fontSize: '12px', color: '#64748B' }}>
                            {lat && lng ? `${Number(lat).toFixed(3)}°, ${Number(lng).toFixed(3)}°` : 'Not mapped'}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontSize: '12px' }}>
                            <div style={{ fontWeight: 600 }}>{applicantName}</div>
                            <span style={{ color: '#64748B' }}>{hospital.parentFacilityName || 'Central Blood Bank branch'}</span>
                          </div>
                        </td>
                        <td>
                          <span style={{ fontSize: '12px', color: '#64748B' }}>
                            {new Date(hospital.createdAt || hospital.created_at || hospital.submittedAt || Date.now()).toLocaleDateString()}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '8px' }}>
                            <button
                              onClick={() => handleApprove(hospital)}
                              disabled={isBusy}
                              className="btn-primary btn-sm"
                              style={{ background: '#059669', borderColor: '#059669' }}
                            >
                              <Check size={13} /> {isBusy ? 'Verifying…' : 'Approve'}
                            </button>
                            <button
                              onClick={() => setRejectDialogTarget(hospital)}
                              disabled={isBusy}
                              className="btn-danger btn-sm"
                            >
                              <X size={13} /> Reject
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
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          3. TAB CONTENT: VERIFIED HOSPITALS DIRECTORY
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'verified' && (
        <div className="admin-card">
          {/* Filters Bar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, maxWidth: '500px' }}>
              <div style={{ position: 'relative', width: '100%' }}>
                <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
                <input
                  type="text"
                  placeholder="Search hospitals by name, license..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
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

              <select
                value={facilityTypeFilter}
                onChange={(e) => {
                  setFacilityTypeFilter(e.target.value);
                  setPage(1);
                }}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '13px',
                  backgroundColor: '#FFFFFF',
                  color: '#1E293B'
                }}
              >
                <option value="all">All Facility Types</option>
                <option value="central_blood_bank">Central Blood Bank</option>
                <option value="mini_blood_bank">Mini Blood Banks</option>
                <option value="hospital">Hospitals</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '13px',
                  backgroundColor: '#FFFFFF',
                  color: '#1E293B'
                }}
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="suspended">Suspended Only</option>
              </select>
            </div>

            <div style={{ fontSize: '13px', color: '#64748B' }}>
              Showing {verifiedHospitals.length} of {totalCount} verified facilities
            </div>
          </div>

          {loadingVerified ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
              Loading verified hospital directory…
            </div>
          ) : verifiedHospitals.length === 0 ? (
            <div style={{ padding: '50px 20px', textAlign: 'center', color: '#64748B' }}>
              <p style={{ margin: 0, fontSize: '14px' }}>No verified hospitals matching your filters.</p>
            </div>
          ) : (
            <div className="admin-table-container">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Facility &amp; Branch</th>
                    <th>Status</th>
                    <th>Usable Units</th>
                    <th>Donor Hub</th>
                    <th>Staff Assigned</th>
                    <th>Contact</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {verifiedHospitals.map((hospital) => {
                    const isSuspended = hospital.status === 'suspended';
                    const fType = hospital.facilityType || hospital.facility_type || 'hospital';
                    const typeBadgeCls = fType === 'central_blood_bank' ? 'badge-red' : fType === 'mini_blood_bank' ? 'badge-blue' : 'badge-emerald';
                    const typeLabel = fType === 'central_blood_bank' ? 'Central Bank' : fType === 'mini_blood_bank' ? 'Mini Blood Bank' : 'Hospital';

                    return (
                      <tr key={hospital.id}>
                        <td>
                          <div style={{ fontWeight: 700, color: '#0F172A' }}>{hospital.name}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                            <span className={`badge ${typeBadgeCls}`}>{typeLabel}</span>
                            {hospital.parentFacilityName && (
                              <span style={{ fontSize: '11px', color: '#475569' }}>
                                ↳ {hospital.parentFacilityName}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '11px', color: '#64748B', display: 'block', marginTop: '2px' }}>
                            Lic: {hospital.licenseNumber || hospital.license_number || 'MOH-Verified'}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${isSuspended ? 'badge-slate' : 'badge-emerald'}`}>
                            {isSuspended ? 'Suspended' : 'Active'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Droplet size={14} fill="#EF4444" color="#EF4444" />
                            <strong style={{ fontSize: '14px' }}>{hospital.totalUnits ?? 0}</strong>
                            <span style={{ fontSize: '11px', color: '#64748B' }}>units</span>
                          </div>
                        </td>
                        <td>
                          {hospital.acceptsVoluntaryDonors ? (
                            <span className="badge badge-emerald">
                              Yes ({hospital.dailyDonorCapacity || 30}/day)
                            </span>
                          ) : (
                            <span style={{ fontSize: '12px', color: '#64748B' }}>No</span>
                          )}
                        </td>
                        <td>
                          <span style={{ fontSize: '13px', color: '#1E293B' }}>
                            {hospital.staffCount ?? 0} staff members
                          </span>
                        </td>
                        <td>
                          <div style={{ fontSize: '12px', color: '#475569' }}>
                            {hospital.phone && <div>{hospital.phone}</div>}
                            {hospital.email && <div style={{ color: '#64748B' }}>{hospital.email}</div>}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '8px' }}>
                            <button
                              onClick={() => setDetailDrawerHospital(hospital)}
                              className="btn-secondary btn-sm"
                              title="View inventory breakdown and details"
                            >
                              <Eye size={13} /> View
                            </button>

                            <button
                              onClick={() => setStatusDialogTarget(hospital)}
                              className={`btn-sm ${isSuspended ? 'btn-primary' : 'btn-danger'}`}
                              style={{ minWidth: '85px' }}
                            >
                              {isSuspended ? 'Reactivate' : 'Suspend'}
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

          {/* Pagination Controls */}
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
      )}

      {/* ─────────────────────────────────────────────────────────────
          4. DIALOG: REJECT HOSPITAL APPLICATION
         ───────────────────────────────────────────────────────────── */}
      {rejectDialogTarget && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">Reject Hospital Application</h3>
              <button
                onClick={() => setRejectDialogTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="admin-modal-body">
              <p style={{ fontSize: '13.5px', color: '#475569', margin: '0 0 16px' }}>
                You are about to reject the registration for <strong>{rejectDialogTarget.name}</strong>.
                This decision will be recorded in the regional compliance audit log.
              </p>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#1E293B', marginBottom: '6px' }}>
                Mandatory Rejection Reason *
              </label>
              <textarea
                rows={3}
                placeholder="e.g. Invalid MOH license credentials, duplicate branch registration..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
              />
            </div>
            <div className="admin-modal-footer">
              <button
                onClick={() => setRejectDialogTarget(null)}
                className="btn-secondary"
                disabled={rejecting}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReject}
                className="btn-danger"
                disabled={rejecting || !rejectReason.trim()}
              >
                {rejecting ? 'Rejecting…' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          5. DIALOG: SUSPEND / REACTIVATE HOSPITAL
         ───────────────────────────────────────────────────────────── */}
      {statusDialogTarget && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">
                {statusDialogTarget.status === 'suspended' ? 'Reactivate Hospital' : 'Suspend Hospital'}
              </h3>
              <button
                onClick={() => setStatusDialogTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="admin-modal-body">
              <p style={{ fontSize: '13.5px', color: '#475569', margin: '0 0 16px' }}>
                {statusDialogTarget.status === 'suspended' ? (
                  <>Reactivating <strong>{statusDialogTarget.name}</strong> will restore its ability to dispatch emergencies and supply regional transfer blood.</>
                ) : (
                  <>Suspending <strong>{statusDialogTarget.name}</strong> will prevent it from creating dispatches or being matched as an inter-hospital supply source.</>
                )}
              </p>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#1E293B', marginBottom: '6px' }}>
                Audit Reason (Optional)
              </label>
              <textarea
                rows={2}
                placeholder="Provide reason for this status change..."
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
              />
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
                className={statusDialogTarget.status === 'suspended' ? 'btn-primary' : 'btn-danger'}
                disabled={updatingStatus}
              >
                {updatingStatus ? 'Updating…' : statusDialogTarget.status === 'suspended' ? 'Confirm Reactivation' : 'Confirm Suspension'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          6. MODAL: ADD HOSPITAL MANUALLY
         ───────────────────────────────────────────────────────────── */}
      {isAddModalOpen && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">Provision New Facility Node</h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAddHospitalSubmit}>
              <div className="admin-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {addError && (
                  <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '12.5px' }}>
                    {addError}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Facility Type *
                    </label>
                    <select
                      value={addForm.facilityType}
                      onChange={(e) => {
                        const nextType = e.target.value;
                        const central = parentHubOptions.find((h) => (h.facilityType || h.facility_type) === 'central_blood_bank');
                        setAddForm({
                          ...addForm,
                          facilityType: nextType,
                          acceptsVoluntaryDonors: nextType === 'mini_blood_bank',
                          parentFacilityId: nextType === 'mini_blood_bank' && central ? central.id : addForm.parentFacilityId
                        });
                      }}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', background: '#fff' }}
                    >
                      <option value="mini_blood_bank">Mini Blood Bank Branch</option>
                      <option value="hospital">Hospital / Transfusion Clinic</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Parent Branch
                    </label>
                    <select
                      value={addForm.parentFacilityId}
                      onChange={(e) => setAddForm({ ...addForm, parentFacilityId: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', background: '#fff' }}
                    >
                      <option value="">Central Blood Bank (Default)</option>
                      {parentHubOptions
                        .filter((h) => addForm.facilityType === 'hospital' || (h.facilityType || h.facility_type) === 'central_blood_bank')
                        .map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Facility Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Bahir Dar South Mini Blood Bank"
                    value={addForm.name}
                    onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    MOH License Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. MOH/BD/2026/089"
                    value={addForm.licenseNumber}
                    onChange={(e) => setAddForm({ ...addForm, licenseNumber: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Phone *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="+251582201234"
                      value={addForm.phone}
                      onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Official Email *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="branch@pulselink.org"
                      value={addForm.email}
                      onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: '#F8FAFC' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={addForm.acceptsVoluntaryDonors}
                      onChange={(e) => setAddForm({ ...addForm, acceptsVoluntaryDonors: e.target.checked })}
                    />
                    Accepts Voluntary Blood Donors
                  </label>
                  {addForm.acceptsVoluntaryDonors && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                      Daily Capacity:
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={addForm.dailyDonorCapacity}
                        onChange={(e) => setAddForm({ ...addForm, dailyDonorCapacity: e.target.value })}
                        style={{ width: '68px', padding: '5px 8px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
                      />
                    </label>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Latitude (Bahir Dar: ~11.59)
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      required
                      value={addForm.latitude}
                      onChange={(e) => setAddForm({ ...addForm, latitude: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Longitude (Bahir Dar: ~37.39)
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      required
                      value={addForm.longitude}
                      onChange={(e) => setAddForm({ ...addForm, longitude: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>
                </div>

                <div style={{ padding: '12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: '#F8FAFC', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A' }}>
                    Facility Manager Login Account (Optional)
                  </div>
                  <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                    Provide credentials so this {addForm.facilityType === 'mini_blood_bank' ? 'Mini Blood Bank' : 'Hospital'} can sign in immediately.
                  </div>
                  <input
                    type="text"
                    placeholder="Manager Full Name (e.g. Dr. Hanna Tesfaye)"
                    value={addForm.staffFullName}
                    onChange={(e) => setAddForm({ ...addForm, staffFullName: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', background: '#fff' }}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <input
                      type="email"
                      placeholder="Manager Login Email"
                      value={addForm.staffEmail}
                      onChange={(e) => setAddForm({ ...addForm, staffEmail: e.target.value })}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', background: '#fff' }}
                    />
                    <input
                      type="password"
                      minLength={6}
                      placeholder="Password (min. 6 chars)"
                      value={addForm.staffPassword}
                      onChange={(e) => setAddForm({ ...addForm, staffPassword: e.target.value })}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', background: '#fff' }}
                    />
                  </div>
                </div>

                <div style={{ padding: '10px', borderRadius: '8px', background: '#F1F5F9', fontSize: '12px', color: '#64748B' }}>
                  ℹ Provisioning will automatically initialize inventory rows for all eight blood types (A+, A-, B+, B-, AB+, AB-, O+, O-).
                </div>
              </div>
              <div className="admin-modal-footer">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="btn-secondary"
                  disabled={addingHospital}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={addingHospital}
                >
                  {addingHospital ? 'Provisioning…' : 'Create & Verify Node'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          7. DRAWER: HOSPITAL DETAIL VIEW
         ───────────────────────────────────────────────────────────── */}
      {detailDrawerHospital && (
        <>
          <div className="admin-modal-backdrop" onClick={() => setDetailDrawerHospital(null)} />
          <div className="admin-drawer">
            <div className="admin-drawer-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div className="admin-brand-icon" style={{ width: 34, height: 34, borderRadius: 8 }}>
                  <Building2 size={18} />
                </div>
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: '#0F172A' }}>
                    Hospital Profile
                  </h3>
                  <span className={`badge ${detailDrawerHospital.status === 'suspended' ? 'badge-slate' : 'badge-emerald'}`}>
                    {detailDrawerHospital.status === 'suspended' ? 'Suspended' : 'Operational'}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setDetailDrawerHospital(null)}
                style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="admin-drawer-body">
              <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', margin: '0 0 4px' }}>
                {detailDrawerHospital.name}
              </h2>
              <div style={{ fontSize: '12.5px', color: '#64748B', marginBottom: '20px' }}>
                MOH License: <strong>{detailDrawerHospital.license_number || 'MOH-Verified'}</strong>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px', color: '#475569', marginBottom: '24px' }}>
                {detailDrawerHospital.phone && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Phone size={14} color="#64748B" /> {detailDrawerHospital.phone}
                  </div>
                )}
                {detailDrawerHospital.email && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Mail size={14} color="#64748B" /> {detailDrawerHospital.email}
                  </div>
                )}
                {detailDrawerHospital.latitude && detailDrawerHospital.longitude && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <MapPin size={14} color="#64748B" />
                    {Number(detailDrawerHospital.latitude).toFixed(4)}° N, {Number(detailDrawerHospital.longitude).toFixed(4)}° E
                  </div>
                )}
              </div>

              {/* 8 Blood Type Inventory Breakdown */}
              <div style={{ marginBottom: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <h4 style={{ fontSize: '13.5px', fontWeight: 700, margin: 0, color: '#0F172A' }}>
                    Blood Inventory (Usable Units)
                  </h4>
                  <strong style={{ fontSize: '13px', color: '#2563EB' }}>
                    {detailDrawerHospital.totalUnits ?? 0} total units
                  </strong>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                  {BLOOD_TYPES.map((bt) => {
                    const units = Number(detailDrawerHospital.inventory?.[bt] || 0);
                    const isLow = units <= 2;
                    return (
                      <div
                        key={bt}
                        style={{
                          padding: '10px 8px',
                          borderRadius: '8px',
                          border: `1px solid ${isLow ? '#FECACA' : '#E2E8F0'}`,
                          backgroundColor: isLow ? '#FFF5F5' : '#F8FAFC',
                          textAlign: 'center'
                        }}
                      >
                        <div style={{ fontSize: '12px', fontWeight: 800, color: isLow ? '#DC2626' : '#1E293B' }}>
                          {bt}
                        </div>
                        <div style={{ fontSize: '16px', fontWeight: 800, color: isLow ? '#DC2626' : '#0F172A', marginTop: '2px' }}>
                          {units}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Operations Stats */}
              <div style={{ padding: '16px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12.5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748B' }}>Assigned Staff:</span>
                  <strong>{detailDrawerHospital.staffCount ?? 0} members</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748B' }}>Active Dispatches:</span>
                  <strong>{detailDrawerHospital.activeAlertsCount ?? 0} requests</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748B' }}>Registered Date:</span>
                  <span>{new Date(detailDrawerHospital.created_at).toLocaleDateString()}</span>
                </div>
              </div>

              <div style={{ marginTop: '24px' }}>
                <button
                  onClick={() => {
                    const h = detailDrawerHospital;
                    setDetailDrawerHospital(null);
                    setStatusDialogTarget(h);
                  }}
                  className={`btn-sm ${detailDrawerHospital.status === 'suspended' ? 'btn-primary' : 'btn-danger'}`}
                  style={{ width: '100%', padding: '10px' }}
                >
                  {detailDrawerHospital.status === 'suspended' ? 'Reactivate Hospital' : 'Suspend Hospital Operations'}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
