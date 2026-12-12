import { supabaseAdmin as db } from '../config/supabaseClient.js';
import { queryResult as result, validateId, badRequest } from '../routes/routeHelpers.js';
import { parseLocationCoordinates, calculateHaversineDistanceMeters } from '../services/aiHospitalMatcher.js';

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

/**
 * GET /api/donors/me/nearest-centers
 * Finds verified active Mini Blood Banks & Central Blood Bank (or all voluntary hubs)
 * sorted nearest-first from the donor's GPS coordinates, with today's remaining slot capacity.
 */
export async function getNearestDonationCenters(req, res) {
  try {
    const donor = await donorFor(req);
    const includeHospitals = req.query?.includeHospitals === 'true';
    const qLat = req.query?.lat !== undefined ? parseFloat(req.query.lat) : null;
    const qLng = req.query?.lng !== undefined ? parseFloat(req.query.lng) : null;

    let origin = null;
    if (Number.isFinite(qLat) && Number.isFinite(qLng)) {
      origin = { latitude: qLat, longitude: qLng };
    } else {
      origin = parseLocationCoordinates(donor.location);
    }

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
    const filtered = includeHospitals
      ? active
      : active.filter(h => h.accepts_voluntary_donors || ['mini_blood_bank', 'central_blood_bank'].includes(h.facility_type));

    // Count today's booked/checked-in appointments per facility
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const bookedTodayByHospital = {};
    try {
      const { data: todayAppts } = await db
        .from('donor_appointments')
        .select('hospital_id, scheduled_at, status')
        .in('status', ['booked', 'checked_in']);
      (todayAppts || []).forEach(a => {
        if (String(a.scheduled_at || '').startsWith(todayPrefix)) {
          bookedTodayByHospital[a.hospital_id] = (bookedTodayByHospital[a.hospital_id] || 0) + 1;
        }
      });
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
        distanceKm: distanceMeters !== null ? Number((distanceMeters / 1000).toFixed(1)) : null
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

    return res.status(200).json({
      origin,
      centers
    });
  } catch (error) {
    return portalFailure(res, error);
  }
}
