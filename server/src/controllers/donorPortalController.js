import { supabaseAdmin as db } from '../config/supabaseClient.js';
import { queryResult as result, validateId, badRequest, locationPoint } from '../routes/routeHelpers.js';
import { parseLocationCoordinates, calculateHaversineDistanceMeters } from '../services/aiHospitalMatcher.js';
import { compatibleBloodTypes } from '../services/bloodCompatibility.js';
import { emitDonorNearestPledge } from '../services/socketService.js';

export function portalFailure(res, error) {
  const status = error.status || ({ P0002: 404, P0003: 409, '22023': 400, '23505': 409 }[error.code]) || 500;
  if (status === 500) console.error('Donor portal request failed', error.code || error.message);
  return res.status(status).json({ error: status === 500 ? 'Unable to load or save donor portal records. Check that migration 009 has been applied.' : error.code === '23505' ? 'You already have an upcoming appointment.' : error.message });
}
async function donorFor(req) {
  const donor = await result(db.from('donors').select('*').eq('profile_id', req.user.id).maybeSingle());
  if (!donor) throw Object.assign(new Error('Donor not found.'), { status: 404 });
  return donor;
}
export async function getPortalRecords(req, res) {
  try {
    const donor = await donorFor(req);
    const [appointments, screenings, preferences, donations, invitations, responses, requests] = await Promise.all([
      result(db.from('donor_appointments').select('*, hospitals(name)').eq('donor_id', donor.id).order('scheduled_at', { ascending: true })),
      result(db.from('donor_screenings').select('*').eq('donor_id', donor.id).order('created_at', { ascending: false }).limit(1)),
      result(db.from('donor_preferences').select('*').eq('donor_id', donor.id).maybeSingle()),
      result(db.from('donor_responses').select('alert_id, units_donated, confirmed_at, emergency_alerts(blood_type, hospitals!emergency_alerts_hospital_id_fkey(name))').eq('donor_id', donor.id).eq('donation_status', 'confirmed').order('confirmed_at', { ascending: false })),
      result(db.from('dispatch_sms_outbox').select('alert_id').eq('donor_id', donor.id).eq('kind', 'dispatch')),
      result(db.from('donor_responses').select('alert_id, response, eta_minutes, donation_status').eq('donor_id', donor.id)),
      result(db.from('donor_account_requests').select('id, status, created_at').eq('donor_id', donor.id).maybeSingle())
    ]);
    const handled = new Set((responses || []).map(item => item.alert_id));
    const ids = [...new Set((invitations || []).map(item => item.alert_id))].filter(id => !handled.has(id));
    const alerts = ids.length ? await result(db.from('emergency_alerts').select('*, hospitals!emergency_alerts_hospital_id_fkey(name)').in('id', ids).in('status', ['pending', 'matching']).order('created_at', { ascending: false })) : [];
    const voluntaryDonations = (appointments || [])
      .filter(item => item.status === 'completed' && item.confirmed_at)
      .map(item => ({
        alert_id: item.id,
        units_donated: item.units_donated || 1,
        confirmed_at: item.confirmed_at,
        kind: 'voluntary',
        bag_code: item.bag_code || null,
        emergency_alerts: {
          blood_type: item.blood_type || donor.blood_type,
          hospitals: item.hospitals || null
        }
      }));
    const mergedDonations = [...(donations || []), ...voluntaryDonations].sort(
      (a, b) => new Date(b.confirmed_at).getTime() - new Date(a.confirmed_at).getTime()
    );
    const acceptedPendingResponses = (responses || []).filter(
      item => item.response === 'accepted' && item.donation_status !== 'confirmed' && item.donation_status !== 'no_show'
    );
    const acceptedIds = [...new Set(acceptedPendingResponses.map(item => item.alert_id))];
    let activeDispatches = [];
    if (acceptedIds.length) {
      let acceptedAlerts = [];
      try {
        acceptedAlerts = await result(
          db
            .from('emergency_alerts')
            .select('*, hospitals!emergency_alerts_hospital_id_fkey(id, name, address, contact_phone, location)')
            .in('id', acceptedIds)
            .in('status', ['pending', 'matching', 'fulfilled'])
            .order('created_at', { ascending: false })
        );
      } catch (err) {
        if (err?.code === '42703' || err?.code === 'PGRST204') {
          acceptedAlerts = await result(
            db
              .from('emergency_alerts')
              .select('*, hospitals!emergency_alerts_hospital_id_fkey(name)')
              .in('id', acceptedIds)
              .in('status', ['pending', 'matching', 'fulfilled'])
              .order('created_at', { ascending: false })
          );
        } else {
          throw err;
        }
      }
      const responseByAlert = new Map(acceptedPendingResponses.map(item => [item.alert_id, item]));
      activeDispatches = (acceptedAlerts || []).map(alert => ({
        ...alert,
        eta_minutes: responseByAlert.get(alert.id)?.eta_minutes ?? null,
        donation_status: responseByAlert.get(alert.id)?.donation_status || 'pending'
      }));
    }
    const elapsed = donor.last_donation_date ? Math.floor((Date.now() - new Date(donor.last_donation_date).getTime()) / 86400000) : 90;
    return res.json({ donor: { id: donor.id, blood_type: donor.blood_type, available: donor.available, sms_notifications_enabled: donor.sms_notifications_enabled, last_donation_date: donor.last_donation_date }, daysRemaining: Math.max(0, 90 - elapsed), appointments, screening: screenings?.[0] || null, preferences: preferences || { email_notifications: true, location_sharing: donor.location != null }, donations: mergedDonations, alerts, activeDispatches, accountRequest: requests });
  } catch (error) { return portalFailure(res, error); }
}
export async function saveAppointment(req, res) {
  try {
    const { hospitalId, scheduledAt } = req.body || {};
    validateId(hospitalId);
    if (req.params.id) validateId(req.params.id);
    if (typeof scheduledAt !== 'string' || !Number.isFinite(Date.parse(scheduledAt)) || Date.parse(scheduledAt) <= Date.now()) throw badRequest('Choose a valid future appointment time.');
    const data = await result(db.rpc('book_donor_appointment', { p_profile_id: req.user.id, p_hospital_id: hospitalId, p_scheduled_at: scheduledAt, p_appointment_id: req.params.id || null }));
    return res.status(req.params.id ? 200 : 201).json(data);
  } catch (error) { return portalFailure(res, error); }
}
export async function cancelAppointment(req, res) {
  try {
    validateId(req.params.id);
    const donor = await donorFor(req);
    const data = await result(db.from('donor_appointments').update({ status: 'cancelled' }).eq('id', req.params.id).eq('donor_id', donor.id).eq('status', 'booked').gt('scheduled_at', new Date().toISOString()).select('id').maybeSingle());
    if (!data) return res.status(404).json({ error: 'Upcoming appointment not found.' });
    return res.json(data);
  } catch (error) { return portalFailure(res, error); }
}
export const screeningQuestions = ['chronicIllness', 'medication', 'recentDonation', 'feelingUnwell', 'recentProcedure', 'recentTravel'];
export function validateScreening(answers, consent) {
  if (consent !== true || !answers || screeningQuestions.some(key => typeof answers[key] !== 'boolean') || Object.keys(answers).some(key => !screeningQuestions.includes(key))) throw badRequest('Answer every question and consent to staff review.');
  return Object.fromEntries(screeningQuestions.map(key => [key, answers[key]]));
}
export async function saveScreening(req, res) {
  try {
    const answers = validateScreening(req.body?.answers, req.body?.consent);
    const donor = await donorFor(req);
    const data = await result(db.from('donor_screenings').insert({ donor_id: donor.id, answers }).select('id, status, created_at').single());
    return res.status(201).json(data);
  } catch (error) { return portalFailure(res, error); }
}
export async function savePreferences(req, res) {
  try {
    const body = req.body || {};
    const keys = ['email_notifications', 'location_sharing', 'sms_notifications_enabled'];
    if (!Object.keys(body).length || Object.keys(body).some(key => !keys.includes(key) || typeof body[key] !== 'boolean')) throw badRequest('Preferences must be boolean values.');
    const donor = await donorFor(req);
    const { sms_notifications_enabled, ...preferences } = body;
    if (sms_notifications_enabled !== undefined) await result(db.from('donors').update({ sms_notifications_enabled }).eq('id', donor.id));
    if (Object.keys(preferences).length) await result(db.from('donor_preferences').upsert({ donor_id: donor.id, ...preferences, updated_at: new Date().toISOString() }));
    return res.json({ success: true });
  } catch (error) { return portalFailure(res, error); }
}
export async function requestDeletion(req, res) {
  try {
    if (req.body?.confirmation !== 'DELETE') throw badRequest('Type DELETE to request account deletion.');
    const donor = await donorFor(req);
    await result(db.from('donor_account_requests').upsert({ donor_id: donor.id }, { onConflict: 'donor_id', ignoreDuplicates: true }));
    return res.status(201).json({ status: 'requested' });
  } catch (error) { return portalFailure(res, error); }
}
export async function declineAlert(req, res) {
  try {
    validateId(req.params.id);
    const donor = await donorFor(req);
    const invitation = await result(db.from('dispatch_sms_outbox').select('id').eq('donor_id', donor.id).eq('alert_id', req.params.id).eq('kind', 'dispatch').limit(1).maybeSingle());
    if (!invitation) return res.status(404).json({ error: 'Matching request not found.' });
    // Ignore an existing response so declining cannot overwrite an accepted donation.
    await result(db.from('donor_responses').upsert({ donor_id: donor.id, alert_id: req.params.id, response: 'declined', eta_minutes: 0, response_source: 'web' }, { onConflict: 'alert_id,donor_id', ignoreDuplicates: true }));
    return res.json({ success: true });
  } catch (error) { return portalFailure(res, error); }
}

const URGENCY_RANK = { critical: 0, high: 1, medium: 2, low: 3 };

async function buildSortedCenters({ donor, origin, includeHospitals = false, specificHospitalId = null }) {
  let hospitalsRows = [];
  const { data, error } = await db
    .from('hospitals')
    .select('id, name, verified, status, facility_type, parent_facility_id, accepts_voluntary_donors, daily_donor_capacity, operating_hours, address, contact_phone, location')
    .eq('verified', true);

  if (error && error.code === '42703') {
    const retry = await db.from('hospitals').select('id, name, verified, location').eq('verified', true);
    hospitalsRows = (retry.data || []).map(h => ({
      ...h,
      status: 'active',
      facility_type: 'hospital',
      accepts_voluntary_donors: true,
      daily_donor_capacity: 25
    }));
  } else if (error) {
    throw error;
  } else {
    hospitalsRows = data || [];
  }

  const active = hospitalsRows.filter(h => (h.status || 'active') === 'active');
  const filtered = specificHospitalId
    ? active.filter(h => h.id === specificHospitalId)
    : includeHospitals
      ? active
      : active.filter(h => h.accepts_voluntary_donors || ['mini_blood_bank', 'central_blood_bank'].includes(h.facility_type));

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const bookedTodayByHospital = {};
  try {
    const { data: todayAppts } = await db
      .from('donor_appointments')
      .select('hospital_id, scheduled_at, status')
      .in('status', ['booked', 'checked_in']);
    if (Array.isArray(todayAppts)) {
      todayAppts.forEach(a => {
        if (String(a.scheduled_at || '').startsWith(todayPrefix)) {
          bookedTodayByHospital[a.hospital_id] = (bookedTodayByHospital[a.hospital_id] || 0) + 1;
        }
      });
    }
  } catch {
    // Non-blocking
  }

  const compatibleAlertsByHospital = {};
  try {
    const { data: openAlerts } = await db
      .from('emergency_alerts')
      .select('id, hospital_id, blood_type, units_needed, urgency, created_at, status')
      .in('status', ['pending', 'matching']);
    if (Array.isArray(openAlerts)) {
      const donorBlood = donor?.blood_type ? String(donor.blood_type).trim().toUpperCase() : null;
      openAlerts.forEach(alert => {
        if (!alert?.hospital_id || !['pending', 'matching'].includes(alert.status)) return;
        const acceptedDonors = compatibleBloodTypes(alert.blood_type);
        if (donorBlood && acceptedDonors && !acceptedDonors.includes(donorBlood)) return;
        if (!compatibleAlertsByHospital[alert.hospital_id]) {
          compatibleAlertsByHospital[alert.hospital_id] = [];
        }
        compatibleAlertsByHospital[alert.hospital_id].push({
          id: alert.id,
          blood_type: alert.blood_type,
          units_needed: alert.units_needed,
          urgency: alert.urgency || 'medium',
          created_at: alert.created_at
        });
      });
    }
  } catch {
    // Non-blocking
  }

  const centers = filtered.map(h => {
    const coords = parseLocationCoordinates(h.location);
    const distanceMeters = origin && coords
      ? calculateHaversineDistanceMeters(origin.latitude, origin.longitude, coords.latitude, coords.longitude)
      : null;
    const cap = Number(h.daily_donor_capacity || 0);
    const bookedToday = bookedTodayByHospital[h.id] || 0;
    const remainingSlotsToday = cap > 0 ? Math.max(0, cap - bookedToday) : null;
    const alertsForCenter = (compatibleAlertsByHospital[h.id] || []).sort(
      (a, b) => (URGENCY_RANK[a.urgency] ?? 9) - (URGENCY_RANK[b.urgency] ?? 9)
    );

    return {
      id: h.id,
      name: h.name,
      verified: Boolean(h.verified),
      facility_type: h.facility_type || 'hospital',
      accepts_voluntary_donors: Boolean(h.accepts_voluntary_donors),
      daily_donor_capacity: cap,
      bookedToday,
      remainingSlotsToday,
      operating_hours: h.operating_hours || null,
      address: h.address || null,
      contact_phone: h.contact_phone || null,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      distance_meters: distanceMeters,
      distanceKm: distanceMeters !== null ? Number((distanceMeters / 1000).toFixed(1)) : null,
      activeCompatibleAlertsCount: alertsForCenter.length,
      topCompatibleAlert: alertsForCenter[0] || null
    };
  });

  centers.sort((a, b) => {
    if (a.distance_meters !== null && b.distance_meters !== null) {
      return a.distance_meters - b.distance_meters;
    }
    if (a.distance_meters !== null) return -1;
    if (b.distance_meters !== null) return 1;
    const rank = t => (t === 'mini_blood_bank' ? 0 : t === 'central_blood_bank' ? 1 : 2);
    return rank(a.facility_type) - rank(b.facility_type) || a.name.localeCompare(b.name);
  });

  return centers;
}

/**
 * GET /api/donors/me/nearest-centers
 * Finds verified active Mini Blood Banks & Central Blood Bank (or all voluntary hubs)
 * sorted nearest-first from the donor's GPS coordinates, with today's remaining slot capacity
 * and compatible open emergency needs.
 */
export async function getNearestDonationCenters(req, res) {
  try {
    const donor = await donorFor(req);
    const includeHospitals = req.query?.includeHospitals === 'true';
    const qLat = req.query?.lat !== undefined ? parseFloat(req.query.lat) : null;
    const qLng = req.query?.lng !== undefined ? parseFloat(req.query.lng) : null;

    let origin = null;
    let originSource = 'none';
    if (Number.isFinite(qLat) && Number.isFinite(qLng)) {
      if (qLat < -90 || qLat > 90 || qLng < -180 || qLng > 180) {
        throw badRequest('Invalid latitude or longitude.');
      }
      origin = { latitude: qLat, longitude: qLng };
      originSource = 'query';
    } else {
      origin = parseLocationCoordinates(donor.location);
      if (origin) originSource = 'saved';
    }

    const centers = await buildSortedCenters({ donor, origin, includeHospitals });
    const recommendedNearest = centers.find(c => c.remainingSlotsToday === null || c.remainingSlotsToday > 0) || centers[0] || null;

    return res.status(200).json({
      origin,
      originSource,
      donorBloodType: donor.blood_type || null,
      recommendedNearest,
      centers
    });
  } catch (error) {
    return portalFailure(res, error);
  }
}

/**
 * POST /api/donors/me/nearest-alert
 * Immediately books/alerts the nearest eligible hospital or mini blood bank
 * using the donor's live GPS (or saved location) and calculated ETA.
 */
export async function alertNearestHospital(req, res) {
  try {
    const donor = await donorFor(req);
    const body = req.body || {};
    const {
      hospitalId,
      latitude,
      longitude,
      scheduledAt,
      etaMinutes,
      routeDistanceMeters,
      includeHospitals = true,
      notes
    } = body;

    if (hospitalId !== undefined && hospitalId !== null && hospitalId !== '') {
      validateId(hospitalId);
    }

    let origin = null;
    const hasCoords = latitude !== undefined && latitude !== null && longitude !== undefined && longitude !== null;
    if (hasCoords) {
      const lat = Number(latitude);
      const lng = Number(longitude);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
        throw badRequest('Valid latitude (-90 to 90) and longitude (-180 to 180) are required.');
      }
      origin = { latitude: lat, longitude: lng };
      // Persist latest GPS coordinates & sharing preference non-blockingly
      try {
        await result(db.from('donors').update({ location: locationPoint(lat, lng) }).eq('id', donor.id));
        await result(db.from('donor_preferences').upsert({ donor_id: donor.id, location_sharing: true, updated_at: new Date().toISOString() }));
      } catch {
        // Non-blocking in constrained mock/test schemas
      }
    } else {
      origin = parseLocationCoordinates(donor.location);
    }

    if (!hospitalId && !origin) {
      throw badRequest('Share your GPS location first so we can find the nearest hospital.');
    }

    const centers = await buildSortedCenters({
      donor,
      origin,
      includeHospitals: Boolean(includeHospitals),
      specificHospitalId: hospitalId || null
    });

    if (centers.length === 0) {
      return res.status(404).json({
        error: hospitalId
          ? 'Selected hospital is not available or verified for donations.'
          : 'No verified active donation centers or hospitals were found.'
      });
    }

    const targetCenter = hospitalId
      ? centers[0]
      : centers.find(c => c.remainingSlotsToday === null || c.remainingSlotsToday > 0) || centers[0];

    const effectiveDistanceMeters = Number.isFinite(Number(routeDistanceMeters)) && Number(routeDistanceMeters) > 0
      ? Math.round(Number(routeDistanceMeters))
      : targetCenter.distance_meters;

    const estimatedEta = Number.isFinite(Number(etaMinutes)) && Number(etaMinutes) >= 5
      ? Math.min(Math.round(Number(etaMinutes)), 720)
      : effectiveDistanceMeters !== null
        ? Math.max(10, Math.min(180, Math.round(((effectiveDistanceMeters / 1000) / 30) * 60) + 5))
        : 20;

    let scheduledIso;
    if (typeof scheduledAt === 'string' && scheduledAt.trim()) {
      const parsed = Date.parse(scheduledAt);
      if (!Number.isFinite(parsed) || parsed <= Date.now()) {
        throw badRequest('Choose a valid future arrival time.');
      }
      scheduledIso = new Date(parsed).toISOString();
    } else {
      scheduledIso = new Date(Date.now() + estimatedEta * 60000).toISOString();
    }

    const appointment = await result(
      db.rpc('book_donor_appointment', {
        p_profile_id: req.user.id,
        p_hospital_id: targetCenter.id,
        p_scheduled_at: scheduledIso,
        p_appointment_id: null
      })
    );

    const distanceLabel = effectiveDistanceMeters !== null ? `${(effectiveDistanceMeters / 1000).toFixed(1)} km` : 'nearby';
    const noteText = typeof notes === 'string' && notes.trim()
      ? notes.trim().slice(0, 300)
      : `Nearest-hospital donor alert · ${distanceLabel} away · ETA ~${estimatedEta} min`;

    if (appointment?.id) {
      try {
        await db.from('donor_appointments').update({ notes: noteText }).eq('id', appointment.id);
      } catch {
        // Non-blocking if column absent
      }
    }

    emitDonorNearestPledge(targetCenter.id, {
      appointmentId: appointment?.id || null,
      donorId: donor.id,
      donorBloodType: donor.blood_type || null,
      distanceMeters: effectiveDistanceMeters,
      etaMinutes: estimatedEta,
      scheduledAt: scheduledIso
    });

    return res.status(201).json({
      appointment,
      hospital: targetCenter,
      distanceMeters: effectiveDistanceMeters,
      etaMinutes: estimatedEta,
      message: `${targetCenter.name} has been alerted (${distanceLabel}, ~${estimatedEta} min ETA).`
    });
  } catch (error) {
    return portalFailure(res, error);
  }
}
