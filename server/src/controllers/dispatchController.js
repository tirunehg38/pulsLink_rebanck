import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { compatibleBloodTypes } from '../services/bloodCompatibility.js';
import { drainSmsQueue } from '../services/smsService.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sources = new Set(['sms', 'web', 'call']);
function bad(message) { return Object.assign(new Error(message), { status: 400 }); }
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
  const message = error.code === 'P0003' ? error.message : status === 404 ? 'Record not found.' : status === 500 ? 'Unable to process dispatch request.' : error.message;
  return res.status(status).json({ error: message });
}
export async function createDispatch(req, res) {
  try {
    const { bloodType, unitsNeeded, urgency, notes } = req.body || {};
    const requestedBy = req.user.id;
    if (req.user.role === 'hospital_staff' && !req.user.hospitalId) {
      return res.status(403).json({ error: 'Forbidden: No hospital assigned.' });
    }
    const hospitalId = req.user.hospitalId || req.body?.hospitalId;
    id(hospitalId, 'hospitalId'); id(requestedBy, 'requestedBy');
    const types = compatibleBloodTypes(bloodType);
    if (!types) throw bad('Invalid bloodType.');
    if (!Number.isInteger(unitsNeeded) || unitsNeeded < 1 || unitsNeeded > 1000) throw bad('unitsNeeded must be an integer from 1 to 1000.');
    if (!['low', 'medium', 'high', 'critical'].includes(urgency)) throw bad('Invalid urgency.');
    if (notes != null && (typeof notes !== 'string' || notes.length > 2000)) throw bad('notes must be at most 2000 characters.');
    const hospital = await result(db.from('hospitals').select('id,name').eq('id', hospitalId).maybeSingle());
    if (!hospital) return res.status(404).json({ error: 'Hospital not found.' });
    const stock = await result(db.rpc('check_inter_hospital_stock', {
      p_hospital_id: hospitalId, p_compatible_types: types, p_units_needed: unitsNeeded
    }));
    const matchedHospital = stock?.[0];
    const alert = await result(db.from('emergency_alerts').insert({
      hospital_id: hospitalId, blood_type: bloodType.trim().toUpperCase(), units_needed: unitsNeeded,
      urgency, requested_by: requestedBy, status: matchedHospital ? 'fulfilled' : 'matching',
      notes: matchedHospital ? `Inter-hospital transfer arranged with ${matchedHospital.hospital_name}` : notes?.trim() || null
    }).select().single());
    if (matchedHospital) return res.status(200).json({ tier: 1, type: 'TRANSFER', hospital: matchedHospital });
    const donors = await result(db.rpc('match_eligible_donors', {
      p_hospital_id: hospitalId, p_compatible_types: types, p_radius_meters: 15000
    }));
    if (!donors?.length) return res.status(200).json({ tier: 2, matchedDonorsCount: 0, alert });
    await result(db.rpc('enqueue_dispatch_sms', { p_alert_id: alert.id, p_donor_ids: donors.map(d => d.donor_id) }));
    void drainSmsQueue();
    return res.status(201).json({ tier: 2, type: 'DONOR_DISPATCH', alert, matchedDonorsCount: donors.length, matchedDonors: donors });
  } catch (error) { return failure(res, error); }
}
export async function acceptAlert({ alertId, donorId, etaMinutes, responseSource }) {
  id(alertId, 'alertId'); id(donorId, 'donorId');
  if (!Number.isInteger(etaMinutes) || etaMinutes < 0 || etaMinutes > 1440) throw bad('etaMinutes must be an integer from 0 to 1440.');
  if (!sources.has(responseSource)) throw bad('responseSource must be sms, web, or call.');
  await result(db.rpc('accept_emergency_alert', {
    p_alert_id: alertId, p_donor_id: donorId, p_eta_minutes: etaMinutes, p_response_source: responseSource
  }));
  void drainSmsQueue();
  return { success: true, message: 'Acceptance logged and alert closed.' };
}
export async function acceptDispatch(req, res) {
  try {
    const donor = await result(db.from('donors').select('id').eq('profile_id', req.user.id).maybeSingle());
    if (!donor) return res.status(404).json({ error: 'Donor not found.' });
    return res.status(200).json(await acceptAlert({
      alertId: req.params.alertId, donorId: donor.id,
      etaMinutes: req.body?.etaMinutes, responseSource: 'web'
    }));
  }
  catch (error) { return failure(res, error); }
}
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
    return res.status(200).json(await acceptAlert({ alertId: match[1], donorId: donor.id, etaMinutes: Number(match[2] || 0), responseSource: 'sms' }));
  } catch (error) { return failure(res, error); }
}
