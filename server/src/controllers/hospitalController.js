import { supabaseAdmin as db } from '../config/supabaseClient.js';
import { badRequest, validateId, locationPoint, queryResult, routeFailure } from '../routes/routeHelpers.js';

function validateCoordinates(lat, lng) {
  if (
    !Number.isFinite(lat) || lat < -90 || lat > 90 ||
    !Number.isFinite(lng) || lng < -180 || lng > 180
  ) {
    throw badRequest('Valid latitude (-90 to 90) and longitude (-180 to 180) are required.');
  }
}

/**
 * GET /api/hospitals
 * List hospitals, optionally filtered by proximity (lat, lng, radius) and verification status.
 */
export async function getHospitals(req, res) {
  try {
    const { lat, lng, radius, verified } = req.query || {};
    const verifiedOnly = verified === 'true';

    // Spatial query if coordinates are supplied
    if (lat !== undefined && lng !== undefined) {
      const latitude = parseFloat(lat);
      const longitude = parseFloat(lng);
      validateCoordinates(latitude, longitude);

      const radiusMeters = radius ? Math.min(Math.max(parseFloat(radius) || 15000, 100), 200000) : 15000;

      // Try RPC first
      try {
        const { data: rpcData, error: rpcError } = await db.rpc('search_nearby_hospitals', {
          p_latitude: latitude,
          p_longitude: longitude,
          p_radius_meters: radiusMeters,
          p_verified_only: verifiedOnly
        });

        if (!rpcError && Array.isArray(rpcData)) {
          return res.status(200).json(rpcData);
        }
      } catch {
        // Fall back to direct query if RPC is missing
      }

      // Fallback query
      let query = db.from('hospitals').select('id, name, verified, location');
      if (verifiedOnly) query = query.eq('verified', true);
      const hospitals = await queryResult(query);
      return res.status(200).json(hospitals || []);
    }

    // Default query without coordinates
    let query = db.from('hospitals').select('id, name, verified, location');
    if (verifiedOnly) {
      query = query.eq('verified', true);
    }
    const hospitals = await queryResult(query);
    return res.status(200).json(hospitals || []);
  } catch (error) {
    return routeFailure(res, error);
  }
}

/**
 * GET /api/hospitals/:id
 * Retrieve specific hospital with verification status and blood inventory.
 */
export async function getHospitalById(req, res) {
  try {
    const hospitalId = req.params.id;
    validateId(hospitalId);

    const hospital = await queryResult(db.from('hospitals')
      .select('id, name, verified, location')
      .eq('id', hospitalId)
      .maybeSingle());

    if (!hospital) {
      return res.status(404).json({ error: 'Hospital not found.' });
    }

    // Include stock summary
    const { data: stock } = await db.from('blood_inventory')
      .select('blood_type, units_available')
      .eq('hospital_id', hospitalId);

    return res.status(200).json({
      ...hospital,
      stock: stock || []
    });
  } catch (error) {
    return routeFailure(res, error);
  }
}

/**
 * PATCH /api/hospitals/:id
 * Protected for admin or assigned hospital staff to update hospital details.
 */
export async function updateHospital(req, res) {
  try {
    const hospitalId = req.params.id;
    validateId(hospitalId);

    if (req.user?.role === 'hospital_staff' && req.user?.hospitalId !== hospitalId) {
      return res.status(403).json({ error: "Forbidden: You can only update your assigned hospital's details." });
    }

    const { name, latitude, longitude } = req.body || {};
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

    return res.status(200).json(updated);
  } catch (error) {
    return routeFailure(res, error);
  }
}
