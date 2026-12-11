/**
 * PulseLink Hospital Remote Registration & Administrative Approval Controller
 * 
 * Manages:
 * - Public self-registration for remote healthcare facilities (pending verification)
 * - Administrative listing of unverified facilities
 * - Atomic approval RPC execution (verifying facility, granting hospital_staff, seeding 8 blood types)
 * - Administrative rejection and cleanup
 */

import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { validateId } from '../routes/routeHelpers.js';
import { emitHospitalApproved } from '../services/socketService.js';
import { DEFAULT_OPERATING_HOURS, normalizeFacilityType, staffProfileRoleForFacility } from '../utils/roles.js';
import { normalizeE164Phone, STANDARD_BLOOD_TYPES } from './donorController.js';

export async function seedHospitalInventory(hospitalId) {
  const nowIso = new Date().toISOString();
  const componentRows = STANDARD_BLOOD_TYPES.map((bt) => ({
    hospital_id: hospitalId,
    blood_type: bt,
    blood_component: 'whole_blood',
    units_available: 0,
    last_updated: nowIso
  }));

  let { error } = await db
    .from('blood_inventory')
    .upsert(componentRows, { onConflict: 'hospital_id,blood_type,blood_component', ignoreDuplicates: true });

  if (error && (error.code === '42703' || error.code === '42P10')) {
    const legacyRows = STANDARD_BLOOD_TYPES.map((bt) => ({
      hospital_id: hospitalId,
      blood_type: bt,
      units_available: 0,
      last_updated: nowIso
    }));
    const retry = await db
      .from('blood_inventory')
      .upsert(legacyRows, { onConflict: 'hospital_id,blood_type', ignoreDuplicates: true });
    error = retry.error;
  }

  return { error };
}

// Haversine distance helper (Bahir Dar center: 11.5936 N, 37.3908 E)
const BAHIR_DAR_COORDS = { latitude: 11.5936, longitude: 37.3908 };

function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

// Coordinate parsing helper
function parseCoordinates(location) {
  if (!location) return { latitude: 11.5936, longitude: 37.3908 };
  if (typeof location === 'object' && location.coordinates) {
    return {
      longitude: location.coordinates[0],
      latitude: location.coordinates[1]
    };
  }
  if (typeof location === 'string') {
    const match = location.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) {
      return {
        longitude: parseFloat(match[1]),
        latitude: parseFloat(match[2])
      };
    }
  }
  return { latitude: 11.5936, longitude: 37.3908 };
}

/**
 * POST /api/hospitals/register-remote
 * Public remote healthcare facility registration
 */
export async function registerRemoteHospital(req, res) {
  try {
    const {
      hospitalName,
      licenseNumber,
      officialEmail,
      phone,
      address,
      latitude,
      longitude,
      adminFullName,
      adminEmail,
      adminPassword,
      facilityType: rawFacilityType,
      parentFacilityId,
      acceptsVoluntaryDonors,
      dailyDonorCapacity,
      operatingHours
    } = req.body || {};

    // Public onboarding allows registering as a mini_blood_bank or hospital (never central_blood_bank)
    const normalizedType = normalizeFacilityType(rawFacilityType, 'hospital');
    const facilityType = normalizedType === 'central_blood_bank' ? 'hospital' : normalizedType;
    if (rawFacilityType !== undefined && !['mini_blood_bank', 'hospital'].includes(String(rawFacilityType).trim().toLowerCase())) {
      return res.status(400).json({ error: "facilityType must be 'mini_blood_bank' or 'hospital'." });
    }

    let resolvedParentId = null;
    if (parentFacilityId) {
      try {
        validateId(parentFacilityId);
        resolvedParentId = parentFacilityId;
      } catch {
        return res.status(400).json({ error: 'parentFacilityId must be a valid UUID.' });
      }
    } else if (facilityType === 'mini_blood_bank') {
      try {
        const { data: centralBank } = await db
          .from('hospitals')
          .select('id')
          .eq('facility_type', 'central_blood_bank')
          .limit(1)
          .maybeSingle();
        resolvedParentId = centralBank?.id || null;
      } catch {
        resolvedParentId = null;
      }
    }

    const canCollectDonors = typeof acceptsVoluntaryDonors === 'boolean'
      ? acceptsVoluntaryDonors
      : facilityType === 'mini_blood_bank';
    const donorCapacity = Number.isInteger(Number(dailyDonorCapacity)) && Number(dailyDonorCapacity) >= 0
      ? Number(dailyDonorCapacity)
      : (facilityType === 'mini_blood_bank' ? 30 : 0);
    const hours = operatingHours && typeof operatingHours === 'object' && !Array.isArray(operatingHours)
      ? operatingHours
      : DEFAULT_OPERATING_HOURS;

    // 1. Validate required fields
    if (
      !hospitalName?.trim() ||
      !licenseNumber?.trim() ||
      !officialEmail?.trim() ||
      !phone?.trim() ||
      !adminFullName?.trim() ||
      !adminEmail?.trim() ||
      !adminPassword
    ) {
      return res.status(400).json({ error: 'All registration fields are required.' });
    }

    // 2. Validate coordinates within Ethiopian boundaries (lat 3°–15° N, lon 33°–48° E)
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < 3.0 ||
      lat > 15.0 ||
      lng < 33.0 ||
      lng > 48.0
    ) {
      return res.status(400).json({
        error: 'Coordinates must be located within Ethiopian territory (latitude 3° to 15° N, longitude 33° to 48° E).'
      });
    }

    // 3. Validate password strength and phone format
    if (adminPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    let cleanPhone;
    try {
      cleanPhone = normalizeE164Phone(phone);
    } catch (phoneErr) {
      return res.status(400).json({ error: phoneErr.message });
    }
    if (!cleanPhone) {
      return res.status(400).json({ error: 'Official facility contact phone is required.' });
    }

    // 4. Check for duplicate license number
    const { data: existingLicense, error: licErr } = await db
      .from('hospitals')
      .select('id')
      .eq('license_number', licenseNumber.trim())
      .maybeSingle();

    if (!licErr && existingLicense) {
      return res.status(400).json({ error: 'Hospital with this license number already exists.' });
    }

    // 5. Create representative account in Supabase Auth
    const { data: authData, error: authErr } = await db.auth.admin.createUser({
      email: adminEmail.trim().toLowerCase(),
      password: adminPassword,
      email_confirm: true,
      user_metadata: {
        full_name: adminFullName.trim(),
        role: 'pending_staff',
        phone_number: cleanPhone
      }
    });

    if (authErr) {
      const msg = authErr.message?.toLowerCase() || '';
      if (msg.includes('already') || msg.includes('exists') || authErr.status === 422) {
        return res.status(409).json({ error: 'An account with this email address already exists.' });
      }
      return res.status(400).json({ error: authErr.message || 'Unable to create administrator account.' });
    }

    const authUser = authData.user;

    // 6. Insert unverified facility record into public.hospitals
    const locationWkt = `SRID=4326;POINT(${lng} ${lat})`;
    const baseInsert = {
      name: hospitalName.trim(),
      license_number: licenseNumber.trim(),
      official_email: officialEmail.trim().toLowerCase(),
      contact_phone: cleanPhone,
      address: address ? address.trim() : 'Bahir Dar, Amhara, Ethiopia',
      verified: false,
      applicant_user_id: authUser.id,
      location: locationWkt
    };
    const hierarchyInsert = {
      ...baseInsert,
      facility_type: facilityType,
      parent_facility_id: resolvedParentId,
      accepts_voluntary_donors: canCollectDonors,
      daily_donor_capacity: donorCapacity,
      operating_hours: hours
    };

    let { data: hospital, error: hospErr } = await db
      .from('hospitals')
      .insert(hierarchyInsert)
      .select('id, name, license_number, verified, facility_type, parent_facility_id')
      .single();

    if (hospErr && hospErr.code === '42703') {
      const retry = await db
        .from('hospitals')
        .insert(baseInsert)
        .select('id, name, license_number, verified')
        .single();
      hospital = retry.data;
      hospErr = retry.error;
    }

    if (hospErr) {
      // Rollback auth user to avoid orphan accounts
      await db.auth.admin.deleteUser(authUser.id).catch(() => {});
      if (hospErr.code === '23505' || hospErr.message?.includes('license_number')) {
        return res.status(400).json({ error: 'Hospital with this license number already exists.' });
      }
      return res.status(500).json({ error: hospErr.message || 'Unable to record facility registration.' });
    }

    // 7. Upsert user profile with role 'pending_staff' and link to hospital
    const { error: profileErr } = await db
      .from('profiles')
      .upsert({
        id: authUser.id,
        full_name: adminFullName.trim(),
        phone_number: cleanPhone,
        role: 'pending_staff',
        hospital_id: hospital.id
      }, { onConflict: 'id' });

    if (profileErr) {
      await db.from('hospitals').delete().eq('id', hospital.id).catch(() => {});
      await db.auth.admin.deleteUser(authUser.id).catch(() => {});
      if (profileErr.code === '23505') {
        return res.status(409).json({ error: 'An account with this phone number already exists.' });
      }
      return res.status(500).json({ error: profileErr.message || 'Unable to assign pending facility profile.' });
    }

    return res.status(201).json({
      success: true,
      message: 'Registration submitted for verification.',
      hospitalId: hospital.id,
      facilityType: hospital.facility_type || facilityType,
      parentFacilityId: hospital.parent_facility_id || resolvedParentId
    });
  } catch (error) {
    console.error('[registerRemoteHospital] Internal Error:', error);
    return res.status(500).json({ error: 'An error occurred processing the facility registration.' });
  }
}

/**
 * GET /api/admin/pending-hospitals
 * Retrieve all pending unverified hospital registrations
 */
export async function getPendingHospitals(_req, res) {
  try {
    let { data: hospitals, error } = await db
      .from('hospitals')
      .select('id, name, license_number, official_email, contact_phone, address, verified, facility_type, parent_facility_id, accepts_voluntary_donors, daily_donor_capacity, created_at, applicant_user_id, location')
      .eq('verified', false)
      .order('created_at', { ascending: false });

    if (error && error.code === '42703') {
      const retry = await db
        .from('hospitals')
        .select('id, name, license_number, official_email, contact_phone, address, verified, created_at, applicant_user_id, location')
        .eq('verified', false)
        .order('created_at', { ascending: false });
      hospitals = retry.data;
      error = retry.error;
    }

    if (error) throw error;

    const hospitalItems = hospitals || [];
    const applicantIds = [...new Set(hospitalItems.map((h) => h.applicant_user_id).filter(Boolean))];

    // Fetch applicant profile details
    let profilesMap = new Map();
    if (applicantIds.length > 0) {
      const { data: profiles } = await db
        .from('profiles')
        .select('id, full_name, phone_number, role')
        .in('id', applicantIds);
      profilesMap = new Map((profiles || []).map((p) => [p.id, p]));
    }

    const formatted = hospitalItems.map((h) => {
      const coords = parseCoordinates(h.location);
      const distanceKm = calculateDistanceKm(
        BAHIR_DAR_COORDS.latitude,
        BAHIR_DAR_COORDS.longitude,
        coords.latitude,
        coords.longitude
      );
      const applicantProfile = profilesMap.get(h.applicant_user_id);

      return {
        id: h.id,
        name: h.name,
        facilityType: h.facility_type || 'hospital',
        parentFacilityId: h.parent_facility_id || null,
        acceptsVoluntaryDonors: Boolean(h.accepts_voluntary_donors),
        dailyDonorCapacity: h.daily_donor_capacity ?? 0,
        licenseNumber: h.license_number || 'MOH-PENDING',
        officialEmail: h.official_email || '—',
        contactPhone: h.contact_phone || '—',
        address: h.address || 'Bahir Dar Regional Transfusion Grid',
        submittedAt: h.created_at || new Date().toISOString(),
        verified: false,
        applicant: {
          userId: h.applicant_user_id,
          fullName: applicantProfile?.full_name || 'Hospital Representative',
          phone: applicantProfile?.phone_number || h.contact_phone || '—',
          role: applicantProfile?.role || 'pending_staff'
        },
        location: {
          latitude: coords.latitude,
          longitude: coords.longitude,
          distanceKm
        }
      };
    });

    return res.status(200).json(formatted);
  } catch (error) {
    console.error('[getPendingHospitals] Query Error:', error);
    return res.status(500).json({ error: 'Failed to retrieve pending hospital applications.' });
  }
}

/**
 * POST /api/admin/approve-hospital/:id
 * Approves hospital registration, marks verified, updates profile to hospital_staff,
 * and initializes 8 blood inventory rows.
 */
export async function approveHospital(req, res) {
  try {
    const { id } = req.params;
    validateId(id);

    // 1. Try atomic database RPC
    let rpcSucceeded = false;
    try {
      const { error: rpcError } = await db.rpc('approve_hospital_registration', {
        p_hospital_id: id,
        p_admin_id: req.user.id
      });
      if (!rpcError) {
        rpcSucceeded = true;
      }
    } catch {
      rpcSucceeded = false;
    }

    // 2. Direct fallback logic if RPC not deployed or encountered error
    if (!rpcSucceeded) {
      // Mark hospital verified
      await db
        .from('hospitals')
        .update({
          verified: true,
          approved_at: new Date().toISOString(),
          approved_by: req.user.id
        })
        .eq('id', id);

      // Find applicant user ID & facility type
      const { data: hosp } = await db
        .from('hospitals')
        .select('applicant_user_id, name, facility_type')
        .eq('id', id)
        .maybeSingle();

      const approvedRole = staffProfileRoleForFacility(hosp?.facility_type);
      const staffRoleLabel = hosp?.facility_type === 'mini_blood_bank' ? 'mini_bank_admin' : 'hospital_admin';

      let applicantUserId = hosp?.applicant_user_id;
      if (!applicantUserId) {
        const { data: prof } = await db
          .from('profiles')
          .select('id')
          .eq('hospital_id', id)
          .maybeSingle();
        applicantUserId = prof?.id;
      }

      if (applicantUserId) {
        // Upgrade profile to facility-appropriate role
        await db
          .from('profiles')
          .update({
            role: approvedRole,
            hospital_id: id
          })
          .eq('id', applicantUserId);

        // Assign staff link
        await db
          .from('hospital_staff')
          .upsert({
            user_id: applicantUserId,
            hospital_id: id,
            staff_role: staffRoleLabel
          }, { onConflict: 'user_id' });
      }

      // Initialize 8 standard blood types in blood_inventory
      await seedHospitalInventory(id);
    }

    // Retrieve hospital name and applicant for broadcast and auth sync
    const { data: updatedHospital } = await db
      .from('hospitals')
      .select('name, applicant_user_id, facility_type')
      .eq('id', id)
      .maybeSingle();

    const approvedRole = staffProfileRoleForFacility(updatedHospital?.facility_type);
    const staffRoleLabel = updatedHospital?.facility_type === 'mini_blood_bank' ? 'mini_bank_admin' : 'hospital_admin';

    if (updatedHospital?.applicant_user_id) {
      // Ensure role matches facility_type even if an older RPC (migration 011) ran
      try {
        await db.from('profiles').update({ role: approvedRole, hospital_id: id }).eq('id', updatedHospital.applicant_user_id);
        await db.from('hospital_staff').upsert({
          user_id: updatedHospital.applicant_user_id,
          hospital_id: id,
          staff_role: staffRoleLabel
        }, { onConflict: 'user_id' });
      } catch {}

      try {
        await db.auth.admin.updateUserById(updatedHospital.applicant_user_id, {
          user_metadata: { role: approvedRole, hospital_id: id }
        });
      } catch (err) {
        console.warn('[approveHospital] Non-blocking auth user metadata update failed:', err.message);
      }
    }

    emitHospitalApproved(id, {
      hospitalName: updatedHospital?.name || 'Healthcare Facility'
    });

    return res.status(200).json({
      success: true,
      message: 'Hospital approved and initialized successfully.',
      hospitalId: id
    });
  } catch (error) {
    console.error('[approveHospital] Error:', error);
    return res.status(error.status === 400 ? 400 : 500).json({
      error: error.status === 400 ? error.message : 'Unable to approve hospital registration.'
    });
  }
}

/**
 * POST /api/admin/reject-hospital/:id
 * Rejects application, unlinks applicant profile, and deletes pending hospital
 */
export async function rejectHospital(req, res) {
  try {
    const { id } = req.params;
    validateId(id);

    // Unlink any associated pending profiles and revert to donor
    await db
      .from('profiles')
      .update({ role: 'donor', hospital_id: null })
      .eq('hospital_id', id);

    // Delete unverified hospital
    const { error } = await db
      .from('hospitals')
      .delete()
      .eq('id', id)
      .eq('verified', false);

    if (error) throw error;

    return res.status(200).json({
      success: true,
      message: 'Hospital registration application has been rejected.'
    });
  } catch (error) {
    console.error('[rejectHospital] Error:', error);
    return res.status(error.status === 400 ? 400 : 500).json({
      error: error.status === 400 ? error.message : 'Unable to reject hospital registration.'
    });
  }
}
