import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
process.env.SMS_PROVIDER = 'mock';
process.env.NODE_ENV = 'test';
const { supabaseAdmin: db } = await import('../src/config/supabaseAdmin.js');
let version = 0;
async function setup(t, response) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const calls = [];
  const warnings = [];
  const logs = [];
  t.mock.method(console, 'warn', (...args) => warnings.push(args));
  t.mock.method(console, 'info', (...args) => logs.push(args));
  t.mock.method(db, 'rpc', (name, parameters) => {
    calls.push({ name, parameters });
    return { abortSignal(signal) {
      assert.ok(signal instanceof AbortSignal);
      return response(name, parameters);
    } };
  });
  const service = await import(`../src/services/smsService.js?test=${++version}`);
  return { ...service, calls, warnings, logs };
}
async function flush() {
  await new Promise(resolve => setImmediate(resolve));
}

test('network failures back off, cap at 60s, throttle direct drains and reset on recovery', async t => {
  let error = { message: 'TypeError: fetch failed', details: 'ENOTFOUND' };
  const service = await setup(t, async () => ({ data: [], error }));
  for (const delay of [5000, 10000, 20000, 40000, 60000, 60000]) {
    const before = service.calls.length;
    await service.drainSmsQueue();
    assert.equal(service.calls.length, before + 1);
    assert.equal(service.warnings.at(-1)[0], `[SMS Queue] Network/Database connection unavailable. Retrying in ${delay / 1000}s...`);
    for (let attempt = 0; attempt < 5; attempt++) await service.drainSmsQueue();
    assert.equal(service.calls.length, before + 1);
    t.mock.timers.tick(delay - 1);
    await service.drainSmsQueue();
    assert.equal(service.calls.length, before + 1);
    t.mock.timers.tick(1);
  }
  error = null;
  await service.drainSmsQueue();
  error = { code: 'ECONNREFUSED' };
  await service.drainSmsQueue();
  assert.match(service.warnings.at(-1)[0], /Retrying in 5s/);
  assert.equal(service.logs.length, 0);
});

test('missing migrations warn once, probe once a minute, and resume after recovery', async t => {
  let error = { code: '42P01' };
  const service = await setup(t, async () => ({ data: [], error }));
  await service.drainSmsQueue();
  assert.equal(service.warnings[0][0], '[SMS Queue] Outbox table not found. Waiting for migration.');
  t.mock.timers.tick(5000);
  await service.drainSmsQueue();
  assert.equal(service.calls.length, 1);
  t.mock.timers.tick(55000);
  error = { code: 'PGRST202' };
  await service.drainSmsQueue();
  assert.equal(service.calls.length, 2);
  assert.equal(service.warnings.length, 1);
  t.mock.timers.tick(60000);
  error = null;
  await service.drainSmsQueue();
  error = { code: '42P01' };
  await service.drainSmsQueue();
  assert.equal(service.warnings.length, 2);
});

test('scheduler is singleton, backs off on rejected queries, recovers and can stop', async t => {
  let offline = true;
  const service = await setup(t, async () => {
    if (offline) throw Object.assign(new Error('Connection lost'), { cause: { code: 'ENOTFOUND' } });
    return { data: [] };
  });
  const worker = service.startSmsWorker();
  t.after(() => worker.stop());
  assert.equal(service.startSmsWorker(), worker);
  await flush();
  assert.equal(service.calls.length, 1);
  t.mock.timers.tick(5000); await flush();
  assert.equal(service.calls.length, 2);
  t.mock.timers.tick(5000); await flush();
  assert.equal(service.calls.length, 2);
  offline = false;
  t.mock.timers.tick(5000); await flush();
  assert.equal(service.calls.length, 3);
  t.mock.timers.tick(5000); await flush();
  assert.equal(service.calls.length, 4);
  worker.stop();
  t.mock.timers.tick(60000); await flush();
  assert.equal(service.calls.length, 4);
});

test('overlapping drains are ignored and empty queues produce no mock logs', async t => {
  let release;
  const service = await setup(t, () => new Promise(resolve => { release = resolve; }));
  const pending = service.drainSmsQueue();
  await service.drainSmsQueue();
  assert.equal(service.calls.length, 1);
  release({ data: [] });
  await pending;
  assert.equal(service.logs.length, 0);
  assert.equal(service.warnings.length, 0);
});

test('mock processing acknowledges actual jobs and logs only safe dispatch metadata', async t => {
  const job = { id: 'job-1', kind: 'dispatch', phone_number: '+251911123456', message: 'private message' };
  const service = await setup(t, async name => ({ data: name === 'claim_dispatch_sms' ? [job] : null }));
  await service.drainSmsQueue();
  assert.deepEqual(service.calls[1], { name: 'finish_dispatch_sms', parameters: { p_id: job.id, p_sent: true } });
  assert.deepEqual(service.logs, [['[SMS Queue] Mock dispatch processed.', { jobId: job.id, kind: job.kind }]]);
  assert.equal(service.warnings.length, 0);
});

test('acknowledgement database failures open the circuit without rewriting sent jobs as failures', async t => {
  const service = await setup(t, async name => name === 'claim_dispatch_sms'
    ? { data: [{ id: 'job-1' }, { id: 'job-2' }] }
    : { error: { code: 'XX000', message: 'private database details' } });
  await service.drainSmsQueue();
  assert.equal(service.calls.length, 2);
  assert.equal(service.calls[1].parameters.p_sent, true);
  assert.equal(service.logs.length, 0);
  assert.equal(service.warnings[0][0], '[SMS Queue] Database query failed. Retrying in 5s...');
  await service.drainSmsQueue();
  assert.equal(service.calls.length, 2);
});
