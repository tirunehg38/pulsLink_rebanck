import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { authenticateUser, requireRole } = await import('../src/middleware/auth.js');
const { app } = await import('../src/index.js');
const uid = '11111111-1111-4111-8111-111111111111';
const hid = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';
let role, staff, profile, calls, responses, authFailure;
function reset() {
  role = 'hospital_staff'; staff = { hospital_id: hid }; profile = true;
  calls = []; responses = {}; authFailure = false;
  db.auth.getUser = async token => {
    assert.equal(token, 'access-token');
    return authFailure ? { error: {} } : { data: { user: { id: uid, email: 'user@example.com' } } };
  };
  db.from = table => {
    const call = { table, filters: [] }; calls.push(call);
    const chain = {
      select(value) { call.select = value; return this; },
      eq(key, value) { call.filters.push([key, value]); return this; },
      insert(value) { call.insert = value; return this; },
      update(value) { call.update = value; return this; },
      upsert(value) { call.upsert = value; return this; },
      maybeSingle() { return this; }, single() { return this; },
      then(resolve, reject) {
        const data = table === 'profiles' ? (profile ? { full_name: 'User', phone: '+251911123456', role } : null)
          : table === 'hospital_staff' ? staff : { id: hid };
        return Promise.resolve(responses[table] || { data }).then(resolve, reject);
      }
    };
    return chain;
  };
  db.rpc = async (name, args) => { calls.push({ rpc: name, args }); return { data: name === 'check_inter_hospital_stock' ? [{ hospital_name: 'Hospital' }] : [] }; };
}
function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
test('authentication and RBAC fail closed and normalize identity', async () => {
  reset();
  for (const authorization of [undefined, 'Basic secret']) {
    const res = response();
    await authenticateUser({ headers: { authorization } }, res, () => assert.fail());
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, 'Unauthorized: Missing or invalid token format.');
  }
  const req = { headers: { authorization: 'Bearer access-token' } };
  authFailure = true;
  let res = response(); await authenticateUser(req, res, () => assert.fail());
  assert.equal(res.statusCode, 401);
  authFailure = false; profile = false;
  res = response(); await authenticateUser(req, res, () => assert.fail()); assert.equal(res.statusCode, 403);
  profile = true;
  res = response(); let next = false;
  await authenticateUser(req, res, () => { next = true; });
  assert.equal(next, true);
  assert.deepEqual(req.user, { id: uid, email: 'user@example.com', fullName: 'User', phone: '+251911123456', role, hospitalId: hid });
  res = response(); requireRole('admin')(req, res, () => assert.fail()); assert.equal(res.statusCode, 403);
  res = response(); requireRole('admin')({}, res, () => assert.fail()); assert.equal(res.statusCode, 401);
  responses.profiles = { error: { message: 'database failure' } };
  res = response(); await authenticateUser(req, res, () => assert.fail()); assert.equal(res.statusCode, 500);
});
test('HTTP routes enforce roles and bind writes to authenticated identities', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, method, body) {
    return fetch(base + path, { method, headers: { Authorization: 'Bearer access-token', 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  try {
    reset();
    let res = await request('/api/alerts', 'POST', { hospitalId: other, requestedBy: other, bloodType: 'O+', unitsNeeded: 1, urgency: 'high' });
    assert.equal(res.status, 200);
    const inserted = calls.find(c => c.table === 'emergency_alerts').insert;
    assert.equal(inserted.requested_by, uid); assert.equal(inserted.hospital_id, hid);
    reset(); staff = null;
    res = await request('/api/alerts', 'POST', { hospitalId: other }); assert.equal(res.status, 403);
    reset();
    res = await request(`/api/hospitals/${other}/stock`, 'PUT', { bloodType: 'O+', unitsAvailable: 3 }); assert.equal(res.status, 403);
    assert.equal(calls.some(c => c.table === 'hospital_stock'), false);
    res = await request('/api/hospitals', 'POST', {}); assert.equal(res.status, 403);
    res = await request(`/api/hospitals/${hid}/verify`, 'PATCH', {}); assert.equal(res.status, 403);
    for (const [path, method, body] of [
      ['/api/admin/staff', 'GET', undefined],
      ['/api/admin/staff', 'POST', { userId: other, hospitalId: hid }],
      ['/api/admin/staff/invite', 'POST', { email: 'staff@example.com', hospitalId: hid }],
      [`/api/admin/staff/${other}`, 'DELETE', undefined]
    ]) {
      calls = [];
      res = await request(path, method, body);
      assert.equal(res.status, 403, `Hospital staff must not access ${method} ${path}`);
      assert.equal(calls.some(call => call.insert || call.update || call.upsert || call.rpc), false);
    }
    reset(); role = 'admin';
    res = await request(`/api/hospitals/${other}/stock`, 'PUT', { bloodType: 'O+', unitsAvailable: 3 }); assert.equal(res.status, 200);
    reset(); role = 'donor';
    res = await request('/api/alerts', 'POST', {}); assert.equal(res.status, 403);
    for (const [path, method, body] of [
      ['/api/donors/me/location', 'PATCH', { latitude: 9, longitude: 38, userId: other }],
      ['/api/donors/me/availability', 'PATCH', { available: false, userId: other }],
      ['/api/donors/me/history', 'GET', undefined]
    ]) {
      calls = []; res = await request(path, method, body); assert.equal(res.status, 200);
      assert.deepEqual(calls.find(c => c.table === 'donors').filters, [['profile_id', uid]]);
    }
    res = await request('/api/donors/me/location', 'PATCH', { latitude: 91, longitude: 0 }); assert.equal(res.status, 400);
    reset(); role = 'admin';
    res = await request('/api/donors/me/history', 'GET'); assert.equal(res.status, 403);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
