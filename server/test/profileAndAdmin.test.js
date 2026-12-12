import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const userId = '55555555-5555-4555-8555-555555555555';
const hospitalId = '22222222-2222-4222-8222-222222222222';

let currentRole = 'donor';
let currentUserId = userId;
let simulateMissingAvatarColumn = false;

test('Profile & Staff Administration API Suite', async (t) => {
  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') return { data: { user: null }, error: { message: 'Invalid' } };
    return { data: { user: { id: currentUserId, email: 'user@pulselink.org' } }, error: null };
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
      delete() {
        return this;
      },
      insert() {
        return Promise.resolve({ data: null, error: null });
      },
      upsert() {
        return Promise.resolve({ data: null, error: null });
      },
      async maybeSingle() {
        if (table === 'profiles') {
          if (updatePayload) {
            if (simulateMissingAvatarColumn && 'avatar_url' in updatePayload) {
              return {
                data: null,
                error: { code: 'PGRST204', message: "Could not find the 'avatar_url' column of 'profiles' in the schema cache" }
              };
            }
            return {
              data: {
                id: currentUserId,
                full_name: updatePayload.full_name || 'Tiruneh G',
                phone_number: updatePayload.phone_number || '+251911223344',
                role: currentRole,
                avatar_url: updatePayload.avatar_url !== undefined ? updatePayload.avatar_url : null
              },
              error: null
            };
          }
          return {
            data: {
              id: currentUserId,
              full_name: 'Tiruneh G',
              phone_number: '+251911223344',
              role: currentRole
            },
            error: null
          };
        }
        if (table === 'donors') {
          return {
            data: {
              id: 'donor-rec-1',
              blood_type: 'O+',
              available: true,
              last_donation_date: '2026-06-01',
              sms_notifications_enabled: true
            },
            error: null
          };
        }
        if (table === 'hospital_staff') {
          return {
            data: {
              hospital_id: hospitalId,
              staff_role: 'Chief Nurse',
              hospitals: { name: 'Tikur Anbessa Hospital', verified: true }
            },
            error: null
          };
        }
        if (table === 'hospitals') {
          return { data: { id: hospitalId, name: 'Tikur Anbessa Hospital' }, error: null };
        }
        return { data: null, error: null };
      },
      async single() {
        return this.maybeSingle();
      },
      then(resolve) {
        if (table === 'hospital_staff') {
          return resolve({
            data: [
              {
                user_id: userId,
                hospital_id: hospitalId,
                staff_role: 'coordinator',
                profiles: { id: userId, full_name: 'Sara T', phone_number: '+251922334455', role: 'hospital_staff' },
                hospitals: { id: hospitalId, name: 'Tikur Anbessa Hospital', verified: true }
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

  db.rpc = async (rpcName, params) => {
    if (rpcName === 'assign_hospital_staff') {
      return { data: [{ success: true, message: 'Assigned' }], error: null };
    }
    if (rpcName === 'remove_hospital_staff') {
      return { data: [{ success: true, message: 'Removed' }], error: null };
    }
    return { data: [], error: null };
  };

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
  });

  await t.test('GET /api/profiles/me - Requires authentication (401)', async () => {
    const res = await fetch(`${base}/api/profiles/me`);
    assert.equal(res.status, 401);
  });

  await t.test('GET /api/profiles/me - Authenticated donor receives donor profile', async () => {
    currentRole = 'donor';
    const res = await fetch(`${base}/api/profiles/me`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.id, currentUserId);
    assert.equal(data.role, 'donor');
    assert.equal(data.donor.blood_type, 'O+');
  });

  await t.test('PATCH /api/profiles/me - Validates phone number format (400 on invalid)', async () => {
    const res = await fetch(`${base}/api/profiles/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ phoneNumber: '0911223344' })
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error.includes('E.164'));
  });

  await t.test('PATCH /api/profiles/me - Successfully updates full name and phone number', async () => {
    const res = await fetch(`${base}/api/profiles/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ fullName: 'Tiruneh Getachew Updated', phoneNumber: '+251911998877' })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.profile.fullName, 'Tiruneh Getachew Updated');
  });

  await t.test('PUT /api/profiles/me/avatar - Rejects non-image URLs (400)', async () => {
    const res = await fetch(`${base}/api/profiles/me/avatar`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ avatarUrl: 'javascript:alert(1)' })
    });
    assert.equal(res.status, 400);
  });

  await t.test('PUT /api/profiles/me/avatar - Saves valid image data URL and resets to default (200)', async () => {
    const sampleDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/';
    const resSet = await fetch(`${base}/api/profiles/me/avatar`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ avatarUrl: sampleDataUrl })
    });
    assert.equal(resSet.status, 200);
    const setBody = await resSet.json();
    assert.equal(setBody.success, true);
    assert.equal(setBody.avatarUrl, sampleDataUrl);

    const resReset = await fetch(`${base}/api/profiles/me/avatar`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ avatarUrl: null })
    });
    assert.equal(resReset.status, 200);
    const resetBody = await resReset.json();
    assert.equal(resetBody.success, true);
    assert.equal(resetBody.avatarUrl, null);
  });

  await t.test('PUT /api/profiles/me/avatar - Falls back cleanly when avatar_url column is missing (PGRST204)', async () => {
    const sampleDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/';
    simulateMissingAvatarColumn = true;
    try {
      const res = await fetch(`${base}/api/profiles/me/avatar`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-token'
        },
        body: JSON.stringify({ avatarUrl: sampleDataUrl })
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.equal(body.persistedInDb, false);
      assert.equal(body.avatarUrl, sampleDataUrl);
    } finally {
      simulateMissingAvatarColumn = false;
    }
  });

  await t.test('GET /api/admin/staff - Forbidden for non-admin role (403)', async () => {
    currentRole = 'donor';
    const res = await fetch(`${base}/api/admin/staff`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 403);
  });

  await t.test('GET /api/admin/staff - Admin retrieves staff list (200)', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/staff`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data));
    assert.equal(data.length, 1);
    assert.equal(data[0].fullName, 'Sara T');
    assert.equal(data[0].hospitalName, 'Tikur Anbessa Hospital');
  });

  await t.test('POST /api/admin/staff - Admin assigns hospital staff (200)', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({
        userId,
        hospitalId,
        staffRole: 'senior_dispatcher'
      })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
  });

  await t.test('DELETE /api/admin/staff/:userId - Admin removes hospital staff (200)', async () => {
    currentRole = 'admin';
    const res = await fetch(`${base}/api/admin/staff/${userId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
  });
});
