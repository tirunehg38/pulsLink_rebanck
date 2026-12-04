import {
  fetchEmergencyContextFromSupabase,
  evaluateHospitalDispatchWithAI,
  STANDARD_BLOOD_TYPES
} from '../services/aiHospitalMatcher.js';
import { isFacilityStaffRole } from '../utils/roles.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_URGENCIES = Object.freeze(['low', 'medium', 'high', 'critical']);

/**
 * Validates a UUID string
 */
function isValidUuid(id) {
  return typeof id === 'string' && UUID_REGEX.test(id);
}

/**
 * POST /api/alerts/ai-match
 * Protected by authenticateUser, requireRole('hospital_staff', 'admin').
 *
 * Runs the AI Hospital & Donor Matching Engine to determine optimal
 * inter-hospital and donor allocations for an emergency request.
 */
export async function handleAiEmergencyMatch(req, res) {
  try {
    const {
      bloodType,
      unitsNeeded,
      urgency,
      patientCondition,
      radiusMeters
    } = req.body || {};

    // 1. Resolve and validate hospitalId
    // Staff defaults to assigned hospital; admins can specify hospitalId in body
    const hospitalId = req.body?.hospitalId || req.user?.hospitalId;

    if (!hospitalId || !isValidUuid(hospitalId)) {
      return res.status(400).json({
        error: 'hospitalId is required and must be a valid UUID.'
      });
    }

    // Role-based scoping: facility staff cannot query for a different facility
    if (
      isFacilityStaffRole(req.user?.role) &&
      req.user.hospitalId &&
      req.user.hospitalId !== hospitalId
    ) {
      return res.status(403).json({
        error: 'Forbidden: You cannot request emergency matching for another hospital.'
      });
    }

    // 2. Validate bloodType
    const normalizedBloodType = typeof bloodType === 'string' ? bloodType.trim().toUpperCase() : null;
    if (!normalizedBloodType || !STANDARD_BLOOD_TYPES.includes(normalizedBloodType)) {
      return res.status(400).json({
        error: `Invalid bloodType '${bloodType}'. Must be one of: ${STANDARD_BLOOD_TYPES.join(', ')}.`
      });
    }

    // 3. Validate unitsNeeded
    const parsedUnits = Number(unitsNeeded);
    if (!Number.isInteger(parsedUnits) || parsedUnits < 1 || parsedUnits > 1000) {
      return res.status(400).json({
        error: 'unitsNeeded must be an integer between 1 and 1000.'
      });
    }

    // 4. Validate urgency
    const normalizedUrgency = typeof urgency === 'string' ? urgency.trim().toLowerCase() : null;
    if (!normalizedUrgency || !ALLOWED_URGENCIES.includes(normalizedUrgency)) {
      return res.status(400).json({
        error: `urgency must be one of: ${ALLOWED_URGENCIES.join(', ')}.`
      });
    }

    // 5. Validate patientCondition
    if (patientCondition != null && (typeof patientCondition !== 'string' || patientCondition.length > 1000)) {
      return res.status(400).json({
        error: 'patientCondition must be a string up to 1000 characters.'
      });
    }
    const sanitizedCondition = (typeof patientCondition === 'string' && patientCondition.trim()) || 'Emergency blood transfusion required';

    // 6. Validate radiusMeters if provided
    let parsedRadius = 20000; // default 20km
    if (radiusMeters !== undefined) {
      const r = Number(radiusMeters);
      if (!Number.isFinite(r) || r < 500 || r > 200000) {
        return res.status(400).json({
          error: 'radiusMeters must be a number between 500 and 200000.'
        });
      }
      parsedRadius = Math.round(r);
    }

    // 7. Fetch real-time context from Supabase (Requesting hospital, candidate hospitals stock, nearby donors)
    let context;
    try {
      context = await fetchEmergencyContextFromSupabase({
        hospitalId,
        bloodType: normalizedBloodType,
        unitsNeeded: parsedUnits,
        radiusMeters: parsedRadius
      });
    } catch (fetchError) {
      if (fetchError.status === 404 || fetchError.message === 'Requesting hospital not found.') {
        return res.status(404).json({ error: 'Requesting hospital not found.' });
      }
      if (fetchError.status === 400) {
        return res.status(400).json({ error: fetchError.message });
      }
      console.error('[Hospital Dispatch] Error fetching context from Supabase:', fetchError);
      return res.status(500).json({ error: 'Unable to fetch emergency matching context from database.' });
    }

    // 8. Execute AI triage evaluation with safe rule-based fallback
    const aiAnalysis = await evaluateHospitalDispatchWithAI({
      requestingHospital: context.requestingHospital,
      emergencyDetails: {
        ...context.emergencyDetails,
        urgency: normalizedUrgency,
        patientCondition: sanitizedCondition,
      },
      candidateHospitals: context.candidateHospitals,
      nearbyDonors: context.nearbyDonors
    });

    // 9. Return structured HTTP 200 response
    return res.status(200).json({
      success: true,
      aiAnalysis,
      dataSources: {
        hospitalsCount: context.candidateHospitals.length,
        donorsCount: context.nearbyDonors.length,
      }
    });
  } catch (error) {
    console.error('[Hospital Dispatch] Unhandled error during AI emergency match:', error);
    return res.status(500).json({ error: 'Unable to complete AI emergency match.' });
  }
}
