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

    let staffList;
    const { data, error } = await query;
    if (error) {
      if (error.code === 'PGRST200') {
        let staffQuery = db.from('hospital_staff').select('user_id, hospital_id, staff_role');
        if (hospitalId) {
          staffQuery = staffQuery.eq('hospital_id', hospitalId);
        }
        const { data: rawStaff, error: staffError } = await staffQuery;
        if (staffError) throw staffError;

        const staffItems = rawStaff || [];
        const userIds = [...new Set(staffItems.map(s => s.user_id).filter(Boolean))];
        const hospitalIds = [...new Set(staffItems.map(s => s.hospital_id).filter(Boolean))];

        const [profilesRes, hospitalsRes] = await Promise.all([
          userIds.length > 0
            ? db.from('profiles').select('id, full_name, phone_number, role').in('id', userIds)
            : { data: [] },
          hospitalIds.length > 0
            ? db.from('hospitals').select('id, name, verified').in('id', hospitalIds)
            : { data: [] }
        ]);

        const profileMap = new Map((profilesRes.data || []).map(p => [p.id, p]));
        const hospitalMap = new Map((hospitalsRes.data || []).map(h => [h.id, h]));

        staffList = staffItems.map(item => ({
          user_id: item.user_id,
          hospital_id: item.hospital_id,
          staff_role: item.staff_role,
          profiles: profileMap.get(item.user_id) || null,
          hospitals: hospitalMap.get(item.hospital_id) || null
        }));
      } else {
        throw error;
      }
    } else {
      staffList = data;
    }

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
 * POST /api/admin/staff/invite
 * Admin invites a new staff member via Supabase Admin API and logs the assignment.
 */
export async function inviteStaff(req, res) {
  try {
    const { email, hospitalId, staffRole, fullName } = req.body || {};

    if (typeof email !== 'string' || !email.includes('@') || !email.includes('.')) {
      throw bad('A valid email address is required.');
    }
    const cleanEmail = email.toLowerCase().trim();

    validateUuid(hospitalId, 'hospitalId');

    if (staffRole !== undefined && (typeof staffRole !== 'string' || staffRole.length > 100)) {
      throw bad('staffRole must be a string up to 100 characters.');
    }

    // Verify hospital exists
    const { data: hospital, error: hospitalError } = await db
      .from('hospitals')
      .select('id, name')
      .eq('id', hospitalId)
      .maybeSingle();

    if (hospitalError) throw hospitalError;
    if (!hospital) {
      return res.status(404).json({ error: 'Hospital not found.' });
    }

    // 1. Send invitation via Supabase Auth Admin API
    let inviteUser = null;
    try {
      if (db.auth?.admin?.inviteUserByEmail) {
        const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
        const { data: inviteData, error: inviteError } = await db.auth.admin.inviteUserByEmail(cleanEmail, {
          redirectTo: `${clientOrigin}/auth/callback`,
          data: {
            full_name: fullName || 'Hospital Staff',
            hospital_id: hospitalId,
            staff_role: staffRole || 'staff'
          }
        });
        if (inviteError) {
          console.warn('[Admin] Supabase invite notice:', inviteError.message);
        } else {
          inviteUser = inviteData?.user;
        }
      }
    } catch (authErr) {
      console.warn('[Admin] Auth admin invite notice:', authErr.message);
    }

    // 2. Record intended assignment in staff_invitations table
    try {
      await db.from('staff_invitations').upsert({
        email: cleanEmail,
        hospital_id: hospitalId,
        staff_role: staffRole || 'staff',
        invited_by: req.user?.id || null,
        status: 'pending'
      }, { onConflict: 'email,hospital_id,status' });
    } catch (invErr) {
      console.warn('[Admin] staff_invitations record note:', invErr.message);
    }

    // 3. Record audit log
    try {
      await db.from('auth_audit_logs').insert({
        action: 'invite_staff',
        actor_id: req.user?.id || null,
        target_user_id: inviteUser?.id || null,
        target_hospital_id: hospitalId,
        details: {
          email: cleanEmail,
          staffRole: staffRole || 'staff',
          hospitalName: hospital.name
        }
      });
    } catch (auditErr) {
      console.warn('[Admin] Audit log notice:', auditErr.message);
    }

    return res.status(200).json({
      success: true,
      message: `Staff invitation dispatched to ${cleanEmail}.`,
      email: cleanEmail,
      hospitalId,
      hospitalName: hospital.name,
      staffRole: staffRole || 'staff'
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to invite hospital staff.');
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

    // Record audit log
    try {
      await db.from('auth_audit_logs').insert({
        action: 'assign_staff',
        actor_id: req.user?.id || null,
        target_user_id: userId,
        target_hospital_id: hospitalId,
        details: { staffRole: staffRole || 'staff' }
      });
    } catch (auditErr) {
      console.warn('[Admin] Audit log notice:', auditErr.message);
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

    // Record audit log
    try {
      await db.from('auth_audit_logs').insert({
        action: 'remove_staff',
        actor_id: req.user?.id || null,
        target_user_id: userId,
        details: {}
      });
    } catch (auditErr) {
      console.warn('[Admin] Audit log notice:', auditErr.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Hospital staff assignment removed successfully.'
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to remove hospital staff assignment.');
  }
}
