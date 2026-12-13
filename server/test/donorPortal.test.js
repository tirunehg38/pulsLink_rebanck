import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { getPortalRecords, saveAppointment, cancelAppointment, saveScreening, validateScreening, savePreferences, declineAlert, getNearestDonationCenters, alertNearestHospital } = await import('../src/controllers/donorPortalController.js');
const profileId = '11111111-1111-4111-8111-111111111111';
const donorId = '22222222-2222-4222-8222-222222222222';
const hospitalId = '33333333-3333-4333-8333-333333333333';
const alertId = '44444444-4444-4444-8444-444444444444';
const appointmentId = '55555555-5555-4555-8555-555555555555';
function response() { return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }
function mockTables(rows, calls) {
  db.from = table => {
    const call = { table, filters: [] }; calls.push(call);
    const chain = {
      select(fields) { call.fields = fields; return this; },
      eq(key, value) { call.filters.push([key, value]); return this; },
      in(key, value) { call.filters.push([key, value]); return this; },
      gt(key, value) { call.filters.push([key, value]); return this; },
      order() { return this; }, limit() { return this; },
      update(body) { call.update = body; return this; }, insert(body) { call.insert = body; return this; },
      upsert(body, options) { call.upsert = body; call.options = options; return this; },
      single() { return this; }, maybeSingle() { return this; },
      then(resolve, reject) { return Promise.resolve({ data: rows[table] ?? null, error: null }).then(resolve, reject); }
    }; return chain;
  };
}
test('Donor portal ownership and validation', async t => {
  const originalFrom = db.from; const originalRpc = db.rpc;
  t.after(() => { db.from = originalFrom; db.rpc = originalRpc; });
  await t.test('portal scopes sensitive records and only exposes matched unhandled alerts', async () => {
    const calls = [];
    mockTables({ donors: { id: donorId, available: true, blood_type: 'B-', last_donation_date: null }, donor_appointments: [], donor_screenings: [], donor_responses: [], dispatch_sms_outbox: [{ alert_id: alertId }], emergency_alerts: [{ id: alertId }] }, calls);
    const res = response(); await getPortalRecords({ user: { id: profileId } }, res);
    assert.equal(res.statusCode, 200); assert.equal(res.body.daysRemaining, 0);
    assert.deepEqual(res.body.alerts, [{ id: alertId }]);
    assert.ok(calls.find(call => call.table === 'donors').filters.some(([key,value]) => key === 'profile_id' && value === profileId));
    for (const table of ['donor_appointments','donor_screenings','donor_preferences','donor_responses','dispatch_sms_outbox','donor_account_requests']) {
      assert.ok(calls.filter(call => call.table === table).every(call => call.filters.some(([key,value]) => key === 'donor_id' && value === donorId)), table);
    }
    assert.ok(calls.find(call => call.table === 'emergency_alerts').filters.some(([key,value]) => key === 'id' && value.includes(alertId)));
    assert.ok(calls.find(call => call.table === 'emergency_alerts').fields.includes('hospitals!emergency_alerts_hospital_id_fkey(name)'));
    assert.ok(calls.find(call => call.table === 'donor_responses' && call.fields.includes('confirmed_at')).filters.some(([key,value]) => key === 'donation_status' && value === 'confirmed'));
    assert.ok(calls.find(call => call.table === 'donor_responses' && call.fields.includes('confirmed_at')).fields.includes('hospitals!emergency_alerts_hospital_id_fkey(name)'));
  });
  await t.test('portal returns accepted pending dispatches in activeDispatches with ETA', async () => {
    const calls = [];
    mockTables({
      donors: { id: donorId, available: false, blood_type: 'O-', last_donation_date: null },
      donor_appointments: [],
      donor_screenings: [],
      donor_responses: [{ alert_id: alertId, response: 'accepted', eta_minutes: 20, donation_status: 'pending' }],
      dispatch_sms_outbox: [{ alert_id: alertId }],
      emergency_alerts: [{ id: alertId, hospital_id: hospitalId, blood_type: 'O-', status: 'fulfilled', hospitals: { name: 'Felege Hiwot' } }]
    }, calls);
    const res = response(); await getPortalRecords({ user: { id: profileId } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.alerts, []);
    assert.equal(res.body.activeDispatches.length, 1);
    assert.equal(res.body.activeDispatches[0].id, alertId);
    assert.equal(res.body.activeDispatches[0].eta_minutes, 20);
    assert.equal(res.body.activeDispatches[0].donation_status, 'pending');
  });
  await t.test('screening rejects incomplete answers and missing consent', async () => {
    assert.throws(() => validateScreening({ chronicIllness: false }, true));
    const answers = { chronicIllness: false, medication: true, recentDonation: false, feelingUnwell: false, recentProcedure: false, recentTravel: false };
    assert.throws(() => validateScreening(answers, false));
    const calls = []; mockTables({ donors: { id: donorId }, donor_screenings: { id: 'saved' } }, calls);
    const res = response(); await saveScreening({ user: { id: profileId }, body: { answers, consent: true, donor_id: 'another-user' } }, res);
    assert.equal(res.statusCode, 201); assert.equal(calls.find(call => call.insert).insert.donor_id, donorId);
    assert.equal(calls.find(call => call.insert).insert.status, undefined);
  });
  await t.test('booking uses authenticated identity, rejects past times and maps conflicts', async () => {
    let params;
    db.rpc = async (name, body) => { params = body; return { data: null, error: { code: '23505' } }; };
    const res = response(); await saveAppointment({ user: { id: profileId }, params: {}, body: { hospitalId, scheduledAt: new Date(Date.now() + 86400000).toISOString(), profile_id: 'other-user' } }, res);
    assert.equal(res.statusCode, 409); assert.equal(params.p_profile_id, profileId);
    db.rpc = async () => ({ data: null, error: { code: 'P0003', message: 'Selected blood bank has reached its daily donor capacity for that date' } });
    const full = response(); await saveAppointment({ user: { id: profileId }, params: {}, body: { hospitalId, scheduledAt: new Date(Date.now() + 86400000).toISOString() } }, full);
    assert.equal(full.statusCode, 409); assert.match(full.body.error, /daily donor capacity/i);
    const invalid = response(); await saveAppointment({ user: { id: profileId }, params: {}, body: { hospitalId, scheduledAt: '2000-01-01' } }, invalid);
    assert.equal(invalid.statusCode, 400);
  });
  await t.test('cancelling another donor appointment returns not found', async () => {
    const calls = []; mockTables({ donors: { id: donorId }, donor_appointments: null }, calls);
    const res = response(); await cancelAppointment({ user: { id: profileId }, params: { id: appointmentId } }, res);
    assert.equal(res.statusCode, 404);
    const update = calls.find(call => call.table === 'donor_appointments');
    assert.ok(update.filters.some(([key,value]) => key === 'donor_id' && value === donorId));
    assert.ok(update.filters.some(([key,value]) => key === 'status' && value === 'booked'));
  });
  await t.test('preferences reject unknown fields and nonboolean values', async () => {
    for (const body of [{ donor_id: donorId }, { location_sharing: 'false' }, {}]) {
      const res = response(); await savePreferences({ user: { id: profileId }, body }, res); assert.equal(res.statusCode, 400);
    }
  });
  await t.test('declining requires a match and preserves an existing accepted response', async () => {
    const calls = []; mockTables({ donors: { id: donorId }, dispatch_sms_outbox: null }, calls);
    const unmatched = response(); await declineAlert({ user: { id: profileId }, params: { id: alertId } }, unmatched);
    assert.equal(unmatched.statusCode, 404); assert.ok(!calls.some(call => call.upsert));
    mockTables({ donors: { id: donorId }, dispatch_sms_outbox: { id: 'invitation' } }, calls);
    const res = response(); await declineAlert({ user: { id: profileId }, params: { id: alertId } }, res);
    const insert = calls.find(call => call.upsert); assert.equal(insert.options.ignoreDuplicates, true); assert.equal(insert.upsert.eta_minutes, 0);
  });
  await t.test('nearest-centers enriches active compatible emergency alerts and sorts nearest-first', async () => {
    const farHospitalId = '66666666-6666-4666-8666-666666666666';
    const calls = [];
    mockTables({
      donors: { id: donorId, blood_type: 'O-', location: { type: 'Point', coordinates: [37.3916, 11.5936] } },
      hospitals: [
        {
          id: farHospitalId,
          name: 'Far Hospital',
          verified: true,
          status: 'active',
          facility_type: 'hospital',
          accepts_voluntary_donors: true,
          daily_donor_capacity: 20,
          location: { type: 'Point', coordinates: [37.4500, 11.6500] }
        },
        {
          id: hospitalId,
          name: 'Near Hospital',
          verified: true,
          status: 'active',
          facility_type: 'mini_blood_bank',
          accepts_voluntary_donors: true,
          daily_donor_capacity: 25,
          location: { type: 'Point', coordinates: [37.3920, 11.5940] }
        }
      ],
      donor_appointments: [],
      emergency_alerts: [
        { id: alertId, hospital_id: hospitalId, blood_type: 'A+', units_needed: 2, urgency: 'critical', status: 'matching', created_at: new Date().toISOString() }
      ]
    }, calls);

    const res = response();
    await getNearestDonationCenters({ user: { id: profileId }, query: { includeHospitals: 'true' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.originSource, 'saved');
    assert.equal(res.body.centers.length, 2);
    assert.equal(res.body.centers[0].id, hospitalId);
    assert.equal(res.body.centers[0].activeCompatibleAlertsCount, 1);
    assert.equal(res.body.centers[0].topCompatibleAlert.urgency, 'critical');
    assert.equal(res.body.recommendedNearest.id, hospitalId);
  });
  await t.test('alertNearestHospital picks nearest eligible hospital, books slot, and rejects missing location', async () => {
    const calls = [];
    mockTables({
      donors: { id: donorId, blood_type: 'O+', location: null },
      hospitals: [
        {
          id: hospitalId,
          name: 'Near Mini Bank',
          verified: true,
          status: 'active',
          facility_type: 'mini_blood_bank',
          accepts_voluntary_donors: true,
          daily_donor_capacity: 25,
          location: { type: 'Point', coordinates: [37.3920, 11.5940] }
        }
      ],
      donor_appointments: []
    }, calls);

    const missingLoc = response();
    await alertNearestHospital({ user: { id: profileId }, body: {} }, missingLoc);
    assert.equal(missingLoc.statusCode, 400);
    assert.match(missingLoc.body.error, /gps location/i);

    let rpcParams;
    db.rpc = async (name, params) => {
      if (name === 'book_donor_appointment') {
        rpcParams = params;
        return { data: { id: appointmentId, hospital_id: params.p_hospital_id, scheduled_at: params.p_scheduled_at, status: 'booked' }, error: null };
      }
      return { data: null, error: null };
    };

    const ok = response();
    await alertNearestHospital({ user: { id: profileId }, body: { latitude: 11.5936, longitude: 37.3916, etaMinutes: 15 } }, ok);
    assert.equal(ok.statusCode, 201);
    assert.equal(rpcParams.p_hospital_id, hospitalId);
    assert.equal(ok.body.hospital.id, hospitalId);
    assert.equal(ok.body.etaMinutes, 15);
    assert.ok(ok.body.distanceMeters >= 0);
  });
});
