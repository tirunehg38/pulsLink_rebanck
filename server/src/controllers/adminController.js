import { supabaseAdmin as db } from '../config/supabaseAdmin.js';

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function bad(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function validateUuid(value, name) {
  if (typeof value !== 'string' || !uuidRegex.test(value)) {
    throw bad(`${name} must be a valid UUID.`);
  }
  return value.toLowerCase();
}

function handleAdminError(res, error, defaultMessage = 'Internal admin operation failed.') {
  const status = error.status || ({ P0002: 404, P0003: 409, '22023': 400 }[error.code]) || 500;
  if (status === 500) {
    console.error(defaultMessage, error);
  }
  const message = error.status === 400 || error.code === 'P0002' || error.code === 'P0003'
    ? error.message
    : (status === 500 ? defaultMessage : error.message);
  return res.status(status).json({ error: message });
}

/**
 * GET /api/admin/staff
 * List all hospital staff assignments with profile and hospital details.
 */
export async function listStaff(req, res) {
  try {
    const { hospitalId } = req.query || {};

    let query = db
      .from('hospital_staff')
      .select(`
        user_id,
        hospital_id,
        staff_role,
        profiles (
          id,
          full_name,
          phone_number,
          role
        ),
        hospitals (
          id,
          name,
          verified
        )
      `);

    if (hospitalId) {
      validateUuid(hospitalId, 'hospitalId');
      query = query.eq('hospital_id', hospitalId);
    }

    const { data: staffList, error } = await query;
    if (error) throw error;

    const formatted = (staffList || []).map(item => ({
      userId: item.user_id,
      fullName: item.profiles?.full_name || null,
      phoneNumber: item.profiles?.phone_number || null,
      role: item.profiles?.role || 'hospital_staff',
      staffRole: item.staff_role,
      hospitalId: item.hospital_id,
      hospitalName: item.hospitals?.name || null,
      hospitalVerified: item.hospitals?.verified || false
    }));

    return res.status(200).json(formatted);
  } catch (error) {
    return handleAdminError(res, error, 'Unable to fetch staff list.');
  }
}

/**
 * POST /api/admin/staff
 * Assign a user as staff at a hospital.
 */
export async function assignStaff(req, res) {
  try {
    const { userId, hospitalId, staffRole } = req.body || {};

    validateUuid(userId, 'userId');
    validateUuid(hospitalId, 'hospitalId');

    if (staffRole !== undefined && (typeof staffRole !== 'string' || staffRole.length > 100)) {
      throw bad('staffRole must be a string up to 100 characters.');
    }

    // Try RPC first
    let rpcSuccessful = false;
    try {
      const { data: rpcData, error: rpcError } = await db.rpc('assign_hospital_staff', {
        p_user_id: userId,
        p_hospital_id: hospitalId,
        p_staff_role: staffRole || 'staff'
      });

      if (!rpcError && rpcData?.[0]?.success !== false) {
        rpcSuccessful = true;
      } else if (rpcError) {
        if (rpcError.code === 'P0002' || rpcError.code === 'P0003') {
          throw rpcError;
        }
      }
    } catch (err) {
      if (err.code === 'P0002' || err.code === 'P0003') {
        throw err;
      }
      rpcSuccessful = false;
    }

    // Fallback if RPC not applied yet
    if (!rpcSuccessful) {
      // Check user exists
      const { data: profile } = await db.from('profiles').select('id').eq('id', userId).maybeSingle();
      if (!profile) return res.status(404).json({ error: 'User profile not found.' });

      // Check hospital exists
      const { data: hospital } = await db.from('hospitals').select('id').eq('id', hospitalId).maybeSingle();
      if (!hospital) return res.status(404).json({ error: 'Hospital not found.' });

      // Update role in profiles
      await db.from('profiles').update({ role: 'hospital_staff' }).eq('id', userId);

      // Upsert in hospital_staff
      const { error: staffError } = await db.from('hospital_staff').upsert({
        user_id: userId,
        hospital_id: hospitalId,
        staff_role: staffRole || 'staff'
      }, { onConflict: 'user_id' });

      if (staffError) throw staffError;
    }

    return res.status(200).json({
      success: true,
      message: 'Hospital staff assigned successfully.',
      userId,
      hospitalId,
      staffRole: staffRole || 'staff'
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to assign hospital staff.');
  }
}

/**
 * DELETE /api/admin/staff/:userId
 * Remove a staff member's hospital assignment and revert role to donor.
 */
export async function removeStaff(req, res) {
  try {
    const userId = validateUuid(req.params.userId, 'userId');

    // Try RPC first
    let rpcSuccessful = false;
    try {
      const { data: rpcData, error: rpcError } = await db.rpc('remove_hospital_staff', {
        p_user_id: userId
      });

      if (!rpcError && rpcData?.[0]?.success !== false) {
        rpcSuccessful = true;
      } else if (rpcError) {
        if (rpcError.code === 'P0002') throw rpcError;
      }
    } catch (err) {
      if (err.code === 'P0002') throw err;
      rpcSuccessful = false;
    }

    // Fallback if RPC not applied yet
    if (!rpcSuccessful) {
      const { data: existing } = await db.from('hospital_staff').select('user_id').eq('user_id', userId).maybeSingle();
      if (!existing) {
        return res.status(404).json({ error: 'Staff assignment not found.' });
      }

      await db.from('hospital_staff').delete().eq('user_id', userId);
      await db.from('profiles').update({ role: 'donor' }).eq('id', userId);
    }

    return res.status(200).json({
      success: true,
      message: 'Hospital staff assignment removed successfully.'
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to remove hospital staff assignment.');
  }
}
