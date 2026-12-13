import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const hospitalId1 = '22222222-2222-2222-2222-222222222222';
const hospitalId2 = '33333333-3333-3333-3333-333333333333';
const staffUserId = '11111111-1111-4111-8111-111111111111';
const adminUserId = '99999999-9999-4999-8999-999999999999';

let currentRole = 'admin';
let currentUserId = adminUserId;
let currentHospitalId = hospitalId1;

const mockHospitals = [
  { id: hospitalId1, name: 'Tikur Anbessa Hospital', verified: true, location: { type: 'Point', coordinates: [38.7515, 9.0192] } },
  { id: hospitalId2, name: 'St. Paul Hospital', verified: false, location: { type: 'Point', coordinates: [38.7300, 9.0550] } }
];

test('Hospital Directory & Management API Suite', async (t) => {
  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') return { data: { user: null }, error: { message: 'Invalid' } };
    return { data: { user: { id: currentUserId, email: 'user@test.org' } }, error: null };
  };

  db.from = (table) => {
    let selectedId = null;
    let updateData = null;
    let queryFilters = [];

    const chain = {
      select() { return this; },
      eq(col, val) {
        queryFilters.push({ col, val });
        if (col === 'id') selectedId = val;
        if (col === 'user_id') selectedId = val;
        return this;
      },
      update(payload) {
        updateData = payload;
        return this;
      },
      insert(payload) {
        return {
          select() {
            return {
              single: async () => ({ data: { id: 'new-uuid', ...payload }, error: null })
            };
          }
        };
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return { data: { id: currentUserId, role: currentRole, full_name: 'Test User' }, error: null };
        }
        if (table === 'hospital_staff') {
          return { data: { hospital_id: currentHospitalId, staff_role: 'director' }, error: null };
        }
        if (table === 'hospitals') {
          const match = mockHospitals.find(h => h.id === selectedId);
          if (updateData && match) {
            Object.assign(match, updateData);
            return { data: match, error: null };
          }
          return { data: match || null, error: null };
        }
        return { data: null, error: null };
      },
      async single() {
        return this.maybeSingle();
      },
      then(resolve) {
        if (table === 'hospitals') {
          return resolve({ data: mockHospitals, error: null });
        }
        if (table === 'blood_inventory') {
          return resolve({
            data: [
              { blood_type: 'A+', units_available: 5 },
              { blood_type: 'O-', units_available: 2 }
            ],
            error: null
          });
        }
        return resolve({ data: [], error: null });
      }
    };
    return chain;
  };

  db.rpc = async (rpcName, params) => {
    if (rpcName === 'search_nearby_hospitals') {
      return {
        data: [
          {
            id: hospitalId1,
            name: 'Tikur Anbessa Hospital',
            verified: true,
            latitude: 9.0192,
            longitude: 38.7515,
            distance_meters: 500
          }
        ],
        error: null
      };
    }
    return { data: [], error: null };
  };

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
  });

  await t.test('GET /api/hospitals - List all hospitals unauthenticated', async () => {
    const res = await fetch(`${base}/api/hospitals`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data));
    assert.equal(data.length, 2);
  });

  await t.test('GET /api/hospitals - Spatial search with valid coordinates', async () => {
    const res = await fetch(`${base}/api/hospitals?lat=9.0192&lng=38.7515&radius=5000`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data));
    assert.equal(data[0].id, hospitalId1);
  });

  await t.test('GET /api/hospitals - 400 on invalid coordinates', async () => {
    const res = await fetch(`${base}/api/hospitals?lat=120&lng=38.7515`);
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error.includes('Valid latitude'));
  });

  await t.test('GET /api/hospitals/:id - Retrieve hospital by ID with stock', async () => {
    const res = await fetch(`${base}/api/hospitals/${hospitalId1}`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.id, hospitalId1);
    assert.ok(Array.isArray(data.stock));
  });

  await t.test('GET /api/hospitals/:id - 404 on missing hospital', async () => {
    const res = await fetch(`${base}/api/hospitals/44444444-4444-4444-4444-444444444444`);
    assert.equal(res.status, 404);
  });

  await t.test('PATCH /api/hospitals/:id - Staff updates own assigned hospital', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    const res = await fetch(`${base}/api/hospitals/${hospitalId1}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ name: 'Tikur Anbessa Specialized' })
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.name, 'Tikur Anbessa Specialized');
  });

  await t.test('PATCH /api/hospitals/:id - Staff forbidden from updating other hospital (403)', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    const res = await fetch(`${base}/api/hospitals/${hospitalId2}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ name: 'Hacked Name' })
    });

    assert.equal(res.status, 403);
  });

  await t.test('PATCH /api/hospitals/:id - Admin updates any hospital', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;

    const res = await fetch(`${base}/api/hospitals/${hospitalId2}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ name: 'St. Paul Millennium College' })
    });

    assert.equal(res.status, 200);
  });

  await t.test('GET /api/hospitals - Haversine fallback calculates distance_meters and sorts nearest-first when RPC returns empty', async () => {
    const prevRpc = db.rpc;
    db.rpc = async () => ({ data: [], error: { message: 'RPC unavailable' } });
    try {
      const res = await fetch(`${base}/api/hospitals?lat=9.0550&lng=38.7300&radius=20000`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.length, 2);
      assert.equal(data[0].id, hospitalId2);
      assert.equal(data[0].distance_meters, 0);
      assert.ok(data[1].distance_meters > 0);
    } finally {
      db.rpc = prevRpc;
    }
  });
});
