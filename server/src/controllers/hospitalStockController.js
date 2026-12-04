import { supabaseAdmin } from '../config/supabaseAdmin.js';
import { emitStockUpdated } from '../services/socketService.js';
import { isFacilityStaffRole } from '../utils/roles.js';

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

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateUuid(id, fieldName = 'id') {
  if (typeof id !== 'string' || !uuidRegex.test(id)) {
    const error = new Error(`${fieldName} must be a valid UUID.`);
    error.status = 400;
    throw error;
  }
}

function normalizeBloodType(bloodType) {
  if (typeof bloodType !== 'string') return null;
  const upper = bloodType.trim().toUpperCase();
  return STANDARD_BLOOD_TYPES.includes(upper) ? upper : null;
}

function handleControllerError(res, error, defaultMessage = 'Internal server error.') {
  const status = error.status || ({ P0002: 404, P0003: 409, '22023': 400 }[error.code]) || 500;
  if (status === 500) {
    console.error(defaultMessage, error);
  }
  const message = error.status === 400 || error.code === 'P0003' || error.code === 'P0002'
    ? error.message
    : (status === 500 ? defaultMessage : error.message);
  return res.status(status).json({ error: message });
}

/**
 * GET /api/hospitals/:id/stock
 * Public or Authenticated read of a hospital's blood inventory.
 * Returns standardized inventory for all 8 blood groups (defaulting missing to 0).
 */
export async function getHospitalStock(req, res) {
  try {
    const hospitalId = req.params.id;
    validateUuid(hospitalId, 'Hospital ID');

    // Verify hospital exists
    const { data: hospital, error: hospitalError } = await supabaseAdmin
      .from('hospitals')
      .select('id')
      .eq('id', hospitalId)
      .maybeSingle();

    if (hospitalError) throw hospitalError;
    if (!hospital) {
      return res.status(404).json({ error: 'Hospital not found.' });
    }

    const { data: records, error: inventoryError } = await supabaseAdmin
      .from('blood_inventory')
      .select('*')
      .eq('hospital_id', hospitalId);

    if (inventoryError) throw inventoryError;

    const inventory = {
      'A+': 0,
      'A-': 0,
      'B+': 0,
      'B-': 0,
      'AB+': 0,
      'AB-': 0,
      'O+': 0,
      'O-': 0
    };
    const byComponent = {};

    let lastUpdated = null;

    if (Array.isArray(records)) {
      for (const record of records) {
        const type = normalizeBloodType(record.blood_type);
        const component = BLOOD_COMPONENTS.includes(record.blood_component) ? record.blood_component : 'whole_blood';
        if (type && Object.prototype.hasOwnProperty.call(inventory, type)) {
          inventory[type] += Number(record.units_available || 0);
          if (!byComponent[component]) {
            byComponent[component] = { 'A+': 0, 'A-': 0, 'B+': 0, 'B-': 0, 'AB+': 0, 'AB-': 0, 'O+': 0, 'O-': 0 };
          }
          byComponent[component][type] += Number(record.units_available || 0);
        }
        if (record.last_updated) {
          if (!lastUpdated || new Date(record.last_updated) > new Date(lastUpdated)) {
            lastUpdated = record.last_updated;
          }
        }
      }
    }

    return res.status(200).json({
      hospitalId,
      inventory,
      byComponent,
      lastUpdated
    });
  } catch (error) {
    return handleControllerError(res, error, 'Unable to fetch hospital stock.');
  }
}

/**
 * PUT /api/hospitals/:id/stock
 * Protected by authenticateUser and requireRole('hospital_staff', 'admin').
 * Enforces ownership for hospital_staff.
 * Supports single: { bloodType, unitsAvailable }
 * Supports batch:  { updates: [{ bloodType, unitsAvailable }] }
 */
export async function updateHospitalStock(req, res) {
  try {
    const hospitalId = req.params.id;
    validateUuid(hospitalId, 'Hospital ID');

    // Role-based facility ownership check
    if (isFacilityStaffRole(req.user?.role) && req.user?.hospitalId !== hospitalId) {
      return res.status(403).json({
        error: "Forbidden: You can only update your assigned hospital's inventory."
      });
    }

    // Verify hospital exists
    const { data: hospital, error: hospitalError } = await supabaseAdmin
      .from('hospitals')
      .select('id')
      .eq('id', hospitalId)
      .maybeSingle();

    if (hospitalError) throw hospitalError;
    if (!hospital) {
      return res.status(404).json({ error: 'Hospital not found.' });
    }

    const body = req.body || {};
    const isBatch = Array.isArray(body.updates);

    if (!isBatch && body.bloodType === undefined && body.unitsAvailable === undefined) {
      return res.status(400).json({
        error: 'Request body must contain bloodType and unitsAvailable or an updates array.'
      });
    }

    if (isBatch && body.updates.length === 0) {
      return res.status(400).json({ error: 'updates array must not be empty.' });
    }

    const itemsToProcess = isBatch ? body.updates : [body];

    for (let i = 0; i < itemsToProcess.length; i++) {
      const item = itemsToProcess[i];
      if (!item || typeof item !== 'object') {
        return res.status(400).json({ error: `Update item at index ${i} must be an object.` });
      }

      const normalizedType = normalizeBloodType(item.bloodType);
      if (!normalizedType) {
        return res.status(400).json({
          error: `Invalid bloodType '${item.bloodType}'. Must be one of: ${STANDARD_BLOOD_TYPES.join(', ')}.`
        });
      }

      if (!Number.isInteger(item.unitsAvailable) || item.unitsAvailable < 0) {
        return res.status(400).json({
          error: 'unitsAvailable must be a non-negative integer.'
        });
      }
    }

    const now = new Date().toISOString();
    const hasExplicitComponent = itemsToProcess.some((i) => i.bloodComponent !== undefined);

    if (isBatch) {
      const map = new Map();
      for (const item of itemsToProcess) {
        const type = normalizeBloodType(item.bloodType);
        const component = item.bloodComponent && BLOOD_COMPONENTS.includes(String(item.bloodComponent).trim().toLowerCase())
          ? String(item.bloodComponent).trim().toLowerCase()
          : 'whole_blood';
        const key = `${type}:${component}`;
        const row = {
          hospital_id: hospitalId,
          blood_type: type,
          units_available: item.unitsAvailable,
          last_updated: now
        };
        if (hasExplicitComponent) row.blood_component = component;
        map.set(key, row);
      }
      const rows = Array.from(map.values());

      let { data, error } = await supabaseAdmin
        .from('blood_inventory')
        .upsert(rows, { onConflict: hasExplicitComponent ? 'hospital_id,blood_type,blood_component' : 'hospital_id,blood_type' })
        .select();

      if (error && (error.code === '42P10' || error.code === '42703')) {
        const altConflict = hasExplicitComponent ? 'hospital_id,blood_type' : 'hospital_id,blood_type,blood_component';
        const altRows = rows.map((r) => (altConflict.includes('blood_component') ? { ...r, blood_component: r.blood_component || 'whole_blood' } : r));
        const retry = await supabaseAdmin.from('blood_inventory').upsert(altRows, { onConflict: altConflict }).select();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;
      emitStockUpdated(hospitalId, { updates: data });
      return res.status(200).json(data);
    } else {
      const type = normalizeBloodType(body.bloodType);
      const component = body.bloodComponent && BLOOD_COMPONENTS.includes(String(body.bloodComponent).trim().toLowerCase())
        ? String(body.bloodComponent).trim().toLowerCase()
        : 'whole_blood';
      const row = {
        hospital_id: hospitalId,
        blood_type: type,
        units_available: body.unitsAvailable,
        last_updated: now
      };
      if (hasExplicitComponent) row.blood_component = component;

      let { data, error } = await supabaseAdmin
        .from('blood_inventory')
        .upsert(row, { onConflict: hasExplicitComponent ? 'hospital_id,blood_type,blood_component' : 'hospital_id,blood_type' })
        .select()
        .single();

      if (error && (error.code === '42P10' || error.code === '42703')) {
        const altConflict = hasExplicitComponent ? 'hospital_id,blood_type' : 'hospital_id,blood_type,blood_component';
        const altRow = altConflict.includes('blood_component') ? { ...row, blood_component: row.blood_component || 'whole_blood' } : row;
        const retry = await supabaseAdmin.from('blood_inventory').upsert(altRow, { onConflict: altConflict }).select().single();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;
      emitStockUpdated(hospitalId, { bloodType: type, bloodComponent: component, unitsAvailable: body.unitsAvailable });
      return res.status(200).json(data);
    }
  } catch (error) {
    return handleControllerError(res, error, 'Unable to update hospital stock.');
  }
}

/**
 * POST /api/hospitals/:id/stock/reserve
 * Protected by authenticateUser and requireRole('hospital_staff', 'admin').
 * Calls the Supabase RPC function reserve_blood_units to atomically reserve stock.
 */
export async function reserveHospitalStock(req, res) {
  try {
    const hospitalId = req.params?.id || req.body?.hospitalId;

    if (req.params?.id && req.body?.hospitalId && req.params.id !== req.body.hospitalId) {
      return res.status(400).json({
        error: 'Hospital ID in route does not match hospitalId in request body.'
      });
    }

    validateUuid(hospitalId, 'hospitalId');

    const { bloodType, unitsNeeded } = req.body || {};

    const normalizedType = normalizeBloodType(bloodType);
    if (!normalizedType) {
      return res.status(400).json({
        error: `Invalid bloodType '${bloodType}'. Must be one of: ${STANDARD_BLOOD_TYPES.join(', ')}.`
      });
    }

    if (!Number.isInteger(unitsNeeded) || unitsNeeded <= 0) {
      return res.status(400).json({ error: 'unitsNeeded must be a positive integer.' });
    }

    // Verify hospital exists
    const { data: hospital, error: hospitalError } = await supabaseAdmin
      .from('hospitals')
      .select('id')
      .eq('id', hospitalId)
      .maybeSingle();

    if (hospitalError) throw hospitalError;
    if (!hospital) {
      return res.status(404).json({ error: 'Hospital not found.' });
    }

    // Call atomic RPC function
    const { data, error } = await supabaseAdmin.rpc('reserve_blood_units', {
      p_hospital_id: hospitalId,
      p_blood_type: normalizedType,
      p_units_to_reserve: unitsNeeded
    });

    if (error) {
      if (error.code === 'P0002') {
        return res.status(404).json({ error: error.message || 'Hospital not found.' });
      }
      if (error.code === 'P0003') {
        return res.status(409).json({ error: error.message || 'Insufficient blood units available.' });
      }
      throw error;
    }

    const reservation = Array.isArray(data) ? data[0] : data;

    if (!reservation || reservation.success === false) {
      const reason = reservation?.message || reservation?.reason || 'Insufficient blood units available to complete reservation.';
      return res.status(409).json({
        error: reason,
        reason,
        success: false
      });
    }

    const remainingStock = reservation.remaining_units !== undefined
      ? reservation.remaining_units
      : reservation.remainingStock;

    emitStockUpdated(hospitalId, { bloodType: normalizedType, unitsAvailable: remainingStock });

    return res.status(200).json({
      success: true,
      hospitalId,
      bloodType: normalizedType,
      unitsReserved: unitsNeeded,
      remainingStock,
      remaining_units: remainingStock,
      ...reservation
    });
  } catch (error) {
    return handleControllerError(res, error, 'Unable to reserve blood units.');
  }
}
