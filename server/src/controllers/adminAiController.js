import axios from 'axios';
import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { parseLocationCoordinates } from '../services/aiHospitalMatcher.js';
import { drainSmsQueue } from '../services/smsService.js';
import { emitAlertCreated } from '../services/socketService.js';

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';
const AI_SERVICE_KEY = process.env.AI_SERVICE_SECRET_KEY || 'pulselink-ai-service-secret-key-internal-2025';

// In-memory cache for regional intelligence analysis
let regionalCache = {
  lastAnalyzedAt: null,
  data: null
};

// Store status overrides for recommendations & donor mobilization campaigns
const recommendationStatusStore = new Map();
const campaignStatusStore = new Map();

/**
 * Execute Regional Intelligence analysis across all hospitals in the network.
 */
export async function executeRegionalAnalysis() {
  // 1. Fetch facilities with hierarchy metadata (resilient fallback if columns missing)
  let hospitals = [];
  try {
    const { data, error } = await db
      .from('hospitals')
      .select('id, name, facility_type, parent_facility_id, location, verified, status');
    if (error) throw error;
    hospitals = data || [];
  } catch (err) {
    if (err.code === '42703') {
      const { data } = await db
        .from('hospitals')
        .select('id, name, location, verified');
      hospitals = (data || []).map((h) => ({ ...h, status: 'active', facility_type: 'hospital', parent_facility_id: null }));
    } else {
      throw err;
    }
  }

  // 2. Fetch all inventory records
  let inventoryRows = [];
  try {
    const { data, error } = await db
      .from('blood_inventory')
      .select('hospital_id, blood_type, blood_component, units_available');
    if (error) throw error;
    inventoryRows = data || [];
  } catch (err) {
    console.warn('[AdminAI] Inventory fetch warning:', err.message);
  }

  // 3. Fetch active emergency alerts
  let activeAlerts = [];
  try {
    const { data, error } = await db
      .from('emergency_alerts')
      .select('id, hospital_id, blood_type, blood_component, units_needed, units_fulfilled, urgency, status, created_at')
      .in('status', ['pending', 'matching']);
    if (error) throw error;
    activeAlerts = data || [];
  } catch (err) {
    console.warn('[AdminAI] Active alerts fetch warning:', err.message);
  }

  // 4. Fetch historical emergency requests
  let historicalAlerts = [];
  try {
    const { data, error } = await db
      .from('emergency_alerts')
      .select('id, hospital_id, blood_type, blood_component, units_needed, urgency, status, created_at')
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) throw error;
    historicalAlerts = data || [];
  } catch (err) {
    console.warn('[AdminAI] Historical alerts fetch warning:', err.message);
  }

  // 4b. Fetch expiring-soon blood units (<=7 days), upcoming voluntary appointments, & eligible donors
  const expiringSoonByHospital = {};
  try {
    const today = new Date().toISOString().slice(0, 10);
    const plus7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const { data: unitRows } = await db
      .from('blood_units')
      .select('hospital_id, blood_type, units, expiry_date, status')
      .eq('status', 'available');
    (unitRows || []).forEach((u) => {
      if (u.expiry_date && u.expiry_date >= today && u.expiry_date <= plus7) {
        if (!expiringSoonByHospital[u.hospital_id]) expiringSoonByHospital[u.hospital_id] = {};
        expiringSoonByHospital[u.hospital_id][u.blood_type] =
          (expiringSoonByHospital[u.hospital_id][u.blood_type] || 0) + Number(u.units || 0);
      }
    });
  } catch {
    // Non-blocking if blood_units table is absent in tests or older DB
  }

  const scheduledVoluntaryByHospital = {};
  try {
    const nowIso = new Date().toISOString();
    const { data: apptRows } = await db
      .from('donor_appointments')
      .select('hospital_id, scheduled_at, status, donors(blood_type)')
      .in('status', ['booked', 'checked_in']);
    (apptRows || []).forEach((a) => {
      if (a.scheduled_at && a.scheduled_at >= nowIso && a.donors?.blood_type) {
        if (!scheduledVoluntaryByHospital[a.hospital_id]) scheduledVoluntaryByHospital[a.hospital_id] = {};
        const bt = a.donors.blood_type;
        scheduledVoluntaryByHospital[a.hospital_id][bt] = (scheduledVoluntaryByHospital[a.hospital_id][bt] || 0) + 1;
      }
    });
  } catch {
    // Non-blocking
  }

  let eligibleDonorNodes = [];
  try {
    const ninetyDaysAgo = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const { data: donorRows } = await db
      .from('donors')
      .select('id, blood_type, available, status, last_donation_date, location')
      .eq('available', true);
    eligibleDonorNodes = (donorRows || [])
      .filter((d) =>
        (d.status || 'active') === 'active' &&
        (!d.last_donation_date || d.last_donation_date <= ninetyDaysAgo)
      )
      .map((d) => {
        const coords = parseLocationCoordinates(d.location);
        return {
          donor_id: d.id,
          blood_type: d.blood_type,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null
        };
      });
  } catch {
    eligibleDonorNodes = [];
  }

  // 5. Structure payload for Python AI service
  const hospitalNodes = hospitals.map((h) => {
    const coords = parseLocationCoordinates(h.location);
    const hInventory = inventoryRows
      .filter((inv) => inv.hospital_id === h.id)
      .map((inv) => ({
        blood_type: inv.blood_type,
        blood_component: inv.blood_component || 'whole_blood',
        units_available: inv.units_available || 0
      }));

    const hActiveAlerts = activeAlerts
      .filter((a) => a.hospital_id === h.id)
      .map((a) => ({
        alert_id: a.id,
        blood_type: a.blood_type,
        blood_component: a.blood_component || 'whole_blood',
        units_needed: a.units_needed || 0,
        units_fulfilled: a.units_fulfilled || 0,
        urgency: a.urgency || 'medium',
        status: a.status || 'pending',
        created_at: a.created_at
      }));

    const hHistorical = historicalAlerts
      .filter((a) => a.hospital_id === h.id)
      .map((a) => ({
        alert_id: a.id,
        blood_type: a.blood_type,
        blood_component: a.blood_component || 'whole_blood',
        units_needed: a.units_needed || 1,
        urgency: a.urgency || 'medium',
        created_at: a.created_at
      }));

    return {
      id: h.id,
      name: h.name,
      facility_type: h.facility_type || 'hospital',
      parent_facility_id: h.parent_facility_id || null,
      latitude: coords?.latitude || null,
      longitude: coords?.longitude || null,
      verified: Boolean(h.verified),
      status: h.status || 'active',
      inventory: hInventory,
      expiring_soon_units: expiringSoonByHospital[h.id] || {},
      scheduled_voluntary_units: scheduledVoluntaryByHospital[h.id] || {},
      active_alerts: hActiveAlerts,
      historical_requests: hHistorical
    };
  });

  const aiPayload = {
    region_name: 'Bahir Dar',
    hospitals: hospitalNodes,
    eligible_donors: eligibleDonorNodes,
    forecast_horizons: [1, 3, 7],
    minimum_safety_reserve: 2
  };

  // 6. Call Python AI Microservice
  const response = await axios.post(
    `${AI_SERVICE_URL}/api/predict/regional-intelligence`,
    aiPayload,
    {
      headers: {
        'Content-Type': 'application/json',
        'X-AI-Service-Key': AI_SERVICE_KEY,
        Authorization: `Bearer ${AI_SERVICE_KEY}`
      },
      timeout: 10000
    }
  );

  const result = response.data;

  // Apply stored recommendation & campaign overrides
  if (result.transfer_recommendations) {
    result.transfer_recommendations = result.transfer_recommendations.map((rec) => {
      const stored = recommendationStatusStore.get(rec.id);
      if (stored) {
        return { ...rec, ...stored };
      }
      return { ...rec, status: 'pending' };
    });
  }

  if (result.donor_mobilization_campaigns) {
    result.donor_mobilization_campaigns = result.donor_mobilization_campaigns.map((camp) => {
      const stored = campaignStatusStore.get(camp.id);
      return stored ? { ...camp, ...stored } : { ...camp, status: camp.status || 'recommended' };
    });
  }

  // Update regional cache
  regionalCache = {
    lastAnalyzedAt: new Date(),
    data: result
  };

  return result;
}

/**
 * POST /api/admin/ai/analyze
 * Manually trigger or refresh the regional intelligence analysis.
 */
export async function triggerRegionalAnalysis(req, res) {
  try {
    const data = await executeRegionalAnalysis();
    return res.status(200).json({
      success: true,
      message: 'Regional blood intelligence analysis completed successfully.',
      ...data
    });
  } catch (error) {
    console.error('[AdminAI] Regional analysis failed:', error.message);
    const status = error.response?.status || 500;
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: error.response?.data?.detail || error.message || 'Regional intelligence analysis failed.'
    });
  }
}

/**
 * GET /api/admin/ai/overview
 * Regional high-level summary KPIs and shortage indicators.
 */
export async function getRegionalOverview(req, res) {
  try {
    const isStale =
      !regionalCache.lastAnalyzedAt ||
      Date.now() - new Date(regionalCache.lastAnalyzedAt).getTime() > 5 * 60 * 1000;

    let data = regionalCache.data;
    if (!data || isStale) {
      data = await executeRegionalAnalysis();
    }

    return res.status(200).json({
      region_name: data.region_name || 'Bahir Dar',
      generated_at: data.generated_at,
      overview: data.overview,
      advisory_disclaimer: data.advisory_disclaimer
    });
  } catch (error) {
    console.error('[AdminAI] getRegionalOverview error:', error.message);
    return res.status(500).json({
      error: error.message || 'Unable to retrieve regional overview.'
    });
  }
}

/**
 * GET /api/admin/ai/hospital-predictions
 * Filterable list of all hospital demand forecasts across 24h, 3d, and 7d horizons.
 */
export async function getHospitalPredictions(req, res) {
  try {
    if (!regionalCache.data) {
      await executeRegionalAnalysis();
    }

    let predictions = regionalCache.data?.hospital_predictions || [];

    const { hospitalId, bloodType, riskLevel } = req.query;

    if (hospitalId) {
      predictions = predictions.filter((p) => p.hospital_id.toLowerCase() === hospitalId.toLowerCase());
    }
    if (bloodType) {
      predictions = predictions.filter((p) => p.blood_type.toUpperCase() === bloodType.toUpperCase());
    }
    if (riskLevel) {
      predictions = predictions.filter((p) => p.risk_level.toUpperCase() === riskLevel.toUpperCase());
    }

    return res.status(200).json({
      total: predictions.length,
      predictions
    });
  } catch (error) {
    console.error('[AdminAI] getHospitalPredictions error:', error.message);
    return res.status(500).json({
      error: error.message || 'Unable to retrieve hospital predictions.'
    });
  }
}

/**
 * GET /api/admin/ai/transfer-recommendations
 * Ranked inter-hospital transfer recommendations.
 */
export async function getTransferRecommendations(req, res) {
  try {
    if (!regionalCache.data) {
      await executeRegionalAnalysis();
    }

    let recs = regionalCache.data?.transfer_recommendations || [];

    const { status } = req.query;
    if (status && status !== 'all') {
      recs = recs.filter((r) => (r.status || 'pending').toLowerCase() === status.toLowerCase());
    }

    return res.status(200).json({
      total: recs.length,
      recommendations: recs
    });
  } catch (error) {
    console.error('[AdminAI] getTransferRecommendations error:', error.message);
    return res.status(500).json({
      error: error.message || 'Unable to retrieve transfer recommendations.'
    });
  }
}

/**
 * POST /api/admin/ai/recommendations/:id/approve
 * Administrative approval of an AI-recommended blood transfer.
 * Performs inventory transfer between source and destination hospitals if both are registered.
 */
export async function approveTransferRecommendation(req, res) {
  try {
    const { id } = req.params;
    const adminUser = req.user;

    // Locate recommendation in cached data
    const recs = regionalCache.data?.transfer_recommendations || [];
    const targetRec = recs.find((r) => r.id === id);

    if (!targetRec) {
      return res.status(404).json({ error: 'Transfer recommendation not found.' });
    }

    if (targetRec.status === 'approved') {
      return res.status(400).json({ error: 'Transfer recommendation is already approved.' });
    }

    // Update in-memory record
    const updatedStatus = {
      status: 'approved',
      reviewed_by: adminUser?.id || null,
      reviewed_at: new Date().toISOString()
    };
    recommendationStatusStore.set(id, updatedStatus);
    targetRec.status = 'approved';
    targetRec.reviewed_by = adminUser?.id;
    targetRec.reviewed_at = updatedStatus.reviewed_at;

    // Persist to Supabase if table exists
    try {
      await db.from('transfer_recommendations').upsert({
        id: targetRec.id,
        source_hospital_id: targetRec.source_hospital_id,
        destination_hospital_id: targetRec.destination_hospital_id,
        blood_type: targetRec.blood_type,
        blood_component: targetRec.blood_component || 'whole_blood',
        recommended_units: targetRec.recommended_units,
        distance_km: targetRec.distance_km,
        estimated_travel_minutes: targetRec.estimated_travel_minutes,
        source_remaining_units: targetRec.source_remaining_after,
        urgency: targetRec.urgency,
        rationale: targetRec.rationale,
        status: 'approved',
        reviewed_by: adminUser?.id,
        reviewed_at: updatedStatus.reviewed_at
      });
    } catch (dbErr) {
      // Table may not exist yet on remote, log and continue safely
      console.warn('[AdminAI] Supabase transfer persistence note:', dbErr.message);
    }

    // If inter-facility transfer (not external blood bank placeholder), execute inventory transfer & log transfer request
    const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!targetRec.is_external_or_donor_needed && uuidLike.test(String(targetRec.source_hospital_id || ''))) {
      try {
        // Record audited delivered transfer in blood_transfer_requests if migration 017 is applied
        await db.from('blood_transfer_requests').insert({
          requester_facility_id: targetRec.destination_hospital_id,
          supplier_facility_id: targetRec.source_hospital_id,
          blood_type: targetRec.blood_type,
          blood_component: targetRec.blood_component || 'whole_blood',
          units_requested: targetRec.recommended_units,
          units_dispatched: targetRec.recommended_units,
          urgency: targetRec.urgency || 'high',
          status: 'delivered',
          notes: targetRec.rationale,
          approved_by: adminUser?.id || null,
          approved_at: updatedStatus.reviewed_at,
          dispatched_at: updatedStatus.reviewed_at,
          delivered_at: updatedStatus.reviewed_at,
          received_by: adminUser?.id || null,
          ai_recommendation_id: targetRec.id
        });
      } catch {
        // Non-blocking if migration 017 not yet applied
      }
      try {
        // 1. Decrement source inventory
        const { data: srcRow } = await db
          .from('blood_inventory')
          .select('id, units_available')
          .eq('hospital_id', targetRec.source_hospital_id)
          .eq('blood_type', targetRec.blood_type)
          .maybeSingle();

        if (srcRow) {
          const newUnits = Math.max(0, (srcRow.units_available || 0) - targetRec.recommended_units);
          await db
            .from('blood_inventory')
            .update({ units_available: newUnits, last_updated: new Date().toISOString() })
            .eq('id', srcRow.id);
        }

        // 2. Increment destination inventory
        const { data: destRow } = await db
          .from('blood_inventory')
          .select('id, units_available')
          .eq('hospital_id', targetRec.destination_hospital_id)
          .eq('blood_type', targetRec.blood_type)
          .maybeSingle();

        if (destRow) {
          const newDestUnits = (destRow.units_available || 0) + targetRec.recommended_units;
          await db
            .from('blood_inventory')
            .update({ units_available: newDestUnits, last_updated: new Date().toISOString() })
            .eq('id', destRow.id);
        } else {
          await db.from('blood_inventory').insert({
            hospital_id: targetRec.destination_hospital_id,
            blood_type: targetRec.blood_type,
            blood_component: targetRec.blood_component || 'whole_blood',
            units_available: targetRec.recommended_units,
            last_updated: new Date().toISOString()
          });
        }
      } catch (invErr) {
        console.warn('[AdminAI] Inventory transfer execution warning:', invErr.message);
      }
    }

    // Emit real-time notification via Socket.io if available
    try {
      const io = req.app?.get('io');
      if (io) {
        io.emit('transfer:approved', {
          recommendationId: id,
          source: targetRec.source_hospital_name,
          destination: targetRec.destination_hospital_name,
          bloodType: targetRec.blood_type,
          units: targetRec.recommended_units
        });
        io.emit('stock:updated');
      }
    } catch (socketErr) {
      console.warn('[AdminAI] Socket broadcast error:', socketErr.message);
    }

    return res.status(200).json({
      success: true,
      message: `Transfer of ${targetRec.recommended_units} unit(s) of ${targetRec.blood_type} approved successfully.`,
      recommendation: targetRec
    });
  } catch (error) {
    console.error('[AdminAI] approveTransferRecommendation error:', error.message);
    return res.status(500).json({
      error: error.message || 'Failed to approve transfer recommendation.'
    });
  }
}

/**
 * POST /api/admin/ai/recommendations/:id/reject
 * Administrative rejection of an AI-recommended blood transfer with reason.
 */
export async function rejectTransferRecommendation(req, res) {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const adminUser = req.user;

    const recs = regionalCache.data?.transfer_recommendations || [];
    const targetRec = recs.find((r) => r.id === id);

    if (!targetRec) {
      return res.status(404).json({ error: 'Transfer recommendation not found.' });
    }

    const updatedStatus = {
      status: 'rejected',
      reviewed_by: adminUser?.id || null,
      reviewed_at: new Date().toISOString(),
      rejection_reason: reason || 'Declined by network administrator.'
    };
    recommendationStatusStore.set(id, updatedStatus);
    targetRec.status = 'rejected';
    targetRec.reviewed_by = adminUser?.id;
    targetRec.reviewed_at = updatedStatus.reviewed_at;
    targetRec.rejection_reason = updatedStatus.rejection_reason;

    // Persist to Supabase if table exists
    try {
      await db.from('transfer_recommendations').upsert({
        id: targetRec.id,
        source_hospital_id: targetRec.source_hospital_id,
        destination_hospital_id: targetRec.destination_hospital_id,
        blood_type: targetRec.blood_type,
        blood_component: targetRec.blood_component || 'whole_blood',
        recommended_units: targetRec.recommended_units,
        distance_km: targetRec.distance_km,
        estimated_travel_minutes: targetRec.estimated_travel_minutes,
        source_remaining_units: targetRec.source_remaining_after,
        urgency: targetRec.urgency,
        rationale: targetRec.rationale,
        status: 'rejected',
        rejection_reason: updatedStatus.rejection_reason,
        reviewed_by: adminUser?.id,
        reviewed_at: updatedStatus.reviewed_at
      });
    } catch (dbErr) {
      console.warn('[AdminAI] Supabase rejection note:', dbErr.message);
    }

    try {
      const io = req.app?.get('io');
      if (io) {
        io.emit('transfer:rejected', {
          recommendationId: id,
          reason: updatedStatus.rejection_reason
        });
      }
    } catch (socketErr) {
      console.warn('[AdminAI] Socket broadcast error:', socketErr.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Transfer recommendation declined.',
      recommendation: targetRec
    });
  } catch (error) {
    console.error('[AdminAI] rejectTransferRecommendation error:', error.message);
    return res.status(500).json({
      error: error.message || 'Failed to reject transfer recommendation.'
    });
  }
}

/**
 * GET /api/admin/ai/donor-campaigns
 * Proactive AI-recommended voluntary donor mobilization campaigns for Mini & Central Blood Banks.
 */
export async function getDonorCampaigns(req, res) {
  try {
    if (!regionalCache.data) {
      await executeRegionalAnalysis();
    }
    const campaigns = regionalCache.data?.donor_mobilization_campaigns || [];
    return res.status(200).json({
      total: campaigns.length,
      campaigns
    });
  } catch (error) {
    console.error('[AdminAI] getDonorCampaigns error:', error.message);
    return res.status(500).json({
      error: error.message || 'Unable to retrieve donor mobilization campaigns.'
    });
  }
}

/**
 * POST /api/admin/ai/donor-campaigns/:id/launch
 * Launches a proactive donor mobilization alert at the target Mini/Central Blood Bank
 * and queues SMS/in-app invitations for matched nearby eligible donors.
 */
export async function launchDonorCampaign(req, res) {
  try {
    const { id } = req.params;
    const campaigns = regionalCache.data?.donor_mobilization_campaigns || [];
    const target = campaigns.find((c) => c.id === id);

    if (!target) {
      return res.status(404).json({ error: 'Donor mobilization campaign not found.' });
    }
    if (target.status === 'launched') {
      return res.status(409).json({ error: 'This donor campaign has already been launched.' });
    }

    const donorIds = Array.isArray(target.candidate_donor_ids) ? target.candidate_donor_ids : [];
    const { data: alert, error: alertErr } = await db
      .from('emergency_alerts')
      .insert({
        hospital_id: target.target_facility_id,
        blood_type: target.blood_type,
        units_needed: Math.max(1, target.projected_shortage_units),
        urgency: target.urgency || 'high',
        requested_by: req.user?.id,
        status: 'matching',
        matching_strategy: 'AI_PROACTIVE_CAMPAIGN',
        notes: `AI Proactive Donor Mobilization for ${target.target_facility_name}: ${target.rationale}`
      })
      .select()
      .single();

    if (alertErr) throw alertErr;

    if (donorIds.length > 0) {
      try {
        await db.rpc('enqueue_dispatch_sms', {
          p_alert_id: alert.id,
          p_donor_ids: donorIds
        });
        void drainSmsQueue();
      } catch (smsErr) {
        console.warn('[AdminAI] Campaign SMS queue note:', smsErr.message);
      }
    }

    const launchedState = {
      status: 'launched',
      launched_at: new Date().toISOString(),
      launched_by: req.user?.id || null,
      alert_id: alert.id,
      invited_donors_count: donorIds.length
    };
    campaignStatusStore.set(id, launchedState);
    Object.assign(target, launchedState);

    emitAlertCreated(alert);

    return res.status(200).json({
      success: true,
      message: `Proactive donor drive launched at ${target.target_facility_name} (${donorIds.length} donor(s) notified).`,
      campaign: target,
      alert
    });
  } catch (error) {
    console.error('[AdminAI] launchDonorCampaign error:', error.message);
    return res.status(500).json({
      error: error.message || 'Failed to launch donor mobilization campaign.'
    });
  }
}
