import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const centralBankId = '00000000-0000-4000-8000-000000000001';
const miniBankNearId = '22222222-2222-4222-8222-222222222222';
const miniBankFarId = '33333333-3333-4333-8333-333333333333';
const donorProfileId = '44444444-4444-4444-8444-444444444444';
const donorId = '55555555-5555-4555-8555-555555555555';
const miniStaffId = '66666666-6666-4666-8666-666666666666';
const appointmentId = '77777777-7777-4777-8777-777777777777';
const screeningId = '88888888-8888-4888-8888-888888888888';

test('Voluntary Donor -> Nearest Mini Blood Bank & Staff Desk Suite', async (t) => {
  let currentUser = { id: donorProfileId, role: 'donor', hospitalId: null };
  let appointmentsStore = [];
  let screeningsStore = [];
  let inventoryStore = [];
  let donorRow = null;
  let bloodUnitsStore = [];

  const hospitals = [
    {
      id: centralBankId,
      name: 'Amhara Regional Central Blood Bank',
      facility_type: 'central_blood_bank',
      accepts_voluntary_donors: true,
      daily_donor_capacity: 80,
      verified: true,
      status: 'active',
      location: { type: 'Point', coordinates: [37.3908, 11.5936] }
    },
    {
      id: miniBankNearId,
      name: 'Bahir Dar Near Mini Blood Bank',
      facility_type: 'mini_blood_bank',
      accepts_voluntary_donors: true,
      daily_donor_capacity: 20,
      verified: true,
      status: 'active',
      location: { type: 'Point', coordinates: [37.3915, 11.5940] }
    },
    {
      id: miniBankFarId,
      name: 'Bahir Dar Far Mini Blood Bank',
      facility_type: 'mini_blood_bank',
      accepts_voluntary_donors: true,
      daily_donor_capacity: 20,
      verified: true,
      status: 'active',
      location: { type: 'Point', coordinates: [37.4500, 11.6500] }
    }
  ];

  function resetStores() {
    donorRow = {
      id: donorId,
      profile_id: donorProfileId,
      blood_type: 'O+',
      available: true,
      last_donation_date: null,
      location: { type: 'Point', coordinates: [37.3914, 11.5939] }
    };
    appointmentsStore = [
      {
        id: appointmentId,
        donor_id: donorId,
        hospital_id: miniBankNearId,
        scheduled_at: new Date(Date.now() + 3600000).toISOString(),
        status: 'booked',
        units_donated: 1
      }
    ];
    screeningsStore = [
      {
        id: screeningId,
        donor_id: donorId,
        answers: {
          chronicIllness: false,
          medication: false,
          recentDonation: false,
          feelingUnwell: false,
          recentProcedure: false,
          recentTravel: false
        },
        status: 'pending_review',
        created_at: new Date().toISOString()
      }
    ];
    inventoryStore = [
      { id: 'inv-m', hospital_id: miniBankNearId, blood_type: 'O+', blood_component: 'whole_blood', units_available: 3 }
    ];
    bloodUnitsStore = [];
  }

  resetStores();

  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') return { data: { user: null }, error: { message: 'Invalid' } };
    return { data: { user: { id: currentUser.id, email: 'user@pulselink.org' } }, error: null };
  };

  db.rpc = async () => ({ data: null, error: { message: 'Use controller fallback' } });

  db.from = (table) => {
    const filters = {};
    let mutation = null;

    const chain = {
      select() { return this; },
      eq(col, val) { filters[col] = val; return this; },
      in() { return this; },
      order() { return this; },
      limit() { return this; },
      update(payload) {
        mutation = payload;
        return this;
      },
      insert(payload) {
        if (table === 'blood_units') {
          const created = { id: `unit-${bloodUnitsStore.length + 1}`, ...payload };
          bloodUnitsStore.push(created);
          return { select() { return { single: async () => ({ data: created, error: null }) }; } };
        }
        return { select() { return { single: async () => ({ data: payload, error: null }) }; } };
      },
      upsert(payload) {
        return Promise.resolve({ data: payload, error: null });
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return {
            data: { id: currentUser.id, full_name: 'Abebe Donor', phone_number: '+251911223344', role: currentUser.role, hospital_id: currentUser.hospitalId },
            error: null
          };
        }
        if (table === 'hospital_staff') {
          return { data: { hospital_id: currentUser.hospitalId, staff_role: 'mini_bank_admin' }, error: null };
        }
        if (table === 'donors') {
          return { data: donorRow, error: null };
        }
        if (table === 'hospitals') {
          return { data: hospitals.find((h) => h.id === filters.id) || null, error: null };
        }
        if (table === 'donor_appointments') {
          return { data: appointmentsStore.find((a) => a.id === filters.id && (!filters.hospital_id || a.hospital_id === filters.hospital_id)) || null, error: null };
        }
        if (table === 'donor_screenings') {
          return { data: screeningsStore.find((s) => s.id === filters.id) || null, error: null };
        }
        if (table === 'blood_inventory') {
          return {
            data: inventoryStore.find((r) => r.hospital_id === filters.hospital_id && r.blood_type === filters.blood_type) || null,
            error: null
          };
        }
        return { data: null, error: null };
      },
      single() {
        if (mutation && table === 'donor_appointments') {
          const idx = appointmentsStore.findIndex((a) => a.id === filters.id);
          if (idx >= 0) {
            appointmentsStore[idx] = { ...appointmentsStore[idx], ...mutation };
            return Promise.resolve({ data: appointmentsStore[idx], error: null });
          }
        }
        if (mutation && table === 'donor_screenings') {
          const idx = screeningsStore.findIndex((s) => s.id === filters.id);
          if (idx >= 0) {
            screeningsStore[idx] = { ...screeningsStore[idx], ...mutation };
            return Promise.resolve({ data: screeningsStore[idx], error: null });
          }
        }
        return this.maybeSingle();
      },
      then(resolve) {
        if (mutation) {
          if (table === 'donors') donorRow = { ...donorRow, ...mutation };
          if (table === 'blood_inventory' && filters.id) {
            const idx = inventoryStore.findIndex((r) => r.id === filters.id);
            if (idx >= 0) inventoryStore[idx] = { ...inventoryStore[idx], ...mutation };
          }
          return resolve({ data: null, error: null });
        }
        if (table === 'hospitals') return resolve({ data: hospitals, error: null });
        if (table === 'donor_appointments') {
          return resolve({ data: appointmentsStore.filter((a) => !filters.hospital_id || a.hospital_id === filters.hospital_id), error: null });
        }
        if (table === 'donor_screenings') return resolve({ data: screeningsStore, error: null });
        if (table === 'donors') return resolve({ data: [donorRow], error: null });
        if (table === 'profiles') return resolve({ data: [{ id: donorProfileId, full_name: 'Abebe Donor', phone_number: '+251911223344' }], error: null });
        return resolve({ data: [], error: null });
      }
    };
    return chain;
  };

  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(() => server.close());

  await t.test('GET /api/donors/me/nearest-centers returns nearest Mini Blood Bank first with slot capacity', async () => {
    resetStores();
    currentUser = { id: donorProfileId, role: 'donor', hospitalId: null };
    const res = await fetch(`${baseUrl}/api/donors/me/nearest-centers`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.centers[0].id, miniBankNearId);
    assert.equal(body.centers[0].facility_type, 'mini_blood_bank');
    assert.ok(body.centers[0].distanceKm <= body.centers[1].distanceKm);
  });

  await t.test('Mini Bank staff can check in donor, clear screening, and confirm voluntary donation to credit stock', async () => {
    resetStores();
    currentUser = { id: miniStaffId, role: 'mini_bank_staff', hospitalId: miniBankNearId };

    // 1. Load desk
    const deskRes = await fetch(`${baseUrl}/api/hospitals/${miniBankNearId}/voluntary-desk`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(deskRes.status, 200);
    const desk = await deskRes.json();
    assert.equal(desk.summary.upcomingCount, 1);
    assert.equal(desk.summary.pendingScreeningsCount, 1);

    // 2. Check in
    const checkInRes = await fetch(`${baseUrl}/api/hospitals/${miniBankNearId}/appointments/${appointmentId}/check-in`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(checkInRes.status, 200);
    assert.equal(appointmentsStore[0].status, 'checked_in');

    // 3. Clear screening
    const screenRes = await fetch(`${baseUrl}/api/hospitals/${miniBankNearId}/screenings/${screeningId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ status: 'cleared', reviewNotes: 'Vitals normal, Hb 14.2' })
    });
    assert.equal(screenRes.status, 200);
    assert.equal(screeningsStore[0].status, 'cleared');

    // 4. Confirm voluntary donation -> creates blood_units bag, increments inventory (3 -> 4), sets donor cooldown
    const completeRes = await fetch(`${baseUrl}/api/hospitals/${miniBankNearId}/appointments/${appointmentId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ unitsDonated: 1 })
    });
    assert.equal(completeRes.status, 200);
    const completeBody = await completeRes.json();
    assert.equal(completeBody.unitsAvailable, 4);
    assert.equal(appointmentsStore[0].status, 'completed');
    assert.equal(bloodUnitsStore.length, 1);
    assert.equal(bloodUnitsStore[0].source_type, 'voluntary_donor');
    assert.equal(donorRow.available, false);
    assert.ok(donorRow.last_donation_date);
  });
});
