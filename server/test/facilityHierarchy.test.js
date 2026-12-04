import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const centralBankId = '00000000-0000-4000-8000-000000000001';
const miniBankId = '22222222-2222-4222-8222-222222222222';
const hospitalId = '33333333-3333-4333-8333-333333333333';
const adminUserId = '99999999-9999-4999-8999-999999999999';
const miniStaffUserId = '88888888-8888-4888-8888-888888888888';

test('Facility Hierarchy & Extended RBAC Suite', async (t) => {
  let currentUser = { id: adminUserId, role: 'central_admin', hospitalId: centralBankId };
  let lastInsertedHospital = null;
  let lastUpdatedProfile = null;

  const sampleFacilities = [
    {
      id: centralBankId,
      name: 'Amhara Regional Central Blood Bank',
      facility_type: 'central_blood_bank',
      parent_facility_id: null,
      accepts_voluntary_donors: true,
      daily_donor_capacity: 80,
      verified: true,
      status: 'active',
      location: { type: 'Point', coordinates: [37.3908, 11.5936] }
    },
    {
      id: miniBankId,
      name: 'Bahir Dar North Mini Blood Bank',
      facility_type: 'mini_blood_bank',
      parent_facility_id: centralBankId,
      accepts_voluntary_donors: true,
      daily_donor_capacity: 30,
      verified: true,
      status: 'active',
      location: { type: 'Point', coordinates: [37.395, 11.601] }
    },
    {
      id: hospitalId,
      name: 'Felege Hiwot Hospital',
      facility_type: 'hospital',
      parent_facility_id: miniBankId,
      accepts_voluntary_donors: false,
      daily_donor_capacity: 0,
      verified: true,
      status: 'active',
      location: { type: 'Point', coordinates: [37.381, 11.588] }
    }
  ];

  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') return { data: { user: null }, error: { message: 'Invalid' } };
    return { data: { user: { id: currentUser.id, email: 'user@pulselink.org' } }, error: null };
  };

  db.auth.admin = {
    createUser: async ({ email }) => ({
      data: { user: { id: miniStaffUserId, email } },
      error: null
    }),
    deleteUser: async () => ({ data: null, error: null }),
    updateUserById: async () => ({ data: null, error: null })
  };

  db.rpc = async () => ({ data: null, error: { message: 'RPC mocked out' } });

  db.from = (table) => {
    const filters = {};
    let mutationPayload = null;
    const chain = {
      select() { return this; },
      eq(col, val) { filters[col] = val; return this; },
      in() { return this; },
      neq() { return this; },
      gte() { return this; },
      or() { return this; },
      order() { return this; },
      range() { return this; },
      limit() { return this; },
      update(payload) {
        mutationPayload = payload;
        if (table === 'profiles') lastUpdatedProfile = payload;
        return this;
      },
      upsert(payload) {
        mutationPayload = payload;
        return {
          select() {
            return {
              single: async () => ({ data: payload, error: null })
            };
          },
          then(resolve) {
            return resolve({ data: payload, error: null });
          }
        };
      },
      insert(payload) {
        if (table === 'hospitals') lastInsertedHospital = payload;
        return {
          select() {
            return {
              single: async () => ({
                data: {
                  id: miniBankId,
                  name: payload.name,
                  license_number: payload.license_number,
                  facility_type: payload.facility_type,
                  parent_facility_id: payload.parent_facility_id,
                  accepts_voluntary_donors: payload.accepts_voluntary_donors,
                  daily_donor_capacity: payload.daily_donor_capacity,
                  verified: Boolean(payload.verified)
                },
                error: null
              })
            };
          }
        };
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return {
            data: {
              id: currentUser.id,
              full_name: 'Central Admin',
              phone_number: '+251911000001',
              role: currentUser.role,
              hospital_id: currentUser.hospitalId
            },
            error: null
          };
        }
        if (table === 'hospital_staff') {
          return {
            data: { hospital_id: currentUser.hospitalId, staff_role: 'mini_bank_admin' },
            error: null
          };
        }
        if (table === 'hospitals') {
          if (filters.license_number) return { data: null, error: null };
          if (filters.facility_type === 'central_blood_bank') {
            return { data: sampleFacilities[0], error: null };
          }
          if (filters.id) {
            return { data: sampleFacilities.find((f) => f.id === filters.id) || null, error: null };
          }
          return { data: sampleFacilities[0], error: null };
        }
        return { data: null, error: null };
      },
      then(resolve) {
        if (mutationPayload) return resolve({ data: null, error: null });
        if (table === 'hospitals') {
          let rows = [...sampleFacilities];
          if (filters.facility_type) rows = rows.filter((r) => r.facility_type === filters.facility_type);
          if (filters.accepts_voluntary_donors !== undefined) {
            rows = rows.filter((r) => r.accepts_voluntary_donors === filters.accepts_voluntary_donors);
          }
          if (filters.verified !== undefined) rows = rows.filter((r) => r.verified === filters.verified);
          return resolve({ data: rows, count: rows.length, error: null });
        }
        return resolve({ data: [], error: null });
      }
    };
    return chain;
  };

  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(() => server.close());

  await t.test('central_admin can access /api/admin/dashboard-stats with Central Bank & branch counts', async () => {
    currentUser = { id: adminUserId, role: 'central_admin', hospitalId: centralBankId };
    const res = await fetch(`${baseUrl}/api/admin/dashboard-stats`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.centralBank.id, centralBankId);
    assert.equal(body.hospitals.miniBloodBanks, 1);
    assert.equal(body.hospitals.branchHospitals, 1);
  });

  await t.test('GET /api/hospitals filters by facilityType=mini_blood_bank and voluntaryOnly=true', async () => {
    const res = await fetch(`${baseUrl}/api/hospitals?verified=true&facilityType=mini_blood_bank&voluntaryOnly=true`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.length, 1);
    assert.equal(body[0].id, miniBankId);
    assert.equal(body[0].facility_type, 'mini_blood_bank');
  });

  await t.test('POST /api/hospitals/register-remote creates mini_blood_bank linked to Central Blood Bank', async () => {
    lastInsertedHospital = null;
    const res = await fetch(`${baseUrl}/api/hospitals/register-remote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hospitalName: 'Bahir Dar South Mini Blood Bank',
        facilityType: 'mini_blood_bank',
        licenseNumber: 'MOH-MBB-2026-01',
        officialEmail: 'south@pulselink.org',
        phone: '+251582201111',
        latitude: 11.59,
        longitude: 37.39,
        adminFullName: 'Dr. Hanna',
        adminEmail: 'hanna@pulselink.org',
        adminPassword: 'Password123!'
      })
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.facilityType, 'mini_blood_bank');
    assert.equal(body.parentFacilityId, centralBankId);
    assert.equal(lastInsertedHospital.accepts_voluntary_donors, true);
  });

  await t.test('mini_bank_staff can update stock for assigned Mini Blood Bank', async () => {
    currentUser = { id: miniStaffUserId, role: 'mini_bank_staff', hospitalId: miniBankId };
    const res = await fetch(`${baseUrl}/api/hospitals/${miniBankId}/stock`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ bloodType: 'O-', unitsAvailable: 12 })
    });
    assert.equal(res.status, 200);
  });

  await t.test('mini_bank_staff is forbidden from updating another facility stock', async () => {
    currentUser = { id: miniStaffUserId, role: 'mini_bank_staff', hospitalId: miniBankId };
    const res = await fetch(`${baseUrl}/api/hospitals/${hospitalId}/stock`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ bloodType: 'O-', unitsAvailable: 12 })
    });
    assert.equal(res.status, 403);
  });

  await t.test('POST /api/admin/hospitals/:id/approve assigns mini_bank_staff for mini_blood_bank', async () => {
    currentUser = { id: adminUserId, role: 'admin', hospitalId: centralBankId };
    lastUpdatedProfile = null;
    const origFrom = db.from;
    db.from = (table) => {
      const base = origFrom(table);
      if (table === 'hospitals') {
        return {
          ...base,
          async maybeSingle() {
            return {
              data: {
                id: miniBankId,
                name: 'Bahir Dar North Mini Blood Bank',
                applicant_user_id: miniStaffUserId,
                facility_type: 'mini_blood_bank'
              },
              error: null
            };
          }
        };
      }
      return base;
    };

    const res = await fetch(`${baseUrl}/api/admin/hospitals/${miniBankId}/approve`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    });
    db.from = origFrom;
    assert.equal(res.status, 200);
    assert.equal(lastUpdatedProfile.role, 'mini_bank_staff');
  });
});
