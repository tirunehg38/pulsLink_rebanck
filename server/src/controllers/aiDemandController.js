import axios from 'axios';
import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { isAdminRole, isFacilityStaffRole } from '../utils/roles.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateUuid(id, fieldName = 'hospitalId') {
  if (typeof id !== 'string' || !UUID_REGEX.test(id)) {
    const error = new Error(`${fieldName} must be a valid UUID.`);
    error.status = 400;
    throw error;
  }
}

/**
 * GET /api/ai/demand-prediction?days=7
 * Authenticated endpoint for hospital staff and administrators.
 * Scopes data strictly to the authorized hospital, aggregates historical emergency requests,
 * inventory, incoming responders, and reservations, then delegates to the Python FastAPI AI service.
 */
export async function getDemandPrediction(req, res) {
  try {
    const userRole = req.user?.role;
    if (userRole === 'donor') {
      return res.status(403).json({
        error: 'Forbidden: Access is limited to hospital dispatchers and administrators.'
      });
    }

    // Resolve hospital access
    let targetHospitalId = null;
    if (isFacilityStaffRole(userRole)) {
      targetHospitalId = req.user?.hospitalId;
      if (!targetHospitalId) {
        return res.status(403).json({ error: 'Forbidden: No hospital assigned.' });
      }
      if (req.query.hospitalId && req.query.hospitalId.toLowerCase() !== targetHospitalId.toLowerCase()) {
        return res.status(403).json({
          error: 'Forbidden: Access is limited to your assigned hospital.'
        });
      }
    } else if (isAdminRole(userRole)) {
      targetHospitalId = req.query.hospitalId || req.user?.hospitalId;
      if (!targetHospitalId) {
        return res.status(400).json({
          error: 'hospitalId query parameter is required for administrators.'
        });
      }
    } else {
      return res.status(403).json({ error: 'Forbidden: Unauthorized role.' });
    }

    validateUuid(targetHospitalId, 'hospitalId');

    // Validate days parameter (default 7; must be 7 or 14)
    let forecastDays = 7;
    if (req.query.days !== undefined) {
      const parsedDays = Number(req.query.days);
      if (![7, 14].includes(parsedDays)) {
        return res.status(400).json({
          error: 'Invalid forecast period: days must be 7 or 14.'
        });
      }
      forecastDays = parsedDays;
    }

    // Verify hospital exists in database
    const { data: hospital, error: hospitalError } = await db
      .from('hospitals')
      .select('id, name, verified')
      .eq('id', targetHospitalId)
      .maybeSingle();

    if (hospitalError) throw hospitalError;
    if (!hospital) {
      return res.status(404).json({ error: 'Hospital not found.' });
    }

    // 1. Retrieve historical emergency requests (excluding cancelled alerts)
    const { data: rawAlerts, error: alertsError } = await db
      .from('emergency_alerts')
      .select('id, blood_type, blood_component, units_needed, urgency, status, created_at')
      .eq('hospital_id', targetHospitalId)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: true });

    if (alertsError) throw alertsError;

    const historicalRequests = (rawAlerts || []).map((alert) => ({
      alert_id: alert.id,
      blood_type: alert.blood_type,
      blood_component: alert.blood_component || 'whole_blood',
      units_needed: alert.units_needed,
      urgency: alert.urgency || 'medium',
      created_at: alert.created_at
    }));

    // 2. Retrieve usable on-hand inventory
    const { data: rawInventory, error: inventoryError } = await db
      .from('blood_inventory')
      .select('blood_type, blood_component, units_available')
      .eq('hospital_id', targetHospitalId);

    if (inventoryError) throw inventoryError;

    const inventoryList = (rawInventory || []).map((item) => ({
      blood_type: item.blood_type,
      blood_component: item.blood_component || 'whole_blood',
      units_available: item.units_available || 0
    }));

    // 3. Retrieve expected incoming units (pending accepted donor responses for active alerts)
    const { data: rawResponses, error: responsesError } = await db
      .from('donor_responses')
      .select('id, alert_id, donation_status, units_donated, emergency_alerts!inner(hospital_id, blood_type, blood_component, status)')
      .eq('emergency_alerts.hospital_id', targetHospitalId)
      .eq('donation_status', 'pending');

    if (responsesError) throw responsesError;

    // Aggregate expected units by (blood_type, blood_component)
    const incomingTotals = new Map();
    for (const resp of rawResponses || []) {
      const bType = resp.emergency_alerts?.blood_type;
      const bComp = resp.emergency_alerts?.blood_component || 'whole_blood';
      if (bType) {
        const key = `${bType}::${bComp}`;
        const units = resp.units_donated || 1;
        incomingTotals.set(key, (incomingTotals.get(key) || 0) + units);
      }
    }

    const expectedIncomingList = Array.from(incomingTotals.entries()).map(([key, units]) => {
      const [blood_type, blood_component] = key.split('::');
      return { blood_type, blood_component, units_expected: units };
    });

    // 4. Retrieve stock reservations (active alerts in 'matching' status)
    const { data: activeMatching, error: activeError } = await db
      .from('emergency_alerts')
      .select('blood_type, blood_component, units_needed, units_fulfilled')
      .eq('hospital_id', targetHospitalId)
      .in('status', ['matching', 'pending']);

    if (activeError) throw activeError;

    const reservationTotals = new Map();
    for (const alert of activeMatching || []) {
      const bType = alert.blood_type;
      const bComp = alert.blood_component || 'whole_blood';
      if (bType) {
        const key = `${bType}::${bComp}`;
        const remainingNeeded = Math.max(0, (alert.units_needed || 0) - (alert.units_fulfilled || 0));
        reservationTotals.set(key, (reservationTotals.get(key) || 0) + remainingNeeded);
      }
    }

    const stockReservationsList = Array.from(reservationTotals.entries()).map(([key, units]) => {
      const [blood_type, blood_component] = key.split('::');
      return { blood_type, blood_component, units_reserved: units };
    });

    // 5. Delegate to Python FastAPI service using private service-to-service auth token
    const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
    const aiServiceKey = process.env.AI_SERVICE_SECRET_KEY || 'pulselink-ai-service-secret-key-internal-2025';

    const aiPayload = {
      hospital_id: targetHospitalId,
      forecast_days: forecastDays,
      historical_requests: historicalRequests,
      inventory: inventoryList,
      expected_incoming: expectedIncomingList,
      stock_reservations: stockReservationsList
    };

    try {
      const response = await axios.post(`${aiServiceUrl}/api/predict/demand`, aiPayload, {
        headers: {
          'Content-Type': 'application/json',
          'X-AI-Service-Key': aiServiceKey,
          'Authorization': `Bearer ${aiServiceKey}`
        },
        timeout: 8000
      });

      return res.status(200).json(response.data);
    } catch (aiError) {
      if (aiError.response) {
        const errStatus = aiError.response.status;
        const errData = aiError.response.data;
        console.error('[AI Service Error]', errStatus, errData);
        return res.status(errStatus >= 400 && errStatus < 500 ? errStatus : 502).json({
          error: errData?.detail || 'AI demand prediction service returned an error.'
        });
      }

      console.error('[AI Service Communication Error]', aiError.message);
      return res.status(503).json({
        error: 'AI prediction service is currently unavailable. Please verify that the ai-service is running.'
      });
    }
  } catch (error) {
    const status = error.status || 500;
    if (status === 500) {
      console.error('getDemandPrediction error:', error);
    }
    return res.status(status).json({
      error: error.message || 'Unable to retrieve demand prediction.'
    });
  }
}
