import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const adminId = '99999999-9999-4999-8999-999999999999';
const hospitalId = '22222222-2222-4222-8222-222222222222';
const donorId = '88888888-8888-4888-8888-888888888888';
const alertId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const staffUserId = '11111111-1111-4111-8111-111111111111';

let currentRole = 'admin';
let currentUserId = adminId;

test('Admin Command Center & Governance API Suite', async (t) => {
  // Mock authentication
  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') {
      return { data: { user: null }, error: { message: 'Invalid token' } };
    }
    return {
      data: { user: { id: currentUserId, email: 'admin@pulselink.org' } },
      error: null
    };
  };

  // Mock database table operations
  db.auth.admin = {
    createUser: async ({ email }) => {
      if (email === 'existing@donor.org') {
        const err = new Error('User already registered');
        err.status = 422;
        return { data: null, error: err };
      }
      return { data: { user: { id: '33333333-3333-4333-8333-333333333333', email } }, error: null };
    },
    deleteUser: async () => ({ data: null, error: null })
  };

  db.from = (table) => {
    let eqFilters = {};
    let updatePayload = null;

    const chain = {
      select() { return this; },
      eq(col, val) {
        eqFilters[col] = val;
        return this;
      },
      in() { return this; },
      or() { return this; },
      order() { return this; },
      range() { return this; },
      limit() { return this; },
      gte() { return this; },
      neq() { return this; },
      is() { return this; },
      update(payload) {
        updatePayload = payload;
        return this;
      },
      delete() {
        return Promise.resolve({ data: null, error: null });
      },
      insert(payload) {
        if (table === 'hospitals') {
          return {
            select() {
              return {
                single() {
                  return Promise.resolve({
                    data: {
                      id: hospitalId,
                      name: payload.name,
                      license_number: payload.license_number,
                      verified: true,
                      status: 'active'
                    },
                    error: null
                  });
                }
              };
            }
          };
        }
        return Promise.resolve({ data: payload, error: null });
      },
      upsert() {
        return Promise.resolve({ data: null, error: null });
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return {
            data: {
              id: currentUserId,
              full_name: 'System Admin',
              phone: '+251911000000',
              role: currentRole
            },
            error: null
          };
        }
        if (table === 'hospitals') {
          if (eqFilters.license_number) {
            return { data: null, error: null };
          }
          return {
            data: {
              id: hospitalId,
              name: 'Felege Hiwot Comprehensive Hospital',
              verified: true,
              status: 'active'
            },
            error: null
          };
        }
        if (table === 'donors') {
          return {
            data: {
              id: donorId,
              profile_id: currentUserId,
              status: 'active',
              is_medically_verified: false
            },
            error: null
          };
        }
        if (table === 'emergency_alerts') {
          return {
            data: {
              id: alertId,
              status: 'pending',
              units_needed: 4,
              units_fulfilled: 0
            },
            error: null
          };
        }
        return { data: null, error: null };
      },
      async single() {
        return this.maybeSingle();
      },
      then(resolve) {
        if (table === 'hospitals') {
          return resolve({
            data: [
              {
                id: hospitalId,
                name: 'Felege Hiwot Comprehensive Hospital',
                verified: true,
                status: 'active',
                license_number: 'MOH-BD-001',
                location: { coordinates: [37.3908, 11.5936] }
              }
            ],
            count: 1,
            error: null
          });
        }
        if (table === 'blood_inventory') {
          return resolve({
            data: [
              { hospital_id: hospitalId, blood_type: 'O+', units_available: 28 },
              { hospital_id: hospitalId, blood_type: 'O-', units_available: 4 }
            ],
            error: null
          });
        }
        if (table === 'emergency_alerts') {
          return resolve({
            data: [
              {
                id: alertId,
                hospital_id: hospitalId,
                blood_type: 'O-',
                units_needed: 3,
                units_fulfilled: 0,
                urgency: 'critical',
                status: 'pending',
                created_at: new Date().toISOString()
              }
            ],
            count: 1,
            error: null
          });
        }
        if (table === 'donors') {
          return resolve({
            data: [
              {
                id: donorId,
                profile_id: staffUserId,
                blood_type: 'O+',
                available: true,
                status: 'active',
                is_medically_verified: true,
                last_donation_date: '2026-05-01',
                created_at: new Date().toISOString()
              }
            ],
            count: 1,
            error: null
          });
        }
        if (table === 'hospital_staff') {
          return resolve({
            data: [
              {
                user_id: staffUserId,
                hospital_id: hospitalId,
                staff_role: 'Chief Blood Dispatcher'
              }
            ],
            error: null
          });
        }
        return resolve({ data: [], count: 0, error: null });
      }
    };
    return chain;
  };

  db.rpc = async (name) => {
    if (name === 'assign_hospital_staff') {
      return { data: [{ success: true, message: 'Assigned' }], error: null };
    }
    if (name === 'approve_hospital_registration') {
      return { data: [{ success: true, message: 'Approved' }], error: null };
    }
    return { data: [], error: null };
  };

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
  });

  // 1. Authorization checks
  await t.test('GET /api/admin/dashboard-stats - 401 when unauthenticated', async () => {
    const res = await fetch(`${base}/api/admin/dashboard-stats`);
    assert.equal(res.status, 401);
  });

  await t.test('GET /api/admin/dashboard-stats - 403 when role is donor', async () => {
    currentRole = 'donor';
    const res = await fetch(`${base}/api/admin/dashboard-stats`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 403);
  });

  await t.test('GET /api/admin/dashboard-stats - 403 when role is hospital_staff', async () => {
    currentRole = 'hospital_staff';
    const res = await fetch(`${base}/api/admin/dashboard-stats`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 403);
  });

  // 2. Command Center KPI aggregation
  await t.test('GET /api/admin/dashboard-stats - 200 for admin with real aggregate metrics', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/dashboard-stats`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.hospitals);
    assert.equal(typeof data.hospitals.verified, 'number');
    assert.ok(data.reserves);
    assert.ok(Array.isArray(data.reserves.byGroup));
    assert.equal(data.reserves.byGroup.length, 8);
    assert.ok(data.donors);
    assert.equal(typeof data.donors.registered, 'number');
    assert.ok(data.dispatches);
    assert.ok(data.generatedAt);
  });

  // 3. Hospital Registry & Provisioning
  await t.test('GET /api/admin/hospitals - 200 with paginated hospital records', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/hospitals?page=1&limit=10`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.data));
    assert.ok(data.pagination);
    assert.equal(data.pagination.page, 1);
  });

  await t.test('POST /api/admin/hospitals - 400 when missing required fields', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/hospitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ name: '' })
    });
    assert.equal(res.status, 400);
  });

  await t.test('POST /api/admin/hospitals - 400 when coordinates outside Ethiopia', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/hospitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        name: 'Test Hospital',
        licenseNumber: 'MOH-TEST-001',
        officialEmail: 'test@hosp.gov.et',
        phone: '+251911223344',
        latitude: 55.0, // Invalid: outside Ethiopian territory
        longitude: 37.0
      })
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error.includes('Ethiopian'));
  });

  await t.test('POST /api/admin/hospitals - 201 on valid hospital provisioning', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/hospitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        name: 'Bahir Dar General Hospital',
        licenseNumber: 'MOH-BD-2026-999',
        officialEmail: 'info@bdgeneral.gov.et',
        phone: '+251918776655',
        latitude: 11.594,
        longitude: 37.388
      })
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.hospital.id);
  });

  await t.test('PATCH /api/admin/hospitals/:id/status - Updates facility status to suspended', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/hospitals/${hospitalId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ status: 'suspended', reason: 'Annual MOH compliance audit pending' })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
  });

  // 4. Donor Directory & Medical Compliance
  await t.test('GET /api/admin/donors - 200 with paginated donor records', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/donors?page=1&limit=10`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.data));
    assert.ok(data.pagination);
  });

  await t.test('PATCH /api/admin/donors/:id/status - Updates medical verification and account status', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/donors/${donorId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ isMedicallyVerified: true, status: 'active' })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
  });

  // 5. Emergency Alerts Audit & Clinical Override
  await t.test('GET /api/admin/alerts - 200 with live audit dispatches', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/alerts?page=1&limit=10`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.data));
    assert.ok(data.pagination);
  });

  await t.test('PATCH /api/admin/alerts/:id/override - 400 when missing override reason', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/alerts/${alertId}/override`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ status: 'cancelled' })
    });
    assert.equal(res.status, 400);
  });

  await t.test('PATCH /api/admin/alerts/:id/override - 200 on audited override', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/alerts/${alertId}/override`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ status: 'cancelled', reason: 'Patient transferred to specialized trauma unit' })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
  });

  await t.test('POST /api/admin/hospitals - 201 provisions Mini Blood Bank with manager login account', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/hospitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        name: 'South Bahir Dar Mini Blood Bank',
        facilityType: 'mini_blood_bank',
        licenseNumber: 'MOH-MBB-2026-77',
        officialEmail: 'south@minibank.et',
        phone: '+251 58 220 9988',
        latitude: 11.58,
        longitude: 37.39,
        staffFullName: 'Dr. Selam Kebede',
        staffEmail: 'selam@minibank.et',
        staffPassword: 'Password123'
      })
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.staffAccount.email, 'selam@minibank.et');
    assert.equal(data.staffAccount.role, 'mini_bank_staff');
  });

  await t.test('POST /api/admin/donors - 403 for non-admin', async () => {
    currentRole = 'donor';
    const res = await fetch(`${base}/api/admin/donors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        fullName: 'Test Donor',
        email: 'donor@example.com',
        password: 'Password123',
        phone: '+251911223344',
        bloodType: 'O+'
      })
    });
    assert.equal(res.status, 403);
  });

  await t.test('POST /api/admin/donors - 201 registers donor from admin dashboard', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/donors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        fullName: 'Birtukan Tadesse',
        email: 'birtukan@donor.org',
        password: 'Password123',
        phone: '+251 911 223 344',
        bloodType: 'A+',
        isMedicallyVerified: true
      })
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.donor.bloodType, 'A+');
    assert.equal(data.donor.phoneNumber, '+251911223344');
  });

  // 6. Global Quick Search
  await t.test('GET /api/admin/search - 200 returns structured matches', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/search?q=Felege`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.hospitals));
    assert.ok(Array.isArray(data.staff));
    assert.ok(Array.isArray(data.donors));
    assert.ok(Array.isArray(data.alerts));
  });
});
