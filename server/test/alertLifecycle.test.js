import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const alertId1 = 'aaaa1111-1111-4111-8111-111111111111';
const alertId2 = 'aaaa2222-2222-4222-8222-222222222222';
const hospitalId1 = '22222222-2222-4222-8222-222222222222';
const hospitalId2 = '33333333-3333-4333-8333-333333333333';
const staffUserId = '11111111-1111-4111-8111-111111111111';
const adminUserId = '99999999-9999-4999-8999-999999999999';

let currentRole = 'admin';
let currentUserId = adminUserId;
let currentHospitalId = hospitalId1;

let mockAlerts = [];

function resetAlerts() {
  mockAlerts = [
    {
      id: alertId1,
      hospital_id: hospitalId1,
      blood_type: 'O-',
      units_needed: 2,
      urgency: 'critical',
      status: 'matching',
      notes: 'Need O- urgently',
      created_at: '2026-11-04T10:00:00Z',
      hospitals: { name: 'Tikur Anbessa Hospital' }
    },
    {
      id: alertId2,
      hospital_id: hospitalId2,
      blood_type: 'A+',
      units_needed: 1,
      urgency: 'medium',
      status: 'fulfilled',
      notes: 'Fulfilled by donor',
      created_at: '2026-11-04T08:00:00Z',
      hospitals: { name: 'St. Paul Hospital' }
    }
  ];
}

test('Alert Lifecycle & Querying API Suite', async (t) => {
  resetAlerts();

  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') return { data: { user: null }, error: { message: 'Invalid' } };
    return { data: { user: { id: currentUserId, email: 'user@test.org' } }, error: null };
  };

  db.from = (table) => {
    let selectedId = null;
    let inList = null;
    let eqFilters = {};
    let updatePayload = null;

    const chain = {
      select() { return this; },
      order() { return this; },
      eq(col, val) {
        eqFilters[col] = val;
        if (col === 'id' || col === 'alert_id' || col === 'user_id') selectedId = val;
        return this;
      },
      in(col, list) {
        inList = list;
        return this;
      },
      update(payload) {
        updatePayload = payload;
        return this;
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return { data: { id: currentUserId, role: currentRole, full_name: 'Test Staff' }, error: null };
        }
        if (table === 'hospital_staff') {
          return { data: { hospital_id: currentHospitalId, staff_role: 'nurse' }, error: null };
        }
        if (table === 'emergency_alerts') {
          const match = mockAlerts.find(a => a.id === selectedId);
          if (updatePayload && match) {
            Object.assign(match, updatePayload);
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
        if (table === 'emergency_alerts') {
          let list = [...mockAlerts];
          if (eqFilters.hospital_id) {
            list = list.filter(a => a.hospital_id === eqFilters.hospital_id);
          }
          if (eqFilters.status) {
            list = list.filter(a => a.status === eqFilters.status);
          }
          if (inList) {
            list = list.filter(a => inList.includes(a.status));
          }
          return resolve({ data: list, error: null });
        }
        if (table === 'donor_responses') {
          return resolve({
            data: [
              {
                id: 'resp-1',
                donor_id: 'donor-1',
                response: 'accepted',
                eta_minutes: 20,
                response_source: 'web',
                created_at: '2026-11-04T10:05:00Z',
                donors: { blood_type: 'O-', profiles: { full_name: 'Abebe Donor', phone_number: '+251911223344' } }
              }
            ],
            error: null
          });
        }
        if (table === 'dispatch_sms_outbox') {
          return resolve({ data: [], error: null });
        }
        return resolve({ data: [], error: null });
      }
    };
    return chain;
  };

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
  });

  await t.test('GET /api/alerts - Requires authentication (401)', async () => {
    const res = await fetch(`${base}/api/alerts`);
    assert.equal(res.status, 401);
  });

  await t.test('GET /api/alerts - Admin can view all alerts', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;

    const res = await fetch(`${base}/api/alerts`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.length, 2);
  });

  await t.test('GET /api/alerts - Filter active alerts (status: pending/matching)', async () => {
    currentRole = 'admin';

    const res = await fetch(`${base}/api/alerts?active=true`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.length, 1);
    assert.equal(data[0].id, alertId1);
  });

  await t.test('GET /api/alerts - Hospital staff is automatically scoped to their hospital', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    const res = await fetch(`${base}/api/alerts`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.length, 1);
    assert.equal(data[0].hospital_id, hospitalId1);
  });

  await t.test('GET /api/alerts/:alertId - Returns alert details with responses', async () => {
    const res = await fetch(`${base}/api/alerts/${alertId1}`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.id, alertId1);
    assert.ok(Array.isArray(data.responses));
    assert.equal(data.responses.length, 1);
    assert.equal(data.responses[0].donors.profiles.full_name, 'Abebe Donor');
  });

  await t.test('GET /api/alerts/:alertId - 404 for missing alert', async () => {
    const res = await fetch(`${base}/api/alerts/99999999-9999-4999-8999-999999999999`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 404);
  });

  await t.test('PATCH /api/alerts/:alertId/cancel - Staff cancels own hospital matching alert', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    const res = await fetch(`${base}/api/alerts/${alertId1}/cancel`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ reason: 'Patient transferred to ICU' })
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.alert.status, 'cancelled');
  });

  await t.test('PATCH /api/alerts/:alertId/cancel - 409 when cancelling already fulfilled alert', async () => {
    currentRole = 'admin';

    const res = await fetch(`${base}/api/alerts/${alertId2}/cancel`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ reason: 'Too late' })
    });

    assert.equal(res.status, 409);
    const data = await res.json();
    assert.ok(data.error.includes('already been fulfilled'));
  });
});
