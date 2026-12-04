import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  UserPlus,
  Building2,
  Mail,
  Phone,
  Search,
  Filter,
  Shield,
  ShieldCheck,
  Trash2,
  Edit,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  AlertCircle
} from 'lucide-react';
import { api } from '../../lib/api.js';

export default function AdminStaffManagement({ onRefreshStats }) {
  const [staffList, setStaffList] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  // Filters & Search
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all'); // 'all' | 'hospital_staff' | 'pending_staff'
  const [hospitalFilter, setHospitalFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Assign / Reassign Modal State
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignHospitalId, setAssignHospitalId] = useState('');
  const [assignStaffRole, setAssignStaffRole] = useState('Emergency Dispatcher');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState(null);

  // Revoke Staff Modal State
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revoking, setRevoking] = useState(false);

  // Invite Staff Modal State
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    fullName: '',
    email: '',
    hospitalId: '',
    staffRole: 'Emergency Dispatcher'
  });
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState(null);

  // ─────────────────────────────────────────────────────────────
  // Fetch Hospitals for Select Dropdowns
  // ─────────────────────────────────────────────────────────────
  useEffect(() => {
    async function loadHospitals() {
      try {
        const res = await api.get('/api/admin/hospitals?verified=true&limit=100');
        if (res?.data) {
          setHospitals(res.data);
        } else if (Array.isArray(res)) {
          setHospitals(res);
        }
      } catch (err) {
        console.warn('[AdminStaffManagement] Failed to load facilities list:', err.message);
      }
    }
    loadHospitals();
  }, []);

  // ─────────────────────────────────────────────────────────────
  // Fetch Staff List
  // ─────────────────────────────────────────────────────────────
  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams({
        page: String(page),
        limit: '10',
        search: search.trim(),
        role: roleFilter,
        hospitalId: hospitalFilter
      });

      const res = await api.get(`/api/admin/staff?${queryParams.toString()}`);
      if (res?.data) {
        setStaffList(res.data);
        setTotalPages(res.pagination?.pages || 1);
        setTotalCount(res.pagination?.total || 0);
      } else if (Array.isArray(res)) {
        setStaffList(res);
        setTotalCount(res.length);
      }
    } catch (err) {
      console.warn('[AdminStaffManagement] Failed to fetch staff list:', err.message);
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, hospitalFilter]);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  // ─────────────────────────────────────────────────────────────
  // Handlers: Assign / Reassign Staff
  // ─────────────────────────────────────────────────────────────
  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignTarget) return;

    setAssigning(true);
    setAssignError(null);
    try {
      await api.patch(`/api/admin/staff/${assignTarget.userId}/assign`, {
        hospitalId: assignHospitalId || null,
        staffRole: assignStaffRole.trim() || 'Hospital Staff',
        role: 'hospital_staff'
      });
      setNotice({
        type: 'success',
        text: `Staff access updated for ${assignTarget.fullName || assignTarget.email}.`
      });
      setAssignTarget(null);
      fetchStaff();
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setAssignError(err.message);
    } finally {
      setAssigning(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Handlers: Revoke Staff Access
  // ─────────────────────────────────────────────────────────────
  const handleRevokeConfirm = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await api.delete(`/api/admin/staff/${revokeTarget.userId}`);
      setNotice({
        type: 'info',
        text: `Hospital staff access revoked for ${revokeTarget.fullName || revokeTarget.email}.`
      });
      setRevokeTarget(null);
      fetchStaff();
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setNotice({
        type: 'error',
        text: `Revocation failed: ${err.message}`
      });
    } finally {
      setRevoking(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Handlers: Invite Staff Member
  // ─────────────────────────────────────────────────────────────
  const handleInviteSubmit = async (e) => {
    e.preventDefault();
    if (!inviteForm.email.trim()) {
      setInviteError('Staff email address is required.');
      return;
    }

    setInviting(true);
    setInviteError(null);
    try {
      await api.post('/api/admin/staff/invite', {
        email: inviteForm.email.trim(),
        fullName: inviteForm.fullName.trim() || undefined,
        hospitalId: inviteForm.hospitalId || undefined,
        staffRole: inviteForm.staffRole || 'Emergency Dispatcher'
      });
      setNotice({
        type: 'success',
        text: `Staff invitation dispatched to ${inviteForm.email}.`
      });
      setIsInviteModalOpen(false);
      setInviteForm({
        fullName: '',
        email: '',
        hospitalId: '',
        staffRole: 'Emergency Dispatcher'
      });
      fetchStaff();
    } catch (err) {
      setInviteError(err.message);
    } finally {
      setInviting(false);
    }
  };

  return (
    <div>
      {/* ─────────────────────────────────────────────────────────────
          1. HEADER & ACTIONS
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-page-header">
        <div className="admin-page-title-group">
          <h1>Staff & Role Governance</h1>
          <p>Govern clinical dispatch privileges, assign hospital facilities, and onboard medical staff.</p>
        </div>
        <div className="admin-header-actions">
          <button
            onClick={() => setIsInviteModalOpen(true)}
            className="btn-primary"
          >
            <UserPlus size={16} /> Invite Clinical Staff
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
          2. FILTER & SEARCH BAR
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-card" style={{ marginBottom: '20px', padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: '280px', maxWidth: '450px' }}>
            <div style={{ position: 'relative', width: '100%' }}>
              <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
              <input
                type="text"
                placeholder="Search staff by name, email, role..."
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

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                backgroundColor: '#FFFFFF'
              }}
            >
              <option value="all">All Roles</option>
              <option value="hospital_staff">Hospital Staff</option>
              <option value="pending_staff">Pending Staff</option>
              <option value="admin">System Admin</option>
            </select>

            <select
              value={hospitalFilter}
              onChange={(e) => {
                setHospitalFilter(e.target.value);
                setPage(1);
              }}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                backgroundColor: '#FFFFFF',
                maxWidth: '220px'
              }}
            >
              <option value="all">All Hospitals</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>

            <button
              onClick={fetchStaff}
              className="btn-secondary btn-sm"
              disabled={loading}
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          3. STAFF TABLE
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
            Loading staff registry…
          </div>
        ) : staffList.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748B' }}>
            <Users size={36} color="#94A3B8" style={{ margin: '0 auto 10px' }} />
            <p style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>No staff members found matching criteria.</p>
          </div>
        ) : (
          <div className="admin-table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Contact Info</th>
                  <th>System Role</th>
                  <th>Assigned Facility</th>
                  <th>Clinical Position</th>
                  <th>Joined Date</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {staffList.map((member) => {
                  const isAdmin = member.role === 'admin';
                  const isPending = member.role === 'pending_staff';

                  return (
                    <tr key={member.userId}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: '50%',
                              backgroundColor: isAdmin ? '#EF4444' : '#2563EB',
                              color: '#FFFFFF',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '12px',
                              fontWeight: 700,
                              flexShrink: 0
                            }}
                          >
                            {(member.fullName || member.email || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: '#0F172A' }}>
                              {member.fullName || 'Unnamed Staff'}
                            </div>
                            <span style={{ fontSize: '11px', color: '#64748B' }}>
                              ID: {member.userId.slice(0, 8)}…
                            </span>
                          </div>
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12px', color: '#475569' }}>
                          {member.email && (
                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <Mail size={11} color="#64748B" /> {member.email}
                            </span>
                          )}
                          {member.phone && (
                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <Phone size={11} color="#64748B" /> {member.phone}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        {isAdmin ? (
                          <span className="badge badge-red">
                            <Shield size={10} /> System Admin
                          </span>
                        ) : isPending ? (
                          <span className="badge badge-amber">
                            Pending Staff
                          </span>
                        ) : (
                          <span className="badge badge-emerald">
                            <ShieldCheck size={10} /> Hospital Staff
                          </span>
                        )}
                      </td>

                      <td>
                        {member.hospitalName ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, color: '#1E293B' }}>
                            <Building2 size={13} color="#2563EB" />
                            {member.hospitalName}
                          </div>
                        ) : (
                          <span style={{ fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>
                            Unassigned
                          </span>
                        )}
                      </td>

                      <td>
                        <span style={{ fontSize: '12.5px', color: '#475569' }}>
                          {member.staffRole || '—'}
                        </span>
                      </td>

                      <td>
                        <span style={{ fontSize: '12px', color: '#64748B' }}>
                          {member.created_at ? new Date(member.created_at).toLocaleDateString() : '—'}
                        </span>
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        {!isAdmin && (
                          <div style={{ display: 'inline-flex', gap: '8px' }}>
                            <button
                              onClick={() => {
                                setAssignTarget(member);
                                setAssignHospitalId(member.hospitalId || (hospitals[0]?.id || ''));
                                setAssignStaffRole(member.staffRole || 'Emergency Dispatcher');
                                setAssignError(null);
                              }}
                              className="btn-secondary btn-sm"
                              title="Assign or reassign facility"
                            >
                              <Edit size={12} /> {isPending ? 'Approve & Assign' : 'Reassign'}
                            </button>

                            <button
                              onClick={() => setRevokeTarget(member)}
                              className="btn-danger btn-sm"
                              title="Revoke hospital permissions"
                            >
                              <Trash2 size={12} /> Revoke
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
          4. MODAL: ASSIGN / REASSIGN STAFF
         ───────────────────────────────────────────────────────────── */}
      {assignTarget && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">
                {assignTarget.role === 'pending_staff' ? 'Approve & Assign Clinical Staff' : 'Reassign Hospital Staff'}
              </h3>
              <button
                onClick={() => setAssignTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAssignSubmit}>
              <div className="admin-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {assignError && (
                  <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '12.5px' }}>
                    {assignError}
                  </div>
                )}

                <div style={{ padding: '12px', borderRadius: '8px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '13px' }}>
                  <div style={{ fontWeight: 700, color: '#0F172A' }}>{assignTarget.fullName || 'Staff Member'}</div>
                  <div style={{ color: '#64748B', fontSize: '12px' }}>{assignTarget.email}</div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Assigned Hospital Facility *
                  </label>
                  <select
                    value={assignHospitalId}
                    onChange={(e) => setAssignHospitalId(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', backgroundColor: '#FFFFFF' }}
                  >
                    <option value="">Select hospital…</option>
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Staff Role / Clinical Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={assignStaffRole}
                    onChange={(e) => setAssignStaffRole(e.target.value)}
                    placeholder="e.g. Emergency Dispatcher, Head of Blood Bank"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>
              </div>
              <div className="admin-modal-footer">
                <button
                  type="button"
                  onClick={() => setAssignTarget(null)}
                  className="btn-secondary"
                  disabled={assigning}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={assigning}
                >
                  {assigning ? 'Saving…' : 'Save Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          5. MODAL: REVOKE STAFF ACCESS
         ───────────────────────────────────────────────────────────── */}
      {revokeTarget && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">Revoke Hospital Access</h3>
              <button
                onClick={() => setRevokeTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="admin-modal-body">
              <p style={{ fontSize: '13.5px', color: '#475569', margin: '0 0 16px' }}>
                Are you sure you want to revoke hospital access for <strong>{revokeTarget.fullName || revokeTarget.email}</strong>?
                This will unassign them from <strong>{revokeTarget.hospitalName || 'their hospital'}</strong> and remove dispatch privileges.
              </p>
            </div>
            <div className="admin-modal-footer">
              <button
                onClick={() => setRevokeTarget(null)}
                className="btn-secondary"
                disabled={revoking}
              >
                Cancel
              </button>
              <button
                onClick={handleRevokeConfirm}
                className="btn-danger"
                disabled={revoking}
              >
                {revoking ? 'Revoking…' : 'Confirm Revocation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          6. MODAL: INVITE STAFF MEMBER
         ───────────────────────────────────────────────────────────── */}
      {isInviteModalOpen && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal">
            <div className="admin-modal-header">
              <h3 className="admin-modal-title">Invite Clinical Staff Member</h3>
              <button
                onClick={() => setIsInviteModalOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleInviteSubmit}>
              <div className="admin-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {inviteError && (
                  <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '12.5px' }}>
                    {inviteError}
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Full Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Dr. Sara Tesfaye"
                    value={inviteForm.fullName}
                    onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="doctor@felegehiwot.gov.et"
                    value={inviteForm.email}
                    onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Assign to Hospital
                  </label>
                  <select
                    value={inviteForm.hospitalId}
                    onChange={(e) => setInviteForm({ ...inviteForm, hospitalId: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', backgroundColor: '#FFFFFF' }}
                  >
                    <option value="">Unassigned (assign later)</option>
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Position / Role Title
                  </label>
                  <input
                    type="text"
                    value={inviteForm.staffRole}
                    onChange={(e) => setInviteForm({ ...inviteForm, staffRole: e.target.value })}
                    placeholder="e.g. Emergency Dispatcher"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>
              </div>
              <div className="admin-modal-footer">
                <button
                  type="button"
                  onClick={() => setIsInviteModalOpen(false)}
                  className="btn-secondary"
                  disabled={inviting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={inviting}
                >
                  {inviting ? 'Dispatching…' : 'Send Invitation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
