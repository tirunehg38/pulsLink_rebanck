import { supabaseAdmin as db } from '../config/supabaseClient.js';
import { badRequest, validateId, locationPoint, queryResult, routeFailure } from '../routes/routeHelpers.js';
import { FACILITY_TYPES, isFacilityStaffRole, normalizeFacilityType } from '../utils/roles.js';
import { parseLocationCoordinates, calculateHaversineDistanceMeters } from '../services/aiHospitalMatcher.js';

function validateCoordinates(lat, lng) {
  if (
    !Number.isFinite(lat) || lat < -90 || lat > 90 ||
    !Number.isFinite(lng) || lng < -180 || lng > 180
  ) {
    throw badRequest('Valid latitude (-90 to 90) and longitude (-180 to 180) are required.');
  }
}

function formatFacilityRow(h) {
  if (!h) return h;
  return {
    ...h,
    facility_type: h.facility_type || 'hospital',
    parent_facility_id: h.parent_facility_id || null,
    accepts_voluntary_donors: h.accepts_voluntary_donors ?? (h.facility_type === 'central_blood_bank' || h.facility_type === 'mini_blood_bank'),
    daily_donor_capacity: h.daily_donor_capacity ?? 0,
    operating_hours: h.operating_hours || null
  };
}

/**
 * GET /api/hospitals
 * List facilities (Central Blood Bank, Mini Blood Banks, Hospitals), optionally filtered
 * by proximity (lat, lng, radius), verification status, facilityType, or voluntaryOnly.
 */
export async function getHospitals(req, res) {
  try {
    const { lat, lng, radius, verified, facilityType, voluntaryOnly } = req.query || {};
    const verifiedOnly = verified === 'true';
    const onlyVoluntary = voluntaryOnly === 'true';
    const requestedType = facilityType && FACILITY_TYPES.includes(String(facilityType).trim().toLowerCase())
      ? normalizeFacilityType(facilityType)
      : null;

    if (facilityType && !requestedType) {
      throw badRequest(`Invalid facilityType. Allowed: ${FACILITY_TYPES.join(', ')}.`);
    }

    // Spatial query if coordinates are supplied
    let spatialOrigin = null;
    let spatialRadius = 15000;
    if (lat !== undefined && lng !== undefined) {
      const latitude = parseFloat(lat);
      const longitude = parseFloat(lng);
      validateCoordinates(latitude, longitude);
      spatialOrigin = { latitude, longitude };

      const radiusMeters = radius ? Math.min(Math.max(parseFloat(radius) || 15000, 100), 200000) : 15000;
      spatialRadius = radiusMeters;

      // Try PostGIS RPC first
      try {
        const rpcParams = {
          p_latitude: latitude,
          p_longitude: longitude,
          p_radius_meters: radiusMeters,
          p_verified_only: verifiedOnly
        };
        if (requestedType) rpcParams.p_facility_type = requestedType;
        if (onlyVoluntary) rpcParams.p_voluntary_only = true;

        const { data: rpcData, error: rpcError } = await db.rpc('search_nearby_hospitals', rpcParams);

        if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
          let rows = rpcData.map(formatFacilityRow);
          if (requestedType) rows = rows.filter(r => r.facility_type === requestedType);
          if (onlyVoluntary) rows = rows.filter(r => r.accepts_voluntary_donors);
          return res.status(200).json(rows);
        }
      } catch {
        // Fall back to direct query + Haversine distance sorting if RPC is missing
      }
    }

    const selectCols = 'id, name, verified, facility_type, parent_facility_id, accepts_voluntary_donors, daily_donor_capacity, operating_hours, location';
    let query = db.from('hospitals').select(selectCols);
    if (verifiedOnly) query = query.eq('verified', true);
    if (requestedType && typeof query.eq === 'function') query = query.eq('facility_type', requestedType);
    if (onlyVoluntary && typeof query.eq === 'function') query = query.eq('accepts_voluntary_donors', true);

    let hospitals;
    const { data, error } = await query;
    if (error && error.code === '42703') {
      let fallbackQ = db.from('hospitals').select('id, name, verified, location');
      if (verifiedOnly) fallbackQ = fallbackQ.eq('verified', true);
      hospitals = await queryResult(fallbackQ);
    } else if (error) {
      throw error;
    } else {
      hospitals = data;
    }

    let formatted = (hospitals || []).map(h => {
      const base = formatFacilityRow(h);
      const coords = parseLocationCoordinates(h.location);
      const distanceMeters = spatialOrigin && coords
        ? calculateHaversineDistanceMeters(spatialOrigin.latitude, spatialOrigin.longitude, coords.latitude, coords.longitude)
        : null;
      return {
        ...base,
        latitude: coords?.latitude ?? base.latitude ?? null,
        longitude: coords?.longitude ?? base.longitude ?? null,
        ...(distanceMeters !== null ? { distance_meters: distanceMeters } : {})
      };
    });
    if (verifiedOnly) formatted = formatted.filter(h => h.verified);
    if (requestedType) formatted = formatted.filter(h => h.facility_type === requestedType);
    if (onlyVoluntary) formatted = formatted.filter(h => h.accepts_voluntary_donors);
    if (spatialOrigin) {
      formatted = formatted
        .filter(h => h.distance_meters === undefined || h.distance_meters <= spatialRadius)
        .sort((a, b) => (a.distance_meters ?? Infinity) - (b.distance_meters ?? Infinity));
    }

    return res.status(200).json(formatted);
  } catch (error) {
    return routeFailure(res, error);
  }
}

/**
 * GET /api/hospitals/:id
 * Retrieve specific hospital/facility with verification status, hierarchy, and blood inventory.
 */
export async function getHospitalById(req, res) {
  try {
    const hospitalId = req.params.id;
    validateId(hospitalId);

    let hospital = null;
    const { data, error } = await db.from('hospitals')
      .select('id, name, verified, facility_type, parent_facility_id, accepts_voluntary_donors, daily_donor_capacity, operating_hours, location')
      .eq('id', hospitalId)
      .maybeSingle();

    if (error && error.code === '42703') {
      hospital = await queryResult(db.from('hospitals')
        .select('id, name, verified, location')
        .eq('id', hospitalId)
        .maybeSingle());
    } else if (error) {
      throw error;
    } else {
      hospital = data;
    }

    if (!hospital) {
      return res.status(404).json({ error: 'Hospital not found.' });
    }

    // Include stock summary
    const { data: stock } = await db.from('blood_inventory')
      .select('blood_type, units_available')
      .eq('hospital_id', hospitalId);

    return res.status(200).json({
      ...formatFacilityRow(hospital),
      stock: stock || []
    });
  } catch (error) {
    return routeFailure(res, error);
  }
}

/**
 * PATCH /api/hospitals/:id
 * Protected for admin or assigned facility staff to update facility details.
 */
export async function updateHospital(req, res) {
  try {
    const hospitalId = req.params.id;
    validateId(hospitalId);

    if (isFacilityStaffRole(req.user?.role) && req.user?.hospitalId !== hospitalId) {
      return res.status(403).json({ error: "Forbidden: You can only update your assigned hospital's details." });
    }

    const {
      name,
      latitude,
      longitude,
      acceptsVoluntaryDonors,
      dailyDonorCapacity,
      operatingHours
    } = req.body || {};
    const updates = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || name.length > 200) {
        throw badRequest('name must be a string up to 200 characters.');
      }
      updates.name = name.trim();
    }

    if (latitude !== undefined || longitude !== undefined) {
      updates.location = locationPoint({ latitude, longitude });
    }

    if (acceptsVoluntaryDonors !== undefined) {
      if (typeof acceptsVoluntaryDonors !== 'boolean') {
        throw badRequest('acceptsVoluntaryDonors must be a boolean.');
      }
      updates.accepts_voluntary_donors = acceptsVoluntaryDonors;
    }

    if (dailyDonorCapacity !== undefined) {
      const cap = Number(dailyDonorCapacity);
      if (!Number.isInteger(cap) || cap < 0 || cap > 5000) {
        throw badRequest('dailyDonorCapacity must be an integer from 0 to 5000.');
      }
      updates.daily_donor_capacity = cap;
    }

    if (operatingHours !== undefined) {
      if (typeof operatingHours !== 'object' || operatingHours === null || Array.isArray(operatingHours)) {
        throw badRequest('operatingHours must be an object.');
      }
      updates.operating_hours = operatingHours;
    }

    if (Object.keys(updates).length === 0) {
      throw badRequest('No update fields provided.');
    }

    const updated = await queryResult(db.from('hospitals')
      .update(updates)
      .eq('id', hospitalId)
      .select()
      .maybeSingle());

    if (!updated) {
      return res.status(404).json({ error: 'Hospital not found.' });
    }

    return res.status(200).json(formatFacilityRow(updated));
  } catch (error) {
    return routeFailure(res, error);
  }
}
