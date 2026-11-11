import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
process.env.GEMINI_API_KEY = 'test_gemini_api_key';

const {
  parseLocationCoordinates,
  calculateHaversineDistanceMeters,
  generateRuleBasedFallback,
  evaluateHospitalDispatchWithAI,
  STANDARD_BLOOD_TYPES
} = await import('../src/services/aiHospitalMatcher.js');

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const hospitalId1 = '22222222-2222-4222-8222-222222222222';
const hospitalId2 = '33333333-3333-4333-8333-333333333333';
const hospitalId3 = '44444444-4444-4444-4444-444444444444';
const staffUserId = '11111111-1111-4111-8111-111111111111';
const adminUserId = '99999999-9999-4999-8999-999999999999';
const donorUserId = '88888888-8888-4888-8888-888888888888';

let currentRole = 'admin';
let currentUserId = adminUserId;
let currentHospitalId = hospitalId1;

test('AI Hospital Matcher Service - Unit Tests', async (t) => {
  await t.test('parseLocationCoordinates handles all standard PostGIS / GeoJSON / WKT formats', () => {
    // 1. GeoJSON format
    const geojson = parseLocationCoordinates({ type: 'Point', coordinates: [38.7515, 9.0192] });
    assert.deepEqual(geojson, { latitude: 9.0192, longitude: 38.7515 });

    // 2. Direct object
    const directObj = parseLocationCoordinates({ latitude: 9.0192, longitude: 38.7515 });
    assert.deepEqual(directObj, { latitude: 9.0192, longitude: 38.7515 });

    // 3. Shorthand lat/lng
    const latLngObj = parseLocationCoordinates({ lat: 9.0192, lng: 38.7515 });
    assert.deepEqual(latLngObj, { latitude: 9.0192, longitude: 38.7515 });

    // 4. WKT
    const wkt = parseLocationCoordinates('POINT(38.7515 9.0192)');
    assert.deepEqual(wkt, { latitude: 9.0192, longitude: 38.7515 });

    // 5. SRID prefixed WKT
    const sridWkt = parseLocationCoordinates('SRID=4326;POINT(38.7515 9.0192)');
    assert.deepEqual(sridWkt, { latitude: 9.0192, longitude: 38.7515 });

    // 6. Null or invalid
    assert.equal(parseLocationCoordinates(null), null);
    assert.equal(parseLocationCoordinates('INVALID_POINT'), null);
  });

  await t.test('calculateHaversineDistanceMeters returns accurate distances', () => {
    // Distance between Addis Ababa ~ (9.0192, 38.7515) and ~ (9.0550, 38.7300) is approx 4.6 km
    const dist = calculateHaversineDistanceMeters(9.0192, 38.7515, 9.0550, 38.7300);
    assert.ok(dist > 4000 && dist < 5000, `Expected ~4.6km, got ${dist}m`);

    // Distance to same point is 0
    assert.equal(calculateHaversineDistanceMeters(9.0, 38.0, 9.0, 38.0), 0);
  });

  await t.test('generateRuleBasedFallback - SINGLE_HOSPITAL strategy', () => {
    const fallback = generateRuleBasedFallback({
      requestingHospital: { id: hospitalId1, name: 'Tikur Anbessa Hospital' },
      emergencyDetails: { bloodType: 'O-', unitsNeeded: 2, urgency: 'critical' },
      candidateHospitals: [
        {
          hospitalId: hospitalId2,
          hospitalName: 'St. Paul Hospital',
          distanceMeters: 4500,
          compatibleUnitsAvailable: 3,
          exactUnitsAvailable: 3,
        }
      ],
      nearbyDonors: []
    });

    assert.equal(fallback.strategy, 'SINGLE_HOSPITAL');
    assert.equal(fallback.confidenceScore, 95);
    assert.ok(fallback.clinicalRationale.includes('Single-source fulfillment'));
    assert.equal(fallback.recommendedHospitalAllocations.length, 1);
    assert.equal(fallback.recommendedHospitalAllocations[0].hospitalId, hospitalId2);
    assert.equal(fallback.recommendedHospitalAllocations[0].unitsToDispatch, 2);
    assert.equal(fallback.donorDispatchPlan.length, 0);
  });

  await t.test('generateRuleBasedFallback - SPLIT_SUPPLY strategy', () => {
    const fallback = generateRuleBasedFallback({
      requestingHospital: { id: hospitalId1, name: 'Tikur Anbessa Hospital' },
      emergencyDetails: { bloodType: 'A+', unitsNeeded: 4, urgency: 'high' },
      candidateHospitals: [
        {
          hospitalId: hospitalId2,
          hospitalName: 'St. Paul Hospital',
          distanceMeters: 3000,
          compatibleUnitsAvailable: 2,
        },
        {
          hospitalId: hospitalId3,
          hospitalName: 'Zewditu Hospital',
          distanceMeters: 5000,
          compatibleUnitsAvailable: 3,
        }
      ],
      nearbyDonors: []
    });

    assert.equal(fallback.strategy, 'SPLIT_SUPPLY');
    assert.equal(fallback.confidenceScore, 88);
    assert.ok(fallback.clinicalRationale.includes('pooled across 2 nearest partner facilities'));
    assert.equal(fallback.recommendedHospitalAllocations.length, 2);
    assert.equal(fallback.recommendedHospitalAllocations[0].unitsToDispatch, 2);
    assert.equal(fallback.recommendedHospitalAllocations[1].unitsToDispatch, 2);
    assert.equal(fallback.donorDispatchPlan.length, 0);
  });

  await t.test('generateRuleBasedFallback - TIER2_DONOR_DISPATCH strategy with deficit', () => {
    const fallback = generateRuleBasedFallback({
      requestingHospital: { id: hospitalId1, name: 'Tikur Anbessa Hospital' },
      emergencyDetails: { bloodType: 'O-', unitsNeeded: 3, urgency: 'critical' },
      candidateHospitals: [
        {
          hospitalId: hospitalId2,
          hospitalName: 'St. Paul Hospital',
          distanceMeters: 3000,
          compatibleUnitsAvailable: 1,
        }
      ],
      nearbyDonors: [
        { donorId: 'donor-1', bloodType: 'O-', distanceMeters: 1200 },
        { donorId: 'donor-2', bloodType: 'O-', distanceMeters: 2400 },
      ]
    });

    assert.equal(fallback.strategy, 'TIER2_DONOR_DISPATCH');
    assert.equal(fallback.confidenceScore, 82);
    assert.ok(fallback.clinicalRationale.includes('Tier-2'));
    assert.equal(fallback.recommendedHospitalAllocations.length, 1);
    assert.equal(fallback.recommendedHospitalAllocations[0].unitsToDispatch, 1);
    // Deficit is 2 (3 needed - 1 from hospital), so 2 donors are planned
    assert.equal(fallback.donorDispatchPlan.length, 2);
    assert.equal(fallback.donorDispatchPlan[0].donorId, 'donor-1');
    assert.equal(fallback.donorDispatchPlan[0].priority, 'HIGH');
  });

  await t.test('evaluateHospitalDispatchWithAI executes safe fallback when Gemini API fails', async () => {
    const result = await evaluateHospitalDispatchWithAI({
      requestingHospital: { id: hospitalId1, name: 'Tikur Anbessa', latitude: 9.0192, longitude: 38.7515 },
      emergencyDetails: { bloodType: 'O-', compatibleTypes: ['O-'], unitsNeeded: 1, urgency: 'critical' },
      candidateHospitals: [
        {
          hospitalId: hospitalId2,
          hospitalName: 'St. Paul',
          distanceMeters: 4500,
          compatibleUnitsAvailable: 2,
          exactUnitsAvailable: 2,
          verified: true,
          inventory: { 'O-': 2 }
        }
      ],
      nearbyDonors: []
    });

    // Validates that it doesn't crash and returns the required JSON structure
    assert.ok(result.strategy);
    assert.ok(typeof result.confidenceScore === 'number');
    assert.ok(result.clinicalRationale);
    assert.ok(Array.isArray(result.recommendedHospitalAllocations));
    assert.ok(Array.isArray(result.donorDispatchPlan));
    assert.equal(result.isAiGenerated, false);
    assert.ok(result.fallbackReason);
  });
});

test('AI Hospital & Donor Matching API Suite - POST /api/alerts/ai-match', async (t) => {
  // Mock DB handlers
  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') return { data: { user: null }, error: { message: 'Invalid token' } };
    return { data: { user: { id: currentUserId, email: 'user@test.org' } }, error: null };
  };

  db.from = (table) => {
    let eqFilters = {};
    let inList = null;

    const chain = {
      select() { return this; },
      order() { return this; },
      eq(col, val) {
        eqFilters[col] = val;
        return this;
      },
      neq(col, val) {
        eqFilters[`neq_${col}`] = val;
        return this;
      },
      in(col, list) {
        inList = list;
        return this;
      },
      or() {
        return this;
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return { data: { id: currentUserId, role: currentRole, full_name: 'Test Dispatcher' }, error: null };
        }
        if (table === 'hospital_staff') {
          return { data: { hospital_id: currentHospitalId, staff_role: 'chief_dispatcher' }, error: null };
        }
        if (table === 'hospitals') {
          if (eqFilters.id === hospitalId1) {
            return {
              data: {
                id: hospitalId1,
                name: 'Tikur Anbessa Hospital',
                verified: true,
                location: { type: 'Point', coordinates: [38.7515, 9.0192] }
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
        if (table === 'hospitals') {
          return resolve({
            data: [
              {
                id: hospitalId2,
                name: 'St. Paul Hospital',
                verified: true,
                location: { type: 'Point', coordinates: [38.7300, 9.0550] }
              }
            ],
            error: null
          });
        }
        if (table === 'blood_inventory' || table === 'hospital_stock') {
          return resolve({
            data: [
              { hospital_id: hospitalId2, blood_type: 'O-', units_available: 5 },
              { hospital_id: hospitalId2, blood_type: 'A+', units_available: 10 }
            ],
            error: null
          });
        }
        if (table === 'hospital_staff') {
          return resolve({
            data: [
              {
                hospital_id: hospitalId2,
                staff_role: 'Blood Bank Manager',
                profiles: { id: 'prof-2', full_name: 'Dr. Almaz', phone_number: '+251911998877' }
              }
            ],
            error: null
          });
        }
        if (table === 'donors') {
          return resolve({
            data: [
              {
                id: 'donor-uuid-1',
                profile_id: 'prof-donor-1',
                blood_type: 'O-',
                available: true,
                last_donation_date: null,
                location: { type: 'Point', coordinates: [38.7530, 9.0200] },
                profiles: { id: 'prof-donor-1', full_name: 'Sara Donor', phone_number: '+251922334455' }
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
    if (rpcName === 'search_nearby_hospitals') {
      return {
        data: [
          {
            id: hospitalId2,
            name: 'St. Paul Hospital',
            verified: true,
            latitude: 9.0550,
            longitude: 38.7300,
            distance_meters: 4500
          }
        ],
        error: null
      };
    }
    if (rpcName === 'match_eligible_donors') {
      return {
        data: [
          {
            donor_id: 'donor-uuid-1',
            donor_name: 'Sara Donor',
            blood_type: 'O-',
            distance_meters: 1500
          }
        ],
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

  await t.test('POST /api/alerts/ai-match - 401 when unauthenticated', async () => {
    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hospitalId: hospitalId1, bloodType: 'O-', unitsNeeded: 2, urgency: 'critical' })
    });
    assert.equal(res.status, 401);
  });

  await t.test('POST /api/alerts/ai-match - 403 when user has donor role', async () => {
    currentRole = 'donor';
    currentUserId = donorUserId;

    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ hospitalId: hospitalId1, bloodType: 'O-', unitsNeeded: 2, urgency: 'critical' })
    });
    assert.equal(res.status, 403);
  });

  await t.test('POST /api/alerts/ai-match - 403 when hospital_staff queries for another hospital', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({
        hospitalId: hospitalId2, // Staff belongs to hospitalId1, but requests hospitalId2
        bloodType: 'O-',
        unitsNeeded: 2,
        urgency: 'critical'
      })
    });
    assert.equal(res.status, 403);
    const json = await res.json();
    assert.ok(json.error.includes('Forbidden'));
  });

  await t.test('POST /api/alerts/ai-match - 400 when invalid UUID', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;

    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ hospitalId: 'not-a-uuid', bloodType: 'O-', unitsNeeded: 2, urgency: 'critical' })
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.ok(json.error.includes('UUID'));
  });

  await t.test('POST /api/alerts/ai-match - 400 when invalid bloodType', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;

    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ hospitalId: hospitalId1, bloodType: 'Z_POSITIVE', unitsNeeded: 2, urgency: 'critical' })
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.ok(json.error.includes('bloodType'));
  });

  await t.test('POST /api/alerts/ai-match - 400 when invalid unitsNeeded', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;

    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ hospitalId: hospitalId1, bloodType: 'O-', unitsNeeded: 0, urgency: 'critical' })
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.ok(json.error.includes('unitsNeeded'));
  });

  await t.test('POST /api/alerts/ai-match - 400 when invalid urgency', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;

    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ hospitalId: hospitalId1, bloodType: 'O-', unitsNeeded: 2, urgency: 'super_urgent' })
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.ok(json.error.includes('urgency'));
  });

  await t.test('POST /api/alerts/ai-match - 404 when hospital not found', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;
    const nonExistentHospitalId = '00000000-0000-4000-8000-000000000000';

    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ hospitalId: nonExistentHospitalId, bloodType: 'O-', unitsNeeded: 2, urgency: 'critical' })
    });
    assert.equal(res.status, 404);
  });

  await t.test('POST /api/alerts/ai-match - 200 Success for admin with structured output', async () => {
    currentRole = 'admin';
    currentUserId = adminUserId;

    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({
        hospitalId: hospitalId1,
        bloodType: 'O-',
        unitsNeeded: 2,
        urgency: 'critical',
        patientCondition: 'Emergency trauma resuscitation',
        radiusMeters: 15000
      })
    });

    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.success, true);
    assert.ok(body.aiAnalysis);
    assert.equal(['SINGLE_HOSPITAL', 'SPLIT_SUPPLY', 'TIER2_DONOR_DISPATCH'].includes(body.aiAnalysis.strategy), true);
    assert.ok(typeof body.aiAnalysis.confidenceScore === 'number');
    assert.ok(typeof body.aiAnalysis.clinicalRationale === 'string');
    assert.ok(Array.isArray(body.aiAnalysis.recommendedHospitalAllocations));
    assert.ok(Array.isArray(body.aiAnalysis.donorDispatchPlan));
    assert.ok(body.dataSources);
    assert.ok(typeof body.dataSources.hospitalsCount === 'number');
    assert.ok(typeof body.dataSources.donorsCount === 'number');
  });

  await t.test('POST /api/alerts/ai-match - 200 Success for hospital_staff using assigned hospital', async () => {
    currentRole = 'hospital_staff';
    currentUserId = staffUserId;
    currentHospitalId = hospitalId1;

    const res = await fetch(`${base}/api/alerts/ai-match`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({
        // hospitalId omitted: defaults to req.user.hospitalId
        bloodType: 'A+',
        unitsNeeded: 1,
        urgency: 'high'
      })
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.aiAnalysis);
  });
});
