import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { emitStockUpdated, emitTransferEvent } from '../services/socketService.js';
import { isAdminRole, isFacilityStaffRole } from '../utils/roles.js';
import { parseLocationCoordinates, calculateHaversineDistanceMeters } from '../services/aiHospitalMatcher.js';
import {
  STANDARD_BLOOD_TYPES,
  BLOOD_COMPONENTS,
  COMPONENT_SHELF_LIFE_DAYS,
  COMPONENT_PREFIX,
  adjustInventoryFallback
} from './bloodUnitController.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_URGENCIES = new Set(['low', 'medium', 'high', 'critical']);
const ALLOWED_STATUSES = new Set(['requested', 'approved', 'in_transit', 'delivered', 'rejected', 'cancelled']);

function bad(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function conflict(message) {
  return Object.assign(new Error(message), { status: 409 });
}

function forbidden(message) {
  return Object.assign(new Error(message), { status: 403 });
}

function notFound(message) {
  return Object.assign(new Error(message), { status: 404 });
}

function validateUuid(value, label = 'id') {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw bad(`${label} must be a valid UUID.`);
  }
  return value.toLowerCase();
}

function handleTransferError(res, error, fallback = 'Inter-facility transfer operation failed.') {
  const status = error.status || ({ P0002: 404, P0003: 409, '22023': 400 }[error.code]) || 500;
  if (status === 500) {
    console.error('[TransferController]', error);
  }
  return res.status(status).json({ error: status === 500 ? fallback : error.message });
}

async function getSupplierAvailableUnits(supplierId, bloodType, bloodComponent) {
  const { data: rows, error } = await db
    .from('blood_inventory')
    .select('id, blood_type, blood_component, units_available')
    .eq('hospital_id', supplierId)
    .eq('blood_type', bloodType);
  if (error) throw error;

  const list = rows || [];
  const exact = list.filter((r) => (r.blood_component || 'whole_blood') === bloodComponent);
  return exact.reduce((sum, r) => sum + Number(r.units_available || 0), 0);
}

async function allocateFifoBagsForTransit({ supplierId, transferId, bloodType, bloodComponent, unitsToAllocate }) {
  try {
    const { data: bags, error } = await db
      .from('blood_units')
      .select('*')
      .eq('hospital_id', supplierId)
      .eq('blood_type', bloodType)
      .eq('blood_component', bloodComponent)
      .eq('status', 'available')
      .order('expiry_date', { ascending: true });

    if (error || !Array.isArray(bags) || bags.length === 0) return 0;

    const today = new Date().toISOString().slice(0, 10);
    const usable = bags.filter((b) => !b.expiry_date || b.expiry_date >= today);
    let remaining = unitsToAllocate;
    let allocated = 0;

    for (const bag of usable) {
      if (remaining <= 0) break;
      const bagUnits = Number(bag.units || 0);
      if (bagUnits <= 0) continue;

      if (bagUnits <= remaining) {
        await db
          .from('blood_units')
          .update({
            status: 'in_transit',
            transfer_request_id: transferId,
            updated_at: new Date().toISOString()
          })
          .eq('id', bag.id);
        remaining -= bagUnits;
        allocated += bagUnits;
      } else {
        // Split partial units from batch while keeping earliest expiry on in-transit child
        await db
          .from('blood_units')
          .update({
            units: bagUnits - remaining,
            updated_at: new Date().toISOString()
          })
          .eq('id', bag.id);

        const suffix = COMPONENT_PREFIX[bloodComponent] || 'TRN';
        await db
          .from('blood_units')
          .insert({
            hospital_id: supplierId,
            bag_code: `${bag.bag_code}-${suffix}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
            blood_type: bag.blood_type,
            blood_component: bag.blood_component,
            units: remaining,
            collection_date: bag.collection_date,
            expiry_date: bag.expiry_date,
            source_type: bag.source_type || 'transfer',
            source_unit_id: bag.id,
            donor_id: bag.donor_id || null,
            status: 'in_transit',
            transfer_request_id: transferId,
            notes: `Split for transfer ${transferId.slice(-8).toUpperCase()}`
          });

        allocated += remaining;
        remaining = 0;
      }
    }
    return allocated;
  } catch {
    return 0;
  }
}

/**
 * GET /api/transfers
 * List inter-facility blood supply requests & active shipments scoped by role.
 */
export async function listTransfers(req, res) {
  try {
    const { status, facilityId } = req.query || {};
    const admin = isAdminRole(req.user?.role);
    const staffHospitalId = req.user?.hospitalId;

    if (!admin && isFacilityStaffRole(req.user?.role) && !staffHospitalId) {
      throw forbidden('No facility assigned.');
    }

    if (status && status !== 'all' && !ALLOWED_STATUSES.has(status)) {
      throw bad('Invalid status filter.');
    }

    const { data: rawTransfers, error } = await db
      .from('blood_transfer_requests')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    let rows = rawTransfers || [];

    if (!admin) {
      rows = rows.filter(
        (t) => t.requester_facility_id === staffHospitalId || t.supplier_facility_id === staffHospitalId
      );
    } else if (facilityId) {
      const fid = validateUuid(facilityId, 'facilityId');
      rows = rows.filter((t) => t.requester_facility_id === fid || t.supplier_facility_id === fid);
    }

    if (status && status !== 'all') {
      rows = rows.filter((t) => t.status === status);
    }

    const facilityIds = [
      ...new Set(rows.flatMap((r) => [r.requester_facility_id, r.supplier_facility_id]).filter(Boolean))
    ];
    let facilityMap = new Map();
    if (facilityIds.length > 0) {
      let hospQ = db.from('hospitals').select('id, name, facility_type, contact_phone, location');
      if (typeof hospQ.in === 'function') hospQ = hospQ.in('id', facilityIds);
      const { data: hosps } = await hospQ;
      if (Array.isArray(hosps)) {
        facilityMap = new Map(hosps.map((h) => [h.id, h]));
      }
    }

    const viewerFacilityId = admin ? (facilityId?.toLowerCase() || staffHospitalId || null) : staffHospitalId;
    const enriched = rows.map((t) => {
      const requester = facilityMap.get(t.requester_facility_id) || { id: t.requester_facility_id, name: 'Facility', facility_type: 'hospital' };
      const supplier = facilityMap.get(t.supplier_facility_id) || { id: t.supplier_facility_id, name: 'Blood Bank', facility_type: 'central_blood_bank' };
      const reqCoords = parseLocationCoordinates(requester.location);
      const supCoords = parseLocationCoordinates(supplier.location);
      const distanceMeters = reqCoords && supCoords
        ? calculateHaversineDistanceMeters(supCoords.latitude, supCoords.longitude, reqCoords.latitude, reqCoords.longitude)
        : null;
      let direction = 'network';
      if (viewerFacilityId) {
        if (t.requester_facility_id === viewerFacilityId) direction = 'incoming';
        else if (t.supplier_facility_id === viewerFacilityId) direction = 'outgoing';
      }
      return {
        ...t,
        requesterFacility: requester,
        supplierFacility: supplier,
        distanceMeters,
        distanceKm: distanceMeters !== null ? Number((distanceMeters / 1000).toFixed(1)) : null,
        direction
      };
    });

    return res.status(200).json({
      transfers: enriched,
      total: enriched.length
    });
  } catch (error) {
    return handleTransferError(res, error, 'Unable to load blood transfers.');
  }
}

/**
 * GET /api/transfers/suppliers
 * List verified facilities sorted by branch priority (parent Mini Bank -> Central Bank -> Mini Banks -> Hospitals)
 * with live inventory per blood group & component.
 */
export async function listTransferSuppliers(req, res) {
  try {
    const requesterId = req.query.facilityId || req.user?.hospitalId || null;
    const sortBy = req.query.sortBy === 'distance' ? 'distance' : 'hierarchy';

    let callerFacility = null;
    if (requesterId) {
      const { data } = await db
        .from('hospitals')
        .select('id, name, facility_type, parent_facility_id, location')
        .eq('id', requesterId)
        .maybeSingle();
      callerFacility = data;
    }
    const callerCoords = parseLocationCoordinates(callerFacility?.location);

    const { data: hospitals, error } = await db
      .from('hospitals')
      .select('id, name, facility_type, parent_facility_id, verified, status, contact_phone, location')
      .eq('verified', true);

    if (error) throw error;

    const active = (hospitals || []).filter((h) => (h.status || 'active') === 'active' && h.id !== requesterId);
    const supplierIds = active.map((h) => h.id);

    const stockBySupplier = {};
    if (supplierIds.length > 0) {
      let invQ = db.from('blood_inventory').select('hospital_id, blood_type, blood_component, units_available');
      if (typeof invQ.in === 'function') invQ = invQ.in('hospital_id', supplierIds);
      const { data: invRows } = await invQ;
      (invRows || []).forEach((r) => {
        if (!stockBySupplier[r.hospital_id]) stockBySupplier[r.hospital_id] = {};
        const bt = r.blood_type;
        stockBySupplier[r.hospital_id][bt] = (stockBySupplier[r.hospital_id][bt] || 0) + Number(r.units_available || 0);
      });
    }

    const priorityRank = (h) => {
      if (callerFacility?.parent_facility_id && h.id === callerFacility.parent_facility_id) return 0;
      if (h.facility_type === 'central_blood_bank') return 1;
      if (h.facility_type === 'mini_blood_bank') return 2;
      return 3;
    };

    const enrichedSuppliers = active.map((h) => {
      const inventory = stockBySupplier[h.id] || {};
      const totalUnits = Object.values(inventory).reduce((s, v) => s + Number(v || 0), 0);
      const coords = parseLocationCoordinates(h.location);
      const distanceMeters = callerCoords && coords
        ? calculateHaversineDistanceMeters(callerCoords.latitude, callerCoords.longitude, coords.latitude, coords.longitude)
        : null;
      return {
        ...h,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        distanceMeters,
        distanceKm: distanceMeters !== null ? Number((distanceMeters / 1000).toFixed(1)) : null,
        isParentBranch: Boolean(callerFacility?.parent_facility_id && h.id === callerFacility.parent_facility_id),
        inventory,
        totalUnits
      };
    });

    const suppliers = enrichedSuppliers.sort((a, b) => {
      if (sortBy === 'distance') {
        if (a.distanceMeters !== null && b.distanceMeters !== null && a.distanceMeters !== b.distanceMeters) {
          return a.distanceMeters - b.distanceMeters;
        }
        if (a.distanceMeters !== null && b.distanceMeters === null) return -1;
        if (b.distanceMeters !== null && a.distanceMeters === null) return 1;
      }
      const rankDiff = priorityRank(a) - priorityRank(b);
      if (rankDiff !== 0) return rankDiff;
      if (a.distanceMeters !== null && b.distanceMeters !== null && a.distanceMeters !== b.distanceMeters) {
        return a.distanceMeters - b.distanceMeters;
      }
      return a.name.localeCompare(b.name);
    });

    return res.status(200).json({ suppliers });
  } catch (error) {
    return handleTransferError(res, error, 'Unable to load supplier facilities.');
  }
}

/**
 * POST /api/transfers
 * Create an inter-facility blood supply request (or Central Bank proactive push).
 */
export async function createTransferRequest(req, res) {
  try {
    const body = req.body || {};
    const admin = isAdminRole(req.user?.role);

    const requesterFacilityId = admin && body.requesterFacilityId
      ? validateUuid(body.requesterFacilityId, 'requesterFacilityId')
      : validateUuid(req.user?.hospitalId, 'requesterFacilityId');

    const { data: requester, error: reqErr } = await db
      .from('hospitals')
      .select('id, name, facility_type, parent_facility_id, verified, status')
      .eq('id', requesterFacilityId)
      .maybeSingle();

    if (reqErr) throw reqErr;
    if (!requester) throw notFound('Requesting facility not found.');
    if (requester.status === 'suspended') {
      throw forbidden('Suspended facilities cannot initiate transfer requests.');
    }

    let supplierFacilityId = body.supplierFacilityId
      ? validateUuid(body.supplierFacilityId, 'supplierFacilityId')
      : (requester.parent_facility_id || null);

    if (!supplierFacilityId) {
      const { data: central } = await db
        .from('hospitals')
        .select('id')
        .eq('facility_type', 'central_blood_bank')
        .limit(1)
        .maybeSingle();
      supplierFacilityId = central?.id || null;
    }

    if (!supplierFacilityId) {
      throw bad('supplierFacilityId is required when no parent or Central Blood Bank is configured.');
    }
    if (supplierFacilityId === requesterFacilityId) {
      throw bad('Requesting and supplying facilities must be different.');
    }

    const { data: supplier, error: supErr } = await db
      .from('hospitals')
      .select('id, name, facility_type, verified, status')
      .eq('id', supplierFacilityId)
      .maybeSingle();

    if (supErr) throw supErr;
    if (!supplier) throw notFound('Supplying facility not found.');
    if (!supplier.verified || supplier.status === 'suspended') {
      throw bad('Supplying facility must be verified and active.');
    }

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

    const unitsRequested = Number(body.unitsRequested);
    if (!Number.isInteger(unitsRequested) || unitsRequested < 1 || unitsRequested > 500) {
      throw bad('unitsRequested must be an integer from 1 to 500.');
    }

    const urgency = typeof body.urgency === 'string' ? body.urgency.trim().toLowerCase() : 'medium';
    if (!ALLOWED_URGENCIES.has(urgency)) {
      throw bad('urgency must be low, medium, high, or critical.');
    }

    const { data: created, error: insErr } = await db
      .from('blood_transfer_requests')
      .insert({
        requester_facility_id: requesterFacilityId,
        supplier_facility_id: supplierFacilityId,
        blood_type: bloodType,
        blood_component: bloodComponent,
        units_requested: unitsRequested,
        urgency,
        status: 'requested',
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) : null,
        requested_by: req.user?.id || null
      })
      .select()
      .single();

    if (insErr) throw insErr;

    emitTransferEvent('transfer:requested', created);

    return res.status(201).json({
      success: true,
      transfer: {
        ...created,
        requesterFacility: requester,
        supplierFacility: supplier
      }
    });
  } catch (error) {
    return handleTransferError(res, error, 'Unable to create blood transfer request.');
  }
}

/**
 * POST /api/transfers/:id/dispatch
 * Supplier facility (or Central Admin) approves, deducts stock FIFO, and dispatches courier.
 */
export async function dispatchTransferRequest(req, res) {
  try {
    const transferId = validateUuid(req.params.id, 'transferId');
    const admin = isAdminRole(req.user?.role);

    const { data: transfer, error: fetchErr } = await db
      .from('blood_transfer_requests')
      .select('*')
      .eq('id', transferId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!transfer) throw notFound('Transfer request not found.');

    if (!admin && req.user?.hospitalId !== transfer.supplier_facility_id) {
      throw forbidden('Only the supplying facility or Central Blood Bank Admin can dispatch this transfer.');
    }

    if (!['requested', 'approved'].includes(transfer.status)) {
      throw conflict(`Transfer cannot be dispatched from status '${transfer.status}'.`);
    }

    const body = req.body || {};
    const unitsToDispatch = body.unitsDispatched !== undefined
      ? Number(body.unitsDispatched)
      : transfer.units_requested;

    if (!Number.isInteger(unitsToDispatch) || unitsToDispatch < 1 || unitsToDispatch > transfer.units_requested) {
      throw bad(`unitsDispatched must be an integer between 1 and ${transfer.units_requested}.`);
    }

    const availableAtSupplier = await getSupplierAvailableUnits(
      transfer.supplier_facility_id,
      transfer.blood_type,
      transfer.blood_component || 'whole_blood'
    );

    if (availableAtSupplier < unitsToDispatch) {
      throw conflict(`Insufficient ${transfer.blood_type} (${transfer.blood_component}) stock at supplying facility: available ${availableAtSupplier}, requested ${unitsToDispatch}.`);
    }

    const remainingAtSupplier = await adjustInventoryFallback(
      transfer.supplier_facility_id,
      transfer.blood_type,
      transfer.blood_component || 'whole_blood',
      -unitsToDispatch
    );

    const bagsAllocated = await allocateFifoBagsForTransit({
      supplierId: transfer.supplier_facility_id,
      transferId: transfer.id,
      bloodType: transfer.blood_type,
      bloodComponent: transfer.blood_component || 'whole_blood',
      unitsToAllocate: unitsToDispatch
    });

    const now = new Date().toISOString();
    const { data: updated, error: updErr } = await db
      .from('blood_transfer_requests')
      .update({
        status: 'in_transit',
        units_dispatched: unitsToDispatch,
        courier_name: typeof body.courierName === 'string' ? body.courierName.trim().slice(0, 120) : null,
        courier_phone: typeof body.courierPhone === 'string' ? body.courierPhone.trim().slice(0, 40) : null,
        vehicle_info: typeof body.vehicleInfo === 'string' ? body.vehicleInfo.trim().slice(0, 120) : null,
        dispatch_notes: typeof body.dispatchNotes === 'string' ? body.dispatchNotes.trim().slice(0, 500) : null,
        approved_by: transfer.approved_by || req.user?.id || null,
        approved_at: transfer.approved_at || now,
        dispatched_at: now,
        updated_at: now
      })
      .eq('id', transferId)
      .select()
      .single();

    if (updErr) throw updErr;

    emitStockUpdated(transfer.supplier_facility_id, {
      bloodType: transfer.blood_type,
      bloodComponent: transfer.blood_component,
      unitsAvailable: remainingAtSupplier
    });
    emitTransferEvent('transfer:dispatched', updated);

    return res.status(200).json({
      success: true,
      message: `Dispatched ${unitsToDispatch} unit(s) of ${transfer.blood_type} (${bagsAllocated} FIFO bag units allocated).`,
      transfer: updated,
      supplierRemainingUnits: remainingAtSupplier
    });
  } catch (error) {
    return handleTransferError(res, error, 'Unable to dispatch blood transfer.');
  }
}

/**
 * POST /api/transfers/:id/deliver
 * Receiving facility (or Central Admin) confirms physical arrival and credits receiver inventory & FIFO ledger.
 */
export async function deliverTransferRequest(req, res) {
  try {
    const transferId = validateUuid(req.params.id, 'transferId');
    const admin = isAdminRole(req.user?.role);

    const { data: transfer, error: fetchErr } = await db
      .from('blood_transfer_requests')
      .select('*')
      .eq('id', transferId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!transfer) throw notFound('Transfer request not found.');

    if (!admin && req.user?.hospitalId !== transfer.requester_facility_id) {
      throw forbidden('Only the receiving facility or Central Blood Bank Admin can confirm delivery.');
    }

    if (transfer.status !== 'in_transit') {
      throw conflict(`Transfer must be in_transit before confirming delivery (current: '${transfer.status}').`);
    }

    const unitsReceived = transfer.units_dispatched || transfer.units_requested;
    const comp = transfer.blood_component || 'whole_blood';

    // Move allocated in-transit bags to receiving facility, or create a received batch record
    let movedUnits = 0;
    try {
      const { data: transitBags } = await db
        .from('blood_units')
        .select('id, units')
        .eq('transfer_request_id', transferId)
        .eq('status', 'in_transit');

      if (Array.isArray(transitBags) && transitBags.length > 0) {
        for (const bag of transitBags) {
          await db
            .from('blood_units')
            .update({
              hospital_id: transfer.requester_facility_id,
              status: 'available',
              source_type: 'transfer',
              updated_at: new Date().toISOString()
            })
            .eq('id', bag.id);
          movedUnits += Number(bag.units || 0);
        }
      }

      if (movedUnits < unitsReceived) {
        const diff = unitsReceived - movedUnits;
        const today = new Date().toISOString().slice(0, 10);
        const shelfDays = COMPONENT_SHELF_LIFE_DAYS[comp] || 35;
        const exp = new Date(Date.now() + shelfDays * 86400000).toISOString().slice(0, 10);
        const prefix = COMPONENT_PREFIX[comp] || 'TRN';
        await db.from('blood_units').insert({
          hospital_id: transfer.requester_facility_id,
          bag_code: `PL-${prefix}-TRN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
          blood_type: transfer.blood_type,
          blood_component: comp,
          units: diff,
          collection_date: today,
          expiry_date: exp,
          source_type: 'transfer',
          transfer_request_id: transferId,
          status: 'available',
          notes: `Received from transfer #${transferId.slice(-8).toUpperCase()}`,
          created_by: req.user?.id || null
        });
      }
    } catch {
      // Non-blocking if blood_units table isn't initialized in a minimal environment
    }

    const newReceiverUnits = await adjustInventoryFallback(
      transfer.requester_facility_id,
      transfer.blood_type,
      comp,
      unitsReceived
    );

    const now = new Date().toISOString();
    const { data: updated, error: updErr } = await db
      .from('blood_transfer_requests')
      .update({
        status: 'delivered',
        delivered_at: now,
        received_by: req.user?.id || null,
        updated_at: now
      })
      .eq('id', transferId)
      .select()
      .single();

    if (updErr) throw updErr;

    emitStockUpdated(transfer.requester_facility_id, {
      bloodType: transfer.blood_type,
      bloodComponent: comp,
      unitsAvailable: newReceiverUnits
    });
    emitTransferEvent('transfer:delivered', updated);

    return res.status(200).json({
      success: true,
      message: `Delivery confirmed. ${unitsReceived} unit(s) of ${transfer.blood_type} credited to receiving facility.`,
      transfer: updated,
      receiverUnitsAvailable: newReceiverUnits
    });
  } catch (error) {
    return handleTransferError(res, error, 'Unable to confirm delivery.');
  }
}

/**
 * POST /api/transfers/:id/reject
 * Supplier or Central Admin rejects a pending transfer request.
 */
export async function rejectTransferRequest(req, res) {
  try {
    const transferId = validateUuid(req.params.id, 'transferId');
    const admin = isAdminRole(req.user?.role);

    const { data: transfer, error: fetchErr } = await db
      .from('blood_transfer_requests')
      .select('*')
      .eq('id', transferId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!transfer) throw notFound('Transfer request not found.');

    if (!admin && req.user?.hospitalId !== transfer.supplier_facility_id) {
      throw forbidden('Only the supplying facility or Central Blood Bank Admin can reject this request.');
    }

    if (!['requested', 'approved'].includes(transfer.status)) {
      throw conflict(`Cannot reject transfer in status '${transfer.status}'.`);
    }

    const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim().slice(0, 500)
      : 'Declined by supplying facility.';

    const { data: updated, error: updErr } = await db
      .from('blood_transfer_requests')
      .update({
        status: 'rejected',
        rejection_reason: reason,
        updated_at: new Date().toISOString()
      })
      .eq('id', transferId)
      .select()
      .single();

    if (updErr) throw updErr;

    emitTransferEvent('transfer:rejected', updated);

    return res.status(200).json({
      success: true,
      message: 'Transfer request rejected.',
      transfer: updated
    });
  } catch (error) {
    return handleTransferError(res, error, 'Unable to reject transfer request.');
  }
}

/**
 * POST /api/transfers/:id/cancel
 * Requester or Central Admin cancels a transfer (restoring supplier inventory if already in_transit).
 */
export async function cancelTransferRequest(req, res) {
  try {
    const transferId = validateUuid(req.params.id, 'transferId');
    const admin = isAdminRole(req.user?.role);

    const { data: transfer, error: fetchErr } = await db
      .from('blood_transfer_requests')
      .select('*')
      .eq('id', transferId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!transfer) throw notFound('Transfer request not found.');

    if (!admin && req.user?.hospitalId !== transfer.requester_facility_id && req.user?.hospitalId !== transfer.supplier_facility_id) {
      throw forbidden('You are not authorized to cancel this transfer.');
    }

    if (['delivered', 'rejected', 'cancelled'].includes(transfer.status)) {
      throw conflict(`Transfer in status '${transfer.status}' cannot be cancelled.`);
    }

    // Rollback inventory & transit bags if already dispatched
    if (transfer.status === 'in_transit' && transfer.units_dispatched > 0) {
      const comp = transfer.blood_component || 'whole_blood';
      const restored = await adjustInventoryFallback(
        transfer.supplier_facility_id,
        transfer.blood_type,
        comp,
        transfer.units_dispatched
      );
      try {
        await db
          .from('blood_units')
          .update({
            status: 'available',
            transfer_request_id: null,
            updated_at: new Date().toISOString()
          })
          .eq('transfer_request_id', transferId)
          .eq('status', 'in_transit');
      } catch {
        // Non-blocking
      }
      emitStockUpdated(transfer.supplier_facility_id, {
        bloodType: transfer.blood_type,
        bloodComponent: comp,
        unitsAvailable: restored
      });
    }

    const { data: updated, error: updErr } = await db
      .from('blood_transfer_requests')
      .update({
        status: 'cancelled',
        rejection_reason: typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : 'Cancelled.',
        updated_at: new Date().toISOString()
      })
      .eq('id', transferId)
      .select()
      .single();

    if (updErr) throw updErr;

    emitTransferEvent('transfer:cancelled', updated);

    return res.status(200).json({
      success: true,
      message: 'Transfer cancelled.',
      transfer: updated
    });
  } catch (error) {
    return handleTransferError(res, error, 'Unable to cancel transfer request.');
  }
}
