import { supabaseAdmin as db } from '../config/supabaseAdmin.js';

const phoneRegex = /^\+[1-9][0-9]{7,14}$/;

function bad(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function handleProfileError(res, error, defaultMessage = 'Unable to process profile request.') {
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
 * GET /api/profiles/me
 * Retrieve the authenticated user's profile and role-specific details.
 */
export async function getProfile(req, res) {
  try {
    const userId = req.user.id;

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('id, full_name, phone_number, role')
      .eq('id', userId)
      .maybeSingle();

    if (profileError) throw profileError;
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    const response = {
      id: profile.id,
      fullName: profile.full_name,
      phoneNumber: profile.phone_number,
      role: profile.role,
      email: req.user.email
    };

    // Include donor profile if user has donor records
    if (profile.role === 'donor') {
      const { data: donor } = await db
        .from('donors')
        .select('id, blood_type, available, last_donation_date, sms_notifications_enabled')
        .eq('profile_id', userId)
        .maybeSingle();

      if (donor) {
        response.donor = donor;
      }
    }

    // Include hospital staff assignment if role is hospital_staff
    if (profile.role === 'hospital_staff') {
      const { data: staff } = await db
        .from('hospital_staff')
        .select(`
          hospital_id,
          staff_role,
          hospitals (
            name,
            verified
          )
        `)
        .eq('user_id', userId)
        .maybeSingle();

      if (staff) {
        response.staff = {
          hospitalId: staff.hospital_id,
          staffRole: staff.staff_role,
          hospitalName: staff.hospitals?.name || null,
          verified: staff.hospitals?.verified || false
        };
      }
    }

    return res.status(200).json(response);
  } catch (error) {
    return handleProfileError(res, error, 'Unable to fetch user profile.');
  }
}

/**
 * PATCH /api/profiles/me
 * Update authenticated user's name or phone number.
 */
export async function updateProfile(req, res) {
  try {
    const userId = req.user.id;
    const { fullName, phoneNumber } = req.body || {};

    const updates = {};

    if (fullName !== undefined) {
      if (typeof fullName !== 'string' || !fullName.trim() || fullName.length > 200) {
        throw bad('fullName must be a non-empty string up to 200 characters.');
      }
      updates.full_name = fullName.trim();
    }

    if (phoneNumber !== undefined) {
      if (typeof phoneNumber !== 'string' || !phoneRegex.test(phoneNumber.trim())) {
        throw bad('phoneNumber must be a valid E.164 phone number (e.g. +251911223344).');
      }
      updates.phone_number = phoneNumber.trim();
    }

    if (Object.keys(updates).length === 0) {
      throw bad('No updates provided in request body.');
    }

    const { data: updated, error } = await db
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select('id, full_name, phone_number, role')
      .maybeSingle();

    if (error) throw error;
    if (!updated) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      profile: {
        id: updated.id,
        fullName: updated.full_name,
        phoneNumber: updated.phone_number,
        role: updated.role
      }
    });
  } catch (error) {
    return handleProfileError(res, error, 'Unable to update user profile.');
  }
}
