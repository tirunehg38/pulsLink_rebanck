import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const alertId = 'bbbb1111-1111-4111-8111-111111111111';
const hospitalId = '22222222-2222-4222-8222-222222222222';
const otherHospitalId = '33333333-3333-4333-8333-333333333333';
const donorId = '66666666-6666-4666-8666-666666666666';
const staffUserId = '11111111-1111-4111-8111-111111111111';
const adminUserId = '99999999-9999-4999-8999-999999999999';

let currentRole = 'hospital_staff';
let currentUserId = staffUserId;
let currentHospitalId = hospitalId;
let rpcCalls = [];

test('Clinical Confirmation & No-Show API Suite', async (t) => {
  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') return { data: { user: null }, error: { message: 'Invalid' } };
    return { data: { user: { id: currentUserId, email: 'user@test.org' } }, error: null };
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
      update(payload) {
        updatePayload = payload;
        return this;
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return { data: { id: currentUserId, role: currentRole, full_name: 'Dr. Nurse' }, error: null };
        }
        if (table === 'hospital_staff') {
          return { data: { hospital_id: currentHospitalId, staff_role: 'nurse' }, error: null };
        }
        if (table === 'emergency_alerts') {
          if (eqFilters.id === alertId) {
            return {
              data: {
                id: alertId,
                hospital_id: hospitalId,
                blood_type: 'B+',
                status: 'fulfilled'
              },
              error: null
            };
          }
          return { data: null, error: null };
        }
        if (table === 'donor_responses') {
          return { data: { id: 'resp-1', response: 'accepted' }, error: null };
        }
        return { data: null, error: null };
      },
      async single() {
        return this.maybeSingle();
      },
      then(resolve) {
        return resolve({ data: [], error: null });
      }
    };
    return chain;
  };

  db.rpc = async (rpcName, params) => {
    rpcCalls.push({ rpcName, params });
    if (rpcName === 'confirm_clinical_donation') {
      return {
        data: [{ success: true, message: 'Donation confirmed', new_stock_units: 6 }],
        error: null
      };
    }
    if (rpcName === 'mark_donor_no_show') {
      return {
        data: [{ success: true, message: 'Marked no-show', alert_reopened: true }],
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

  await t.test('POST /api/alerts/:alertId/confirm-donation - Requires authentication (401)', async () => {
    const res = await fetch(`${base}/api/alerts/${alertId}/confirm-donation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ donorId })
    });
    assert.equal(res.status, 401);
  });

  await t.test('POST /api/alerts/:alertId/confirm-donation - Forbidden for donor role (403)', async () => {
    currentRole = 'donor';

    const res = await fetch(`${base}/api/alerts/${alertId}/confirm-donation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ donorId })
    });
    assert.equal(res.status, 403);
  });

  await t.test('POST /api/alerts/:alertId/confirm-donation - Forbidden for staff of different hospital (403)', async () => {
    currentRole = 'hospital_staff';
    currentHospitalId = otherHospitalId;

    const res = await fetch(`${base}/api/alerts/${alertId}/confirm-donation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ donorId })
    });
    assert.equal(res.status, 403);
  });

  await t.test('POST /api/alerts/:alertId/confirm-donation - Validates unitsDonated (400 on <= 0)', async () => {
    currentRole = 'hospital_staff';
    currentHospitalId = hospitalId;

    const res = await fetch(`${base}/api/alerts/${alertId}/confirm-donation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ donorId, unitsDonated: 0 })
    });
    assert.equal(res.status, 400);
  });

  await t.test('POST /api/alerts/:alertId/confirm-donation - Success via assigned staff', async () => {
    currentRole = 'hospital_staff';
    currentHospitalId = hospitalId;
    rpcCalls = [];

    const res = await fetch(`${base}/api/alerts/${alertId}/confirm-donation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ donorId, unitsDonated: 1 })
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(rpcCalls.some(c => c.rpcName === 'confirm_clinical_donation'));
  });

  await t.test('POST /api/alerts/:alertId/no-show - Staff marks donor no-show and reopens alert', async () => {
    currentRole = 'hospital_staff';
    currentHospitalId = hospitalId;
    rpcCalls = [];

    const res = await fetch(`${base}/api/alerts/${alertId}/no-show`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ donorId, reason: 'Donor was unavailable by phone' })
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.alertReopened, true);
    assert.ok(rpcCalls.some(c => c.rpcName === 'mark_donor_no_show'));
  });
});
