import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const centralBankId = '00000000-0000-4000-8000-000000000001';
const miniBankId = '22222222-2222-4222-8222-222222222222';
const otherHospitalId = '33333333-3333-4333-8333-333333333333';
const adminUserId = '99999999-9999-4999-8999-999999999999';
const miniStaffUserId = '88888888-8888-4888-8888-888888888888';

test('Cold-Chain Blood Units, Component Separation & FIFO Suite', async (t) => {
  let currentUser = { id: adminUserId, role: 'admin', hospitalId: centralBankId };
  let unitsStore = [];
  let inventoryStore = [];

  const hospitals = [
    { id: centralBankId, name: 'Amhara Regional Central Blood Bank', facility_type: 'central_blood_bank', verified: true, status: 'active' },
    { id: miniBankId, name: 'Bahir Dar Mini Blood Bank', facility_type: 'mini_blood_bank', verified: true, status: 'active' },
    { id: otherHospitalId, name: 'Other Hospital', facility_type: 'hospital', verified: true, status: 'active' }
  ];

  function resetStores() {
    const today = new Date().toISOString().slice(0, 10);
    const futureSoon = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const futureLate = new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10);
    const pastDate = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);

    unitsStore = [
      {
        id: 'aaaaaaaa-1111-4111-8111-111111111111',
        hospital_id: centralBankId,
        bag_code: 'PL-WB-LATE',
        blood_type: 'O+',
        blood_component: 'whole_blood',
        units: 3,
        collection_date: today,
        expiry_date: futureLate,
        source_type: 'central_intake',
        status: 'available'
      },
      {
        id: 'bbbbbbbb-2222-4222-8222-222222222222',
        hospital_id: centralBankId,
        bag_code: 'PL-WB-SOON',
        blood_type: 'O+',
        blood_component: 'whole_blood',
        units: 2,
        collection_date: today,
        expiry_date: futureSoon,
        source_type: 'central_intake',
        status: 'available'
      },
      {
        id: 'cccccccc-3333-4333-8333-333333333333',
        hospital_id: centralBankId,
        bag_code: 'PL-PLT-EXPIRED',
        blood_type: 'A+',
        blood_component: 'platelets',
        units: 1,
        collection_date: pastDate,
        expiry_date: pastDate,
        source_type: 'central_intake',
        status: 'available'
      }
    ];

    inventoryStore = [
      { id: 'inv-1', hospital_id: centralBankId, blood_type: 'O+', blood_component: 'whole_blood', units_available: 5 },
      { id: 'inv-2', hospital_id: centralBankId, blood_type: 'A+', blood_component: 'platelets', units_available: 1 }
    ];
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
    let isInsert = false;

    const chain = {
      select() { return this; },
      eq(col, val) { filters[col] = val; return this; },
      order() { return this; },
      limit() { return this; },
      update(payload) {
        mutation = { type: 'update', payload };
        return this;
      },
      insert(payload) {
        isInsert = true;
        const created = {
          id: `dddddddd-0000-4000-8000-${String(unitsStore.length + 1).padStart(12, '0')}`,
          ...payload
        };
        if (table === 'blood_units') unitsStore.push(created);
        return {
          select() {
            return {
              single: async () => ({ data: created, error: null })
            };
          }
        };
      },
      upsert(payload) {
        if (table === 'blood_inventory') {
          const existingIdx = inventoryStore.findIndex(
            (r) => r.hospital_id === payload.hospital_id &&
              r.blood_type === payload.blood_type &&
              (r.blood_component || 'whole_blood') === (payload.blood_component || 'whole_blood')
          );
          if (existingIdx >= 0) {
            inventoryStore[existingIdx] = { ...inventoryStore[existingIdx], ...payload };
          } else {
            inventoryStore.push({ id: `inv-${inventoryStore.length + 1}`, ...payload });
          }
        }
        return Promise.resolve({ data: payload, error: null });
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return {
            data: { id: currentUser.id, full_name: 'Test User', role: currentUser.role, hospital_id: currentUser.hospitalId },
            error: null
          };
        }
        if (table === 'hospital_staff') {
          return { data: { hospital_id: currentUser.hospitalId, staff_role: 'staff' }, error: null };
        }
        if (table === 'hospitals') {
          if (filters.facility_type === 'central_blood_bank') return { data: hospitals[0], error: null };
          if (filters.id) return { data: hospitals.find((h) => h.id === filters.id) || null, error: null };
          return { data: hospitals[0], error: null };
        }
        if (table === 'blood_units') {
          const match = unitsStore.find((u) =>
            (!filters.id || u.id === filters.id) &&
            (!filters.hospital_id || u.hospital_id === filters.hospital_id)
          );
          return { data: match || null, error: null };
        }
        if (table === 'blood_inventory') {
          const match = inventoryStore.find((r) =>
            (!filters.hospital_id || r.hospital_id === filters.hospital_id) &&
            (!filters.blood_type || r.blood_type === filters.blood_type) &&
            (!filters.blood_component || (r.blood_component || 'whole_blood') === filters.blood_component)
          );
          return { data: match || null, error: null };
        }
        return { data: null, error: null };
      },
      single() {
        if (mutation && table === 'blood_units') {
          const idx = unitsStore.findIndex((u) => u.id === filters.id);
          if (idx >= 0) {
            unitsStore[idx] = { ...unitsStore[idx], ...mutation.payload };
            return Promise.resolve({ data: unitsStore[idx], error: null });
          }
        }
        return this.maybeSingle();
      },
      then(resolve) {
        if (mutation && !isInsert) {
          if (table === 'blood_units' && filters.id) {
            const idx = unitsStore.findIndex((u) => u.id === filters.id);
            if (idx >= 0) unitsStore[idx] = { ...unitsStore[idx], ...mutation.payload };
          } else if (table === 'blood_inventory' && filters.id) {
            const idx = inventoryStore.findIndex((r) => r.id === filters.id);
            if (idx >= 0) inventoryStore[idx] = { ...inventoryStore[idx], ...mutation.payload };
          }
          return resolve({ data: null, error: null });
        }
        if (table === 'blood_units') {
          let rows = unitsStore.filter((u) =>
            (!filters.hospital_id || u.hospital_id === filters.hospital_id) &&
            (!filters.status || u.status === filters.status)
          );
          rows = [...rows].sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
          return resolve({ data: rows, error: null });
        }
        if (table === 'blood_inventory') {
          const rows = inventoryStore.filter((r) => !filters.hospital_id || r.hospital_id === filters.hospital_id);
          return resolve({ data: rows, error: null });
        }
        return resolve({ data: [], error: null });
      }
    };
    return chain;
  };

  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(() => server.close());

  await t.test('GET /api/admin/central-bank returns FIFO-ordered units and summary', async () => {
    resetStores();
    currentUser = { id: adminUserId, role: 'admin', hospitalId: centralBankId };
    const res = await fetch(`${baseUrl}/api/admin/central-bank`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.centralBank.id, centralBankId);
    assert.equal(body.units[0].bag_code, 'PL-PLT-EXPIRED');
    assert.equal(body.units[1].bag_code, 'PL-WB-SOON');
    assert.equal(body.summary.expiredCount, 1);
    assert.equal(body.summary.expiringSoonCount, 2);
  });

  await t.test('POST /api/admin/central-bank/units records intake and increments component stock', async () => {
    resetStores();
    currentUser = { id: adminUserId, role: 'admin', hospitalId: centralBankId };
    const res = await fetch(`${baseUrl}/api/admin/central-bank/units`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        bloodType: 'B-',
        bloodComponent: 'platelets',
        units: 4
      })
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.unit.blood_type, 'B-');
    assert.equal(body.unit.blood_component, 'platelets');
    assert.equal(body.unitsAvailable, 4);
  });

  await t.test('POST /api/admin/central-bank/units/:unitId/separate splits whole blood into RBC + Plasma', async () => {
    resetStores();
    currentUser = { id: adminUserId, role: 'admin', hospitalId: centralBankId };
    const targetId = 'aaaaaaaa-1111-4111-8111-111111111111';
    const res = await fetch(`${baseUrl}/api/admin/central-bank/units/${targetId}/separate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ targetComponents: ['red_blood_cells', 'plasma'] })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.createdUnits.length, 2);
    assert.equal(unitsStore.find((u) => u.id === targetId).status, 'separated');
    assert.equal(inventoryStore.find((r) => r.blood_type === 'O+' && r.blood_component === 'whole_blood').units_available, 2);
    assert.equal(inventoryStore.find((r) => r.blood_type === 'O+' && r.blood_component === 'red_blood_cells').units_available, 3);
    assert.equal(inventoryStore.find((r) => r.blood_type === 'O+' && r.blood_component === 'plasma').units_available, 3);
  });

  await t.test('POST /api/admin/central-bank/units/sweep-expired quarantines expired bag and deducts inventory', async () => {
    resetStores();
    currentUser = { id: adminUserId, role: 'admin', hospitalId: centralBankId };
    const res = await fetch(`${baseUrl}/api/admin/central-bank/units/sweep-expired`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.expiredBatches, 1);
    assert.equal(body.expiredUnits, 1);
    assert.equal(unitsStore.find((u) => u.bag_code === 'PL-PLT-EXPIRED').status, 'expired');
    assert.equal(inventoryStore.find((r) => r.blood_type === 'A+' && r.blood_component === 'platelets').units_available, 0);
  });

  await t.test('mini_bank_staff can manage units for own Mini Blood Bank but not another hospital', async () => {
    resetStores();
    currentUser = { id: miniStaffUserId, role: 'mini_bank_staff', hospitalId: miniBankId };

    const ownRes = await fetch(`${baseUrl}/api/hospitals/${miniBankId}/units`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ bloodType: 'O-', bloodComponent: 'whole_blood', units: 2 })
    });
    assert.equal(ownRes.status, 201);

    const otherRes = await fetch(`${baseUrl}/api/hospitals/${otherHospitalId}/units`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(otherRes.status, 403);
  });
});
