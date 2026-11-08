import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { getHospitalOperations } = await import('../src/controllers/hospitalOperationsController.js');
const hospitalId = '11111111-1111-4111-8111-111111111111';
function response() { return { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } }; }
test('hospital operation reads enforce ownership and preserve verification identities', async t => {
  const original = db.from;
  t.after(() => { db.from = original; });
  const queries = [];
  db.from = table => {
    const query = { table, filters: [] }; queries.push(query);
    return { select(fields) { query.fields = fields; return this; }, eq(key, value) { query.filters.push([key,value]); return this; }, order() { return this; }, maybeSingle() { return this; }, then(resolve, reject) { return Promise.resolve({ data: table === 'hospitals' ? { id: hospitalId, name: 'Hospital' } : table === 'donor_responses' ? [{ id: 'response', donor_id: 'real-donor', alert_id: 'real-alert', donation_status: 'pending' }] : [], error: null }).then(resolve,reject); } };
  };
  const denied = response(); await getHospitalOperations({ params: { id: hospitalId }, user: { role: 'hospital_staff', hospitalId: 'other' } }, denied);
  assert.equal(denied.code, 403); assert.equal(queries.length, 0);
  const unassigned = response(); await getHospitalOperations({ params: { id: hospitalId }, user: { role: 'hospital_staff', hospitalId: null } }, unassigned);
  assert.equal(unassigned.code, 403); assert.equal(queries.length, 0);
  const allowed = response(); await getHospitalOperations({ params: { id: hospitalId }, user: { role: 'hospital_staff', hospitalId } }, allowed);
  assert.equal(allowed.code, 200); assert.equal(allowed.body.responses[0].donor_id, 'real-donor'); assert.equal(allowed.body.responses[0].alert_id, 'real-alert');
  assert.ok(queries.find(query => query.table === 'emergency_alerts').filters.some(([key,value]) => key === 'hospital_id' && value === hospitalId));
  assert.ok(queries.find(query => query.table === 'donor_responses').filters.some(([key,value]) => key === 'emergency_alerts.hospital_id' && value === hospitalId));
  const admin = response(); await getHospitalOperations({ params: { id: hospitalId }, user: { role: 'admin' } }, admin); assert.equal(admin.code, 200);
});
