import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const staffUserId = '11111111-1111-4111-8111-111111111111';
const adminUserId = '22222222-2222-4222-8222-222222222222';
const donorUserId = '33333333-3333-4333-8333-333333333333';

const assignedHospitalId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherHospitalId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let currentRole = 'hospital_staff';
let currentUserId = staffUserId;
let currentHospitalId = assignedHospitalId;
let mockHospitals = {};
let mockInventory = {};
let rpcHandler = null;

function resetMocks() {
  currentRole = 'hospital_staff';
  currentUserId = staffUserId;
  currentHospitalId = assignedHospitalId;
  mockHospitals = {
    [assignedHospitalId]: { id: assignedHospitalId, name: 'Assigned General Hospital' },
    [otherHospitalId]: { id: otherHospitalId, name: 'Other Referral Hospital' }
  };
  mockInventory = {
    [assignedHospitalId]: [
      { id: '1', hospital_id: assignedHospitalId, blood_type: 'A+', units_available: 10, last_updated: '2026-11-02T10:00:00Z' },
      { id: '2', hospital_id: assignedHospitalId, blood_type: 'O-', units_available: 4, last_updated: '2026-11-02T12:00:00Z' }
    ],
    [otherHospitalId]: []
  };
  rpcHandler = null;

  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid-token') {
      return { data: { user: null }, error: { message: 'Invalid token' } };
    }
    return { data: { user: { id: currentUserId, email: 'user@test.org' } }, error: null };
  };

  db.from = (table) => {
    const filters = [];
    let upsertPayload = null;
    let insertPayload = null;
    let isSingle = false;

    const query = {
      select() { return this; },
      eq(column, value) {
        filters.push({ column, value });
        return this;
      },
      maybeSingle() {
        isSingle = true;
        return this;
      },
      single() {
        isSingle = true;
        return this;
      },
      upsert(payload) {
        upsertPayload = payload;
        return this;
      },
      insert(payload) {
        insertPayload = payload;
        return this;
      },
      then(resolve, reject) {
        try {
          if (table === 'profiles') {
            const idFilter = filters.find(f => f.column === 'id');
            const uid = idFilter ? idFilter.value : currentUserId;
            return Promise.resolve({
              data: { id: uid, full_name: 'Test Staff', phone: '+251911000000', role: currentRole },
              error: null
            }).then(resolve, reject);
          }

          if (table === 'emergency_alerts') {
            return Promise.resolve({
              data: { id: 'alert-1234-5678-9012', ...insertPayload },
              error: null
            }).then(resolve, reject);
          }

          if (table === 'hospital_staff') {
            return Promise.resolve({
              data: currentRole === 'hospital_staff' ? { hospital_id: currentHospitalId, staff_role: 'lead' } : null,
              error: null
            }).then(resolve, reject);
          }

          if (table === 'hospitals') {
            const idFilter = filters.find(f => f.column === 'id');
            const hospital = idFilter ? mockHospitals[idFilter.value] : null;
            return Promise.resolve({
              data: hospital || null,
              error: null
            }).then(resolve, reject);
          }

          if (table === 'blood_inventory') {
            if (upsertPayload) {
              const rows = Array.isArray(upsertPayload) ? upsertPayload : [upsertPayload];
              const result = rows.map((r, idx) => ({
                id: `inv-${Date.now()}-${idx}`,
                hospital_id: r.hospital_id,
                blood_type: r.blood_type,
                units_available: r.units_available,
                last_updated: r.last_updated
              }));
              return Promise.resolve({
                data: isSingle ? result[0] : result,
                error: null
              }).then(resolve, reject);
            }

            const idFilter = filters.find(f => f.column === 'hospital_id');
            const records = idFilter ? (mockInventory[idFilter.value] || []) : [];
            return Promise.resolve({
              data: records,
              error: null
            }).then(resolve, reject);
          }

          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        } catch (err) {
          return Promise.reject(err).then(resolve, reject);
        }
      }
    };
    return query;
  };

  db.rpc = async (name, args) => {
    if (rpcHandler) return rpcHandler(name, args);
    return { data: [], error: null };
  };
}

test('Hospital Stock & Inventory Management - Suite', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function apiRequest(path, method = 'GET', body = undefined, token = undefined) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const opts = { method, headers };
    if (body !== undefined) {
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(base + path, opts);
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, body: json };
  }

  try {
    await t.test('GET /api/hospitals/:id/stock - Public read with 8 standard blood types default to 0', async () => {
      resetMocks();
      // Unauthenticated public request
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'GET');
      assert.equal(res.status, 200);
      assert.equal(res.body.hospitalId, assignedHospitalId);
      assert.deepEqual(res.body.inventory, {
        'A+': 10,
        'A-': 0,
        'B+': 0,
        'B-': 0,
        'AB+': 0,
        'AB-': 0,
        'O+': 0,
        'O-': 4
      });
      assert.equal(res.body.lastUpdated, '2026-11-02T12:00:00Z');
    });

    await t.test('GET /api/hospitals/:id/stock - Authenticated read works identically', async () => {
      resetMocks();
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'GET', undefined, 'valid-token');
      assert.equal(res.status, 200);
      assert.equal(res.body.hospitalId, assignedHospitalId);
      assert.equal(res.body.inventory['A+'], 10);
      assert.equal(res.body.inventory['O-'], 4);
      assert.equal(res.body.inventory['B+'], 0);
    });

    await t.test('GET /api/hospitals/:id/stock - Invalid UUID returns 400', async () => {
      resetMocks();
      const res = await apiRequest('/api/hospitals/not-a-uuid/stock', 'GET');
      assert.equal(res.status, 400);
      assert.match(res.body.error, /UUID/i);
    });

    await t.test('GET /api/hospitals/:id/stock - Non-existent hospital returns 404', async () => {
      resetMocks();
      const unknownId = '99999999-9999-4999-8999-999999999999';
      const res = await apiRequest(`/api/hospitals/${unknownId}/stock`, 'GET');
      assert.equal(res.status, 404);
      assert.equal(res.body.error, 'Hospital not found.');
    });

    await t.test('PUT /api/hospitals/:id/stock - Requires authentication (401)', async () => {
      resetMocks();
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'PUT', {
        bloodType: 'A+',
        unitsAvailable: 20
      });
      assert.equal(res.status, 401);
    });

    await t.test('PUT /api/hospitals/:id/stock - Forbidden for role donor (403)', async () => {
      resetMocks();
      currentRole = 'donor';
      currentUserId = donorUserId;
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'PUT', {
        bloodType: 'A+',
        unitsAvailable: 20
      }, 'valid-token');
      assert.equal(res.status, 403);
      assert.match(res.body.error, /Forbidden/);
    });

    await t.test('PUT /api/hospitals/:id/stock - Enforces hospital_staff ownership (403)', async () => {
      resetMocks();
      currentRole = 'hospital_staff';
      currentHospitalId = assignedHospitalId;
      // Attempt to update otherHospitalId
      const res = await apiRequest(`/api/hospitals/${otherHospitalId}/stock`, 'PUT', {
        bloodType: 'A+',
        unitsAvailable: 20
      }, 'valid-token');
      assert.equal(res.status, 403);
      assert.equal(res.body.error, "Forbidden: You can only update your assigned hospital's inventory.");
    });

    await t.test('PUT /api/hospitals/:id/stock - Staff updates assigned hospital (200 single item)', async () => {
      resetMocks();
      currentRole = 'hospital_staff';
      currentHospitalId = assignedHospitalId;
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'PUT', {
        bloodType: 'B+',
        unitsAvailable: 15
      }, 'valid-token');
      assert.equal(res.status, 200);
      assert.equal(res.body.hospital_id, assignedHospitalId);
      assert.equal(res.body.blood_type, 'B+');
      assert.equal(res.body.units_available, 15);
      assert.ok(res.body.last_updated);
    });

    await t.test('PUT /api/hospitals/:id/stock - Admin can update any hospital (200 single item)', async () => {
      resetMocks();
      currentRole = 'admin';
      currentUserId = adminUserId;
      const res = await apiRequest(`/api/hospitals/${otherHospitalId}/stock`, 'PUT', {
        bloodType: 'AB-',
        unitsAvailable: 7
      }, 'valid-token');
      assert.equal(res.status, 200);
      assert.equal(res.body.hospital_id, otherHospitalId);
      assert.equal(res.body.blood_type, 'AB-');
      assert.equal(res.body.units_available, 7);
    });

    await t.test('PUT /api/hospitals/:id/stock - Batch updates with updates array (200)', async () => {
      resetMocks();
      currentRole = 'admin';
      const updates = [
        { bloodType: 'A+', unitsAvailable: 12 },
        { bloodType: 'O-', unitsAvailable: 8 },
        { bloodType: 'O+', unitsAvailable: 25 }
      ];
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'PUT', { updates }, 'valid-token');
      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body));
      assert.equal(res.body.length, 3);
      const types = res.body.map(r => r.blood_type);
      assert.ok(types.includes('A+'));
      assert.ok(types.includes('O-'));
      assert.ok(types.includes('O+'));
    });

    await t.test('PUT /api/hospitals/:id/stock - Validates blood types (400 on invalid type)', async () => {
      resetMocks();
      currentRole = 'admin';
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'PUT', {
        bloodType: 'INVALID_TYPE',
        unitsAvailable: 5
      }, 'valid-token');
      assert.equal(res.status, 400);
      assert.match(res.body.error, /Invalid bloodType/i);
    });

    await t.test('PUT /api/hospitals/:id/stock - Validates unitsAvailable (400 on negative value)', async () => {
      resetMocks();
      currentRole = 'admin';
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'PUT', {
        bloodType: 'O+',
        unitsAvailable: -5
      }, 'valid-token');
      assert.equal(res.status, 400);
      assert.match(res.body.error, /unitsAvailable/i);
    });

    await t.test('PUT /api/hospitals/:id/stock - 400 on empty updates array or missing body', async () => {
      resetMocks();
      currentRole = 'admin';
      const res1 = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'PUT', { updates: [] }, 'valid-token');
      assert.equal(res1.status, 400);

      const res2 = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock`, 'PUT', {}, 'valid-token');
      assert.equal(res2.status, 400);
    });

    await t.test('POST /api/hospitals/:id/stock/reserve - Requires authentication (401)', async () => {
      resetMocks();
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock/reserve`, 'POST', {
        bloodType: 'A+',
        unitsNeeded: 2
      });
      assert.equal(res.status, 401);
    });

    await t.test('POST /api/hospitals/:id/stock/reserve - Forbidden for donor role (403)', async () => {
      resetMocks();
      currentRole = 'donor';
      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock/reserve`, 'POST', {
        bloodType: 'A+',
        unitsNeeded: 2
      }, 'valid-token');
      assert.equal(res.status, 403);
    });

    await t.test('POST /api/hospitals/:id/stock/reserve - Validates inputs (400 on bad blood type or units)', async () => {
      resetMocks();
      currentRole = 'hospital_staff';
      const resBadType = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock/reserve`, 'POST', {
        bloodType: 'C-',
        unitsNeeded: 2
      }, 'valid-token');
      assert.equal(resBadType.status, 400);

      const resBadUnits = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock/reserve`, 'POST', {
        bloodType: 'A+',
        unitsNeeded: 0
      }, 'valid-token');
      assert.equal(resBadUnits.status, 400);

      const resNegativeUnits = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock/reserve`, 'POST', {
        bloodType: 'A+',
        unitsNeeded: -3
      }, 'valid-token');
      assert.equal(resNegativeUnits.status, 400);
    });

    await t.test('POST /api/hospitals/:id/stock/reserve - Atomic reservation RPC success (200)', async () => {
      resetMocks();
      currentRole = 'hospital_staff';
      let passedArgs = null;
      rpcHandler = (name, args) => {
        if (name === 'reserve_blood_units') {
          passedArgs = args;
          return {
            data: [{
              success: true,
              message: 'Stock reserved successfully.',
              remaining_units: 8,
              hospital_id: args.p_hospital_id,
              blood_type: args.p_blood_type
            }],
            error: null
          };
        }
        return { data: [], error: null };
      };

      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock/reserve`, 'POST', {
        bloodType: 'A+',
        unitsNeeded: 2
      }, 'valid-token');

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.hospitalId, assignedHospitalId);
      assert.equal(res.body.bloodType, 'A+');
      assert.equal(res.body.unitsReserved, 2);
      assert.equal(res.body.remainingStock, 8);
      assert.deepEqual(passedArgs, {
        p_hospital_id: assignedHospitalId,
        p_blood_type: 'A+',
        p_units_to_reserve: 2
      });
    });

    await t.test('POST /api/hospitals/:id/stock/reserve - Conflict on insufficient stock (409)', async () => {
      resetMocks();
      currentRole = 'hospital_staff';
      rpcHandler = (name, args) => {
        if (name === 'reserve_blood_units') {
          return {
            data: [{
              success: false,
              message: 'Insufficient blood units available: requested 20, available 10.',
              remaining_units: 10,
              hospital_id: args.p_hospital_id,
              blood_type: args.p_blood_type
            }],
            error: null
          };
        }
        return { data: [], error: null };
      };

      const res = await apiRequest(`/api/hospitals/${assignedHospitalId}/stock/reserve`, 'POST', {
        bloodType: 'A+',
        unitsNeeded: 20
      }, 'valid-token');

      assert.equal(res.status, 409);
      assert.equal(res.body.success, false);
      assert.match(res.body.error, /Insufficient blood units available/);
    });

    await t.test('POST /api/hospitals/stock/reserve - Body hospitalId without URL param (200)', async () => {
      resetMocks();
      currentRole = 'admin';
      rpcHandler = (name, args) => ({
        data: [{
          success: true,
          message: 'Stock reserved successfully.',
          remaining_units: 5
        }],
        error: null
      });

      const res = await apiRequest('/api/hospitals/stock/reserve', 'POST', {
        hospitalId: otherHospitalId,
        bloodType: 'O-',
        unitsNeeded: 1
      }, 'valid-token');

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.remainingStock, 5);
    });

    await t.test('POST /api/alerts - Tier 1 dispatch atomically reserves stock when matched', async () => {
      resetMocks();
      currentRole = 'hospital_staff';
      let rpcCalls = [];

      rpcHandler = (name, args) => {
        rpcCalls.push({ name, args });
        if (name === 'check_inter_hospital_stock') {
          return {
            data: [{
              hospital_id: otherHospitalId,
              hospital_name: 'Other Referral Hospital',
              units_available: 10
            }],
            error: null
          };
        }
        if (name === 'reserve_blood_units') {
          return {
            data: [{
              success: true,
              message: 'Stock reserved successfully.',
              remaining_units: 8
            }],
            error: null
          };
        }
        return { data: [], error: null };
      };

      const res = await apiRequest('/api/alerts', 'POST', {
        hospitalId: assignedHospitalId,
        bloodType: 'A+',
        unitsNeeded: 2,
        urgency: 'high'
      }, 'valid-token');

      assert.equal(res.status, 200);
      assert.equal(res.body.tier, 1);
      assert.equal(res.body.type, 'TRANSFER');
      assert.equal(res.body.unitsReserved, 2);
      assert.equal(res.body.alert.status, 'fulfilled');

      const reserveCall = rpcCalls.find(c => c.name === 'reserve_blood_units');
      assert.ok(reserveCall);
      assert.equal(reserveCall.args.p_hospital_id, otherHospitalId);
      assert.equal(reserveCall.args.p_blood_type, 'A+');
      assert.equal(reserveCall.args.p_units_to_reserve, 2);
    });

    await t.test('POST /api/alerts - Falls back to Tier 2 donor dispatch when stock reservation fails', async () => {
      resetMocks();
      currentRole = 'hospital_staff';
      let rpcCalls = [];

      rpcHandler = (name, args) => {
        rpcCalls.push({ name, args });
        if (name === 'check_inter_hospital_stock') {
          return {
            data: [{
              hospital_id: otherHospitalId,
              hospital_name: 'Other Referral Hospital',
              units_available: 5
            }],
            error: null
          };
        }
        if (name === 'reserve_blood_units') {
          // Simulate race condition / conflict
          return {
            data: [{
              success: false,
              message: 'Insufficient blood units available: another emergency reserved them.',
              remaining_units: 0
            }],
            error: null
          };
        }
        if (name === 'match_eligible_donors') {
          return { data: [], error: null };
        }
        return { data: [], error: null };
      };

      const res = await apiRequest('/api/alerts', 'POST', {
        hospitalId: assignedHospitalId,
        bloodType: 'A+',
        unitsNeeded: 2,
        urgency: 'high'
      }, 'valid-token');

      assert.equal(res.status, 200);
      // Gracefully fell back to Tier 2 donor matching
      assert.equal(res.body.tier, 2);
      assert.equal(res.body.matchedDonorsCount, 0);
      assert.equal(res.body.alert.status, 'matching');
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
