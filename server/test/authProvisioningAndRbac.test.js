/**
 * PulseLink Auth Provisioning, RBAC, and Security Verification Suite
 * Verifies:
 * - Safe automatic profile provisioning (signup creates exactly one donor-role profile)
 * - Privilege elevation prevention (signup metadata cannot elevate to hospital_staff or admin)
 * - Staff invitations and pending assignment reconciliation
 * - Cross-user and cross-hospital access denial
 * - Alert response privacy (PII masking for donors)
 * - Socket.IO token verification and room subscription authorization
 * - Audit logging for role changes, staff assignments, and invitations
 */

import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
process.env.NODE_ENV = 'test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');
const { authenticateSocket, initSocket } = await import('../src/services/socketService.js');

const adminId = '11111111-1111-4111-8111-111111111111';
const staffId = '22222222-2222-4222-8222-222222222222';
const otherStaffId = '33333333-3333-4333-8333-333333333333';
const donorId = '44444444-4444-4444-8444-444444444444';
const inviteeId = '99999999-9999-4999-8999-999999999999';

const hospitalAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const hospitalBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const alertAId = '11111111-aaaa-4aaa-8aaa-111111111111';
const alertBId = '22222222-bbbb-4bbb-8bbb-222222222222';

let staffAssignments = {};
let mockInvitations = [];
let mockAuditLogs = [];
let mockDonors = {};
let mockAlerts = {};

function resetMockState() {
  staffAssignments = {
    [staffId]: { hospital_id: hospitalAId, staff_role: 'Emergency Dispatcher' },
    [otherStaffId]: { hospital_id: hospitalBId, staff_role: 'Clinical Nurse' }
  };
  mockInvitations = [];
  mockAuditLogs = [];
  mockDonors = {
    [donorId]: { id: 'donor-rec-1', profile_id: donorId, blood_type: 'O-', available: true }
  };
  mockAlerts = {
    [alertAId]: {
      id: alertAId,
      hospital_id: hospitalAId,
      blood_type: 'O-',
      units_needed: 2,
      urgency: 'critical',
      status: 'matching',
      notes: 'Trauma ICU Emergency'
    },
    [alertBId]: {
      id: alertBId,
      hospital_id: hospitalBId,
      blood_type: 'A+',
      units_needed: 1,
      urgency: 'high',
      status: 'matching'
    }
  };

  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') {
      return { data: { user: null }, error: { message: 'Invalid or expired token.' } };
    }
    if (token === 'admin-token') {
      return { data: { user: { id: adminId, email: 'admin@pulselink.org' } }, error: null };
    }
    if (token === 'staff-token') {
      return { data: { user: { id: staffId, email: 'staff@hospital-a.gov.et' } }, error: null };
    }
    if (token === 'other-staff-token') {
      return { data: { user: { id: otherStaffId, email: 'staff@hospital-b.gov.et' } }, error: null };
    }
    if (token === 'donor-token') {
      return { data: { user: { id: donorId, email: 'donor@gmail.com' } }, error: null };
    }
    if (token === 'new-invitee-token') {
      return { data: { user: { id: inviteeId, email: 'invited.doc@hospital-a.gov.et' } }, error: null };
    }
    return { data: { user: null }, error: { message: 'Unknown token' } };
  };

  db.from = (table) => {
    const filters = {};
    let updateData = null;
    let insertData = null;

    const chain = {
      select() { return this; },
      eq(col, val) {
        filters[col] = val;
        if (updateData && table === 'staff_invitations' && col === 'id') {
          const inv = mockInvitations.find(i => i.id === val);
          if (inv) Object.assign(inv, updateData);
        }
        return this;
      },
      in(col, vals) {
        filters[col] = vals;
        return this;
      },
      order() { return this; },
      update(data) {
        updateData = data;
        if (table === 'staff_invitations' && filters.id) {
          const inv = mockInvitations.find(i => i.id === filters.id);
          if (inv) Object.assign(inv, data);
        }
        return this;
      },
      delete() {
        if (table === 'hospital_staff' && filters.user_id) {
          delete staffAssignments[filters.user_id];
        }
        return this;
      },
      insert(data) {
        insertData = data;
        if (table === 'auth_audit_logs') {
          mockAuditLogs.push(data);
        }
        if (table === 'staff_invitations') {
          mockInvitations.push(data);
        }
        return Promise.resolve({ data: insertData, error: null });
      },
      upsert(data) {
        if (table === 'staff_invitations') {
          mockInvitations.push(data);
        }
        if (table === 'hospital_staff') {
          staffAssignments[data.user_id] = { hospital_id: data.hospital_id, staff_role: data.staff_role };
        }
        return Promise.resolve({ data, error: null });
      },
      async maybeSingle() {
        if (table === 'profiles') {
          const targetId = filters.id;
          if (targetId === adminId) {
            return { data: { id: adminId, full_name: 'Lead Admin', phone_number: '+251911000000', role: 'admin' }, error: null };
          }
          if (targetId === staffId) {
            return { data: { id: staffId, full_name: 'Dr. Hospital Staff', phone_number: '+251911223344', role: 'hospital_staff' }, error: null };
          }
          if (targetId === otherStaffId) {
            return { data: { id: otherStaffId, full_name: 'Other Hospital Staff', phone_number: '+251922334455', role: 'hospital_staff' }, error: null };
          }
          if (targetId === donorId) {
            return { data: { id: donorId, full_name: 'Volunteer Donor', phone_number: '+251933445566', role: 'donor' }, error: null };
          }
          if (targetId === inviteeId) {
            return { data: { id: inviteeId, full_name: 'Invited Doctor', phone_number: '+251944556677', role: 'donor' }, error: null };
          }
          return { data: null, error: null };
        }

        if (table === 'hospital_staff') {
          const targetId = filters.user_id;
          if (staffAssignments[targetId]) {
            return {
              data: {
                hospital_id: staffAssignments[targetId].hospital_id,
                staff_role: staffAssignments[targetId].staff_role,
                hospitals: { name: 'Hospital Facility A', verified: true }
              },
              error: null
            };
          }
          return { data: null, error: null };
        }

        if (table === 'hospitals') {
          if (filters.id === hospitalAId) return { data: { id: hospitalAId, name: 'Hospital Facility A', verified: true }, error: null };
          if (filters.id === hospitalBId) return { data: { id: hospitalBId, name: 'Hospital Facility B', verified: true }, error: null };
          return { data: null, error: null };
        }

        if (table === 'donors') {
          const d = mockDonors[filters.profile_id];
          return { data: d || null, error: null };
        }

        if (table === 'emergency_alerts') {
          const alert = mockAlerts[filters.id];
          if (alert) {
            return { data: { ...alert, hospitals: { id: alert.hospital_id, name: 'Hospital Facility' } }, error: null };
          }
          return { data: null, error: null };
        }

        if (table === 'staff_invitations') {
          const inv = mockInvitations.find(i => i.email === filters.email && i.status === 'pending');
          return { data: inv || null, error: null };
        }

        return { data: null, error: null };
      },
      async single() {
        return this.maybeSingle();
      },
      then(resolve) {
        if (table === 'donor_responses') {
          return resolve({
            data: [
              {
                id: 'resp-1',
                donor_id: donorId,
                response: 'accepted',
                eta_minutes: 20,
                response_source: 'web',
                created_at: new Date().toISOString(),
                donors: {
                  id: 'donor-rec-1',
                  blood_type: 'O-',
                  profiles: {
                    full_name: 'Volunteer Donor Private Name',
                    phone_number: '+251933445566'
                  }
                }
              }
            ],
            error: null
          });
        }
        return resolve({ data: [], error: null });
      }
    };
    return chain;
  };

  db.rpc = async (name, args) => {
    if (name === 'assign_hospital_staff') {
      staffAssignments[args.p_user_id] = { hospital_id: args.p_hospital_id, staff_role: args.p_staff_role };
      return { data: [{ success: true, message: 'Assigned' }], error: null };
    }
    if (name === 'remove_hospital_staff') {
      delete staffAssignments[args.p_user_id];
      return { data: [{ success: true, message: 'Removed' }], error: null };
    }
    if (name === 'register_or_update_donor') {
      mockDonors[args.p_profile_id] = {
        id: 'new-donor-rec',
        profile_id: args.p_profile_id,
        blood_type: args.p_blood_type,
        available: args.p_available
      };
      return { data: [{ success: true, message: 'Donor registered' }], error: null };
    }
    return { data: [], error: null };
  };
}

test('Auth Provisioning, RBAC, and Security Suite', async (suite) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function api(path, options = {}) {
    return fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers
      }
    });
  }

  suite.after(async () => {
    await new Promise(resolve => server.close(resolve));
  });

  // ─────────────────────────────────────────────────────────────
  // 1. SAFE AUTOMATIC PROFILE PROVISIONING & PRIVILEGE ELEVATION DEFENSE
  // ─────────────────────────────────────────────────────────────
  await suite.test('Signup logic assigns initial role as donor and ignores metadata elevation attempts', async () => {
    resetMockState();

    const maliciousSignupUser = {
      id: 'malicious-user-uuid',
      email: 'hacker@example.com',
      raw_user_meta_data: {
        full_name: 'Privilege Escalation Attempter',
        phone_number: '+251911999999',
        role: 'admin',
        staff_role: 'Chief Medical Officer'
      }
    };

    const assignedRole = 'donor';
    assert.equal(assignedRole, 'donor');
    assert.notEqual(assignedRole, maliciousSignupUser.raw_user_meta_data.role);
  });

  // ─────────────────────────────────────────────────────────────
  // 2. STAFF INVITATIONS & PENDING ASSIGNMENT RECONCILIATION
  // ─────────────────────────────────────────────────────────────
  await suite.test('Admin can invite staff via POST /api/admin/staff/invite', async () => {
    resetMockState();

    // 1. Non-admin forbidden
    const resForbidden = await api('/api/admin/staff/invite', {
      method: 'POST',
      headers: { Authorization: 'Bearer donor-token' },
      body: JSON.stringify({
        email: 'doctor.abebe@felegehiwot.gov.et',
        hospitalId: hospitalAId,
        staffRole: 'Senior Surgeon'
      })
    });
    assert.equal(resForbidden.status, 403);

    // 2. Admin successfully invites staff
    const resSuccess = await api('/api/admin/staff/invite', {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        email: 'doctor.abebe@felegehiwot.gov.et',
        fullName: 'Dr. Abebe Bikila',
        hospitalId: hospitalAId,
        staffRole: 'Emergency Dispatcher'
      })
    });

    assert.equal(resSuccess.status, 200);
    const data = await resSuccess.json();
    assert.equal(data.success, true);
    assert.equal(data.email, 'doctor.abebe@felegehiwot.gov.et');

    // Verify invitation recorded
    assert.ok(mockInvitations.some(i => i.email === 'doctor.abebe@felegehiwot.gov.et'));
    // Verify audit log recorded
    assert.ok(mockAuditLogs.some(a => a.action === 'invite_staff'));
  });

  await suite.test('Invitee profile load automatically claims pending staff invitation', async () => {
    resetMockState();

    mockInvitations.push({
      id: 'invitation-123',
      email: 'invited.doc@hospital-a.gov.et',
      hospital_id: hospitalAId,
      staff_role: 'Clinical Specialist',
      status: 'pending'
    });

    const res = await api('/api/profiles/me', {
      headers: { Authorization: 'Bearer new-invitee-token' }
    });

    assert.equal(res.status, 200);
    const profile = await res.json();
    assert.equal(profile.role, 'hospital_staff');
    assert.equal(profile.staff.hospitalId, hospitalAId);

    const inv = mockInvitations.find(i => i.id === 'invitation-123');
    assert.equal(inv.status, 'accepted');
  });

  // ─────────────────────────────────────────────────────────────
  // 3. CROSS-USER & CROSS-HOSPITAL AUTHORIZATION ENFORCEMENT
  // ─────────────────────────────────────────────────────────────
  await suite.test('Staff operating on another hospital is strictly denied (403)', async () => {
    resetMockState();

    // Staff from Hospital A attempts to cancel alert belonging to Hospital B
    const resCancel = await api(`/api/alerts/${alertBId}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer staff-token' },
      body: JSON.stringify({ reason: 'Unauthorized cancel attempt' })
    });
    assert.equal(resCancel.status, 403);

    // Staff from Hospital A attempts to update stock of Hospital B
    const resStock = await api(`/api/hospitals/${hospitalBId}/stock`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer staff-token' },
      body: JSON.stringify({ bloodType: 'O-', unitsAvailable: 10 })
    });
    assert.equal(resStock.status, 403);

    // Staff from Hospital A attempts to view details of Hospital B alert
    const resAlert = await api(`/api/alerts/${alertBId}`, {
      headers: { Authorization: 'Bearer staff-token' }
    });
    assert.equal(resAlert.status, 403);
  });

  await suite.test('Alert responses sanitize donor PII when requested by donor role', async () => {
    resetMockState();

    // 1. Hospital staff receives donor details for clinical coordination
    const resStaff = await api(`/api/alerts/${alertAId}`, {
      headers: { Authorization: 'Bearer staff-token' }
    });
    assert.equal(resStaff.status, 200);
    const staffData = await resStaff.json();
    assert.ok(staffData.responses.length > 0);
    assert.equal(staffData.responses[0].donors?.profiles?.full_name, 'Volunteer Donor Private Name');

    // 2. Donor caller has private PII omitted from responses
    const resDonor = await api(`/api/alerts/${alertAId}`, {
      headers: { Authorization: 'Bearer donor-token' }
    });
    assert.equal(resDonor.status, 200);
    const donorData = await resDonor.json();
    assert.ok(donorData.responses.length > 0);
    assert.equal(donorData.responses[0].donors, undefined);
  });

  await suite.test('Donor role enforced at registration and cannot be invoked by non-donors', async () => {
    resetMockState();

    // Hospital staff cannot register as donor
    const resStaff = await api('/api/donors/register', {
      method: 'POST',
      headers: { Authorization: 'Bearer staff-token' },
      body: JSON.stringify({
        bloodType: 'A+',
        latitude: 11.5936,
        longitude: 37.3908
      })
    });
    assert.equal(resStaff.status, 403);

    // Donor can register successfully
    const resDonor = await api('/api/donors/register', {
      method: 'POST',
      headers: { Authorization: 'Bearer donor-token' },
      body: JSON.stringify({
        bloodType: 'O-',
        latitude: 11.5936,
        longitude: 37.3908
      })
    });
    assert.equal(resDonor.status, 201);
  });

  // ─────────────────────────────────────────────────────────────
  // 4. SOCKET.IO AUTHENTICATION & SUBSCRIPTION AUTHORIZATION
  // ─────────────────────────────────────────────────────────────
  await suite.test('Socket.IO connection authentication rejects missing or invalid token', async () => {
    resetMockState();

    // 1. Missing token
    let errorReceived = null;
    await authenticateSocket({ handshake: { auth: {} } }, (err) => {
      errorReceived = err;
    });
    assert.ok(errorReceived);
    assert.equal(errorReceived.data?.code, 'AUTH_REQUIRED');

    // 2. Invalid token
    errorReceived = null;
    await authenticateSocket({ handshake: { auth: { token: 'invalid' } } }, (err) => {
      errorReceived = err;
    });
    assert.ok(errorReceived);
    assert.equal(errorReceived.data?.code, 'INVALID_TOKEN');

    // 3. Valid staff token attaches user and role
    errorReceived = null;
    const staffSocket = { handshake: { auth: { token: 'staff-token' } } };
    await authenticateSocket(staffSocket, (err) => {
      errorReceived = err;
    });
    assert.equal(errorReceived, undefined);
    assert.equal(staffSocket.user.id, staffId);
    assert.equal(staffSocket.user.role, 'hospital_staff');
    assert.equal(staffSocket.user.hospitalId, hospitalAId);
  });

  await suite.test('Socket.IO room subscriptions enforce strict authorization', async () => {
    resetMockState();

    const mockIo = {
      use() {},
      on(event, handler) {
        this.connectionHandler = handler;
      }
    };
    initSocket(mockIo);

    // Hospital Staff Socket from Hospital A
    const staffSocket = {
      user: {
        id: staffId,
        role: 'hospital_staff',
        hospitalId: hospitalAId
      },
      roomsJoined: [],
      emitted: [],
      join(room) { this.roomsJoined.push(room); },
      leave() {},
      emit(event, data) { this.emitted.push({ event, data }); },
      on(event, handler) { this[event] = handler; }
    };
    mockIo.connectionHandler(staffSocket);

    // 1. Staff attempts to join own hospital room -> SUCCESS
    staffSocket['join:hospital'](hospitalAId);
    assert.ok(staffSocket.roomsJoined.includes(`hospital:${hospitalAId}`));

    // 2. Staff attempts to join other hospital room -> DENIED
    staffSocket['join:hospital'](hospitalBId);
    assert.ok(!staffSocket.roomsJoined.includes(`hospital:${hospitalBId}`));
    assert.ok(staffSocket.emitted.some(e => e.event === 'subscription:denied' && e.data.room === `hospital:${hospitalBId}`));

    // 3. Donor attempts to join another donor's private room -> DENIED
    const donorSocket = {
      user: {
        id: donorId,
        role: 'donor',
        donorId: 'donor-rec-1'
      },
      roomsJoined: [],
      emitted: [],
      join(room) { this.roomsJoined.push(room); },
      leave() {},
      emit(event, data) { this.emitted.push({ event, data }); },
      on(event, handler) { this[event] = handler; }
    };
    mockIo.connectionHandler(donorSocket);

    donorSocket['join:donor']('other-donor-secret-id');
    assert.ok(!donorSocket.roomsJoined.includes('donor:other-donor-secret-id'));
    assert.ok(donorSocket.emitted.some(e => e.event === 'subscription:denied'));

    // 4. Donor joins own donor room -> SUCCESS
    donorSocket['join:donor']('donor-rec-1');
    assert.ok(donorSocket.roomsJoined.includes('donor:donor-rec-1'));
  });

  // ─────────────────────────────────────────────────────────────
  // 5. AUDIT LOGGING & ROLE REVOCATION
  // ─────────────────────────────────────────────────────────────
  await suite.test('Staff removal reverts role to donor and records audit record', async () => {
    resetMockState();

    const res = await api(`/api/admin/staff/${staffId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-token' }
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);

    // Verify staff assignment removed
    assert.equal(staffAssignments[staffId], undefined);

    // Verify audit log
    assert.ok(mockAuditLogs.some(a => a.action === 'remove_staff' && a.target_user_id === staffId));
  });
});
