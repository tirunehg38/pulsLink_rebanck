import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
process.env.AI_SERVICE_URL = 'http://127.0.0.1:8998';
process.env.AI_SERVICE_SECRET_KEY = 'test-ai-service-secret';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const adminId = '99999999-9999-4999-8999-999999999999';
const hospitalId1 = '11111111-1111-4111-8111-111111111111';
const hospitalId2 = '22222222-2222-4222-8222-222222222222';
const donorUserId = '88888888-8888-4888-8888-888888888888';

let currentRole = 'admin';
let currentUserId = adminId;

test('Admin Regional AI Blood Demand Prediction & Dispatch Suite', async (t) => {
  // Start mock AI FastAPI service on port 8998
  let mockAiCallCount = 0;
  let lastReceivedPayload = null;

  const mockAiServer = http.createServer((req, res) => {
    if (req.url === '/api/predict/regional-intelligence' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        mockAiCallCount++;
        lastReceivedPayload = JSON.parse(body || '{}');

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          generated_at: new Date().toISOString(),
          region_name: 'Bahir Dar',
          overview: {
            total_hospitals_analyzed: 2,
            critical_shortage_count: 1,
            high_risk_facilities_count: 1,
            predicted_regional_demand_24h: 12.0,
            predicted_regional_demand_3d: 36.0,
            predicted_regional_demand_7d: 84.0,
            total_available_units: 15,
            net_regional_status: 'DEFICIT',
            regional_shortage_score: 65.5,
            critical_blood_types: ['B+'],
            recommended_transfers_count: 1,
            donor_campaigns_count: 1,
            expiry_rescue_transfers_count: 1
          },
          hospital_predictions: [
            {
              hospital_id: hospitalId1,
              hospital_name: 'Felege Hiwot Referral Hospital',
              blood_type: 'B+',
              blood_component: 'whole_blood',
              current_stock: 0,
              predicted_demand_24h: 6.0,
              predicted_demand_3d: 15.0,
              predicted_demand_7d: 30.0,
              predicted_shortage_24h: 6,
              predicted_shortage_3d: 15,
              predicted_shortage_7d: 30,
              estimated_time_to_shortage_hours: 0.0,
              risk_level: 'CRITICAL',
              risk_score: 0.95,
              confidence: 'high',
              data_sufficiency: 'sufficient',
              ai_explanation: 'Immediate stockout at Felege Hiwot Hospital for B+.',
              recommended_action: 'Initiate immediate inter-hospital blood transfer.'
            },
            {
              hospital_id: hospitalId2,
              hospital_name: 'Gambi General Hospital',
              blood_type: 'B+',
              blood_component: 'whole_blood',
              current_stock: 12,
              predicted_demand_24h: 1.0,
              predicted_demand_3d: 3.0,
              predicted_demand_7d: 7.0,
              predicted_shortage_24h: 0,
              predicted_shortage_3d: 0,
              predicted_shortage_7d: 0,
              estimated_time_to_shortage_hours: 120.0,
              risk_level: 'LOW',
              risk_score: 0.15,
              confidence: 'high',
              data_sufficiency: 'sufficient',
              ai_explanation: 'Adequate stock buffer at Gambi Hospital.',
              recommended_action: 'Maintain standard storage.'
            }
          ],
          transfer_recommendations: [
            {
              id: 'rec-test-1234',
              destination_hospital_id: hospitalId1,
              destination_hospital_name: 'Felege Hiwot Referral Hospital',
              source_hospital_id: hospitalId2,
              source_hospital_name: 'Gambi General Hospital',
              blood_type: 'B+',
              blood_component: 'whole_blood',
              recommended_units: 4,
              distance_km: 1.8,
              estimated_travel_minutes: 8,
              source_available_before: 12,
              source_remaining_after: 8,
              urgency: 'critical',
              priority_rank: 1,
              rationale: 'Gambi General Hospital has 12 units of B+; transfers 4 units with 8 remaining (safe buffer).',
              is_external_or_donor_needed: false,
              is_expiry_rescue: true
            }
          ],
          donor_mobilization_campaigns: [
            {
              id: 'camp-test-5678',
              target_facility_id: hospitalId1,
              target_facility_name: 'Felege Hiwot Referral Hospital',
              target_facility_type: 'hospital',
              blood_type: 'B+',
              projected_shortage_units: 6,
              recommended_donors_count: 2,
              candidate_donor_ids: [donorUserId],
              nearest_donor_distance_km: 1.2,
              urgency: 'critical',
              rationale: 'Proactive mobilization for 2 nearby eligible B+ donors.',
              status: 'recommended'
            }
          ],
          advisory_disclaimer: 'Clinical decision-support advisory.'
        }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockAiServer.listen(8998, resolve));

  // Mock Supabase Auth
  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') {
      return { data: { user: null }, error: { message: 'Invalid token' } };
    }
    return {
      data: { user: { id: currentUserId, email: 'admin@pulselink.org' } },
      error: null
    };
  };

  // Mock Supabase Database
  db.from = (table) => {
    let eqFilters = {};
    const chain = {
      select() { return this; },
      eq(col, val) {
        eqFilters[col] = val;
        return this;
      },
      in() { return this; },
      neq() { return this; },
      order() { return this; },
      limit() { return this; },
      maybeSingle() {
        if (table === 'profiles') {
          return Promise.resolve({
            data: { id: currentUserId, full_name: 'Regional Admin', role: currentRole, hospital_id: null },
            error: null
          });
        }
        if (table === 'blood_inventory') {
          return Promise.resolve({
            data: { id: 'inv-row-1', units_available: 12 },
            error: null
          });
        }
        return Promise.resolve({ data: null, error: null });
      },
      update() {
        return this;
      },
      insert(payload) {
        if (table === 'emergency_alerts') {
          return {
            select() {
              return {
                single: async () => ({
                  data: {
                    id: 'alert-camp-1',
                    hospital_id: payload.hospital_id,
                    blood_type: payload.blood_type,
                    units_needed: payload.units_needed,
                    status: payload.status
                  },
                  error: null
                })
              };
            }
          };
        }
        return Promise.resolve({ data: null, error: null });
      },
      upsert() {
        return Promise.resolve({ data: null, error: null });
      },
      then(resolve) {
        if (table === 'profiles') {
          return resolve({
            data: { id: currentUserId, role: currentRole, hospital_id: null },
            error: null
          });
        }
        if (table === 'hospitals') {
          return resolve({
            data: [
              {
                id: hospitalId1,
                name: 'Felege Hiwot Referral Hospital',
                location: '0101000020E61000003D0AD7A3705D43405C8FC2F5281C2240',
                verified: true,
                status: 'active'
              },
              {
                id: hospitalId2,
                name: 'Gambi General Hospital',
                location: '0101000020E61000006EA301BC05B24240ABCFD556EC2F2740',
                verified: true,
                status: 'active'
              }
            ],
            error: null
          });
        }
        if (table === 'blood_inventory') {
          return resolve({
            data: [
              { hospital_id: hospitalId1, blood_type: 'B+', blood_component: 'whole_blood', units_available: 0 },
              { hospital_id: hospitalId2, blood_type: 'B+', blood_component: 'whole_blood', units_available: 12 }
            ],
            error: null
          });
        }
        if (table === 'emergency_alerts') {
          return resolve({
            data: [
              {
                id: 'alert-1',
                hospital_id: hospitalId1,
                blood_type: 'B+',
                blood_component: 'whole_blood',
                units_needed: 6,
                units_fulfilled: 0,
                urgency: 'critical',
                status: 'matching',
                created_at: new Date().toISOString()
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

  // Helper request function
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;

  async function makeReq(method, path, body = null, token = 'valid-token') {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json };
  }

  t.after(() => {
    server.close();
    mockAiServer.close();
  });

  await t.test('1. Security check: rejects unauthorized or non-admin requests', async () => {
    // No token
    const resNoAuth = await makeReq('GET', '/api/admin/ai/overview', null, null);
    assert.equal(resNoAuth.status, 401);

    // Donor token
    currentRole = 'donor';
    currentUserId = donorUserId;
    const resDonor = await makeReq('GET', '/api/admin/ai/overview', null, 'donor-token');
    assert.equal(resDonor.status, 403);

    // Reset to admin
    currentRole = 'admin';
    currentUserId = adminId;
  });

  await t.test('2. POST /api/admin/ai/analyze - executes regional network analysis', async () => {
    const res = await makeReq('POST', '/api/admin/ai/analyze', {});
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.overview.critical_shortage_count, 1);
    assert.equal(res.body.overview.regional_shortage_score, 65.5);
    assert.ok(mockAiCallCount >= 1);
    assert.ok(lastReceivedPayload.hospitals.length >= 2);
  });

  await t.test('3. GET /api/admin/ai/overview - returns cached regional telemetry KPIs', async () => {
    const res = await makeReq('GET', '/api/admin/ai/overview');
    assert.equal(res.status, 200);
    assert.equal(res.body.region_name, 'Bahir Dar');
    assert.equal(res.body.overview.total_hospitals_analyzed, 2);
    assert.deepEqual(res.body.overview.critical_blood_types, ['B+']);
  });

  await t.test('4. GET /api/admin/ai/hospital-predictions - filters by bloodType and riskLevel', async () => {
    // All predictions
    const resAll = await makeReq('GET', '/api/admin/ai/hospital-predictions');
    assert.equal(resAll.status, 200);
    assert.equal(resAll.body.total, 2);

    // Filter by riskLevel=CRITICAL
    const resCrit = await makeReq('GET', '/api/admin/ai/hospital-predictions?riskLevel=CRITICAL');
    assert.equal(resCrit.status, 200);
    assert.equal(resCrit.body.total, 1);
    assert.equal(resCrit.body.predictions[0].hospital_id, hospitalId1);

    // Filter by non-existent bloodType
    const resNone = await makeReq('GET', '/api/admin/ai/hospital-predictions?bloodType=AB-');
    assert.equal(resNone.status, 200);
    assert.equal(resNone.body.total, 0);
  });

  await t.test('5. GET /api/admin/ai/transfer-recommendations - returns ranked transfer recommendations', async () => {
    const res = await makeReq('GET', '/api/admin/ai/transfer-recommendations');
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 1);
    assert.equal(res.body.recommendations[0].id, 'rec-test-1234');
    assert.equal(res.body.recommendations[0].recommended_units, 4);
    assert.equal(res.body.recommendations[0].status, 'pending');
  });

  await t.test('6. POST /api/admin/ai/recommendations/:id/approve - executes approval workflow', async () => {
    const res = await makeReq('POST', '/api/admin/ai/recommendations/rec-test-1234/approve');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.recommendation.status, 'approved');

    // Subsequent approval should reject as already approved
    const resDouble = await makeReq('POST', '/api/admin/ai/recommendations/rec-test-1234/approve');
    assert.equal(resDouble.status, 400);
  });

  await t.test('7. POST /api/admin/ai/recommendations/:id/reject - declines recommendation with reason', async () => {
    // Add another recommendation to cache for rejection testing
    const res = await makeReq('POST', '/api/admin/ai/recommendations/rec-test-1234/reject', {
      reason: 'Clinical priority shift'
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.recommendation.status, 'rejected');
    assert.equal(res.body.recommendation.rejection_reason, 'Clinical priority shift');
  });

  await t.test('8. GET /api/admin/ai/donor-campaigns & POST launch - launches proactive donor drive', async () => {
    const listRes = await makeReq('GET', '/api/admin/ai/donor-campaigns');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.total, 1);
    assert.equal(listRes.body.campaigns[0].id, 'camp-test-5678');

    const launchRes = await makeReq('POST', '/api/admin/ai/donor-campaigns/camp-test-5678/launch');
    assert.equal(launchRes.status, 200);
    assert.equal(launchRes.body.success, true);
    assert.equal(launchRes.body.campaign.status, 'launched');
    assert.equal(launchRes.body.campaign.invited_donors_count, 1);
  });
});
