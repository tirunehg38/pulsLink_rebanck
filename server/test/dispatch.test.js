import test from 'node:test';
import assert from 'node:assert/strict';
import { compatibleBloodTypes } from '../src/services/bloodCompatibility.js';
process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

process.env.SMS_WEBHOOK_TOKEN = 'sms-token';
const { app } = await import('../src/index.js');
const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const userId = '11111111-1111-4111-8111-111111111111';
db.auth.getUser = async () => ({ data: { user: { id: userId } }, error: null });
db.from = () => ({ select() { return this; }, eq() { return this; }, async maybeSingle() {
  return { data: { id: userId, role: 'admin' }, error: null };
} });

test('RBC compatibility is recipient-specific and returns independent arrays', () => {
  assert.deepEqual(compatibleBloodTypes(' o- '), ['O-']);
  assert.equal(compatibleBloodTypes('AB+').length, 8);
  assert.deepEqual(compatibleBloodTypes('B-'), ['O-', 'B-']);
  assert.equal(compatibleBloodTypes('unknown'), null);
  compatibleBloodTypes('O-').push('A+');
  assert.deepEqual(compatibleBloodTypes('O-'), ['O-']);
});
test('routes enforce authorization and reject invalid inputs before querying the database', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [path, token, body, status] of [
      ['/api/alerts', '', {}, 401],
      ['/api/alerts', 'test-token', {}, 400],
      ['/api/alerts/not-a-uuid/accept', 'test-token', {}, 403],
      ['/api/sms/inbound', 'sms-token', { from: '+251911123456', text: 'yesterday' }, 400],
      ['/api/sms/inbound', 'sms-token', { from: 'invalid', text: 'YES' }, 400]
    ]) {
      const response = await fetch(base + path, { method: 'POST', headers: {
        'Content-Type': 'application/json', Authorization: `Bearer ${token}`
      }, body: JSON.stringify(body) });
      assert.equal(response.status, status);
      assert.equal(typeof (await response.json()).error, 'string');
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});
