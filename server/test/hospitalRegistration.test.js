import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const adminId = '99999999-9999-4999-8999-999999999999';
const hospitalId = '77777777-7777-4777-8777-777777777777';
const applicantId = '66666666-6666-4666-8666-666666666666';

let currentRole = 'admin';
let currentUserId = adminId;

test('Remote Hospital Registration & Approval API Suite', async (t) => {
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

  // Mock admin auth user creation
  db.auth.admin = {
    createUser: async ({ email }) => {
      if (email === 'duplicate@hospital.gov.et') {
        const err = new Error('User already registered');
        err.status = 422;
        return { data: null, error: err };
      }
      return {
        data: { user: { id: applicantId, email } },
        error: null
      };
    },
    updateUserById: async () => ({ data: null, error: null }),
    deleteUser: async () => ({ data: null, error: null })
  };

  // Mock database
  db.from = (table) => {
    let eqFilters = {};
    let insertPayload = null;
    let isMutation = false;

    const chain = {
      select() {
        return this;
      },
      eq(col, val) {
        eqFilters[col] = val;
        return this;
      },
      in() {
        return this;
      },
      order() {
        return this;
      },
      update() {
        isMutation = true;
        return this;
      },
      delete() {
        isMutation = true;
        return this;
      },
      insert(payload) {
        insertPayload = payload;
        return {
          select() {
            return {
              single() {
                return Promise.resolve({
                  data: {
                    id: hospitalId,
                    name: insertPayload?.name || 'Hospital A',
                    license_number: insertPayload?.license_number,
                    verified: false
                  },
                  error: null
                });
              }
            };
          }
        };
      },
      upsert() {
        return Promise.resolve({ data: null, error: null });
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return {
            data: {
              id: eqFilters.id || currentUserId,
              full_name: 'System Admin',
              phone_number: '+251911223344',
              role: currentRole
            },
            error: null
          };
        }
        if (table === 'hospitals') {
          if (eqFilters.license_number) {
            if (eqFilters.license_number === 'DUPLICATE-LIC-999') {
              return { data: { id: 'existing-id', license_number: eqFilters.license_number }, error: null };
            }
            return { data: null, error: null };
          }
          if (eqFilters.id) {
            return {
              data: {
                id: eqFilters.id,
                name: 'Hospital A Clinic',
                applicant_user_id: applicantId,
                verified: false
              },
              error: null
            };
          }
          return { data: null, error: null };
        }
        return { data: null, error: null };
      },
      then(resolve) {
        if (isMutation) {
          return resolve({ data: null, error: null });
        }
        if (table === 'hospitals') {
          return resolve({
            data: [
              {
                id: hospitalId,
                name: 'Hospital A Clinic',
                license_number: 'MOH-BD-2026-901',
                official_email: 'info@hospitala.et',
                contact_phone: '+251911234567',
                address: 'Kebele 04, Bahir Dar',
                verified: false,
                applicant_user_id: applicantId,
                created_at: new Date().toISOString(),
                location: 'SRID=4326;POINT(37.3908 11.5936)'
              }
            ],
            error: null
          });
        }
        if (table === 'profiles') {
          return resolve({
            data: [
              {
                id: applicantId,
                full_name: 'Dr. Dawit Alemu',
                phone_number: '+251911234567',
                role: 'pending_staff'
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

  db.rpc = async (name) => {
    if (name === 'approve_hospital_registration') {
      return { data: [{ success: true, message: 'Approved' }], error: null };
    }
    return { data: null, error: null };
  };

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  // 1. POST /api/hospitals/register-remote Tests
  await t.test('POST /api/hospitals/register-remote - 400 when fields missing', async () => {
    const res = await fetch(`${base}/api/hospitals/register-remote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hospitalName: 'Incomplete Clinic' })
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /required/i);
  });

  await t.test('POST /api/hospitals/register-remote - 400 when coordinates outside Ethiopia', async () => {
    const res = await fetch(`${base}/api/hospitals/register-remote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hospitalName: 'Addis Alem Clinic',
        licenseNumber: 'MOH-NEW-001',
        officialEmail: 'info@addisalem.et',
        phone: '+251911234567',
        latitude: 48.8566, // Outside Ethiopia
        longitude: 2.3522,
        adminFullName: 'Dr. Dawit',
        adminEmail: 'dawit@addisalem.et',
        adminPassword: 'Password123'
      })
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /Ethiopian territory/i);
  });

  await t.test('POST /api/hospitals/register-remote - 400 on duplicate license', async () => {
    const res = await fetch(`${base}/api/hospitals/register-remote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hospitalName: 'Duplicate Hospital',
        licenseNumber: 'DUPLICATE-LIC-999',
        officialEmail: 'info@dup.et',
        phone: '+251911234567',
        latitude: 11.5936,
        longitude: 37.3908,
        adminFullName: 'Dr. Dawit',
        adminEmail: 'dawit@dup.et',
        adminPassword: 'Password123'
      })
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /license number already exists/i);
  });

  await t.test('POST /api/hospitals/register-remote - 409 on duplicate user email', async () => {
    const res = await fetch(`${base}/api/hospitals/register-remote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hospitalName: 'Hospital A',
        licenseNumber: 'MOH-UNIQUE-123',
        officialEmail: 'official@hospital.gov.et',
        phone: '+251911234567',
        latitude: 11.5936,
        longitude: 37.3908,
        adminFullName: 'Dr. Dawit',
        adminEmail: 'duplicate@hospital.gov.et',
        adminPassword: 'Password123'
      })
    });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.match(body.error, /already exists/i);
  });

  await t.test('POST /api/hospitals/register-remote - 201 on valid submission', async () => {
    const res = await fetch(`${base}/api/hospitals/register-remote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hospitalName: 'Addis Alem Primary Hospital',
        licenseNumber: 'MOH-ETH-BD-2026-9042',
        officialEmail: 'info@addisalem.et',
        phone: '+251911234567',
        address: 'Kebele 04, Bahir Dar',
        latitude: 11.5936,
        longitude: 37.3908,
        adminFullName: 'Dr. Dawit Alemu',
        adminEmail: 'dawit.admin@addisalem.et',
        adminPassword: 'Password123'
      })
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.hospitalId, hospitalId);
  });

  // 2. GET /api/admin/pending-hospitals Tests
  await t.test('GET /api/admin/pending-hospitals - 401 when unauthenticated', async () => {
    const res = await fetch(`${base}/api/admin/pending-hospitals`);
    assert.equal(res.status, 401);
  });

  await t.test('GET /api/admin/pending-hospitals - 403 when role is hospital_staff', async () => {
    currentRole = 'hospital_staff';
    const res = await fetch(`${base}/api/admin/pending-hospitals`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 403);
  });

  await t.test('GET /api/admin/pending-hospitals - 200 for admin with formatted applications', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/pending-hospitals`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body));
    assert.equal(body.length, 1);
    assert.equal(body[0].licenseNumber, 'MOH-BD-2026-901');
    assert.equal(body[0].applicant.role, 'pending_staff');
    assert.ok(Number.isFinite(body[0].location.distanceKm));
  });

  // 3. POST /api/admin/approve-hospital/:id Tests
  await t.test('POST /api/admin/approve-hospital/:id - 403 for donor role', async () => {
    currentRole = 'donor';
    const res = await fetch(`${base}/api/admin/approve-hospital/${hospitalId}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 403);
  });

  await t.test('POST /api/admin/approve-hospital/:id - 400 on invalid UUID', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/approve-hospital/not-a-uuid`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 400);
  });

  await t.test('POST /api/admin/approve-hospital/:id - 200 on success for admin', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/approve-hospital/${hospitalId}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.hospitalId, hospitalId);
  });

  await t.test('POST /api/hospitals/register-remote - 201 on mini_blood_bank with spaced phone', async () => {
    const res = await fetch(`${base}/api/hospitals/register-remote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hospitalName: 'Tana Mini Blood Bank',
        facilityType: 'mini_blood_bank',
        licenseNumber: 'MOH-MBB-2026-001',
        officialEmail: 'tana@minibank.et',
        phone: '+251 58 220 1234',
        address: 'Kebele 05, Bahir Dar',
        latitude: 11.5936,
        longitude: 37.3908,
        adminFullName: 'Dr. Hanna Tesfaye',
        adminEmail: 'hanna@minibank.et',
        adminPassword: 'Password123'
      })
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.facilityType, 'mini_blood_bank');
  });

  // 4. POST /api/admin/reject-hospital/:id Tests
  await t.test('POST /api/admin/reject-hospital/:id - 200 on rejection for admin', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/reject-hospital/${hospitalId}`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ reason: 'Invalid license' })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
  });
});
