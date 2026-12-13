import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';

const { supabaseAdmin: db } = await import('../src/config/supabaseClient.js');
const { app } = await import('../src/index.js');

const centralBankId = '00000000-0000-4000-8000-000000000001';
const miniBankId = '22222222-2222-4222-8222-222222222222';
const hospitalId = '33333333-3333-4333-8333-333333333333';
const hospStaffId = '77777777-7777-4777-8777-777777777777';
const miniStaffId = '88888888-8888-4888-8888-888888888888';

test('Inter-Facility Blood Transfers (Hospital <-> Mini Bank <-> Central Bank) Suite', async (t) => {
  let currentUser = { id: hospStaffId, role: 'hospital_staff', hospitalId };
  let transfersStore = [];
  let inventoryStore = [];
  let unitsStore = [];

  const hospitals = [
    { id: centralBankId, name: 'Amhara Regional Central Blood Bank', facility_type: 'central_blood_bank', parent_facility_id: null, verified: true, status: 'active', location: { type: 'Point', coordinates: [37.3908, 11.5936] } },
    { id: miniBankId, name: 'Bahir Dar North Mini Blood Bank', facility_type: 'mini_blood_bank', parent_facility_id: centralBankId, verified: true, status: 'active', location: { type: 'Point', coordinates: [37.4400, 11.6300] } },
    { id: hospitalId, name: 'Felege Hiwot Hospital', facility_type: 'hospital', parent_facility_id: miniBankId, verified: true, status: 'active', location: { type: 'Point', coordinates: [37.3916, 11.5936] } }
  ];

  function resetStores() {
    transfersStore = [];
    inventoryStore = [
      { id: 'inv-c', hospital_id: centralBankId, blood_type: 'O-', blood_component: 'whole_blood', units_available: 15 },
      { id: 'inv-m', hospital_id: miniBankId, blood_type: 'O-', blood_component: 'whole_blood', units_available: 6 },
      { id: 'inv-h', hospital_id: hospitalId, blood_type: 'O-', blood_component: 'whole_blood', units_available: 1 }
    ];
    unitsStore = [
      {
        id: 'bag-1',
        hospital_id: miniBankId,
        bag_code: 'PL-WB-MB-01',
        blood_type: 'O-',
        blood_component: 'whole_blood',
        units: 4,
        collection_date: '2026-12-01',
        expiry_date: '2027-01-05',
        source_type: 'voluntary_donor',
        status: 'available',
        transfer_request_id: null
      }
    ];
  }

  resetStores();

  db.auth.getUser = async (token) => {
    if (!token || token === 'invalid') return { data: { user: null }, error: { message: 'Invalid' } };
    return { data: { user: { id: currentUser.id, email: 'staff@pulselink.org' } }, error: null };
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
        if (table === 'blood_transfer_requests') {
          const created = {
            id: `11111111-1111-4111-8111-${String(transfersStore.length + 1).padStart(12, '0')}`,
            units_dispatched: 0,
            created_at: new Date().toISOString(),
            ...payload
          };
          transfersStore.push(created);
          return {
            select() {
              return { single: async () => ({ data: created, error: null }) };
            }
          };
        }
        if (table === 'blood_units') {
          const created = { id: `bag-${unitsStore.length + 1}`, ...payload };
          unitsStore.push(created);
          return {
            select() {
              return { single: async () => ({ data: created, error: null }) };
            },
            then(resolve) { return resolve({ data: created, error: null }); }
          };
        }
        return { select() { return { single: async () => ({ data: payload, error: null }) }; } };
      },
      upsert(payload) {
        if (table === 'blood_inventory') {
          const idx = inventoryStore.findIndex(
            (r) => r.hospital_id === payload.hospital_id && r.blood_type === payload.blood_type && (r.blood_component || 'whole_blood') === (payload.blood_component || 'whole_blood')
          );
          if (idx >= 0) inventoryStore[idx] = { ...inventoryStore[idx], ...payload };
          else inventoryStore.push({ id: `inv-${inventoryStore.length + 1}`, ...payload });
        }
        return Promise.resolve({ data: payload, error: null });
      },
      async maybeSingle() {
        if (table === 'profiles') {
          return {
            data: { id: currentUser.id, full_name: 'Staff', role: currentUser.role, hospital_id: currentUser.hospitalId },
            error: null
          };
        }
        if (table === 'hospital_staff') {
          return { data: { hospital_id: currentUser.hospitalId, staff_role: 'staff' }, error: null };
        }
        if (table === 'hospitals') {
          if (filters.facility_type === 'central_blood_bank') return { data: hospitals[0], error: null };
          return { data: hospitals.find((h) => h.id === filters.id) || null, error: null };
        }
        if (table === 'blood_transfer_requests') {
          return { data: transfersStore.find((t) => t.id === filters.id) || null, error: null };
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
        if (mutation && table === 'blood_transfer_requests') {
          const idx = transfersStore.findIndex((t) => t.id === filters.id);
          if (idx >= 0) {
            transfersStore[idx] = { ...transfersStore[idx], ...mutation };
            return Promise.resolve({ data: transfersStore[idx], error: null });
          }
        }
        return this.maybeSingle();
      },
      then(resolve) {
        if (mutation) {
          if (table === 'blood_inventory' && filters.id) {
            const idx = inventoryStore.findIndex((r) => r.id === filters.id);
            if (idx >= 0) inventoryStore[idx] = { ...inventoryStore[idx], ...mutation };
          } else if (table === 'blood_units') {
            unitsStore.forEach((u, i) => {
              if ((!filters.id || u.id === filters.id) && (!filters.transfer_request_id || u.transfer_request_id === filters.transfer_request_id)) {
                unitsStore[i] = { ...u, ...mutation };
              }
            });
          }
          return resolve({ data: null, error: null });
        }
        if (table === 'hospitals') return resolve({ data: hospitals, error: null });
        if (table === 'blood_transfer_requests') return resolve({ data: transfersStore, error: null });
        if (table === 'blood_inventory') {
          return resolve({
            data: inventoryStore.filter((r) =>
              (!filters.hospital_id || r.hospital_id === filters.hospital_id) &&
              (!filters.blood_type || r.blood_type === filters.blood_type)
            ),
            error: null
          });
        }
        if (table === 'blood_units') {
          return resolve({
            data: unitsStore.filter((u) =>
              (!filters.hospital_id || u.hospital_id === filters.hospital_id) &&
              (!filters.status || u.status === filters.status) &&
              (!filters.transfer_request_id || u.transfer_request_id === filters.transfer_request_id)
            ),
            error: null
          });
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

  await t.test('GET /api/transfers/suppliers prioritizes parent Mini Blood Bank first, then Central Blood Bank', async () => {
    resetStores();
    currentUser = { id: hospStaffId, role: 'hospital_staff', hospitalId };
    const res = await fetch(`${baseUrl}/api/transfers/suppliers`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.suppliers[0].id, miniBankId);
    assert.equal(body.suppliers[0].isParentBranch, true);
    assert.equal(body.suppliers[1].id, centralBankId);
  });

  await t.test('Full Hospital -> Mini Blood Bank transfer lifecycle (request -> FIFO dispatch -> deliver)', async () => {
    resetStores();

    // 1. Hospital requests 3 units of O- (auto-routes to parent Mini Blood Bank)
    currentUser = { id: hospStaffId, role: 'hospital_staff', hospitalId };
    const reqRes = await fetch(`${baseUrl}/api/transfers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ bloodType: 'O-', unitsRequested: 3, urgency: 'critical' })
    });
    assert.equal(reqRes.status, 201);
    const { transfer } = await reqRes.json();
    assert.equal(transfer.supplier_facility_id, miniBankId);
    assert.equal(transfer.status, 'requested');

    // 2. Hospital staff cannot dispatch supplier's stock (403)
    const unauthDispatch = await fetch(`${baseUrl}/api/transfers/${transfer.id}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ unitsDispatched: 3 })
    });
    assert.equal(unauthDispatch.status, 403);

    // 3. Mini Bank staff dispatches 3 units (FIFO splits 4-unit bag -> 1 remaining + 3 in_transit)
    currentUser = { id: miniStaffId, role: 'mini_bank_staff', hospitalId: miniBankId };
    const dispRes = await fetch(`${baseUrl}/api/transfers/${transfer.id}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ unitsDispatched: 3, courierName: 'Abebe', vehicleInfo: 'Van-04' })
    });
    assert.equal(dispRes.status, 200);
    const dispBody = await dispRes.json();
    assert.equal(dispBody.transfer.status, 'in_transit');
    assert.equal(dispBody.supplierRemainingUnits, 3);
    assert.equal(unitsStore.find((u) => u.status === 'in_transit').units, 3);

    // 4. Hospital confirms delivery -> bag moves to hospital & stock rises from 1 to 4
    currentUser = { id: hospStaffId, role: 'hospital_staff', hospitalId };
    const delivRes = await fetch(`${baseUrl}/api/transfers/${transfer.id}/deliver`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(delivRes.status, 200);
    const delivBody = await delivRes.json();
    assert.equal(delivBody.transfer.status, 'delivered');
    assert.equal(delivBody.receiverUnitsAvailable, 4);
    assert.equal(unitsStore.find((u) => u.transfer_request_id === transfer.id).hospital_id, hospitalId);
  });

  await t.test('GET /api/transfers/suppliers?sortBy=distance ranks closest supplier first with distanceMeters', async () => {
    resetStores();
    currentUser = { id: hospStaffId, role: 'hospital_staff', hospitalId };
    const res = await fetch(`${baseUrl}/api/transfers/suppliers?sortBy=distance`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.suppliers[0].id, centralBankId);
    assert.ok(body.suppliers[0].distanceMeters < body.suppliers[1].distanceMeters);
    assert.ok(Number.isFinite(body.suppliers[0].distanceKm));
  });
});
