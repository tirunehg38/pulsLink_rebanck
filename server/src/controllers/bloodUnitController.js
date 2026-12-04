import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { emitStockUpdated } from '../services/socketService.js';
import { isAdminRole, isFacilityStaffRole } from '../utils/roles.js';

export const STANDARD_BLOOD_TYPES = Object.freeze([
  'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'
]);

export const BLOOD_COMPONENTS = Object.freeze([
  'whole_blood',
  'red_blood_cells',
  'platelets',
  'plasma',
  'cryoprecipitate'
]);

export const COMPONENT_SHELF_LIFE_DAYS = Object.freeze({
  whole_blood: 35,
  red_blood_cells: 42,
  platelets: 5,
  plasma: 365,
  cryoprecipitate: 365
});

export const COMPONENT_PREFIX = Object.freeze({
  whole_blood: 'WB',
  red_blood_cells: 'RBC',
  platelets: 'PLT',
  plasma: 'PLS',
  cryoprecipitate: 'CRY'
});

const SOURCE_TYPES = new Set([
  'voluntary_donor',
  'emergency_donor',
  'central_intake',
  'component_separation',
  'transfer',
  'manual_entry'
]);

const MUTABLE_STATUSES = new Set([
  'available',
  'reserved',
  'in_transit',
  'transfused',
  'discarded',
  'expired'
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function bad(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function validateUuid(value, label = 'id') {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw bad(`${label} must be a valid UUID.`);
  }
  return value.toLowerCase();
}

function addDaysIso(dateStr, days) {
  const base = new Date(`${dateStr}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(fromIso, toIso) {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

function generateBagCode(bloodComponent) {
  const prefix = COMPONENT_PREFIX[bloodComponent] || 'BLD';
  const year = new Date().getUTCFullYear();
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `PL-${prefix}-${year}-${rand}`;
}

function handleUnitError(res, error, fallback = 'Blood cold-chain operation failed.') {
  const status = error.status || ({ P0002: 404, P0003: 409, '22023': 400, '23505': 409 }[error.code]) || 500;
  if (status === 500) {
    console.error('[BloodUnitController]', error);
  }
  const msg = status === 500 ? fallback : (error.code === '23505' ? 'Bag code already exists.' : error.message);
  return res.status(status).json({ error: msg });
}

async function resolveCentralBankId() {
  const { data: central, error } = await db
    .from('hospitals')
    .select('id, name, facility_type, verified, status, accepts_voluntary_donors, daily_donor_capacity, operating_hours')
    .eq('facility_type', 'central_blood_bank')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!central) {
    const err = new Error('Central Blood Bank facility is not initialized. Apply migration 015.');
    err.status = 404;
    throw err;
  }
  return central;
}

async function assertFacilityAccess(req, hospitalId) {
  validateUuid(hospitalId, 'hospitalId');
  if (isFacilityStaffRole(req.user?.role) && req.user?.hospitalId !== hospitalId) {
    const err = new Error('Forbidden: Access is restricted to your assigned facility.');
    err.status = 403;
    throw err;
  }
  const { data: hospital, error } = await db
    .from('hospitals')
    .select('id, name, facility_type, verified, status')
    .eq('id', hospitalId)
    .maybeSingle();
  if (error) throw error;
  if (!hospital) {
    const err = new Error('Facility not found.');
    err.status = 404;
    throw err;
  }
  return hospital;
}

export async function adjustInventoryFallback(hospitalId, bloodType, bloodComponent, delta) {
  try {
    const { data: rpcRes, error: rpcErr } = await db.rpc('adjust_component_inventory', {
      p_hospital_id: hospitalId,
      p_blood_type: bloodType,
      p_blood_component: bloodComponent,
      p_delta: delta
    });
    if (!rpcErr && rpcRes !== null && rpcRes !== undefined) {
      return Number(rpcRes);
    }
  } catch {
    // Fallback below
  }

  let existing = null;
  const q1 = await db
    .from('blood_inventory')
    .select('id, units_available')
    .eq('hospital_id', hospitalId)
    .eq('blood_type', bloodType)
    .eq('blood_component', bloodComponent)
    .maybeSingle();

  if (q1.error && q1.error.code === '42703') {
    const q2 = await db
      .from('blood_inventory')
      .select('id, units_available')
      .eq('hospital_id', hospitalId)
      .eq('blood_type', bloodType)
      .maybeSingle();
    existing = q2.data;
  } else {
    existing = q1.data;
  }

  const nextUnits = Math.max(0, Number(existing?.units_available || 0) + delta);
  const now = new Date().toISOString();

  if (existing?.id) {
    await db
      .from('blood_inventory')
      .update({ units_available: nextUnits, last_updated: now })
      .eq('id', existing.id);
    return nextUnits;
  }

  const row = {
    hospital_id: hospitalId,
    blood_type: bloodType,
    blood_component: bloodComponent,
    units_available: nextUnits,
    last_updated: now
  };
  let upsertRes = await db
    .from('blood_inventory')
    .upsert(row, { onConflict: 'hospital_id,blood_type,blood_component' });
  if (upsertRes.error && (upsertRes.error.code === '42P10' || upsertRes.error.code === '42703')) {
    delete row.blood_component;
    upsertRes = await db
      .from('blood_inventory')
      .upsert(row, { onConflict: 'hospital_id,blood_type' });
  }
  return nextUnits;
}

function buildColdChainSummary(unitsList) {
  const today = todayIso();
  const byComponent = {};
  BLOOD_COMPONENTS.forEach((c) => {
    byComponent[c] = { totalUnits: 0, batches: 0, byBloodType: {} };
    STANDARD_BLOOD_TYPES.forEach((bt) => { byComponent[c].byBloodType[bt] = 0; });
  });

  let totalAvailableUnits = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;

  (unitsList || []).forEach((u) => {
    const daysLeft = u.expiry_date ? daysBetween(today, u.expiry_date) : 999;
    const isExpired = u.status === 'expired' || (u.status === 'available' && daysLeft < 0);

    if (isExpired) {
      expiredCount += Number(u.units || 0);
    } else if (u.status === 'available') {
      totalAvailableUnits += Number(u.units || 0);
      if (daysLeft <= 7) expiringSoonCount += Number(u.units || 0);

      const comp = BLOOD_COMPONENTS.includes(u.blood_component) ? u.blood_component : 'whole_blood';
      byComponent[comp].totalUnits += Number(u.units || 0);
      byComponent[comp].batches += 1;
      if (byComponent[comp].byBloodType[u.blood_type] !== undefined) {
        byComponent[comp].byBloodType[u.blood_type] += Number(u.units || 0);
      }
    }
  });

  return {
    totalAvailableUnits,
    expiringSoonCount,
    expiredCount,
    byComponent
  };
}

function enrichUnitRow(u) {
  const today = todayIso();
  const daysToExpiry = u.expiry_date ? daysBetween(today, u.expiry_date) : null;
  let expiryUrgency = 'fresh';
  if (u.status === 'expired' || (daysToExpiry !== null && daysToExpiry < 0)) {
    expiryUrgency = 'expired';
  } else if (daysToExpiry !== null && daysToExpiry <= 3) {
    expiryUrgency = 'critical';
  } else if (daysToExpiry !== null && daysToExpiry <= 7) {
    expiryUrgency = 'expiring_soon';
  }
  return {
    ...u,
    days_to_expiry: daysToExpiry,
    expiry_urgency: expiryUrgency
  };
}

/**
 * GET /api/hospitals/:id/units
 * Returns FIFO-ordered cold-chain blood bags/batches + component/expiry summary.
 */
export async function listBloodUnits(req, res) {
  try {
    const hospitalId = req.params.id;
    const hospital = await assertFacilityAccess(req, hospitalId);

    const { status, bloodType, component, expiringWithinDays } = req.query || {};

    let query = db
      .from('blood_units')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('expiry_date', { ascending: true })
      .order('created_at', { ascending: true });

    if (status && status !== 'all' && typeof query.eq === 'function') {
      query = query.eq('status', status);
    }
    if (bloodType && bloodType !== 'ALL' && typeof query.eq === 'function') {
      query = query.eq('blood_type', String(bloodType).trim().toUpperCase());
    }
    if (component && component !== 'ALL' && typeof query.eq === 'function') {
      query = query.eq('blood_component', String(component).trim().toLowerCase());
    }

    const { data: allRows, error } = await db
      .from('blood_units')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('expiry_date', { ascending: true });

    if (error) throw error;

    const rows = allRows || [];
    const summary = buildColdChainSummary(rows);

    let filtered = rows.map(enrichUnitRow);
    if (status && status !== 'all') {
      filtered = filtered.filter((u) => u.status === status);
    }
    if (bloodType && bloodType !== 'ALL') {
      const bt = String(bloodType).trim().toUpperCase();
      filtered = filtered.filter((u) => u.blood_type === bt);
    }
    if (component && component !== 'ALL') {
      const comp = String(component).trim().toLowerCase();
      filtered = filtered.filter((u) => u.blood_component === comp);
    }
    if (expiringWithinDays !== undefined && expiringWithinDays !== '') {
      const maxDays = Number(expiringWithinDays);
      if (Number.isFinite(maxDays)) {
        filtered = filtered.filter((u) => u.days_to_expiry !== null && u.days_to_expiry <= maxDays && u.status === 'available');
      }
    }

    return res.status(200).json({
      hospital,
      units: filtered,
      summary
    });
  } catch (error) {
    return handleUnitError(res, error, 'Unable to load blood bag ledger.');
  }
}

/**
 * POST /api/hospitals/:id/units
 * Intake a blood bag/batch into cold-chain storage and increment blood_inventory.
 */
export async function intakeBloodUnit(req, res) {
  try {
    const hospitalId = req.params.id;
    await assertFacilityAccess(req, hospitalId);

    const body = req.body || {};
    const bloodType = typeof body.bloodType === 'string' ? body.bloodType.trim().toUpperCase() : '';
    if (!STANDARD_BLOOD_TYPES.includes(bloodType)) {
      throw bad(`Invalid bloodType. Must be one of: ${STANDARD_BLOOD_TYPES.join(', ')}.`);
    }

    const bloodComponent = typeof body.bloodComponent === 'string' && body.bloodComponent.trim()
      ? body.bloodComponent.trim().toLowerCase()
      : 'whole_blood';
    if (!BLOOD_COMPONENTS.includes(bloodComponent)) {
      throw bad(`Invalid bloodComponent. Must be one of: ${BLOOD_COMPONENTS.join(', ')}.`);
    }

    const units = body.units !== undefined ? Number(body.units) : 1;
    if (!Number.isInteger(units) || units < 1 || units > 500) {
      throw bad('units must be an integer from 1 to 500.');
    }

    const collectionDate = body.collectionDate ? String(body.collectionDate).slice(0, 10) : todayIso();
    if (!DATE_REGEX.test(collectionDate)) {
      throw bad('collectionDate must be YYYY-MM-DD.');
    }

    const defaultShelfLife = COMPONENT_SHELF_LIFE_DAYS[bloodComponent] || 35;
    const expiryDate = body.expiryDate
      ? String(body.expiryDate).slice(0, 10)
      : addDaysIso(collectionDate, defaultShelfLife);
    if (!DATE_REGEX.test(expiryDate)) {
      throw bad('expiryDate must be YYYY-MM-DD.');
    }
    if (expiryDate < collectionDate) {
      throw bad('expiryDate cannot be earlier than collectionDate.');
    }

    const sourceType = body.sourceType && SOURCE_TYPES.has(body.sourceType)
      ? body.sourceType
      : (isAdminRole(req.user?.role) ? 'central_intake' : 'manual_entry');

    const bagCode = typeof body.bagCode === 'string' && body.bagCode.trim()
      ? body.bagCode.trim().toUpperCase()
      : generateBagCode(bloodComponent);

    const isAlreadyExpired = expiryDate < todayIso();
    const initialStatus = isAlreadyExpired ? 'expired' : 'available';

    const { data: created, error } = await db
      .from('blood_units')
      .insert({
        hospital_id: hospitalId,
        bag_code: bagCode,
        blood_type: bloodType,
        blood_component: bloodComponent,
        units,
        collection_date: collectionDate,
        expiry_date: expiryDate,
        source_type: sourceType,
        status: initialStatus,
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) : null,
        created_by: req.user?.id || null
      })
      .select()
      .single();

    if (error) throw error;

    let remainingUnits = null;
    if (initialStatus === 'available') {
      remainingUnits = await adjustInventoryFallback(hospitalId, bloodType, bloodComponent, units);
      emitStockUpdated(hospitalId, {
        bloodType,
        bloodComponent,
        unitsAvailable: remainingUnits
      });
    }

    return res.status(201).json({
      success: true,
      unit: enrichUnitRow(created),
      unitsAvailable: remainingUnits
    });
  } catch (error) {
    return handleUnitError(res, error, 'Unable to record blood bag intake.');
  }
}

/**
 * POST /api/hospitals/:id/units/:unitId/separate
 * Separates an available whole_blood bag into RBC, Plasma, Platelets, or Cryoprecipitate.
 */
export async function separateBloodUnit(req, res) {
  try {
    const hospitalId = req.params.id;
    const unitId = validateUuid(req.params.unitId, 'unitId');
    await assertFacilityAccess(req, hospitalId);

    const rawTargets = Array.isArray(req.body?.targetComponents) && req.body.targetComponents.length > 0
      ? req.body.targetComponents
      : ['red_blood_cells', 'plasma'];

    const targets = [...new Set(
      rawTargets
        .map((c) => String(c).trim().toLowerCase())
        .filter((c) => ['red_blood_cells', 'platelets', 'plasma', 'cryoprecipitate'].includes(c))
    )];

    if (targets.length === 0) {
      throw bad('targetComponents must include at least one of: red_blood_cells, platelets, plasma, cryoprecipitate.');
    }

    // Try atomic DB RPC first
    let rpcSuccess = false;
    let rpcMessage = null;
    try {
      const { data: rpcData, error: rpcError } = await db.rpc('separate_blood_unit', {
        p_unit_id: unitId,
        p_target_components: targets,
        p_actor_id: req.user?.id || null
      });
      if (!rpcError && rpcData?.[0]?.success) {
        rpcSuccess = true;
        rpcMessage = rpcData[0].message;
      } else if (rpcError && ['P0002', 'P0003', '22023'].includes(rpcError.code)) {
        throw rpcError;
      }
    } catch (err) {
      if (['P0002', 'P0003', '22023'].includes(err.code)) throw err;
      rpcSuccess = false;
    }

    const createdUnits = [];
    if (!rpcSuccess) {
      const { data: sourceUnit, error: unitErr } = await db
        .from('blood_units')
        .select('*')
        .eq('id', unitId)
        .eq('hospital_id', hospitalId)
        .maybeSingle();

      if (unitErr) throw unitErr;
      if (!sourceUnit) {
        const err = new Error('Blood bag not found.');
        err.status = 404;
        throw err;
      }
      if (sourceUnit.blood_component !== 'whole_blood') {
        throw bad('Only whole_blood bags can be separated into components.');
      }
      if (sourceUnit.status !== 'available') {
        const err = new Error(`Blood bag cannot be separated in status '${sourceUnit.status}'.`);
        err.status = 409;
        throw err;
      }
      if (sourceUnit.expiry_date < todayIso()) {
        const err = new Error('Cannot separate an expired blood bag.');
        err.status = 409;
        throw err;
      }

      await db
        .from('blood_units')
        .update({ status: 'separated', updated_at: new Date().toISOString() })
        .eq('id', sourceUnit.id);

      await adjustInventoryFallback(hospitalId, sourceUnit.blood_type, 'whole_blood', -sourceUnit.units);

      for (const comp of targets) {
        const shelfDays = COMPONENT_SHELF_LIFE_DAYS[comp] || 35;
        const expiryDate = addDaysIso(sourceUnit.collection_date, shelfDays);
        const childStatus = expiryDate < todayIso() ? 'expired' : 'available';
        const suffix = COMPONENT_PREFIX[comp] || 'CMP';
        const childCode = `${sourceUnit.bag_code}-${suffix}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

        const { data: child, error: childErr } = await db
          .from('blood_units')
          .insert({
            hospital_id: hospitalId,
            bag_code: childCode,
            blood_type: sourceUnit.blood_type,
            blood_component: comp,
            units: sourceUnit.units,
            collection_date: sourceUnit.collection_date,
            expiry_date: expiryDate,
            source_type: 'component_separation',
            source_unit_id: sourceUnit.id,
            donor_id: sourceUnit.donor_id || null,
            status: childStatus,
            notes: `Separated from whole blood bag ${sourceUnit.bag_code}`,
            created_by: req.user?.id || null
          })
          .select()
          .single();

        if (childErr) throw childErr;
        createdUnits.push(enrichUnitRow(child));

        if (childStatus === 'available') {
          await adjustInventoryFallback(hospitalId, sourceUnit.blood_type, comp, sourceUnit.units);
        }
      }
    }

    emitStockUpdated(hospitalId, { action: 'component_separation', unitId, targets });

    return res.status(200).json({
      success: true,
      message: rpcMessage || `Separated bag into ${targets.length} component batch(es).`,
      createdUnits,
      targets
    });
  } catch (error) {
    return handleUnitError(res, error, 'Unable to separate blood bag into components.');
  }
}

/**
 * PATCH /api/hospitals/:id/units/:unitId/status
 * Update a blood bag status (transfused, discarded, expired, reserved, available) & sync stock.
 */
export async function updateBloodUnitStatus(req, res) {
  try {
    const hospitalId = req.params.id;
    const unitId = validateUuid(req.params.unitId, 'unitId');
    await assertFacilityAccess(req, hospitalId);

    const { status, notes } = req.body || {};
    const nextStatus = typeof status === 'string' ? status.trim().toLowerCase() : '';
    if (!MUTABLE_STATUSES.has(nextStatus)) {
      throw bad(`Invalid status. Must be one of: ${[...MUTABLE_STATUSES].join(', ')}.`);
    }

    const { data: existing, error: fetchErr } = await db
      .from('blood_units')
      .select('*')
      .eq('id', unitId)
      .eq('hospital_id', hospitalId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      const err = new Error('Blood bag not found.');
      err.status = 404;
      throw err;
    }
    if (existing.status === 'separated') {
      const err = new Error('Separated parent bags cannot be reactivated.');
      err.status = 409;
      throw err;
    }

    const { data: updated, error: updErr } = await db
      .from('blood_units')
      .update({
        status: nextStatus,
        notes: typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 500) : existing.notes,
        updated_at: new Date().toISOString()
      })
      .eq('id', unitId)
      .select()
      .single();

    if (updErr) throw updErr;

    const wasAvailable = existing.status === 'available';
    const isNowAvailable = nextStatus === 'available';
    let remainingUnits = null;
    if (wasAvailable && !isNowAvailable) {
      remainingUnits = await adjustInventoryFallback(hospitalId, existing.blood_type, existing.blood_component, -existing.units);
    } else if (!wasAvailable && isNowAvailable) {
      remainingUnits = await adjustInventoryFallback(hospitalId, existing.blood_type, existing.blood_component, existing.units);
    }

    if (remainingUnits !== null) {
      emitStockUpdated(hospitalId, {
        bloodType: existing.blood_type,
        bloodComponent: existing.blood_component,
        unitsAvailable: remainingUnits
      });
    }

    return res.status(200).json({
      success: true,
      unit: enrichUnitRow(updated),
      unitsAvailable: remainingUnits
    });
  } catch (error) {
    return handleUnitError(res, error, 'Unable to update blood bag status.');
  }
}

/**
 * POST /api/hospitals/:id/units/sweep-expired
 * Quarantine all available bags past expiry_date and deduct them from usable inventory.
 */
export async function sweepExpiredBloodUnits(req, res) {
  try {
    const hospitalId = req.params.id;
    await assertFacilityAccess(req, hospitalId);

    let expiredBatches = 0;
    let expiredUnits = 0;
    let rpcDone = false;

    try {
      const { data: rpcData, error: rpcErr } = await db.rpc('expire_stale_blood_units', {
        p_hospital_id: hospitalId
      });
      if (!rpcErr && Array.isArray(rpcData) && rpcData[0]) {
        rpcDone = true;
        expiredBatches = Number(rpcData[0].expired_batches || 0);
        expiredUnits = Number(rpcData[0].expired_units || 0);
      }
    } catch {
      rpcDone = false;
    }

    if (!rpcDone) {
      const today = todayIso();
      const { data: staleRows, error: fetchErr } = await db
        .from('blood_units')
        .select('*')
        .eq('hospital_id', hospitalId)
        .eq('status', 'available');
      if (fetchErr) throw fetchErr;

      const toExpire = (staleRows || []).filter((r) => r.expiry_date && r.expiry_date < today);
      for (const row of toExpire) {
        await db
          .from('blood_units')
          .update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('id', row.id);
        await adjustInventoryFallback(hospitalId, row.blood_type, row.blood_component || 'whole_blood', -Number(row.units || 0));
        expiredBatches += 1;
        expiredUnits += Number(row.units || 0);
      }
    }

    if (expiredUnits > 0) {
      emitStockUpdated(hospitalId, { action: 'expiry_sweep', expiredUnits });
    }

    return res.status(200).json({
      success: true,
      expiredBatches,
      expiredUnits,
      message: expiredUnits > 0
        ? `Quarantined ${expiredBatches} expired batch(es) (${expiredUnits} units removed from usable stock).`
        : 'No expired blood bags found.'
    });
  } catch (error) {
    return handleUnitError(res, error, 'Unable to sweep expired blood bags.');
  }
}

/* ─────────────────────────────────────────────────────────────────────────────
   Central Blood Bank Scoped Endpoints (/api/admin/central-bank/...)
   ───────────────────────────────────────────────────────────────────────────── */

export async function getCentralBankOverview(req, res) {
  try {
    const central = await resolveCentralBankId();

    const [invRes, unitsRes] = await Promise.all([
      db.from('blood_inventory').select('blood_type, blood_component, units_available, last_updated').eq('hospital_id', central.id),
      db.from('blood_units').select('*').eq('hospital_id', central.id).order('expiry_date', { ascending: true })
    ]);

    const invRows = invRes.data || [];
    const unitRows = unitsRes.data || [];

    const inventoryByGroup = {};
    const componentTotals = {};
    STANDARD_BLOOD_TYPES.forEach((bt) => { inventoryByGroup[bt] = 0; });
    BLOOD_COMPONENTS.forEach((c) => {
      componentTotals[c] = {};
      STANDARD_BLOOD_TYPES.forEach((bt) => { componentTotals[c][bt] = 0; });
    });

    invRows.forEach((r) => {
      const comp = BLOOD_COMPONENTS.includes(r.blood_component) ? r.blood_component : 'whole_blood';
      const units = Number(r.units_available || 0);
      if (inventoryByGroup[r.blood_type] !== undefined) {
        inventoryByGroup[r.blood_type] += units;
      }
      if (componentTotals[comp]?.[r.blood_type] !== undefined) {
        componentTotals[comp][r.blood_type] += units;
      }
    });

    const summary = buildColdChainSummary(unitRows);
    const enrichedUnits = unitRows.map(enrichUnitRow);

    return res.status(200).json({
      centralBank: central,
      inventory: inventoryByGroup,
      byComponent: componentTotals,
      units: enrichedUnits,
      summary
    });
  } catch (error) {
    return handleUnitError(res, error, 'Unable to load Central Blood Bank inventory.');
  }
}

export async function intakeCentralBankUnit(req, res) {
  try {
    const central = await resolveCentralBankId();
    req.params.id = central.id;
    return intakeBloodUnit(req, res);
  } catch (error) {
    return handleUnitError(res, error);
  }
}

export async function separateCentralBankUnit(req, res) {
  try {
    const central = await resolveCentralBankId();
    req.params.id = central.id;
    return separateBloodUnit(req, res);
  } catch (error) {
    return handleUnitError(res, error);
  }
}

export async function updateCentralBankUnitStatus(req, res) {
  try {
    const central = await resolveCentralBankId();
    req.params.id = central.id;
    return updateBloodUnitStatus(req, res);
  } catch (error) {
    return handleUnitError(res, error);
  }
}

export async function sweepCentralBankExpired(req, res) {
  try {
    const central = await resolveCentralBankId();
    req.params.id = central.id;
    return sweepExpiredBloodUnits(req, res);
  } catch (error) {
    return handleUnitError(res, error);
  }
}
