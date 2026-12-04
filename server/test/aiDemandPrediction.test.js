import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
process.env.AI_SERVICE_URL = 'http://127.0.0.1:8999';
process.env.AI_SERVICE_SECRET_KEY = 'test-ai-service-secret';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const hospitalId1 = '22222222-2222-4222-8222-222222222222';
const hospitalId2 = '33333333-3333-4333-8333-333333333333';
const staffUserId = '11111111-1111-4111-8111-111111111111';
const adminUserId = '99999999-9999-4999-8999-999999999999';
const donorUserId = '88888888-8888-4888-8888-888888888888';

let currentRole = 'hospital_staff';
let currentUserId = staffUserId;
let currentHospitalId = hospitalId1;

test('AI Blood Demand Prediction API Suite - GET /api/ai/demand-prediction', async (t) => {
  // Set up mock AI FastAPI service
  let lastReceivedPayload = null;
  let lastReceivedHeaders = null;
  let mockAiResponseStatus = 200;
  let mockAiResponseBody = {
    hospital_id: hospitalId1,
    forecast_days: 7,
    generated_at: new Date().toISOString(),
    seven_day_total_predicted_demand: 18.5,
    fourteen_day_total_predicted_demand: 36.0,
    overall_shortage_risk: 'CRITICAL',
    overall_risk_score: 0.88,
    data_sufficiency: 'sufficient',
    group_forecasts: [
      {
        blood_type: 'O-',
        blood_component: 'whole_blood',
        forecast_days: 7,
        predicted_demand: 8.5,
        seven_day_predicted_demand: 8.5,
        fourteen_day_predicted_demand: 16.0,
        daily_forecasts: [
          { day_offset: 1, date: '2026-11-12', predicted_units: 1.2 },
          { day_offset: 2, date: '2026-11-13', predicted_units: 1.2 }
        ],
        data_sufficiency: 'sufficient',
        sufficiency_reason: null,
        historical_sample_count: 14,
        uncertainty: { lower: 6.0, upper: 11.0, standard_error: 1.25, confidence_level: 0.95 },
        shortage_risk: {
          risk_level: 'CRITICAL',
          risk_score: 0.88,
          usable_inventory: 2,
          expected_incoming: 1,
          stock_reservations: 1,
          net_available: 2,
          projected_shortage: 7,
          status_label: 'Critical projected deficit: 7 units short over 7 days.'
        },
        model_info: {
          model_type: 'ml_ridge_regression',
          baseline_model: 'baseline_moving_average',
          is_ml_used: true,
          chronological_validation: {
            validation_window_days: 7,
            baseline: { mae: 1.2, rmse: 1.5 },
            machine_learning: { mae: 0.9, rmse: 1.1, trained: true }
          }
        },
        recommended_actions: [
          'Urgent: Broadcast emergency dispatch for O- Whole Blood to registered donors within 15 km.'
        ]
      }
    ],
    global_recommendations: [
      'Critical alert: O- projected stockouts detected. Mobilize regional blood bank dispatch.'
    ],
    advisory_disclaimer: 'Recommendations and forecasts are advisory decision-support estimates. Hospital clinical staff make all final medical triage and dispatch decisions.'
  };

  const mockFastApiServer = http.createServer((req, res) => {
    lastReceivedHeaders = req.headers;
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        lastReceivedPayload = JSON.parse(body);
      } catch {
        lastReceivedPayload = null;
      }
      res.writeHead(mockAiResponseStatus, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(mockAiResponseBody));
    });
  });

  await new Promise(resolve => mockFastApiServer.listen(8999, '127.0.0.1', resolve));

  // Set up Supabase DB Mocking
  const originalFrom = db.from;
  const originalRpc = db.rpc;
  const originalGetUser = db.auth.getUser;

  db.auth.getUser = async () => ({
    data: {
      user: {
        id: currentUserId,
        email: 'staff@pulselink.org'
      }
    },
    error: null
  });

  db.from = (table) => {
    let eqFilters = {};
    const chain = {
      select() { return this; },
      eq(col, val) {
        eqFilters[col] = val;
        return this;
      },
      neq() { return this; },
      in() { return this; },
      order() { return this; },
      async maybeSingle() {
        if (table === 'profiles') {
          return {
            data: { id: currentUserId, role: currentRole, full_name: 'Test Staff' },
            error: null
          };
        }
        if (table === 'hospital_staff') {
          return {
            data: { hospital_id: currentHospitalId, staff_role: 'chief_dispatcher' },
            error: null
          };
        }
        if (table === 'hospitals') {
          if (eqFilters.id === hospitalId1 || eqFilters.id === hospitalId2) {
            return {
              data: {
                id: eqFilters.id,
                name: 'Tikur Anbessa Hospital',
                verified: true
              },
              error: null
            };
          }
          return { data: null, error: null };
        }
        return { data: null, error: null };
      },
      async single() {
        return this.maybeSingle();
      },
      then(resolve) {
        if (table === 'emergency_alerts') {
          return resolve({
            data: [
              {
                id: 'alert-1',
                blood_type: 'O-',
                blood_component: 'whole_blood',
                units_needed: 3,
                urgency: 'critical',
                status: 'fulfilled',
                created_at: '2026-11-01T10:00:00Z'
              },
              {
                id: 'alert-2',
                blood_type: 'O-',
                blood_component: 'whole_blood',
                units_needed: 2,
                urgency: 'high',
                status: 'fulfilled',
                created_at: '2026-11-05T10:00:00Z'
              }
            ],
            error: null
          });
        }
        if (table === 'blood_inventory') {
          return resolve({
            data: [
              { blood_type: 'O-', blood_component: 'whole_blood', units_available: 2 },
              { blood_type: 'A+', blood_component: 'whole_blood', units_available: 6 }
            ],
            error: null
          });
        }
        if (table === 'donor_responses') {
          return resolve({
            data: [
              {
                id: 'resp-1',
                alert_id: 'alert-1',
                donation_status: 'pending',
                units_donated: 1,
                emergency_alerts: {
                  hospital_id: hospitalId1,
                  blood_type: 'O-',
                  blood_component: 'whole_blood',
                  status: 'matching'
                }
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

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    db.from = originalFrom;
    db.rpc = originalRpc;
    db.auth.getUser = originalGetUser;
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => mockFastApiServer.close(resolve));
  });

  // 1. Authentication & Authorization Tests
  await t.test('GET /api/ai/demand-prediction - 401 when unauthenticated', async () => {
    const res = await fetch(`${base}/api/ai/demand-prediction`);
    assert.equal(res.status, 401);
  });

  await t.test('GET /api/ai/demand-prediction - 403 when user has donor role', async () => {
    currentRole = 'donor';
    currentUserId = donorUserId;

    const res = await fetch(`${base}/api/ai/demand-prediction`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.ok(data.error.includes('Access requires one of'));
  });

  await t.test('GET /api/ai/demand-prediction - 403 when hospital_staff queries another hospital', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    const res = await fetch(`${base}/api/ai/demand-prediction?hospitalId=${hospitalId2}`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.ok(data.error.includes('limited to your assigned hospital'));
  });

  await t.test('GET /api/ai/demand-prediction - 400 when invalid forecast days', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    // Test days=5
    const res5 = await fetch(`${base}/api/ai/demand-prediction?days=5`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res5.status, 400);
    const data5 = await res5.json();
    assert.ok(data5.error.includes('days must be 7 or 14'));

    // Test days=invalid
    const resBad = await fetch(`${base}/api/ai/demand-prediction?days=notanumber`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(resBad.status, 400);
  });

  await t.test('GET /api/ai/demand-prediction - 404 when hospital does not exist', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;

    const fakeHospitalId = '00000000-0000-0000-0000-000000000000';
    const res = await fetch(`${base}/api/ai/demand-prediction?hospitalId=${fakeHospitalId}`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 404);
    const data = await res.json();
    assert.equal(data.error, 'Hospital not found.');
  });

  await t.test('GET /api/ai/demand-prediction - 200 Success for hospital_staff with 7-day default', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    const res = await fetch(`${base}/api/ai/demand-prediction`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const data = await res.json();

    assert.equal(data.hospital_id, hospitalId1);
    assert.equal(data.forecast_days, 7);
    assert.equal(data.overall_shortage_risk, 'CRITICAL');
    assert.ok(data.advisory_disclaimer);

    // Verify service-to-service auth header passed to FastAPI
    assert.ok(lastReceivedHeaders['x-ai-service-key'] === 'test-ai-service-secret' ||
              lastReceivedHeaders['authorization']?.includes('test-ai-service-secret'));

    // Verify payload passed to FastAPI
    assert.equal(lastReceivedPayload.hospital_id, hospitalId1);
    assert.equal(lastReceivedPayload.forecast_days, 7);
    assert.ok(Array.isArray(lastReceivedPayload.historical_requests));
    assert.ok(Array.isArray(lastReceivedPayload.inventory));
    assert.ok(Array.isArray(lastReceivedPayload.expected_incoming));
    assert.ok(Array.isArray(lastReceivedPayload.stock_reservations));
  });

  await t.test('GET /api/ai/demand-prediction - 200 Success for admin with 14-day forecast', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;

    const res = await fetch(`${base}/api/ai/demand-prediction?hospitalId=${hospitalId2}&days=14`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    assert.equal(lastReceivedPayload.forecast_days, 14);
    assert.equal(lastReceivedPayload.hospital_id, hospitalId2);
  });

  await t.test('GET /api/ai/demand-prediction - 503 when AI service is unavailable', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    // Temporarily point to a non-listening port
    const oldUrl = process.env.AI_SERVICE_URL;
    process.env.AI_SERVICE_URL = 'http://127.0.0.1:59999';

    const res = await fetch(`${base}/api/ai/demand-prediction`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 503);
    const data = await res.json();
    assert.ok(data.error.includes('AI prediction service is currently unavailable'));

    process.env.AI_SERVICE_URL = oldUrl;
  });
});
