import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { emitDonationConfirmed, emitStockUpdated } from '../services/socketService.js';
import { isFacilityStaffRole } from '../utils/roles.js';
import {
  COMPONENT_SHELF_LIFE_DAYS,
  adjustInventoryFallback
} from './bloodUnitController.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function handleDeskError(res, error, fallback = 'Voluntary donation desk operation failed.') {
  const status = error.status || ({ P0002: 404, P0003: 409, '22023': 400 }[error.code]) || 500;
  if (status === 500) {
    console.error('[VoluntaryDonationDesk]', error);
  }
  return res.status(status).json({ error: status === 500 ? fallback : error.message });
}

async function assertFacilityStaffAccess(req, hospitalId) {
  validateUuid(hospitalId, 'hospitalId');
  if (isFacilityStaffRole(req.user?.role) && req.user?.hospitalId !== hospitalId) {
    throw forbidden('Access is limited to your assigned facility.');
  }
  const { data: hospital, error } = await db
    .from('hospitals')
    .select('id, name, facility_type, accepts_voluntary_donors, daily_donor_capacity, verified, status')
    .eq('id', hospitalId)
    .maybeSingle();

  if (error) throw error;
  if (!hospital) throw notFound('Facility not found.');
  return hospital;
}

/**
 * GET /api/hospitals/:id/voluntary-desk
 * Returns upcoming/recent voluntary appointments at this facility enriched with donor info
 * and latest health screening status for staff check-in and clinical review.
 */
export async function getVoluntaryDonationDesk(req, res) {
  try {
    const hospitalId = req.params.id;
    const hospital = await assertFacilityStaffAccess(req, hospitalId);

    const { data: appointments, error: apptErr } = await db
      .from('donor_appointments')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('scheduled_at', { ascending: true });

    if (apptErr) throw apptErr;

    const appts = appointments || [];
    const donorIds = [...new Set(appts.map((a) => a.donor_id).filter(Boolean))];

    let donorMap = new Map();
    let profileMap = new Map();
    const latestScreeningByDonor = new Map();

    if (donorIds.length > 0) {
      let donorQ = db.from('donors').select('id, profile_id, blood_type, available, last_donation_date, status, is_medically_verified');
      if (typeof donorQ.in === 'function') donorQ = donorQ.in('id', donorIds);
      const { data: donorsData } = await donorQ;
      const donorsList = donorsData || [];
      donorMap = new Map(donorsList.map((d) => [d.id, d]));

      const profileIds = [...new Set(donorsList.map((d) => d.profile_id).filter(Boolean))];
      if (profileIds.length > 0) {
        let profQ = db.from('profiles').select('id, full_name, phone_number');
        if (typeof profQ.in === 'function') profQ = profQ.in('id', profileIds);
        const { data: profs } = await profQ;
        profileMap = new Map((profs || []).map((p) => [p.id, p]));
      }

      let screenQ = db.from('donor_screenings').select('*').order('created_at', { ascending: false });
      if (typeof screenQ.in === 'function') screenQ = screenQ.in('donor_id', donorIds);
      const { data: screenings } = await screenQ;
      (screenings || []).forEach((s) => {
        if (!latestScreeningByDonor.has(s.donor_id)) {
          latestScreeningByDonor.set(s.donor_id, s);
        }
      });
    }

    const enriched = appts.map((a) => {
      const donor = donorMap.get(a.donor_id) || null;
      const profile = donor ? (profileMap.get(donor.profile_id) || null) : null;
      const latestScreening = latestScreeningByDonor.get(a.donor_id) || null;
      const elapsedDays = donor?.last_donation_date
        ? Math.floor((Date.now() - new Date(donor.last_donation_date).getTime()) / 86400000)
        : 90;
      return {
        ...a,
        donor: donor
          ? {
              id: donor.id,
              blood_type: donor.blood_type,
              available: donor.available,
              last_donation_date: donor.last_donation_date,
              cooldownDaysRemaining: Math.max(0, 90 - elapsedDays),
              is_medically_verified: Boolean(donor.is_medically_verified),
              fullName: profile?.full_name || 'Voluntary Donor',
              phoneNumber: profile?.phone_number || null
            }
          : null,
        latestScreening
      };
    });

    const today = new Date().toISOString().slice(0, 10);
    const summary = {
      upcomingCount: enriched.filter((a) => ['booked', 'checked_in'].includes(a.status)).length,
      checkedInCount: enriched.filter((a) => a.status === 'checked_in').length,
      pendingScreeningsCount: enriched.filter(
        (a) => ['booked', 'checked_in'].includes(a.status) && a.latestScreening?.status === 'pending_review'
      ).length,
      completedTodayCount: enriched.filter(
        (a) => a.status === 'completed' && String(a.confirmed_at || a.updated_at || '').startsWith(today)
      ).length,
      dailyDonorCapacity: hospital.daily_donor_capacity ?? 0
    };

    return res.status(200).json({
      hospital,
      appointments: enriched,
      summary
    });
  } catch (error) {
    return handleDeskError(res, error, 'Unable to load voluntary donation desk.');
  }
}

/**
 * POST /api/hospitals/:id/appointments/:appointmentId/check-in
 */
export async function checkInVoluntaryAppointment(req, res) {
  try {
    const hospitalId = req.params.id;
    const appointmentId = validateUuid(req.params.appointmentId, 'appointmentId');
    await assertFacilityStaffAccess(req, hospitalId);

    const { data: appt, error } = await db
      .from('donor_appointments')
      .select('*')
      .eq('id', appointmentId)
      .eq('hospital_id', hospitalId)
      .maybeSingle();

    if (error) throw error;
    if (!appt) throw notFound('Appointment not found at this facility.');
    if (appt.status !== 'booked') {
      throw conflict(`Only booked appointments can be checked in (current: '${appt.status}').`);
    }

    const { data: updated, error: updErr } = await db
      .from('donor_appointments')
      .update({
        status: 'checked_in',
        updated_at: new Date().toISOString()
      })
      .eq('id', appointmentId)
      .select()
      .single();

    if (updErr) throw updErr;

    return res.status(200).json({
      success: true,
      message: 'Donor checked in for screening & donation.',
      appointment: updated
    });
  } catch (error) {
    return handleDeskError(res, error, 'Unable to check in donor.');
  }
}

/**
 * POST /api/hospitals/:id/screenings/:screeningId/review
 * Facility staff clears or defers a donor health screening questionnaire.
 */
export async function reviewDonorScreening(req, res) {
  try {
    const hospitalId = req.params.id;
    const screeningId = validateUuid(req.params.screeningId, 'screeningId');
    await assertFacilityStaffAccess(req, hospitalId);

    const status = typeof req.body?.status === 'string' ? req.body.status.trim().toLowerCase() : '';
    if (!['cleared', 'deferred'].includes(status)) {
      throw bad("status must be either 'cleared' or 'deferred'.");
    }

    const reviewNotes = typeof req.body?.reviewNotes === 'string'
      ? req.body.reviewNotes.trim().slice(0, 500)
      : null;

    const { data: screening, error } = await db
      .from('donor_screenings')
      .select('*')
      .eq('id', screeningId)
      .maybeSingle();

    if (error) throw error;
    if (!screening) throw notFound('Health screening submission not found.');

    const now = new Date().toISOString();
    const { data: updated, error: updErr } = await db
      .from('donor_screenings')
      .update({
        status,
        review_notes: reviewNotes,
        reviewed_by: req.user?.id || null,
        reviewed_at: now
      })
      .eq('id', screeningId)
      .select()
      .single();

    if (updErr) throw updErr;

    if (status === 'cleared' && screening.donor_id) {
      try {
        await db
          .from('donors')
          .update({
            is_medically_verified: true,
            medical_verified_at: now,
            medical_verified_by: req.user?.id || null
          })
          .eq('id', screening.donor_id);
      } catch {
        // Non-blocking if migration 013 columns not present
      }
    }

    return res.status(200).json({
      success: true,
      message: `Donor screening marked as ${status.toUpperCase()}.`,
      screening: updated
    });
  } catch (error) {
    return handleDeskError(res, error, 'Unable to review donor screening.');
  }
}

/**
 * POST /api/hospitals/:id/appointments/:appointmentId/complete
 * Confirms a voluntary donation at a Mini Blood Bank / Hospital:
 * - Marks appointment completed
 * - Inserts cold-chain bag in blood_units & increments blood_inventory
 * - Applies 90-day cooldown on donor
 */
export async function completeVoluntaryAppointment(req, res) {
  try {
    const hospitalId = req.params.id;
    const appointmentId = validateUuid(req.params.appointmentId, 'appointmentId');
    await assertFacilityStaffAccess(req, hospitalId);

    const { data: appt, error } = await db
      .from('donor_appointments')
      .select('*')
      .eq('id', appointmentId)
      .eq('hospital_id', hospitalId)
      .maybeSingle();

    if (error) throw error;
    if (!appt) throw notFound('Appointment not found at this facility.');
    if (!['booked', 'checked_in'].includes(appt.status)) {
      throw conflict(`Appointment cannot be completed from status '${appt.status}'.`);
    }

    const { data: donor, error: donorErr } = await db
      .from('donors')
      .select('*')
      .eq('id', appt.donor_id)
      .maybeSingle();

    if (donorErr) throw donorErr;
    if (!donor) throw notFound('Donor profile not found.');

    const unitsDonated = req.body?.unitsDonated !== undefined ? Number(req.body.unitsDonated) : 1;
    if (!Number.isInteger(unitsDonated) || unitsDonated < 1 || unitsDonated > 4) {
      throw bad('unitsDonated must be an integer from 1 to 4.');
    }

    const bloodType = (typeof req.body?.bloodType === 'string' && req.body.bloodType.trim().toUpperCase()) || donor.blood_type;
    const today = new Date().toISOString().slice(0, 10);
    const expiryDate = new Date(Date.now() + (COMPONENT_SHELF_LIFE_DAYS.whole_blood || 35) * 86400000)
      .toISOString()
      .slice(0, 10);
    const bagCode = typeof req.body?.bagCode === 'string' && req.body.bagCode.trim()
      ? req.body.bagCode.trim().toUpperCase()
      : `PL-VOL-${new Date().getUTCFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    let createdUnitId = null;
    try {
      const { data: bagRow } = await db
        .from('blood_units')
        .insert({
          hospital_id: hospitalId,
          bag_code: bagCode,
          blood_type: bloodType,
          blood_component: 'whole_blood',
          units: unitsDonated,
          collection_date: today,
          expiry_date: expiryDate,
          source_type: 'voluntary_donor',
          donor_id: donor.id,
          status: 'available',
          notes: typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 400) : 'Voluntary donor appointment collection',
          created_by: req.user?.id || null
        })
        .select('id')
        .single();
      createdUnitId = bagRow?.id || null;
    } catch {
      createdUnitId = null;
    }

    const newStockUnits = await adjustInventoryFallback(hospitalId, bloodType, 'whole_blood', unitsDonated);

    const now = new Date().toISOString();
    const { data: updatedAppt, error: updErr } = await db
      .from('donor_appointments')
      .update({
        status: 'completed',
        units_donated: unitsDonated,
        blood_type: bloodType,
        bag_code: bagCode,
        blood_unit_id: createdUnitId,
        confirmed_at: now,
        confirmed_by: req.user?.id || null,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : appt.notes,
        updated_at: now
      })
      .eq('id', appointmentId)
      .select()
      .single();

    if (updErr) throw updErr;

    await db
      .from('donors')
      .update({
        available: false,
        last_donation_date: today,
        updated_at: now
      })
      .eq('id', donor.id);

    emitStockUpdated(hospitalId, {
      bloodType,
      bloodComponent: 'whole_blood',
      unitsAvailable: newStockUnits
    });
    emitDonationConfirmed(appointmentId, {
      donorId: donor.id,
      unitsDonated,
      hospitalId,
      kind: 'voluntary'
    });

    return res.status(200).json({
      success: true,
      message: `Voluntary donation confirmed (${unitsDonated} unit(s) of ${bloodType}, bag ${bagCode}).`,
      appointment: updatedAppt,
      bagCode,
      unitsAvailable: newStockUnits
    });
  } catch (error) {
    return handleDeskError(res, error, 'Unable to confirm voluntary donation.');
  }
}

/**
 * POST /api/hospitals/:id/appointments/:appointmentId/miss
 * Mark a booked voluntary appointment as missed or medically deferred.
 */
export async function updateVoluntaryAppointmentOutcome(req, res) {
  try {
    const hospitalId = req.params.id;
    const appointmentId = validateUuid(req.params.appointmentId, 'appointmentId');
    await assertFacilityStaffAccess(req, hospitalId);

    const status = typeof req.body?.status === 'string' ? req.body.status.trim().toLowerCase() : 'missed';
    if (!['missed', 'deferred'].includes(status)) {
      throw bad("status must be 'missed' or 'deferred'.");
    }

    const { data: appt, error } = await db
      .from('donor_appointments')
      .select('*')
      .eq('id', appointmentId)
      .eq('hospital_id', hospitalId)
      .maybeSingle();

    if (error) throw error;
    if (!appt) throw notFound('Appointment not found.');
    if (!['booked', 'checked_in'].includes(appt.status)) {
      throw conflict(`Cannot update appointment from status '${appt.status}'.`);
    }

    const { data: updated, error: updErr } = await db
      .from('donor_appointments')
      .update({
        status,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : appt.notes,
        updated_at: new Date().toISOString()
      })
      .eq('id', appointmentId)
      .select()
      .single();

    if (updErr) throw updErr;

    return res.status(200).json({
      success: true,
      message: `Appointment marked as ${status}.`,
      appointment: updated
    });
  } catch (error) {
    return handleDeskError(res, error, 'Unable to update appointment status.');
  }
}
