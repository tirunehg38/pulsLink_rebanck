import { supabaseAdmin as db } from '../config/supabaseClient.js';
import { validateId, queryResult } from '../routes/routeHelpers.js';
import { isFacilityStaffRole } from '../utils/roles.js';
export async function getHospitalOperations(req, res) {
  try {
    validateId(req.params.id);
    if (isFacilityStaffRole(req.user.role) && req.user.hospitalId !== req.params.id) return res.status(403).json({ error: 'Access is limited to your assigned hospital.' });
    const hospital = await queryResult(db.from('hospitals').select('id, name, verified, facility_type, parent_facility_id, accepts_voluntary_donors, location').eq('id', req.params.id).maybeSingle());
    if (!hospital) return res.status(404).json({ error: 'Hospital not found.' });
    const [alerts, responses] = await Promise.all([
      queryResult(db.from('emergency_alerts').select('*').eq('hospital_id', req.params.id).order('created_at', { ascending: false })),
      queryResult(db.from('donor_responses').select('id, alert_id, donor_id, eta_minutes, donation_status, units_donated, confirmed_at, created_at, emergency_alerts!inner(hospital_id, blood_type), donors(id, blood_type, profiles!donors_profile_id_fkey(full_name, phone_number))').eq('emergency_alerts.hospital_id', req.params.id).eq('response', 'accepted').order('created_at', { ascending: false }))
    ]);
    return res.json({ hospital, alerts: alerts || [], responses: responses || [] });
  } catch (error) {
    return res.status(error.status === 400 ? 400 : 500).json({ error: error.status === 400 ? error.message : 'Unable to load hospital operations.' });
  }
}
