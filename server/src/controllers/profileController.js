import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { isAdminRole, isFacilityStaffRole } from '../utils/roles.js';

const phoneRegex = /^\+[1-9][0-9]{7,14}$/;

function bad(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function isMissingAvatarColumnError(error) {
  return Boolean(error && (error.code === '42703' || error.code === 'PGRST204'));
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
 * Applies any pending staff invitations automatically.
 */
export async function getProfile(req, res) {
  try {
    const userId = req.user.id;

    let { data: profile, error: profileError } = await db
      .from('profiles')
      .select('id, full_name, phone_number, role, hospital_id, avatar_url')
      .eq('id', userId)
      .maybeSingle();

    if (isMissingAvatarColumnError(profileError)) {
      const retry = await db
        .from('profiles')
        .select('id, full_name, phone_number, role, hospital_id')
        .eq('id', userId)
        .maybeSingle();
      profile = retry.data;
      profileError = retry.error;
    }

    if (profileError) throw profileError;
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    // Check for pending staff invitations by verified email
    if (req.user?.email && !isAdminRole(profile.role)) {
      try {
        const { data: inv } = await db
          .from('staff_invitations')
          .select('*')
          .eq('email', req.user.email.toLowerCase().trim())
          .eq('status', 'pending')
          .maybeSingle();

        if (inv) {
          // Apply assignment atomically
          try {
            await db.rpc('assign_hospital_staff', {
              p_user_id: userId,
              p_hospital_id: inv.hospital_id,
              p_staff_role: inv.staff_role || 'staff'
            });
          } catch {
            await db.from('profiles').update({ role: 'hospital_staff' }).eq('id', userId);
            await db.from('hospital_staff').upsert({
              user_id: userId,
              hospital_id: inv.hospital_id,
              staff_role: inv.staff_role || 'staff'
            }, { onConflict: 'user_id' });
          }

          // Mark invitation as accepted
          await db
            .from('staff_invitations')
            .update({ status: 'accepted', accepted_at: new Date().toISOString() })
            .eq('id', inv.id);

          // Audit log
          try {
            await db.from('auth_audit_logs').insert({
              action: 'accept_staff_invite',
              actor_id: userId,
              target_user_id: userId,
              target_hospital_id: inv.hospital_id,
              details: { invitationId: inv.id, staffRole: inv.staff_role }
            });
          } catch {
            // Non-blocking
          }

          profile.role = 'hospital_staff';
        }
      } catch {
        // Non-blocking
      }
    }

    const response = {
      id: profile.id,
      fullName: profile.full_name,
      phoneNumber: profile.phone_number,
      role: profile.role,
      email: req.user.email,
      avatarUrl: profile.avatar_url || null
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

    // Include facility staff assignment for hospital_staff or mini_bank_staff
    if (isFacilityStaffRole(profile.role)) {
      let hospitalId = profile.hospital_id || null;
      let staffRole = 'staff';
      let hospitalName = null;
      let verified = false;
      let facilityType = profile.role === 'mini_bank_staff' ? 'mini_blood_bank' : 'hospital';
      let parentFacilityId = null;
      let acceptsVoluntaryDonors = facilityType === 'mini_blood_bank';

      // Query hospital_staff table directly (avoiding fragile PostgREST relational embedding)
      try {
        const { data: staff, error: staffError } = await db
          .from('hospital_staff')
          .select('hospital_id, staff_role')
          .eq('user_id', userId)
          .maybeSingle();

        if (!staffError && staff) {
          hospitalId = staff.hospital_id || hospitalId;
          staffRole = staff.staff_role || staffRole;
        }
      } catch (err) {
        console.warn('[getProfile] hospital_staff query warning:', err.message);
      }

      // If we have a hospitalId (from hospital_staff or profiles), look up facility metadata
      if (hospitalId) {
        try {
          const { data: hosp } = await db
            .from('hospitals')
            .select('id, name, verified, facility_type, parent_facility_id, accepts_voluntary_donors')
            .eq('id', hospitalId)
            .maybeSingle();

          if (hosp) {
            hospitalName = hosp.name;
            verified = hosp.verified ?? true;
            facilityType = hosp.facility_type || facilityType;
            parentFacilityId = hosp.parent_facility_id || null;
            acceptsVoluntaryDonors = hosp.accepts_voluntary_donors ?? acceptsVoluntaryDonors;
          }
        } catch (err) {
          console.warn('[getProfile] hospitals lookup warning:', err.message);
        }

        response.staff = {
          hospitalId,
          staffRole,
          hospitalName: hospitalName || 'Assigned Facility',
          verified: verified ?? true,
          facilityType,
          parentFacilityId,
          acceptsVoluntaryDonors
        };
        response.hospital_id = hospitalId;
      }
    }

    // Link Central Blood Bank facility context for admin / central_admin
    if (isAdminRole(profile.role)) {
      let centralId = profile.hospital_id || null;
      try {
        let query = db
          .from('hospitals')
          .select('id, name, verified, facility_type, accepts_voluntary_donors');
        query = centralId ? query.eq('id', centralId) : query.eq('facility_type', 'central_blood_bank').limit(1);
        const { data: centralBank } = await query.maybeSingle();
        if (centralBank) {
          response.hospital_id = centralBank.id;
          response.centralFacility = {
            id: centralBank.id,
            name: centralBank.name,
            facilityType: centralBank.facility_type || 'central_blood_bank',
            verified: Boolean(centralBank.verified),
            acceptsVoluntaryDonors: Boolean(centralBank.accepts_voluntary_donors)
          };
        }
      } catch {
        // Non-blocking fallback
      }
    }

    // Include pending hospital info if role is pending_staff
    if (profile.role === 'pending_staff' && profile.hospital_id) {
      const { data: hosp } = await db
        .from('hospitals')
        .select('id, name, verified, license_number, address')
        .eq('id', profile.hospital_id)
        .maybeSingle();

      response.pendingHospital = hosp || { id: profile.hospital_id };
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

/**
 * PUT /api/profiles/me/avatar
 * Update or reset authenticated user's profile avatar image (HTTPS URL or compact image data URL).
 */
export async function updateAvatar(req, res) {
  try {
    const userId = req.user.id;
    const { avatarUrl } = req.body || {};

    let cleanAvatar = null;
    if (avatarUrl !== null && avatarUrl !== undefined && String(avatarUrl).trim() !== '') {
      if (typeof avatarUrl !== 'string') {
        throw bad('avatarUrl must be a string or null.');
      }
      const trimmed = avatarUrl.trim();
      const isSafeDataImage = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
      const isHttpUrl = /^https?:\/\/.+/i.test(trimmed);
      if (!isSafeDataImage && !isHttpUrl) {
        throw bad('avatarUrl must be a valid image data URL (PNG, JPEG, WebP) or HTTP(S) URL.');
      }
      if (trimmed.length > 220000) {
        throw bad('Profile image is too large. Please choose a smaller image.');
      }
      cleanAvatar = trimmed;
    }

    const { data: updated, error } = await db
      .from('profiles')
      .update({ avatar_url: cleanAvatar })
      .eq('id', userId)
      .select('id, avatar_url')
      .maybeSingle();

    if (isMissingAvatarColumnError(error)) {
      return res.status(200).json({
        success: true,
        avatarUrl: cleanAvatar,
        persistedInDb: false,
        message: 'Profile avatar updated locally.'
      });
    }

    if (error) throw error;
    if (!updated) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    return res.status(200).json({
      success: true,
      avatarUrl: updated.avatar_url || null,
      persistedInDb: true,
      message: cleanAvatar ? 'Profile image updated.' : 'Profile image reset to default.'
    });
  } catch (error) {
    return handleProfileError(res, error, 'Unable to update profile image.');
  }
}
