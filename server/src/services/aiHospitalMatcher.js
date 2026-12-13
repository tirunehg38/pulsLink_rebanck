import { GoogleGenAI, Type } from '@google/genai';
import { supabaseAdmin } from '../config/supabaseAdmin.js';
import { compatibleBloodTypes } from './bloodCompatibility.js';

export const STANDARD_BLOOD_TYPES = Object.freeze([
  'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'
]);

// Initialize GoogleGenAI with process.env.GEMINI_API_KEY
const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
if (!geminiApiKey) {
  console.warn('[AI Matcher] GEMINI_API_KEY is not configured in environment. Rule-based fallback will be used.');
}
const ai = new GoogleGenAI({ apiKey: geminiApiKey || 'dummy_api_key' });

/**
 * Strict JSON schema definition for Gemini 1.5 Flash structured output
 */
export const dispatchPlanResponseSchema = {
  type: Type.OBJECT,
  properties: {
    strategy: {
      type: Type.STRING,
      enum: ['SINGLE_HOSPITAL', 'SPLIT_SUPPLY', 'TIER2_DONOR_DISPATCH'],
      description: 'The dispatch strategy: SINGLE_HOSPITAL if one hospital fulfills all units, SPLIT_SUPPLY if units are pooled from multiple hospitals, or TIER2_DONOR_DISPATCH if stock is insufficient and donors must be called.',
    },
    confidenceScore: {
      type: Type.INTEGER,
      description: 'Confidence score of the allocation strategy from 0 to 100.',
    },
    clinicalRationale: {
      type: Type.STRING,
      description: 'Concise 2-3 sentence clinical justification explaining why this allocation maximizes patient survival, minimizes transit latency, and preserves scarce blood types.',
    },
    recommendedHospitalAllocations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          hospitalId: { type: Type.STRING, description: 'Candidate hospital UUID' },
          hospitalName: { type: Type.STRING, description: 'Candidate hospital name' },
          unitsToDispatch: { type: Type.INTEGER, description: 'Number of units to allocate from this hospital' },
          priorityRank: { type: Type.INTEGER, description: 'Priority order (1 being the highest priority/first contact)' },
          distanceMeters: { type: Type.NUMBER, description: 'Distance in meters from the requesting hospital' },
        },
        required: ['hospitalId', 'hospitalName', 'unitsToDispatch', 'priorityRank', 'distanceMeters'],
      },
      description: 'List of hospitals with blood units to allocate. Empty if no candidate hospitals have stock.',
    },
    donorDispatchPlan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          donorId: { type: Type.STRING, description: 'Compatible donor UUID' },
          unitsNeeded: { type: Type.INTEGER, description: 'Number of units expected from this donor (typically 1)' },
          priority: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'], description: 'Urgency priority for contacting this donor' },
        },
        required: ['donorId', 'unitsNeeded', 'priority'],
      },
      description: 'List of compatible donors to notify if inter-hospital stock cannot fulfill total units needed.',
    },
  },
  required: [
    'strategy',
    'confidenceScore',
    'clinicalRationale',
    'recommendedHospitalAllocations',
    'donorDispatchPlan',
  ],
};

/**
 * Universal PostGIS / GeoJSON / WKT coordinate parser
 */
export function parseLocationCoordinates(location) {
  if (!location) return null;

  // 1. Direct object format { latitude, longitude } or { lat, lng }
  if (typeof location === 'object') {
    if (typeof location.latitude === 'number' && typeof location.longitude === 'number') {
      return { latitude: location.latitude, longitude: location.longitude };
    }
    if (typeof location.lat === 'number' && typeof location.lng === 'number') {
      return { latitude: location.lat, longitude: location.lng };
    }
    // GeoJSON Point { type: 'Point', coordinates: [lng, lat] }
    if (Array.isArray(location.coordinates) && location.coordinates.length >= 2) {
      const lng = Number(location.coordinates[0]);
      const lat = Number(location.coordinates[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { latitude: lat, longitude: lng };
      }
    }
  }

  // 2. String representation: WKT "POINT(lng lat)" or "SRID=4326;POINT(lng lat)"
  if (typeof location === 'string') {
    const wktMatch = location.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (wktMatch) {
      const lng = parseFloat(wktMatch[1]);
      const lat = parseFloat(wktMatch[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { latitude: lat, longitude: lng };
      }
    }

    // PostGIS EWKB Hex format
    if (/^[0-9a-fA-F]{42,}$/.test(location)) {
      try {
        const buf = Buffer.from(location, 'hex');
        const isLittleEndian = buf[0] === 1;
        const type = isLittleEndian ? buf.readUInt32LE(1) : buf.readUInt32BE(1);
        const hasSrid = (type & 0x20000000) !== 0;
        const offset = hasSrid ? 9 : 5;
        const lon = isLittleEndian ? buf.readDoubleLE(offset) : buf.readDoubleBE(offset);
        const lat = isLittleEndian ? buf.readDoubleLE(offset + 8) : buf.readDoubleBE(offset + 8);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          return { latitude: lat, longitude: lon };
        }
      } catch {
        // Ignored, fallback below
      }
    }
  }

  return null;
}

/**
 * Calculates geodetic distance in meters using the Haversine formula
 */
export function calculateHaversineDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth radius in meters
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

/**
 * Queries Supabase (PostgreSQL + PostGIS) to gather real-time clinical dispatch context:
 * - Requesting hospital details & coordinates
 * - All candidate hospitals with distance, 8-blood-group inventory, and contact info
 * - Nearby compatible registered donors within radius, available, with 90-day cooldown passed
 */
export async function fetchEmergencyContextFromSupabase({
  hospitalId,
  bloodType,
  unitsNeeded,
  radiusMeters = 20000
}) {
  if (!hospitalId) {
    throw new Error('hospitalId is required.');
  }

  const normalizedBloodType = bloodType?.trim().toUpperCase();
  const compatibleTypes = compatibleBloodTypes(normalizedBloodType);
  if (!compatibleTypes) {
    throw new Error(`Invalid bloodType '${bloodType}'.`);
  }

  // 1. Fetch requesting hospital
  const { data: requestingHospitalRow, error: reqHospitalError } = await supabaseAdmin
    .from('hospitals')
    .select('id, name, location, verified')
    .eq('id', hospitalId)
    .maybeSingle();

  if (reqHospitalError) throw reqHospitalError;
  if (!requestingHospitalRow) {
    const error = new Error('Requesting hospital not found.');
    error.status = 404;
    throw error;
  }

  const requestingCoords = parseLocationCoordinates(requestingHospitalRow.location);
  const requestingHospital = {
    id: requestingHospitalRow.id,
    name: requestingHospitalRow.name,
    verified: Boolean(requestingHospitalRow.verified),
    latitude: requestingCoords?.latitude ?? 0,
    longitude: requestingCoords?.longitude ?? 0,
  };

  // 2. Fetch candidate hospitals within radius
  let candidateHospitalsList = [];

  // Try PostGIS RPC search_nearby_hospitals first
  if (requestingCoords) {
    try {
      const { data: rpcHospitals, error: rpcError } = await supabaseAdmin.rpc('search_nearby_hospitals', {
        p_latitude: requestingCoords.latitude,
        p_longitude: requestingCoords.longitude,
        p_radius_meters: radiusMeters,
        p_verified_only: false
      });

      if (!rpcError && Array.isArray(rpcHospitals)) {
        candidateHospitalsList = rpcHospitals
          .filter(h => h.id !== hospitalId)
          .map(h => ({
            id: h.id,
            name: h.name,
            verified: Boolean(h.verified),
            latitude: h.latitude,
            longitude: h.longitude,
            distanceMeters: Math.round(h.distance_meters)
          }));
      }
    } catch (e) {
      console.warn('[AI Matcher] search_nearby_hospitals RPC failed or not found, falling back to direct query:', e.message);
    }
  }

  // Fallback to direct query if RPC returned empty or was unavailable
  if (candidateHospitalsList.length === 0) {
    const { data: allHospitals, error: allHospitalsError } = await supabaseAdmin
      .from('hospitals')
      .select('id, name, location, verified, status')
      .neq('id', hospitalId);

    if (allHospitalsError) throw allHospitalsError;

    if (Array.isArray(allHospitals)) {
      const radii = radiusMeters ? [radiusMeters, 50000, 100000].filter((r, i, a) => r >= radiusMeters && a.indexOf(r) === i) : [null];
      for (const activeRadius of radii) {
        for (const h of allHospitals) {
          if (h.status === 'suspended') continue;
          const coords = parseLocationCoordinates(h.location);
          let dist = 0;
          if (requestingCoords && coords) {
            dist = calculateHaversineDistanceMeters(
              requestingCoords.latitude,
              requestingCoords.longitude,
              coords.latitude,
              coords.longitude
            );
          }
          if (!activeRadius || dist <= activeRadius) {
            candidateHospitalsList.push({
              id: h.id,
              name: h.name,
              verified: Boolean(h.verified),
              latitude: coords?.latitude ?? 0,
              longitude: coords?.longitude ?? 0,
              distanceMeters: dist
            });
          }
        }
        if (candidateHospitalsList.length > 0) break;
      }
    }
  }

  // Enrich candidate hospitals with inventory and contact staff
  const candidateIds = candidateHospitalsList.map(h => h.id);
  const inventoryByHospital = {};
  const contactByHospital = {};

  if (candidateIds.length > 0) {
    // A. Query blood_inventory
    const { data: inventoryData } = await supabaseAdmin
      .from('blood_inventory')
      .select('hospital_id, blood_type, units_available')
      .in('hospital_id', candidateIds);

    if (Array.isArray(inventoryData)) {
      for (const row of inventoryData) {
        if (!inventoryByHospital[row.hospital_id]) {
          inventoryByHospital[row.hospital_id] = {};
        }
        inventoryByHospital[row.hospital_id][row.blood_type] = Number(row.units_available) || 0;
      }
    }

    // B. Also check hospital_stock if blood_inventory has missing entries
    const { data: legacyStockData } = await supabaseAdmin
      .from('hospital_stock')
      .select('hospital_id, blood_type, units_available')
      .in('hospital_id', candidateIds);

    if (Array.isArray(legacyStockData)) {
      for (const row of legacyStockData) {
        if (!inventoryByHospital[row.hospital_id]) {
          inventoryByHospital[row.hospital_id] = {};
        }
        if (inventoryByHospital[row.hospital_id][row.blood_type] === undefined) {
          inventoryByHospital[row.hospital_id][row.blood_type] = Number(row.units_available) || 0;
        }
      }
    }

    // C. Query hospital contacts (hospital_staff + profiles)
    const { data: staffData } = await supabaseAdmin
      .from('hospital_staff')
      .select('hospital_id, staff_role, profiles(id, full_name, phone_number, phone)')
      .in('hospital_id', candidateIds);

    if (Array.isArray(staffData)) {
      for (const s of staffData) {
        if (!contactByHospital[s.hospital_id]) {
          contactByHospital[s.hospital_id] = {
            staffName: s.profiles?.full_name || 'Hospital Coordinator',
            phoneNumber: s.profiles?.phone || s.profiles?.phone_number || null,
            staffRole: s.staff_role || 'Staff',
          };
        }
      }
    }
  }

  const candidateHospitals = candidateHospitalsList.map(h => {
    const rawInv = inventoryByHospital[h.id] || {};
    const inventory = {};
    let compatibleUnitsAvailable = 0;

    for (const bType of STANDARD_BLOOD_TYPES) {
      const units = rawInv[bType] ?? 0;
      inventory[bType] = units;
      if (compatibleTypes.includes(bType)) {
        compatibleUnitsAvailable += units;
      }
    }

    return {
      hospitalId: h.id,
      hospitalName: h.name,
      verified: h.verified,
      latitude: h.latitude,
      longitude: h.longitude,
      distanceMeters: h.distanceMeters,
      contact: contactByHospital[h.id] || null,
      inventory,
      exactUnitsAvailable: inventory[normalizedBloodType] || 0,
      compatibleUnitsAvailable,
    };
  }).sort((a, b) => a.distanceMeters - b.distanceMeters);

  // 3. Query nearby compatible registered donors
  // Must have compatible blood type, available = true, and cooldown passed (last_donation_date is null or >= 90 days ago)
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  let nearbyDonors = [];

  const { data: donorsData, error: donorsError } = await supabaseAdmin
    .from('donors')
    .select(`
      id,
      profile_id,
      blood_type,
      available,
      last_donation_date,
      location,
      sms_notifications_enabled,
      profiles!donors_profile_id_fkey (
        id,
        full_name,
        phone_number,
        phone
      )
    `)
    .eq('available', true)
    .in('blood_type', compatibleTypes)
    .or(`last_donation_date.is.null,last_donation_date.lte.${ninetyDaysAgo}`);

  if (!donorsError && Array.isArray(donorsData)) {
    const radii = radiusMeters ? [radiusMeters, 50000, 100000].filter((r, i, a) => r >= radiusMeters && a.indexOf(r) === i) : [null];
    for (const activeRadius of radii) {
      for (const d of donorsData) {
        if (d.status === 'suspended') continue;
        const coords = parseLocationCoordinates(d.location);
        let dist = 0;
        if (requestingCoords && coords) {
          dist = calculateHaversineDistanceMeters(
            requestingCoords.latitude,
            requestingCoords.longitude,
            coords.latitude,
            coords.longitude
          );
        }
        if (!activeRadius || dist <= activeRadius) {
          nearbyDonors.push({
            donorId: d.id,
            donorName: d.profiles?.full_name || 'Registered Donor',
            bloodType: d.blood_type,
            available: Boolean(d.available),
            is_available: Boolean(d.available),
            lastDonationDate: d.last_donation_date || null,
            cooldownPassed: true,
            distanceMeters: dist,
            phoneNumber: d.profiles?.phone || d.profiles?.phone_number || null,
          });
        }
      }
      if (nearbyDonors.length > 0) break;
    }
  } else {
    // Try match_eligible_donors RPC fallback
    try {
      const { data: rpcDonors, error: rpcDonorsErr } = await supabaseAdmin.rpc('match_eligible_donors', {
        p_hospital_id: hospitalId,
        p_compatible_types: compatibleTypes,
        p_radius_meters: radiusMeters
      });

      if (!rpcDonorsErr && Array.isArray(rpcDonors)) {
        nearbyDonors = rpcDonors.map(d => ({
          donorId: d.donor_id,
          donorName: d.donor_name || 'Registered Donor',
          bloodType: d.blood_type,
          available: true,
          is_available: true,
          lastDonationDate: null,
          cooldownPassed: true,
          distanceMeters: Math.round(d.distance_meters),
          phoneNumber: null,
        }));
      }
    } catch {
      // Ignored
    }
  }

  nearbyDonors.sort((a, b) => a.distanceMeters - b.distanceMeters);

  return {
    requestingHospital,
    emergencyDetails: {
      bloodType: normalizedBloodType,
      compatibleTypes,
      unitsNeeded,
      radiusMeters
    },
    candidateHospitals,
    nearbyDonors
  };
}

/**
 * Safe, deterministic clinical fallback when Gemini API is unavailable or times out.
 * Ensures the emergency dispatch pipeline never crashes and provides actionable triage.
 */
export function generateRuleBasedFallback({
  requestingHospital,
  emergencyDetails,
  candidateHospitals = [],
  nearbyDonors = []
}) {
  const unitsNeeded = Number(emergencyDetails.unitsNeeded) || 1;
  const urgency = emergencyDetails.urgency || 'high';
  const bloodType = emergencyDetails.bloodType;

  // Filter hospitals that actually have compatible stock
  const hospitalsWithStock = candidateHospitals.filter(h => h.compatibleUnitsAvailable > 0);
  const totalAvailableHospitalUnits = hospitalsWithStock.reduce((acc, h) => acc + h.compatibleUnitsAvailable, 0);

  // Strategy 1: SINGLE_HOSPITAL
  // Check if any single hospital can fulfill the total units needed
  const singleCandidate = hospitalsWithStock.find(h => h.compatibleUnitsAvailable >= unitsNeeded);

  if (singleCandidate) {
    const distanceKm = (singleCandidate.distanceMeters / 1000).toFixed(1);
    return {
      strategy: 'SINGLE_HOSPITAL',
      confidenceScore: 95,
      clinicalRationale: `Single-source fulfillment selected from ${singleCandidate.hospitalName} (~${distanceKm} km away), which holds ${singleCandidate.compatibleUnitsAvailable} compatible units. Consolidating transport eliminates multi-courier delays in this ${urgency} priority emergency.`,
      recommendedHospitalAllocations: [
        {
          hospitalId: singleCandidate.hospitalId,
          hospitalName: singleCandidate.hospitalName,
          unitsToDispatch: unitsNeeded,
          priorityRank: 1,
          distanceMeters: singleCandidate.distanceMeters,
        }
      ],
      donorDispatchPlan: [],
    };
  }

  // Strategy 2: SPLIT_SUPPLY
  // If total hospital stock >= unitsNeeded, pool from multiple nearest facilities
  if (totalAvailableHospitalUnits >= unitsNeeded) {
    const allocations = [];
    let remainingNeeded = unitsNeeded;
    let rank = 1;

    for (const h of hospitalsWithStock) {
      if (remainingNeeded <= 0) break;
      const take = Math.min(h.compatibleUnitsAvailable, remainingNeeded);
      allocations.push({
        hospitalId: h.hospitalId,
        hospitalName: h.hospitalName,
        unitsToDispatch: take,
        priorityRank: rank++,
        distanceMeters: h.distanceMeters,
      });
      remainingNeeded -= take;
    }

    return {
      strategy: 'SPLIT_SUPPLY',
      confidenceScore: 88,
      clinicalRationale: `No single hospital possesses ${unitsNeeded} units of compatible blood. Supply is pooled across ${allocations.length} nearest partner facilities to achieve rapid full fulfillment for ${urgency} triage.`,
      recommendedHospitalAllocations: allocations,
      donorDispatchPlan: [],
    };
  }

  // Strategy 3: TIER2_DONOR_DISPATCH
  // Hospital stock is insufficient. Take all available hospital stock, then dispatch donors for shortfall.
  const allocations = [];
  let allocatedHospitalUnits = 0;
  let rank = 1;

  for (const h of hospitalsWithStock) {
    if (h.compatibleUnitsAvailable > 0) {
      allocations.push({
        hospitalId: h.hospitalId,
        hospitalName: h.hospitalName,
        unitsToDispatch: h.compatibleUnitsAvailable,
        priorityRank: rank++,
        distanceMeters: h.distanceMeters,
      });
      allocatedHospitalUnits += h.compatibleUnitsAvailable;
    }
  }

  const deficit = unitsNeeded - allocatedHospitalUnits;
  // Dispatch up to deficit (or all available nearby compatible donors)
  const donorDispatchPlan = nearbyDonors.slice(0, Math.max(deficit, 1)).map((d, index) => ({
    donorId: d.donorId,
    unitsNeeded: 1,
    priority: urgency === 'critical' ? 'HIGH' : index < 2 ? 'HIGH' : 'MEDIUM',
  }));

  const rationale = allocatedHospitalUnits > 0
    ? `Inter-hospital inventory provides only ${allocatedHospitalUnits} of ${unitsNeeded} required units. Escalating immediately to Tier-2 spatial donor dispatch for the remaining ${deficit} units across ${donorDispatchPlan.length} eligible nearby donors.`
    : `Inter-hospital compatible blood inventory for ${bloodType} is depleted across all candidate facilities. Immediate escalation to Tier-2 SMS/spatial donor dispatch for ${donorDispatchPlan.length} verified compatible donors within radius.`;

  return {
    strategy: 'TIER2_DONOR_DISPATCH',
    confidenceScore: 82,
    clinicalRationale: rationale,
    recommendedHospitalAllocations: allocations,
    donorDispatchPlan,
  };
}

/**
 * Builds the comprehensive clinical triage prompt for Gemini 1.5 Flash
 */
function buildClinicalTriagePrompt({
  requestingHospital,
  emergencyDetails,
  candidateHospitals,
  nearbyDonors
}) {
  return `
You are the PulseLink AI Emergency Blood Dispatch & Clinical Triage Engine.
Your objective is to determine the most clinically sound, transit-optimized blood allocation strategy for an emergency hospital request.

=== REQUESTING HOSPITAL ===
- Hospital Name: ${requestingHospital.name}
- Hospital ID: ${requestingHospital.id}
- Location: Latitude ${requestingHospital.latitude}, Longitude ${requestingHospital.longitude}

=== PATIENT CLINICAL EMERGENCY DETAILS ===
- Required Blood Type: ${emergencyDetails.bloodType}
- Compatible Red Blood Cell Types: ${emergencyDetails.compatibleTypes?.join(', ')}
- Units Needed: ${emergencyDetails.unitsNeeded}
- Urgency Level: ${emergencyDetails.urgency?.toUpperCase()} (low, medium, high, critical)
- Clinical Condition / Notes: ${emergencyDetails.patientCondition || 'Acute emergency transfusion'}

=== CANDIDATE HOSPITALS (INTER-HOSPITAL BLOOD INVENTORY) ===
Total Candidate Facilities Evaluated: ${candidateHospitals.length}
${candidateHospitals.length === 0 ? 'No partner hospitals found within radius.' : candidateHospitals.map((h, i) => `
[Hospital #${i + 1}] ${h.hospitalName} (ID: ${h.hospitalId})
  - Distance: ${h.distanceMeters} meters (~${(h.distanceMeters / 1000).toFixed(1)} km)
  - Verified Status: ${h.verified ? 'Verified Facility' : 'Unverified Facility'}
  - Compatible Blood Stock: ${h.compatibleUnitsAvailable} units total (Exact ${emergencyDetails.bloodType}: ${h.exactUnitsAvailable} units)
  - Full 8-Blood-Group Breakdown: ${JSON.stringify(h.inventory)}
  - Contact Coordinator: ${h.contact?.staffName || 'On-duty Coordinator'} (${h.contact?.phoneNumber || 'No direct phone logged'})
`).join('')}

=== NEARBY COMPATIBLE REGISTERED DONORS ===
Total Eligible Donors within Proximity: ${nearbyDonors.length}
${nearbyDonors.length === 0 ? 'No compatible donors currently available within search perimeter.' : nearbyDonors.slice(0, 15).map((d, i) => `
[Donor #${i + 1}] ID: ${d.donorId}
  - Name: ${d.donorName}
  - Blood Type: ${d.bloodType}
  - Distance from Hospital: ${d.distanceMeters} meters (~${(d.distanceMeters / 1000).toFixed(1)} km)
  - Status: Available, Cooldown Passed (Eligible for immediate dispatch)
`).join('')}

=== CLINICAL RULES & DISPATCH POLICIES ===
1. STRATEGY SELECTION:
   - "SINGLE_HOSPITAL": Choose if a single nearby hospital has >= ${emergencyDetails.unitsNeeded} compatible units. Minimizes logistic handoffs and courier transit overhead.
   - "SPLIT_SUPPLY": Choose if no single hospital has sufficient units, but multiple hospitals together meet or exceed ${emergencyDetails.unitsNeeded} units.
   - "TIER2_DONOR_DISPATCH": Choose whenever inter-hospital inventory is insufficient to satisfy all ${emergencyDetails.unitsNeeded} units. Allocate all available hospital units first, then populate donorDispatchPlan with compatible donors for the shortfall.
2. BLOOD INVENTORY PRESERVATION:
   - Prefer exact blood type matching whenever available. Conserve O- (universal red cell donor) unless patient is O- or in extreme critical shortage.
3. TRANSIT & LATENCY:
   - Prioritize closer facilities to minimize delivery time, especially in CRITICAL / HIGH urgency cases.
4. CONFIDENCE SCORE:
   - Rate from 0 to 100 based on stock reliability, proximity, and certainty of meeting the clinical requirement.
5. CLINICAL RATIONALE:
   - Provide a concise 2-3 sentence justification explaining the chosen allocation, transit tradeoffs, and clinical safety considerations.

Output strictly valid JSON matching the schema provided.
`.trim();
}

/**
 * Evaluates emergency dispatch with Google Gemini (gemini-1.5-flash via @google/genai).
 * Automatically falls back to the safe rule-based engine if the API times out, fails, or is unavailable.
 */
export async function evaluateHospitalDispatchWithAI({
  requestingHospital,
  emergencyDetails,
  candidateHospitals = [],
  nearbyDonors = []
}) {
  const prompt = buildClinicalTriagePrompt({
    requestingHospital,
    emergencyDetails,
    candidateHospitals,
    nearbyDonors
  });

  const apiTimeoutMs = 8000; // 8-second timeout to safeguard emergency responsiveness

  try {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY environment variable is not defined.');
    }

    const aiCall = ai.models.generateContent({
      model: 'gemini-1.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: dispatchPlanResponseSchema,
        temperature: 0.2, // Low temperature for deterministic clinical triage
      }
    });

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Gemini API call exceeded timeout of ${apiTimeoutMs}ms.`)), apiTimeoutMs)
    );

    const response = await Promise.race([aiCall, timeoutPromise]);
    const responseText = response?.text;

    if (!responseText) {
      throw new Error('Gemini API returned an empty response.');
    }

    const parsed = JSON.parse(responseText);

    // Validate that required fields exist
    if (
      !parsed.strategy ||
      typeof parsed.confidenceScore !== 'number' ||
      !parsed.clinicalRationale ||
      !Array.isArray(parsed.recommendedHospitalAllocations) ||
      !Array.isArray(parsed.donorDispatchPlan)
    ) {
      throw new Error('Gemini response did not conform to required dispatch schema.');
    }

    return {
      strategy: parsed.strategy,
      confidenceScore: Math.min(Math.max(parsed.confidenceScore, 0), 100),
      clinicalRationale: parsed.clinicalRationale,
      recommendedHospitalAllocations: parsed.recommendedHospitalAllocations,
      donorDispatchPlan: parsed.donorDispatchPlan,
      isAiGenerated: true,
    };
  } catch (error) {
    console.warn(`[AI Hospital Matcher] Gemini 1.5 Flash unavailable (${error.message}). Executing safe rule-based clinical fallback.`);
    const fallbackResult = generateRuleBasedFallback({
      requestingHospital,
      emergencyDetails,
      candidateHospitals,
      nearbyDonors
    });

    return {
      ...fallbackResult,
      isAiGenerated: false,
      fallbackReason: error.message,
    };
  }
}
