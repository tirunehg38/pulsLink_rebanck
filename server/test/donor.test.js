import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const donorUserId = '44444444-4444-4444-4444-444444444444';
const otherUserId = '55555555-5555-5555-5555-555555555555';
const donorRecordId = '66666666-6666-6666-6666-666666666666';

let currentRole = 'donor';
let currentUserId = donorUserId;
let mockDonor = null;
let mockHistory = [];
let rpcCalls = [];

function resetMocks() {
  currentRole = 'donor';
  currentUserId = donorUserId;
  rpcCalls = [];
  mockDonor = {
    id: donorRecordId,
    profile_id: donorUserId,
    blood_type: 'B-',
    available: true,
    last_donation_date: null
  };
  mockHistory = [
    {
      alert_id: 'alert-uuid-1',
      response: 'accepted',
      created_at: '2026-08-01T10:00:00Z',
      emergency_alerts: {
        id: 'alert-uuid-1',
        created_at: '2026-08-01T10:00:00Z',
        hospitals: {
          name: 'Felege Hiwot Hospital'
        }
      }
    }
  ];

  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid-token') {
      return { data: { user: null }, error: { message: 'Invalid token' } };
    }
    return { data: { user: { id: currentUserId, email: 'donor@test.org' } }, error: null };
  };

  db.auth.admin = {
    createUser: async ({ email }) => {
      if (email === 'existing@donor.org') {
        const err = new Error('User already registered');
        err.status = 422;
        return { data: null, error: err };
      }
      return {
        data: { user: { id: donorUserId, email } },
        error: null
      };
    },
    deleteUser: async () => ({ data: null, error: null })
  };

  db.from = (table) => {
    const filters = [];
    let updatePayload = null;
    let upsertPayload = null;
    let isSingle = false;

    const chain = {
      select() { return this; },
      eq(col, val) {
        filters.push([col, val]);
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
      update(payload) {
        updatePayload = payload;
        return this;
      },
      upsert(payload) {
        upsertPayload = payload;
        return this;
      },
      then(resolve, reject) {
        try {
          if (table === 'profiles') {
            const phoneFilter = filters.find(f => f[0] === 'phone_number');
            if (phoneFilter) {
              return Promise.resolve({ data: null, error: null }).then(resolve, reject);
            }
            return Promise.resolve({
              data: { id: currentUserId, full_name: 'Test Donor', phone: '+251911223344', role: currentRole },
              error: null
            }).then(resolve, reject);
          }

          if (table === 'donors') {
            const profileFilter = filters.find(f => f[0] === 'profile_id');
            const targetId = profileFilter ? profileFilter[1] : null;

            if (updatePayload) {
              if (mockDonor && (!targetId || targetId === mockDonor.profile_id)) {
                Object.assign(mockDonor, updatePayload);
                return Promise.resolve({ data: mockDonor, error: null }).then(resolve, reject);
              }
              return Promise.resolve({ data: null, error: null }).then(resolve, reject);
            }

            if (upsertPayload) {
              mockDonor = {
                id: donorRecordId,
                ...upsertPayload
              };
              return Promise.resolve({ data: mockDonor, error: null }).then(resolve, reject);
            }

            if (mockDonor && (!targetId || targetId === mockDonor.profile_id)) {
              return Promise.resolve({ data: mockDonor, error: null }).then(resolve, reject);
            }
            return Promise.resolve({ data: null, error: null }).then(resolve, reject);
          }

          if (table === 'donor_responses') {
            return Promise.resolve({ data: mockHistory, error: null }).then(resolve, reject);
          }

          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        } catch (err) {
          return Promise.reject(err).then(resolve, reject);
        }
      }
    };
    return chain;
  };

  db.rpc = async (name, args) => {
    rpcCalls.push({ name, args });
    if (name === 'register_or_update_donor') {
      return {
        data: [{
          success: true,
          message: 'Donor profile and location registered.',
          donor_id: donorRecordId
        }],
        error: null
      };
    }
    return { data: [], error: null };
  };
}

test('Donor Profile, Location Tracking & Cooldown Suite', async (t) => {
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
    // 1. POST /api/donors/register
    await t.test('POST /api/donors/register - Requires authentication (401)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/register', 'POST', {
        bloodType: 'O+',
        latitude: 9.02,
        longitude: 38.75
      });
      assert.equal(res.status, 401);
    });

    await t.test('POST /api/donors/register - Validates blood group (400 on invalid group)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/register', 'POST', {
        bloodType: 'X+',
        latitude: 9.02,
        longitude: 38.75
      }, 'valid-token');
      assert.equal(res.status, 400);
      assert.match(res.body.error, /Invalid bloodType/i);
    });

    await t.test('POST /api/donors/register - Validates coordinate bounds (400 on out-of-range lat/lng)', async () => {
      resetMocks();
      const resBadLat = await apiRequest('/api/donors/register', 'POST', {
        bloodType: 'O+',
        latitude: 95.0,
        longitude: 38.75
      }, 'valid-token');
      assert.equal(resBadLat.status, 400);

      const resBadLng = await apiRequest('/api/donors/register', 'POST', {
        bloodType: 'O+',
        latitude: 9.02,
        longitude: 185.0
      }, 'valid-token');
      assert.equal(resBadLng.status, 400);
    });

    await t.test('POST /api/donors/register - Successfully registers donor via RPC (201)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/register', 'POST', {
        bloodType: 'A-',
        phone: '+251911998877',
        latitude: 9.0192,
        longitude: 38.7515,
        available: true,
        smsNotificationsEnabled: true
      }, 'valid-token');

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.message, 'Donor profile and location registered.');

      const rpcCall = rpcCalls.find(c => c.name === 'register_or_update_donor');
      assert.ok(rpcCall);
      assert.equal(rpcCall.args.p_profile_id, donorUserId);
      assert.equal(rpcCall.args.p_blood_type, 'A-');
      assert.equal(rpcCall.args.p_phone, '+251911998877');
      assert.equal(rpcCall.args.p_latitude, 9.0192);
      assert.equal(rpcCall.args.p_longitude, 38.7515);
    });

    // 2. PATCH /api/donors/me/location
    await t.test('PATCH /api/donors/me/location - Requires donor role (403 for hospital_staff)', async () => {
      resetMocks();
      currentRole = 'hospital_staff';
      const res = await apiRequest('/api/donors/me/location', 'PATCH', {
        latitude: 9.0,
        longitude: 38.0
      }, 'valid-token');
      assert.equal(res.status, 403);
    });

    await t.test('PATCH /api/donors/me/location - Validates coordinate numbers (400)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/me/location', 'PATCH', {
        latitude: 100,
        longitude: 38.0
      }, 'valid-token');
      assert.equal(res.status, 400);
    });

    await t.test('PATCH /api/donors/me/location - Updates location successfully (200)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/me/location', 'PATCH', {
        latitude: 9.03,
        longitude: 38.74,
        userId: otherUserId // Must be ignored in favor of authenticated user
      }, 'valid-token');

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.message, 'Location updated successfully.');
      assert.equal(mockDonor.location, 'SRID=4326;POINT(38.74 9.03)');
    });

    // 3. PATCH /api/donors/me/availability
    await t.test('PATCH /api/donors/me/availability - Validates boolean type (400)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/me/availability', 'PATCH', {
        available: 'yes'
      }, 'valid-token');
      assert.equal(res.status, 400);
      assert.match(res.body.error, /boolean/i);
    });

    await t.test('PATCH /api/donors/me/availability - Toggles availability (200)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/me/availability', 'PATCH', {
        available: false
      }, 'valid-token');

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.available, false);
      assert.equal(mockDonor.available, false);
    });

    // 4. GET /api/donors/me/history & Cooldown
    await t.test('GET /api/donors/me/history - Calculates cooldown correctly when never donated', async () => {
      resetMocks();
      mockDonor.last_donation_date = null;

      const res = await apiRequest('/api/donors/me/history', 'GET', undefined, 'valid-token');
      assert.equal(res.status, 200);
      assert.equal(res.body.donorId, donorRecordId);
      assert.equal(res.body.bloodType, 'B-');
      assert.equal(res.body.cooldown.isInCooldown, false);
      assert.equal(res.body.cooldown.daysRemaining, 0);
      assert.equal(res.body.cooldown.lastDonationDate, null);
      assert.ok(Array.isArray(res.body.history));
      assert.equal(res.body.history[0].hospitalName, 'Felege Hiwot Hospital');
    });

    await t.test('GET /api/donors/me/history - Calculates active cooldown (last donation 10 days ago)', async () => {
      resetMocks();
      const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
      mockDonor.last_donation_date = tenDaysAgo;

      const res = await apiRequest('/api/donors/me/history', 'GET', undefined, 'valid-token');
      assert.equal(res.status, 200);
      assert.equal(res.body.cooldown.isInCooldown, true);
      assert.ok(res.body.cooldown.daysRemaining >= 79 && res.body.cooldown.daysRemaining <= 81);
    });

    await t.test('GET /api/donors/me/history - Cooldown expired after 90 days', async () => {
      resetMocks();
      const hundredDaysAgo = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000).toISOString();
      mockDonor.last_donation_date = hundredDaysAgo;

      const res = await apiRequest('/api/donors/me/history', 'GET', undefined, 'valid-token');
      assert.equal(res.status, 200);
      assert.equal(res.body.cooldown.isInCooldown, false);
      assert.equal(res.body.cooldown.daysRemaining, 0);
    });

    // 5. POST /api/donors/register-remote (Public immediate registration, no admin verification)
    await t.test('POST /api/donors/register-remote - Validates phone E.164 format (400)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/register-remote', 'POST', {
        fullName: 'Abebe Bikila',
        email: 'abebe@donor.org',
        password: 'Password123',
        phone: '0911223344',
        bloodType: 'O+'
      });
      assert.equal(res.status, 400);
      assert.match(res.body.error, /E\.164/i);
    });

    await t.test('POST /api/donors/register-remote - Rejects duplicate email (409)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/register-remote', 'POST', {
        fullName: 'Abebe Bikila',
        email: 'existing@donor.org',
        password: 'Password123',
        phone: '+251911223344',
        bloodType: 'O+'
      });
      assert.equal(res.status, 409);
    });

    await t.test('POST /api/donors/register-remote - Registers donor immediately with normalized phone (201)', async () => {
      resetMocks();
      const res = await apiRequest('/api/donors/register-remote', 'POST', {
        fullName: 'Abebe Bikila',
        email: 'abebe@donor.org',
        password: 'Password123',
        phone: '+251 911 223 344',
        bloodType: 'O+'
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.donorRegistered, true);
      const rpcCall = rpcCalls.find(c => c.name === 'register_or_update_donor');
      assert.ok(rpcCall);
      assert.equal(rpcCall.args.p_phone, '+251911223344');
      assert.equal(rpcCall.args.p_blood_type, 'O+');
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
