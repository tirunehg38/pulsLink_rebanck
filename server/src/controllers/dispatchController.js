import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { compatibleBloodTypes } from '../services/bloodCompatibility.js';
import { drainSmsQueue } from '../services/smsService.js';
import { isFacilityStaffRole } from '../utils/roles.js';
import {
  emitAlertCreated,
  emitAlertAccepted,
  emitAlertCancelled,
  emitAlertFulfilled,
  emitDonationConfirmed,
  emitDonorNoShow,
  emitStockUpdated
} from '../services/socketService.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sources = new Set(['sms', 'web', 'call']);

function bad(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function id(value, name) {
  if (typeof value !== 'string' || !uuid.test(value)) throw bad(`${name} must be a UUID.`);
  return value.toLowerCase();
}

async function result(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

function failure(res, error) {
  const status = error.status || ({ P0002: 404, P0003: 409, '22023': 400 }[error.code]) || 500;
  if (status === 500) console.error('Dispatch operation failed', { code: error.code || 'INTERNAL' });
  const message = error.code === 'P0003'
    ? error.message
    : status === 404
      ? 'Record not found.'
      : status === 500
        ? 'Unable to process dispatch request.'
        : error.message;
  return res.status(status).json({ error: message });
}

/**
 * POST /api/alerts
 * Tier 1 (Stock reservation) -> Tier 2 (Spatial Donor SMS Dispatch)
 */
export async function createDispatch(req, res) {
  try {
    const { bloodType, unitsNeeded, urgency, notes } = req.body || {};
    const requestedBy = req.user.id;
    if (isFacilityStaffRole(req.user.role) && !req.user.hospitalId) {
      return res.status(403).json({ error: 'Forbidden: No hospital assigned.' });
    }
    const hospitalId = req.user.hospitalId || req.body?.hospitalId;
    id(hospitalId, 'hospitalId');
    id(requestedBy, 'requestedBy');

    const types = compatibleBloodTypes(bloodType);
    if (!types) throw bad('Invalid bloodType.');
    if (!Number.isInteger(unitsNeeded) || unitsNeeded < 1 || unitsNeeded > 1000) {
      throw bad('unitsNeeded must be an integer from 1 to 1000.');
    }
    if (!['low', 'medium', 'high', 'critical'].includes(urgency)) throw bad('Invalid urgency.');
    if (notes != null && (typeof notes !== 'string' || notes.length > 2000)) {
      throw bad('notes must be at most 2000 characters.');
    }

    const hospital = await result(db.from('hospitals').select('id,name,status').eq('id', hospitalId).maybeSingle());
    if (!hospital) return res.status(404).json({ error: 'Hospital not found.' });
    if (hospital.status === 'suspended') {
      return res.status(403).json({ error: 'Forbidden: This facility is currently suspended from operational dispatches.' });
    }

    const stock = await result(db.rpc('check_inter_hospital_stock', {
      p_hospital_id: hospitalId, p_compatible_types: types, p_units_needed: unitsNeeded
    }));
    const matchedHospital = stock?.[0];
    const targetHospitalId = matchedHospital?.hospital_id || matchedHospital?.id;

    let isReserved = false;
    let bloodTypeToReserve = bloodType.trim().toUpperCase();

    if (targetHospitalId) {
      const { data: availableStock } = await db
        .from('blood_inventory')
        .select('blood_type, units_available')
        .eq('hospital_id', targetHospitalId);

      if (Array.isArray(availableStock) && availableStock.length > 0) {
        const exact = availableStock.find(s => s.blood_type === bloodTypeToReserve && s.units_available >= unitsNeeded);
        const compatible = availableStock.find(s => types.includes(s.blood_type) && s.units_available >= unitsNeeded);
        if (exact) {
          bloodTypeToReserve = exact.blood_type;
        } else if (compatible) {
          bloodTypeToReserve = compatible.blood_type;
        }
      }

      const { data: reservation, error: reserveError } = await db.rpc('reserve_blood_units', {
        p_hospital_id: targetHospitalId,
        p_blood_type: bloodTypeToReserve,
        p_units_to_reserve: unitsNeeded
      });

      if (!reserveError && reservation?.[0]?.success === true) {
        isReserved = true;
        emitStockUpdated(targetHospitalId, {
          bloodType: bloodTypeToReserve,
          unitsAvailable: reservation[0].remaining_units
        });
      }
    } else if (matchedHospital) {
      isReserved = true;
    }

    // Tier 1: Inter-hospital transfer
    if (matchedHospital && isReserved) {
      const alert = await result(db.from('emergency_alerts').insert({
        hospital_id: hospitalId,
        blood_type: bloodType.trim().toUpperCase(),
        units_needed: unitsNeeded,
        urgency,
        requested_by: requestedBy,
        status: 'fulfilled',
        notes: `Inter-hospital transfer arranged with ${matchedHospital.hospital_name}. Reserved ${unitsNeeded} units of ${bloodTypeToReserve}.`
      }).select().single());

      emitAlertCreated(alert);
      emitAlertFulfilled(alert.id, { hospitalId });

      return res.status(200).json({
        tier: 1,
        type: 'TRANSFER',
        hospital: matchedHospital,
        unitsReserved: unitsNeeded,
        bloodTypeReserved: bloodTypeToReserve,
        alert
      });
    }

    // Tier 2: Fallback to matching registered donors
    const alert = await result(db.from('emergency_alerts').insert({
      hospital_id: hospitalId,
      blood_type: bloodType.trim().toUpperCase(),
      units_needed: unitsNeeded,
      urgency,
      requested_by: requestedBy,
      status: 'matching',
      notes: notes?.trim() || (matchedHospital && !isReserved ? `Inter-hospital stock conflict; fell back to donor dispatch.` : null)
    }).select().single());

    emitAlertCreated(alert);

    const donors = await result(db.rpc('match_eligible_donors', {
      p_hospital_id: hospitalId, p_compatible_types: types, p_radius_meters: 15000
    }));

    if (!donors?.length) return res.status(200).json({ tier: 2, matchedDonorsCount: 0, alert });

    await result(db.rpc('enqueue_dispatch_sms', { p_alert_id: alert.id, p_donor_ids: donors.map(d => d.donor_id) }));
    void drainSmsQueue();

    return res.status(201).json({ tier: 2, type: 'DONOR_DISPATCH', alert, matchedDonorsCount: donors.length, matchedDonors: donors });
  } catch (error) {
    return failure(res, error);
  }
}

/**
 * Accept alert internal implementation with multi-unit support and fallback
 */
export async function acceptAlert({ alertId, donorId, etaMinutes, responseSource }) {
  id(alertId, 'alertId');
  id(donorId, 'donorId');
  if (!Number.isInteger(etaMinutes) || etaMinutes < 0 || etaMinutes > 1440) {
    throw bad('etaMinutes must be an integer from 0 to 1440.');
  }
  if (!sources.has(responseSource)) throw bad('responseSource must be sms, web, or call.');

  let multiSuccess = false;
  let isFullyFulfilled = true;

  // Try multi-unit RPC first if available
  try {
    const { data: multiData, error: multiError } = await db.rpc('accept_emergency_alert_multi', {
      p_alert_id: alertId,
      p_donor_id: donorId,
      p_eta_minutes: etaMinutes,
      p_response_source: responseSource
    });

    if (!multiError && multiData?.[0]?.success !== false) {
      multiSuccess = true;
      isFullyFulfilled = multiData[0]?.is_fully_fulfilled ?? true;
    } else if (multiError) {
      if (multiError.code === 'P0002' || multiError.code === 'P0003' || multiError.code === '22023') {
        throw multiError;
      }
    }
  } catch (err) {
    if (err.code === 'P0002' || err.code === 'P0003' || err.code === '22023') {
      throw err;
    }
    multiSuccess = false;
  }

  // Fallback to baseline RPC if multi-unit RPC is not present
  if (!multiSuccess) {
    await result(db.rpc('accept_emergency_alert', {
      p_alert_id: alertId, p_donor_id: donorId, p_eta_minutes: etaMinutes, p_response_source: responseSource
    }));
  }

  void drainSmsQueue();

  // Retrieve alert to get hospital_id for socket notification
  const alert = await result(db.from('emergency_alerts').select('hospital_id').eq('id', alertId).maybeSingle());
  const hospitalId = alert?.hospital_id;

  emitAlertAccepted(alertId, {
    donorId,
    etaMinutes,
    responseSource,
    hospitalId,
    isFullyFulfilled
  });

  if (isFullyFulfilled) {
    emitAlertFulfilled(alertId, { hospitalId });
  }

  return {
    success: true,
    message: isFullyFulfilled ? 'Acceptance logged and alert closed.' : 'Acceptance logged. Additional donors still needed.',
    isFullyFulfilled
  };
}

/**
 * POST /api/alerts/:alertId/accept
 */
export async function acceptDispatch(req, res) {
  try {
    const donor = await result(db.from('donors').select('id').eq('profile_id', req.user.id).maybeSingle());
    if (!donor) return res.status(404).json({ error: 'Donor not found.' });
    return res.status(200).json(await acceptAlert({
      alertId: req.params.alertId,
      donorId: donor.id,
      etaMinutes: req.body?.etaMinutes,
      responseSource: 'web'
    }));
  } catch (error) {
    return failure(res, error);
  }
}

/**
 * POST /api/sms/inbound
 */
export async function inboundSms(req, res) {
  try {
    const { from, text } = req.body || {};
    if (typeof from !== 'string' || !/^\+[1-9]\d{7,14}$/.test(from.trim())) throw bad('from must be an E.164 phone number.');
    if (typeof text !== 'string' || text.length > 1600) throw bad('Invalid SMS text.');
    const match = text.trim().match(/^(?:YES|ACCEPT)\s+(?:REF\s*[:#]?\s*)?([0-9a-f-]{36})(?:\s+(\d{1,4}))?\s*$/i);
    if (!match) throw bad('Reply YES <alert UUID> [ETA minutes].');
    const profile = await result(db.from('profiles').select('id').eq('phone_number', from.trim()).maybeSingle());
    if (!profile) return res.status(404).json({ error: 'Donor not found.' });
    const donor = await result(db.from('donors').select('id').eq('profile_id', profile.id).maybeSingle());
    if (!donor) return res.status(404).json({ error: 'Donor not found.' });
    return res.status(200).json(await acceptAlert({
      alertId: match[1],
      donorId: donor.id,
      etaMinutes: Number(match[2] || 0),
      responseSource: 'sms'
    }));
  } catch (error) {
    return failure(res, error);
  }
}

/**
 * GET /api/alerts
 * List alerts with filtering by hospital, status, urgency, or active flag
 */
export async function getAlerts(req, res) {
  try {
    const { hospitalId, status, urgency, active } = req.query || {};

    let query = db.from('emergency_alerts')
      .select(`
        id,
        hospital_id,
        blood_type,
        units_needed,
        urgency,
        status,
        notes,
        created_at,
        hospitals!emergency_alerts_hospital_id_fkey (
          name
        )
      `)
      .order('created_at', { ascending: false });

    // Role-based restrictions
    if (isFacilityStaffRole(req.user?.role)) {
      const staffHospital = req.user.hospitalId;
      if (hospitalId && hospitalId !== staffHospital) {
        return res.status(403).json({ error: 'Forbidden: You can only view alerts for your assigned hospital.' });
      }
      query = query.eq('hospital_id', staffHospital);
    } else if (hospitalId) {
      id(hospitalId, 'hospitalId');
      query = query.eq('hospital_id', hospitalId);
    }

    if (active === 'true') {
      query = query.in('status', ['pending', 'matching']);
    } else if (status) {
      if (!['pending', 'matching', 'fulfilled', 'cancelled'].includes(status)) {
        throw bad('Invalid status filter.');
      }
      query = query.eq('status', status);
    }

    if (urgency) {
      if (!['low', 'medium', 'high', 'critical'].includes(urgency)) {
        throw bad('Invalid urgency filter.');
      }
      query = query.eq('urgency', urgency);
    }

    const alerts = await result(query);
    return res.status(200).json(alerts || []);
  } catch (error) {
    return failure(res, error);
  }
}

/**
 * GET /api/alerts/:alertId
 * Retrieve detailed alert record including responses and donor status
 */
export async function getAlertById(req, res) {
  try {
    const alertId = id(req.params.alertId, 'alertId');

    const alert = await result(db.from('emergency_alerts')
      .select(`
        id,
        hospital_id,
        blood_type,
        units_needed,
        urgency,
        status,
        notes,
        created_at,
        hospitals!emergency_alerts_hospital_id_fkey (
          id,
          name
        )
      `)
      .eq('id', alertId)
      .maybeSingle());

    if (!alert) return res.status(404).json({ error: 'Alert not found.' });

    // Enforce hospital ownership for staff
    if (isFacilityStaffRole(req.user?.role) && req.user.hospitalId && alert.hospital_id !== req.user.hospitalId) {
      return res.status(403).json({ error: 'Forbidden: You can only view alerts for your assigned hospital.' });
    }

    // Fetch responses for this alert
    const { data: responses } = await db.from('donor_responses')
      .select(`
        id,
        donor_id,
        response,
        eta_minutes,
        response_source,
        created_at,
        donors (
          id,
          blood_type,
          profiles!donors_profile_id_fkey (
            full_name,
            phone_number
          )
        )
      `)
      .eq('alert_id', alertId);

    // Sanitize responses if caller is donor (protect other donors' PII)
    let sanitizedResponses = responses || [];
    if (req.user?.role === 'donor') {
      sanitizedResponses = (responses || []).map(r => ({
        id: r.id,
        response: r.response,
        etaMinutes: r.eta_minutes,
        responseSource: r.response_source,
        createdAt: r.created_at
      }));
    }

    return res.status(200).json({
      ...alert,
      responses: sanitizedResponses
    });
  } catch (error) {
    return failure(res, error);
  }
}

/**
 * PATCH /api/alerts/:alertId/cancel
 * Cancel an emergency alert and cancel any pending queued dispatch SMS
 */
export async function cancelAlert(req, res) {
  try {
    const alertId = id(req.params.alertId, 'alertId');
    const { reason } = req.body || {};

    const alert = await result(db.from('emergency_alerts')
      .select('id, hospital_id, status')
      .eq('id', alertId)
      .maybeSingle());

    if (!alert) return res.status(404).json({ error: 'Alert not found.' });

    if (isFacilityStaffRole(req.user?.role) && req.user.hospitalId !== alert.hospital_id) {
      return res.status(403).json({ error: "Forbidden: You cannot cancel another hospital's alert." });
    }

    if (alert.status === 'cancelled') {
      return res.status(409).json({ error: 'Alert is already cancelled.' });
    }
    if (alert.status === 'fulfilled') {
      return res.status(409).json({ error: 'Alert has already been fulfilled and cannot be cancelled.' });
    }

    // Cancel queued SMS jobs in outbox
    await db.from('dispatch_sms_outbox')
      .update({ state: 'cancelled' })
      .eq('alert_id', alertId)
      .eq('state', 'queued');

    const updated = await result(db.from('emergency_alerts')
      .update({
        status: 'cancelled',
        notes: reason ? `Cancelled: ${reason}` : 'Cancelled by dispatcher.'
      })
      .eq('id', alertId)
      .select()
      .single());

    emitAlertCancelled(alertId, {
      hospitalId: alert.hospital_id,
      reason: reason || 'Cancelled by dispatcher.'
    });

    return res.status(200).json({
      success: true,
      message: 'Alert cancelled successfully.',
      alert: updated
    });
  } catch (error) {
    return failure(res, error);
  }
}

/**
 * POST /api/alerts/:alertId/confirm-donation
 * Clinical confirmation: Hospital staff verifies donor arrived and donated
 */
export async function confirmDonation(req, res) {
  try {
    const alertId = id(req.params.alertId, 'alertId');
    const { donorId, unitsDonated } = req.body || {};
    id(donorId, 'donorId');

    const units = unitsDonated !== undefined ? unitsDonated : 1;
    if (!Number.isInteger(units) || units <= 0) {
      throw bad('unitsDonated must be a positive integer.');
    }

    const alert = await result(db.from('emergency_alerts')
      .select('id, hospital_id, blood_type')
      .eq('id', alertId)
      .maybeSingle());

    if (!alert) return res.status(404).json({ error: 'Alert not found.' });

    if (isFacilityStaffRole(req.user?.role) && req.user.hospitalId !== alert.hospital_id) {
      return res.status(403).json({ error: "Forbidden: You can only confirm donations for your hospital." });
    }

    // Try RPC first
    let rpcSuccessful = false;
    let newStockUnits = null;

    try {
      const { data: rpcData, error: rpcError } = await db.rpc('confirm_clinical_donation', {
        p_alert_id: alertId,
        p_donor_id: donorId,
        p_confirmed_by: req.user.id,
        p_units_donated: units
      });

      if (!rpcError && rpcData?.[0]?.success !== false) {
        rpcSuccessful = true;
        newStockUnits = rpcData[0]?.new_stock_units;
      } else if (rpcError) {
        if (rpcError.code === 'P0002' || rpcError.code === 'P0003' || rpcError.code === '22023') {
          throw rpcError;
        }
      }
    } catch (err) {
      if (err.code === 'P0002' || err.code === 'P0003' || err.code === '22023') {
        throw err;
      }
      rpcSuccessful = false;
    }

    // Fallback if RPC not applied yet
    if (!rpcSuccessful) {
      // Verify donor response
      const response = await result(db.from('donor_responses')
        .select('id, response')
        .eq('alert_id', alertId)
        .eq('donor_id', donorId)
        .maybeSingle());

      if (!response || response.response !== 'accepted') {
        return res.status(409).json({ error: 'Donor did not accept this alert.' });
      }

      await db.from('donor_responses')
        .update({ donation_status: 'confirmed' })
        .eq('alert_id', alertId)
        .eq('donor_id', donorId);

      // Apply cooldown
      await db.from('donors')
        .update({
          available: false,
          last_donation_date: new Date().toISOString().slice(0, 10)
        })
        .eq('id', donorId);
    }

    emitDonationConfirmed(alertId, {
      donorId,
      unitsDonated: units,
      hospitalId: alert.hospital_id
    });

    if (newStockUnits !== null) {
      emitStockUpdated(alert.hospital_id, {
        bloodType: alert.blood_type,
        unitsAvailable: newStockUnits
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Donation successfully verified and recorded.',
      alertId,
      donorId,
      unitsDonated: units
    });
  } catch (error) {
    return failure(res, error);
  }
}

/**
 * POST /api/alerts/:alertId/no-show
 * Record that an accepted donor failed to show up, restoring their availability
 */
export async function markNoShow(req, res) {
  try {
    const alertId = id(req.params.alertId, 'alertId');
    const { donorId, reason } = req.body || {};
    id(donorId, 'donorId');

    const alert = await result(db.from('emergency_alerts')
      .select('id, hospital_id, status')
      .eq('id', alertId)
      .maybeSingle());

    if (!alert) return res.status(404).json({ error: 'Alert not found.' });

    if (isFacilityStaffRole(req.user?.role) && req.user.hospitalId !== alert.hospital_id) {
      return res.status(403).json({ error: "Forbidden: You can only record no-shows for your hospital." });
    }

    let alertReopened = false;

    // Try RPC
    try {
      const { data: rpcData, error: rpcError } = await db.rpc('mark_donor_no_show', {
        p_alert_id: alertId,
        p_donor_id: donorId,
        p_reason: reason || null
      });

      if (!rpcError && rpcData?.[0]?.success !== false) {
        alertReopened = rpcData[0]?.alert_reopened ?? false;
      }
    } catch {
      // Fallback
      await db.from('donor_responses')
        .update({ donation_status: 'no_show' })
        .eq('alert_id', alertId)
        .eq('donor_id', donorId);

      await db.from('donors')
        .update({ available: true })
        .eq('id', donorId);

      if (alert.status === 'fulfilled') {
        await db.from('emergency_alerts')
          .update({ status: 'matching' })
          .eq('id', alertId);
        alertReopened = true;
      }
    }

    emitDonorNoShow(alertId, {
      donorId,
      reason,
      alertReopened
    });

    return res.status(200).json({
      success: true,
      message: 'Donor marked as no-show and availability restored.',
      alertReopened
    });
  } catch (error) {
    return failure(res, error);
  }
}
