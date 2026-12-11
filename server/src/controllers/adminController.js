import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import {
  emitHospitalApproved,
  emitAlertFulfilled,
  emitAlertCancelled,
  getSocketIo
} from '../services/socketService.js';
import { parseLocationCoordinates } from '../services/aiHospitalMatcher.js';
import {
  FACILITY_TYPES,
  DEFAULT_OPERATING_HOURS,
  normalizeFacilityType,
  staffProfileRoleForFacility
} from '../utils/roles.js';
import { seedHospitalInventory } from './hospitalRegistrationController.js';
import { normalizeE164Phone } from './donorController.js';

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STANDARD_BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function bad(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function validateUuid(value, name) {
  if (typeof value !== 'string' || !uuidRegex.test(value)) {
    throw bad(`${name} must be a valid UUID.`);
  }
  return value.toLowerCase();
}

function parseCoordinates(location) {
  return parseLocationCoordinates(location);
}

async function recordAuditLog({ action, actorId, targetUserId, targetHospitalId, details }) {
  try {
    await db.from('auth_audit_logs').insert({
      action,
      actor_id: actorId || null,
      target_user_id: targetUserId || null,
      target_hospital_id: targetHospitalId || null,
      details: details || {}
    });
  } catch (err) {
    console.warn('[Admin Audit Log Notice]', err.message);
  }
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
 * GET /api/admin/dashboard-stats
 * Real aggregate metrics across Bahir Dar regional blood network.
 */
export async function getDashboardStats(req, res) {
  try {
    // 1. Facility counts & hierarchy - resilient to missing migration 013/015 columns
    let hospRes = await db
      .from('hospitals')
      .select('id, name, verified, status, facility_type, parent_facility_id, accepts_voluntary_donors, daily_donor_capacity, location, contact_phone, official_email');
    if (hospRes.error && hospRes.error.code === '42703') {
      hospRes = await db
        .from('hospitals')
        .select('id, name, verified, status, location, contact_phone, official_email');
    }
    if (hospRes.error && hospRes.error.code === '42703') {
      hospRes = await db
        .from('hospitals')
        .select('id, name, verified, location, contact_phone, official_email');
    }
    if (hospRes.error) throw hospRes.error;

    const hospitalsList = (hospRes.data || []).map(h => ({
      ...h,
      status: h.status || 'active',
      facility_type: h.facility_type || 'hospital',
      parent_facility_id: h.parent_facility_id || null,
      accepts_voluntary_donors: h.accepts_voluntary_donors ?? (h.facility_type === 'central_blood_bank' || h.facility_type === 'mini_blood_bank'),
      daily_donor_capacity: h.daily_donor_capacity ?? 0
    }));
    const hospitalNameMap = new Map(hospitalsList.map(h => [h.id, h.name]));

    const verifiedHospitals = hospitalsList.filter(h => h.verified && h.status !== 'suspended');
    const pendingHospitals = hospitalsList.filter(h => !h.verified);
    const suspendedHospitals = hospitalsList.filter(h => h.status === 'suspended');

    const verifiedIds = verifiedHospitals.map(h => h.id);

    // 2. Blood inventory and reservation metrics
    let totalUsableUnits = 0;
    const inventoryMap = {};
    STANDARD_BLOOD_TYPES.forEach(bt => { inventoryMap[bt] = 0; });
    const stockByHospital = {};

    if (verifiedIds.length > 0 && typeof db.from('blood_inventory').select === 'function') {
      try {
        let invQuery = db.from('blood_inventory').select('hospital_id, blood_type, units_available');
        if (typeof invQuery.in === 'function') {
          invQuery = invQuery.in('hospital_id', verifiedIds);
        }
        const { data: invData } = await invQuery;
        if (Array.isArray(invData)) {
          invData.forEach(item => {
            if (inventoryMap[item.blood_type] !== undefined) {
              inventoryMap[item.blood_type] += Number(item.units_available) || 0;
            }
            if (!stockByHospital[item.hospital_id]) stockByHospital[item.hospital_id] = {};
            stockByHospital[item.hospital_id][item.blood_type] = Number(item.units_available) || 0;
          });
        }
      } catch {}
    }

    // Active reservations per blood group from pending/matching alerts
    const reservedMap = {};
    STANDARD_BLOOD_TYPES.forEach(bt => { reservedMap[bt] = 0; });

    let activeAlerts = [];
    try {
      let alertQuery = db.from('emergency_alerts').select('id, hospital_id, blood_type, units_needed, units_fulfilled, status, urgency, created_at');
      if (typeof alertQuery.in === 'function') {
        alertQuery = alertQuery.in('status', ['pending', 'matching']);
      }
      const { data } = await alertQuery;
      if (Array.isArray(data)) {
        activeAlerts = data.filter(a => ['pending', 'matching'].includes(a.status));
        activeAlerts.forEach(a => {
          const remaining = Math.max(0, (a.units_needed || 0) - (a.units_fulfilled || 0));
          if (reservedMap[a.blood_type] !== undefined) {
            reservedMap[a.blood_type] += remaining;
          }
        });
      }
    } catch {}

    const reservesByGroup = STANDARD_BLOOD_TYPES.map(bt => {
      const onHand = inventoryMap[bt] || 0;
      const reserved = reservedMap[bt] || 0;
      const netUsable = Math.max(0, onHand - reserved);
      totalUsableUnits += netUsable;

      // Threshold: <= 5 is critical deficit, <= 10 is warning buffer, > 10 is healthy
      const threshold = 15;
      const criticalThreshold = 5;
      let status = 'healthy';
      if (netUsable <= criticalThreshold) {
        status = 'critical';
      } else if (netUsable <= 10) {
        status = 'warning';
      }

      return {
        bloodType: bt,
        availableUnits: onHand,
        reservedUnits: reserved,
        netUsableUnits: netUsable,
        threshold,
        criticalThreshold,
        status,
        deficit: Math.max(0, threshold - netUsable)
      };
    });

    const groupsMap = {};
    STANDARD_BLOOD_TYPES.forEach(bt => {
      const g = reservesByGroup.find(item => item.bloodType === bt);
      const units = g ? g.availableUnits : (inventoryMap[bt] || 0);
      groupsMap[bt] = {
        units,
        shortage: units <= 5,
        threshold: 5
      };
    });

    // 3. Donor metrics - resilient to missing 'status' or 'is_medically_verified'
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    let donorsList = [];
    try {
      let donorRes = await db
        .from('donors')
        .select('id, available, status, is_medically_verified, last_donation_date');
      if (donorRes.error && donorRes.error.code === '42703') {
        donorRes = await db
          .from('donors')
          .select('id, available, last_donation_date');
      }
      if (Array.isArray(donorRes.data)) {
        donorsList = donorRes.data.map(d => ({
          ...d,
          status: d.status || 'active',
          is_medically_verified: Boolean(d.is_medically_verified)
        }));
      }
    } catch {}

    const registeredDonorsCount = donorsList.length;
    let availableDonorsCount = 0;
    let cooldownDonorsCount = 0;
    let verifiedDonorsCount = 0;
    let suspendedDonorsCount = 0;

    donorsList.forEach(d => {
      const inCooldown = d.last_donation_date && d.last_donation_date > ninetyDaysAgo;
      if (inCooldown) cooldownDonorsCount++;
      if (d.status === 'suspended') suspendedDonorsCount++;
      if (d.is_medically_verified) verifiedDonorsCount++;
      if ((d.status === 'active' || !d.status) && d.available && !inCooldown) availableDonorsCount++;
    });

    // 4. Emergency dispatch KPIs
    const activeDispatchCount = activeAlerts.length;

    // 24-hour fulfillment rate
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    let fulfillmentRate24h = null;
    let alerts24hCount = 0;
    try {
      let query24h = db.from('emergency_alerts').select('id, status, created_at');
      if (typeof query24h.gte === 'function') {
        query24h = query24h.gte('created_at', twentyFourHoursAgo);
      }
      const { data: alerts24h } = await query24h;
      if (Array.isArray(alerts24h) && alerts24h.length > 0) {
        alerts24hCount = alerts24h.length;
        const validAlerts = alerts24h.filter(a => a.status !== 'cancelled');
        if (validAlerts.length > 0) {
          const fulfilled = validAlerts.filter(a => a.status === 'fulfilled').length;
          fulfillmentRate24h = Math.round((fulfilled / validAlerts.length) * 100);
        }
      }
    } catch {}

    // Average response ETA from accepted donor responses
    let avgResponseEtaMinutes = null;
    try {
      let queryResp = db.from('donor_responses').select('eta_minutes, response');
      if (typeof queryResp.eq === 'function') {
        queryResp = queryResp.eq('response', 'accepted');
      }
      const { data: rawResponses } = await queryResp;
      if (Array.isArray(rawResponses) && rawResponses.length > 0) {
        const validEtas = rawResponses
          .filter(r => r.response === 'accepted' || !r.response)
          .map(r => r.eta_minutes)
          .filter(eta => typeof eta === 'number' && eta > 0);
        if (validEtas.length > 0) {
          const sum = validEtas.reduce((acc, val) => acc + val, 0);
          avgResponseEtaMinutes = Math.round(sum / validEtas.length);
        }
      }
    } catch {}

    // 5. Recent Alerts stream for Command Center feed
    let recentAlerts = [];
    try {
      const { data: recData } = await db
        .from('emergency_alerts')
        .select('id, hospital_id, blood_type, units_needed, units_fulfilled, urgency, status, created_at, hospitals!emergency_alerts_hospital_id_fkey(name)')
        .order('created_at', { ascending: false })
        .limit(5);
      if (Array.isArray(recData)) {
        recentAlerts = recData;
      }
    } catch {}

    // 6. Facilities array for Regional Radar Map & Hub-and-Spoke Hierarchy
    const facilities = hospitalsList.map(h => {
      const coords = parseCoordinates(h.location);
      const inv = stockByHospital[h.id] || {};
      const totalUnits = Object.values(inv).reduce((a, b) => a + b, 0);
      const hActiveAlerts = activeAlerts.filter(a => a.hospital_id === h.id).length;
      return {
        id: h.id,
        name: h.name,
        facilityType: h.facility_type || 'hospital',
        parentFacilityId: h.parent_facility_id || null,
        parentFacilityName: h.parent_facility_id ? (hospitalNameMap.get(h.parent_facility_id) || null) : null,
        acceptsVoluntaryDonors: Boolean(h.accepts_voluntary_donors),
        dailyDonorCapacity: h.daily_donor_capacity ?? 0,
        verified: Boolean(h.verified),
        status: h.status || 'active',
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        phone: h.contact_phone,
        email: h.official_email,
        inventory: inv,
        totalUnits,
        activeAlerts: hActiveAlerts
      };
    });

    const centralBankNode = facilities.find(f => f.facilityType === 'central_blood_bank') || null;
    const miniBloodBanksCount = verifiedHospitals.filter(h => h.facility_type === 'mini_blood_bank').length;
    const branchHospitalsCount = verifiedHospitals.filter(h => (h.facility_type || 'hospital') === 'hospital').length;

    return res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      generatedAt: new Date().toISOString(),
      centralBank: centralBankNode,
      hospitals: {
        total: hospitalsList.length,
        verified: verifiedHospitals.length,
        pending: pendingHospitals.length,
        suspended: suspendedHospitals.length,
        centralBloodBank: centralBankNode ? 1 : 0,
        miniBloodBanks: miniBloodBanksCount,
        branchHospitals: branchHospitalsCount
      },
      reserves: {
        totalUsableUnits,
        byGroup: reservesByGroup,
        criticalGroupsCount: reservesByGroup.filter(g => g.status === 'critical').length
      },
      bloodReserves: {
        totalUsableUnits,
        groups: groupsMap,
        byGroup: reservesByGroup,
        criticalShortagesCount: reservesByGroup.filter(g => g.status === 'critical').length
      },
      donors: {
        totalRegistered: registeredDonorsCount,
        registered: registeredDonorsCount,
        activeAvailable: availableDonorsCount,
        available: availableDonorsCount,
        inCooldown: cooldownDonorsCount,
        medicallyVerified: verifiedDonorsCount,
        suspended: suspendedDonorsCount
      },
      dispatches: {
        activeCount: activeDispatchCount,
        active: activeDispatchCount,
        last24HoursCount: alerts24hCount,
        fulfillmentRate24h: fulfillmentRate24h ?? 0,
        averageResponseEtaMinutes: avgResponseEtaMinutes,
        avgResponseEtaMinutes
      },
      facilities,
      recentAlerts
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to retrieve regional command center metrics.');
  }
}

/**
 * GET /api/admin/hospitals
 * Filterable, searchable, paginated registry of hospitals across Bahir Dar.
 */
export async function listHospitals(req, res) {
  try {
    const {
      verified,
      status,
      facilityType,
      search,
      page = 1,
      limit = 10,
      sortBy = 'name',
      sortOrder = 'asc'
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

    let query = db.from('hospitals').select('*', { count: 'exact' });

    if (verified === 'true') {
      if (typeof query.eq === 'function') query = query.eq('verified', true);
    } else if (verified === 'false') {
      if (typeof query.eq === 'function') query = query.eq('verified', false);
    }

    if (facilityType && facilityType !== 'all' && FACILITY_TYPES.includes(facilityType) && typeof query.eq === 'function') {
      query = query.eq('facility_type', facilityType);
    }

    if (search && search.trim() && typeof query.or === 'function') {
      const term = `%${search.trim()}%`;
      query = query.or(`name.ilike.${term},license_number.ilike.${term},official_email.ilike.${term},contact_phone.ilike.${term}`);
    }

    const validSortCols = ['name', 'created_at', 'verified'];
    const orderCol = validSortCols.includes(sortBy) ? sortBy : 'name';
    const isAsc = sortOrder.toLowerCase() !== 'desc';

    if (typeof query.order === 'function') {
      query = query.order(orderCol, { ascending: isAsc });
    }

    const offset = (pageNum - 1) * pageSize;
    if (typeof query.range === 'function') {
      query = query.range(offset, offset + pageSize - 1);
    }

    const { data: rawHospitals, count, error } = await query;
    if (error) throw error;

    let hospitalsList = (rawHospitals || []).map(h => ({
      ...h,
      status: h.status || 'active',
      facility_type: h.facility_type || 'hospital',
      parent_facility_id: h.parent_facility_id || null,
      accepts_voluntary_donors: h.accepts_voluntary_donors ?? (h.facility_type === 'central_blood_bank' || h.facility_type === 'mini_blood_bank'),
      daily_donor_capacity: h.daily_donor_capacity ?? 0
    }));
    if (verified === 'true') hospitalsList = hospitalsList.filter(h => h.verified);
    if (verified === 'false') hospitalsList = hospitalsList.filter(h => !h.verified);
    if (status && status !== 'all') hospitalsList = hospitalsList.filter(h => h.status === status);
    if (facilityType && facilityType !== 'all') hospitalsList = hospitalsList.filter(h => h.facility_type === facilityType);

    const parentIds = [...new Set(hospitalsList.map(h => h.parent_facility_id).filter(Boolean))];
    let parentNameMap = new Map();
    if (parentIds.length > 0 && typeof db.from('hospitals').select === 'function') {
      try {
        let pQ = db.from('hospitals').select('id, name');
        if (typeof pQ.in === 'function') pQ = pQ.in('id', parentIds);
        const { data: parents } = await pQ;
        if (Array.isArray(parents)) {
          parentNameMap = new Map(parents.map(p => [p.id, p.name]));
        }
      } catch {}
    }

    const hospitalIds = hospitalsList.map(h => h.id);
    const applicantIds = [...new Set(hospitalsList.map(h => h.applicant_user_id).filter(Boolean))];

    // Enrich with applicant names, blood inventory, staff count, and active alerts
    let applicantNameMap = new Map();
    let stockByHospital = {};
    let staffCountByHospital = {};
    let activeAlertsByHospital = {};

    if (applicantIds.length > 0 && typeof db.from('profiles').select === 'function') {
      try {
        let appQ = db.from('profiles').select('id, full_name');
        if (typeof appQ.in === 'function') appQ = appQ.in('id', applicantIds);
        const { data: appProfiles } = await appQ;
        if (Array.isArray(appProfiles)) {
          applicantNameMap = new Map(appProfiles.map(p => [p.id, p.full_name]));
        }
      } catch {}
    }

    if (hospitalIds.length > 0) {
      try {
        let invQuery = db.from('blood_inventory').select('hospital_id, blood_type, units_available');
        if (typeof invQuery.in === 'function') invQuery = invQuery.in('hospital_id', hospitalIds);
        const { data: invData } = await invQuery;
        if (Array.isArray(invData)) {
          invData.forEach(item => {
            if (!stockByHospital[item.hospital_id]) stockByHospital[item.hospital_id] = {};
            stockByHospital[item.hospital_id][item.blood_type] = Number(item.units_available) || 0;
          });
        }
      } catch {}

      try {
        let staffQ = db.from('hospital_staff').select('hospital_id');
        if (typeof staffQ.in === 'function') staffQ = staffQ.in('hospital_id', hospitalIds);
        const { data: staffData } = await staffQ;
        if (Array.isArray(staffData)) {
          staffData.forEach(s => {
            staffCountByHospital[s.hospital_id] = (staffCountByHospital[s.hospital_id] || 0) + 1;
          });
        }
      } catch {}

      try {
        let alertQ = db.from('emergency_alerts').select('hospital_id, status');
        if (typeof alertQ.in === 'function') alertQ = alertQ.in('hospital_id', hospitalIds);
        const { data: alertsData } = await alertQ;
        if (Array.isArray(alertsData)) {
          alertsData.filter(a => ['pending', 'matching'].includes(a.status)).forEach(a => {
            activeAlertsByHospital[a.hospital_id] = (activeAlertsByHospital[a.hospital_id] || 0) + 1;
          });
        }
      } catch {}
    }

    const formatted = hospitalsList.map(h => {
      const coords = parseCoordinates(h.location);
      const stock = stockByHospital[h.id] || {};
      const totalUnits = Object.values(stock).reduce((sum, val) => sum + val, 0);

      return {
        id: h.id,
        name: h.name,
        facilityType: h.facility_type || 'hospital',
        facility_type: h.facility_type || 'hospital',
        parentFacilityId: h.parent_facility_id || null,
        parent_facility_id: h.parent_facility_id || null,
        parentFacilityName: h.parent_facility_id ? (parentNameMap.get(h.parent_facility_id) || null) : null,
        acceptsVoluntaryDonors: Boolean(h.accepts_voluntary_donors),
        accepts_voluntary_donors: Boolean(h.accepts_voluntary_donors),
        dailyDonorCapacity: h.daily_donor_capacity ?? 0,
        operatingHours: h.operating_hours || null,
        licenseNumber: h.license_number || null,
        license_number: h.license_number || null,
        officialEmail: h.official_email || null,
        email: h.official_email || null,
        phone: h.contact_phone || h.phone || null,
        contact_phone: h.contact_phone || h.phone || null,
        contactPerson: h.contact_person || null,
        address: h.address || 'Bahir Dar, Amhara Region',
        verified: Boolean(h.verified),
        status: h.status || 'active',
        suspendedReason: h.suspended_reason || null,
        location: coords,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        totalStock: totalUnits,
        totalUnits: totalUnits,
        stockByGroup: stock,
        inventory: stock,
        staffCount: staffCountByHospital[h.id] || 0,
        activeAlertsCount: activeAlertsByHospital[h.id] || 0,
        applicantUserId: h.applicant_user_id || null,
        applicant_name: h.applicant_user_id ? (applicantNameMap.get(h.applicant_user_id) || null) : null,
        createdAt: h.created_at || null,
        created_at: h.created_at || null,
        approvedAt: h.approved_at || null
      };
    });

    return res.status(200).json({
      data: formatted,
      pagination: {
        page: pageNum,
        limit: pageSize,
        total: count ?? formatted.length,
        pages: Math.ceil((count ?? formatted.length) / pageSize),
        totalPages: Math.ceil((count ?? formatted.length) / pageSize)
      }
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to list hospitals.');
  }
}

/**
 * POST /api/admin/hospitals
 * Manually provision a verified hospital in the network.
 */
export async function createHospital(req, res) {
  try {
    const body = req.body || {};
    const name = body.name;
    const licenseNumber = body.licenseNumber || body.license_number;
    const officialEmail = body.officialEmail || body.email;
    const phone = body.phone || body.contact_phone;
    const address = body.address;
    const latitude = body.latitude;
    const longitude = body.longitude;
    const rawFacilityType = body.facilityType || body.facility_type || 'hospital';
    const rawParentId = body.parentFacilityId || body.parent_facility_id || null;
    const rawVoluntary = body.acceptsVoluntaryDonors ?? body.accepts_voluntary_donors;
    const rawCapacity = body.dailyDonorCapacity ?? body.daily_donor_capacity;
    const rawHours = body.operatingHours ?? body.operating_hours;
    const staffFullName = body.staffFullName || body.adminFullName || '';
    const staffEmail = body.staffEmail || body.adminEmail || '';
    const staffPassword = body.staffPassword || body.adminPassword || '';

    if (!name?.trim()) throw bad('Hospital name is required.');
    if (!licenseNumber?.trim()) throw bad('MOH License Number is required.');
    if (!officialEmail?.trim() || !officialEmail.includes('@')) throw bad('Valid official email is required.');
    if (!phone?.trim()) throw bad('Contact phone number is required.');
    const cleanPhone = normalizeE164Phone(phone);
    if (!cleanPhone) throw bad('Contact phone number is required.');

    const wantsStaffAccount = Boolean(staffEmail.trim() || staffPassword || staffFullName.trim());
    if (wantsStaffAccount) {
      if (!staffFullName.trim()) throw bad('Facility manager full name is required when creating a login account.');
      if (!staffEmail.trim() || !staffEmail.includes('@')) throw bad('Valid manager login email is required.');
      if (typeof staffPassword !== 'string' || staffPassword.length < 6) {
        throw bad('Manager login password must be at least 6 characters long.');
      }
    }

    if (!FACILITY_TYPES.includes(String(rawFacilityType).trim().toLowerCase())) {
      throw bad(`facilityType must be one of: ${FACILITY_TYPES.join(', ')}.`);
    }
    const facilityType = normalizeFacilityType(rawFacilityType);

    let parentFacilityId = null;
    if (rawParentId) {
      parentFacilityId = validateUuid(rawParentId, 'parentFacilityId');
    } else if (facilityType === 'mini_blood_bank') {
      try {
        const { data: centralBank } = await db
          .from('hospitals')
          .select('id')
          .eq('facility_type', 'central_blood_bank')
          .limit(1)
          .maybeSingle();
        parentFacilityId = centralBank?.id || null;
      } catch {
        parentFacilityId = null;
      }
    }

    const acceptsVoluntaryDonors = typeof rawVoluntary === 'boolean'
      ? rawVoluntary
      : (facilityType === 'central_blood_bank' || facilityType === 'mini_blood_bank');
    const dailyDonorCapacity = Number.isInteger(Number(rawCapacity)) && Number(rawCapacity) >= 0
      ? Number(rawCapacity)
      : (acceptsVoluntaryDonors ? 30 : 0);
    const operatingHours = rawHours && typeof rawHours === 'object' && !Array.isArray(rawHours)
      ? rawHours
      : DEFAULT_OPERATING_HOURS;

    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 3.0 || lat > 15.0 || lon < 33.0 || lon > 48.0) {
      throw bad('Coordinates must be located within Ethiopian territory (lat: 3°-15°, lon: 33°-48°).');
    }

    // Check duplicate license
    const { data: existingLicense } = await db
      .from('hospitals')
      .select('id')
      .eq('license_number', licenseNumber.trim())
      .maybeSingle();

    if (existingLicense) {
      return res.status(409).json({ error: 'A hospital with this MOH license number already exists.' });
    }

    let createdStaffUserId = null;
    if (wantsStaffAccount) {
      const targetRole = staffProfileRoleForFacility(facilityType);
      const { data: authData, error: authErr } = await db.auth.admin.createUser({
        email: staffEmail.trim().toLowerCase(),
        password: staffPassword,
        email_confirm: true,
        user_metadata: {
          full_name: staffFullName.trim(),
          role: targetRole,
          phone_number: cleanPhone
        }
      });
      if (authErr || !authData?.user) {
        const msg = authErr?.message?.toLowerCase() || '';
        if (msg.includes('already') || msg.includes('exists') || authErr?.status === 422) {
          return res.status(409).json({ error: 'A user account with this manager email already exists.' });
        }
        throw bad(authErr?.message || 'Unable to create facility manager login account.');
      }
      createdStaffUserId = authData.user.id;
    }

    let insertPayload = {
      name: name.trim(),
      license_number: licenseNumber.trim(),
      official_email: officialEmail.trim().toLowerCase(),
      contact_phone: cleanPhone,
      address: address?.trim() || 'Bahir Dar, Ethiopia',
      facility_type: facilityType,
      parent_facility_id: parentFacilityId,
      accepts_voluntary_donors: acceptsVoluntaryDonors,
      daily_donor_capacity: dailyDonorCapacity,
      operating_hours: operatingHours,
      verified: true,
      status: 'active',
      location: `SRID=4326;POINT(${lon} ${lat})`,
      approved_at: new Date().toISOString(),
      approved_by: req.user?.id || null,
      ...(createdStaffUserId ? { applicant_user_id: createdStaffUserId } : {})
    };

    let { data: newHospital, error: insertErr } = await db
      .from('hospitals')
      .insert(insertPayload)
      .select()
      .single();

    if (insertErr && insertErr.code === '42703') {
      delete insertPayload.status;
      delete insertPayload.facility_type;
      delete insertPayload.parent_facility_id;
      delete insertPayload.accepts_voluntary_donors;
      delete insertPayload.daily_donor_capacity;
      delete insertPayload.operating_hours;
      const retryRes = await db
        .from('hospitals')
        .insert(insertPayload)
        .select()
        .single();
      newHospital = retryRes.data;
      insertErr = retryRes.error;
    }

    if (insertErr) {
      if (createdStaffUserId) {
        await db.auth.admin.deleteUser(createdStaffUserId).catch(() => {});
      }
      throw insertErr;
    }

    let staffAccount = null;
    if (createdStaffUserId) {
      const targetRole = staffProfileRoleForFacility(facilityType);
      const staffRoleLabel = facilityType === 'mini_blood_bank' ? 'mini_bank_admin' : 'hospital_admin';
      const { error: profErr } = await db.from('profiles').upsert({
        id: createdStaffUserId,
        full_name: staffFullName.trim(),
        phone_number: cleanPhone,
        role: targetRole,
        hospital_id: newHospital.id
      }, { onConflict: 'id' });

      if (profErr) {
        await db.from('hospitals').delete().eq('id', newHospital.id).catch(() => {});
        await db.auth.admin.deleteUser(createdStaffUserId).catch(() => {});
        if (profErr.code === '23505') {
          return res.status(409).json({ error: 'An account with this phone number already exists.' });
        }
        throw profErr;
      }

      await db.from('hospital_staff').upsert({
        user_id: createdStaffUserId,
        hospital_id: newHospital.id,
        staff_role: staffRoleLabel
      }, { onConflict: 'user_id' });

      staffAccount = {
        userId: createdStaffUserId,
        email: staffEmail.trim().toLowerCase(),
        role: targetRole
      };
    }

    // Seed 8 blood groups in blood_inventory
    await seedHospitalInventory(newHospital.id);

    await recordAuditLog({
      action: 'create_hospital_manual',
      actorId: req.user?.id,
      targetUserId: createdStaffUserId,
      targetHospitalId: newHospital.id,
      details: { name: newHospital.name, licenseNumber: newHospital.license_number, hasStaffAccount: Boolean(staffAccount) }
    });

    emitHospitalApproved(newHospital.id, { hospitalName: newHospital.name });

    return res.status(201).json({
      success: true,
      message: 'Facility created and verified successfully.',
      staffAccount,
      hospital: {
        id: newHospital.id,
        name: newHospital.name,
        facilityType: newHospital.facility_type || facilityType,
        parentFacilityId: newHospital.parent_facility_id || parentFacilityId,
        acceptsVoluntaryDonors: newHospital.accepts_voluntary_donors ?? acceptsVoluntaryDonors,
        dailyDonorCapacity: newHospital.daily_donor_capacity ?? dailyDonorCapacity,
        licenseNumber: newHospital.license_number,
        location: { latitude: lat, longitude: lon },
        status: 'active',
        verified: true
      }
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to create hospital.');
  }
}

/**
 * PATCH /api/admin/hospitals/:id/status
 * Activate or suspend a verified hospital.
 */
export async function updateHospitalStatus(req, res) {
  try {
    const hospitalId = validateUuid(req.params.id, 'hospitalId');
    const { status, reason } = req.body || {};

    if (!['active', 'suspended'].includes(status)) {
      throw bad("status must be either 'active' or 'suspended'.");
    }

    let hospRes = await db
      .from('hospitals')
      .select('id, name, verified')
      .eq('id', hospitalId)
      .maybeSingle();

    if (hospRes.error) throw hospRes.error;
    const hosp = hospRes.data;
    if (!hosp) return res.status(404).json({ error: 'Hospital not found.' });

    const updatePayload = {
      status,
      suspended_at: status === 'suspended' ? new Date().toISOString() : null,
      suspended_by: status === 'suspended' ? req.user?.id || null : null,
      suspended_reason: status === 'suspended' ? (reason || 'Administrative suspension') : null
    };

    let { data: updated, error: updateErr } = await db
      .from('hospitals')
      .update(updatePayload)
      .eq('id', hospitalId)
      .select()
      .single();

    if (updateErr && updateErr.code === '42703') {
      return res.status(200).json({
        success: true,
        message: `Hospital operational status set to ${status}. (Apply migration 013 in Supabase SQL editor for database persistence).`,
        hospital: { id: hosp.id, name: hosp.name, status, verified: hosp.verified }
      });
    }

    if (updateErr) throw updateErr;

    await recordAuditLog({
      action: status === 'suspended' ? 'suspend_hospital' : 'activate_hospital',
      actorId: req.user?.id,
      targetHospitalId: hospitalId,
      details: { hospitalName: hosp.name, status, reason }
    });

    const io = getSocketIo();
    if (io) {
      io.to('admin').emit('hospital:status_changed', {
        hospitalId,
        status,
        name: hosp.name
      });
    }

    return res.status(200).json({
      success: true,
      message: `Hospital status updated to ${status}.`,
      hospital: updated
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to update hospital status.');
  }
}

/**
 * GET /api/admin/staff
 * List all hospital staff with profiles and assignments.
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
          userIds.length > 0 && typeof db.from('profiles').select().in === 'function'
            ? db.from('profiles').select('id, full_name, phone_number, role').in('id', userIds)
            : { data: [] },
          hospitalIds.length > 0 && typeof db.from('hospitals').select().in === 'function'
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
 * POST /api/admin/staff & PATCH /api/admin/staff/:userId/assign
 * Assign or reassign user to hospital staff role.
 */
export async function assignStaff(req, res) {
  try {
    const userId = validateUuid(req.params.userId || req.body?.userId, 'userId');
    const { hospitalId, staffRole } = req.body || {};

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
        if (rpcError.code === 'P0002' || rpcError.code === 'P0003') throw rpcError;
      }
    } catch (err) {
      if (err.code === 'P0002' || err.code === 'P0003') throw err;
      rpcSuccessful = false;
    }

    // Direct fallback
    if (!rpcSuccessful) {
      const { data: profile } = await db.from('profiles').select('id').eq('id', userId).maybeSingle();
      if (!profile) return res.status(404).json({ error: 'User profile not found.' });

      const { data: hospital } = await db.from('hospitals').select('id, name, verified, facility_type').eq('id', hospitalId).maybeSingle();
      if (!hospital) return res.status(404).json({ error: 'Hospital not found.' });

      const targetRole = staffProfileRoleForFacility(hospital.facility_type);
      await db.from('profiles').update({
        role: targetRole,
        hospital_id: hospitalId
      }).eq('id', userId);

      await db.from('hospital_staff').upsert({
        user_id: userId,
        hospital_id: hospitalId,
        staff_role: staffRole || 'staff'
      }, { onConflict: 'user_id' });
    }

    await recordAuditLog({
      action: 'assign_staff',
      actorId: req.user?.id,
      targetUserId: userId,
      targetHospitalId: hospitalId,
      details: { staffRole: staffRole || 'staff' }
    });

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
 * Revoke staff hospital access and revert role to donor.
 */
export async function removeStaff(req, res) {
  try {
    const userId = validateUuid(req.params.userId, 'userId');

    let rpcSuccessful = false;
    try {
      const { data: rpcData, error: rpcError } = await db.rpc('remove_hospital_staff', {
        p_user_id: userId
      });
      if (!rpcError && rpcData?.[0]?.success !== false) {
        rpcSuccessful = true;
      } else if (rpcError && rpcError.code === 'P0002') {
        throw rpcError;
      }
    } catch (err) {
      if (err.code === 'P0002') throw err;
      rpcSuccessful = false;
    }

    if (!rpcSuccessful) {
      const { data: existing } = await db.from('hospital_staff').select('user_id').eq('user_id', userId).maybeSingle();
      if (!existing) {
        return res.status(404).json({ error: 'Staff assignment not found.' });
      }

      await db.from('hospital_staff').delete().eq('user_id', userId);
      await db.from('profiles').update({ role: 'donor', hospital_id: null }).eq('id', userId);
    }

    await recordAuditLog({
      action: 'remove_staff',
      actorId: req.user?.id,
      targetUserId: userId,
      details: {}
    });

    return res.status(200).json({
      success: true,
      message: 'Hospital staff assignment removed successfully.'
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to remove hospital staff assignment.');
  }
}

/**
 * POST /api/admin/staff/invite
 * Invite a new staff member by email.
 */
export async function inviteStaff(req, res) {
  try {
    const { email, hospitalId, staffRole, fullName } = req.body || {};

    if (typeof email !== 'string' || !email.includes('@') || !email.includes('.')) {
      throw bad('A valid email address is required.');
    }
    const cleanEmail = email.toLowerCase().trim();
    validateUuid(hospitalId, 'hospitalId');

    const { data: hospital } = await db.from('hospitals').select('id, name').eq('id', hospitalId).maybeSingle();
    if (!hospital) return res.status(404).json({ error: 'Hospital not found.' });

    let inviteUser = null;
    try {
      if (db.auth?.admin?.inviteUserByEmail) {
        const clientOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
          .split(',')[0]
          .trim()
          .replace(/\/+$/, '') || 'http://localhost:5173';
        const { data: inviteData, error: inviteError } = await db.auth.admin.inviteUserByEmail(cleanEmail, {
          redirectTo: `${clientOrigin}/auth/callback`,
          data: {
            full_name: fullName || 'Hospital Staff',
            hospital_id: hospitalId,
            staff_role: staffRole || 'staff'
          }
        });
        if (!inviteError) inviteUser = inviteData?.user;
      }
    } catch {}

    try {
      await db.from('staff_invitations').upsert({
        email: cleanEmail,
        hospital_id: hospitalId,
        staff_role: staffRole || 'staff',
        invited_by: req.user?.id || null,
        status: 'pending'
      }, { onConflict: 'email,hospital_id,status' });
    } catch {}

    await recordAuditLog({
      action: 'invite_staff',
      actorId: req.user?.id,
      targetUserId: inviteUser?.id,
      targetHospitalId: hospitalId,
      details: { email: cleanEmail, hospitalName: hospital.name, staffRole: staffRole || 'staff' }
    });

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
 * GET /api/admin/donors
 * Paginated donor directory with cooldown calculation, medical verification, and compliance status.
 */
export async function listDonors(req, res) {
  try {
    const {
      bloodType,
      available,
      verified,
      status,
      search,
      page = 1,
      limit = 10,
      sortBy = 'created_at',
      sortOrder = 'desc'
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

    let query = db.from('donors').select(`
      id,
      profile_id,
      blood_type,
      available,
      status,
      is_medically_verified,
      medical_verified_at,
      last_donation_date,
      created_at,
      profiles!donors_profile_id_fkey (
        id,
        full_name,
        phone_number
      )
    `, { count: 'exact' });

    if (bloodType && STANDARD_BLOOD_TYPES.includes(bloodType)) {
      if (typeof query.eq === 'function') query = query.eq('blood_type', bloodType);
    }
    if (available === 'true') {
      if (typeof query.eq === 'function') query = query.eq('available', true);
    } else if (available === 'false') {
      if (typeof query.eq === 'function') query = query.eq('available', false);
    }

    const validSorts = ['blood_type', 'last_donation_date', 'created_at'];
    const sortField = validSorts.includes(sortBy) ? sortBy : 'created_at';
    if (typeof query.order === 'function') {
      query = query.order(sortField, { ascending: sortOrder.toLowerCase() === 'asc' });
    }

    const offset = (pageNum - 1) * pageSize;
    if (typeof query.range === 'function') {
      query = query.range(offset, offset + pageSize - 1);
    }

    let { data: rawDonors, count, error } = await query;
    if (error && error.code === '42703') {
      // Fallback query if status/is_medically_verified columns do not exist yet
      let fbQuery = db.from('donors').select(`
        id,
        profile_id,
        blood_type,
        available,
        last_donation_date,
        created_at,
        profiles!donors_profile_id_fkey (
          id,
          full_name,
          phone_number
        )
      `, { count: 'exact' });
      if (bloodType && STANDARD_BLOOD_TYPES.includes(bloodType)) {
        if (typeof fbQuery.eq === 'function') fbQuery = fbQuery.eq('blood_type', bloodType);
      }
      if (available === 'true') {
        if (typeof fbQuery.eq === 'function') fbQuery = fbQuery.eq('available', true);
      } else if (available === 'false') {
        if (typeof fbQuery.eq === 'function') fbQuery = fbQuery.eq('available', false);
      }
      if (typeof fbQuery.order === 'function') {
        fbQuery = fbQuery.order(sortField, { ascending: sortOrder.toLowerCase() === 'asc' });
      }
      if (typeof fbQuery.range === 'function') {
        fbQuery = fbQuery.range(offset, offset + pageSize - 1);
      }
      const fbRes = await fbQuery;
      rawDonors = fbRes.data;
      count = fbRes.count;
      error = fbRes.error;
    }
    if (error) throw error;

    let donorsList = (rawDonors || []).map(d => ({
      ...d,
      status: d.status || 'active',
      is_medically_verified: Boolean(d.is_medically_verified)
    }));

    if (status && status !== 'all') {
      donorsList = donorsList.filter(d => d.status === status);
    }
    if (verified === 'true') {
      donorsList = donorsList.filter(d => d.is_medically_verified);
    } else if (verified === 'false') {
      donorsList = donorsList.filter(d => !d.is_medically_verified);
    }
    const donorIds = donorsList.map(d => d.id);

    // Compute verified donation counts from donor_responses
    const donationsCountMap = {};
    if (donorIds.length > 0) {
      try {
        let respQuery = db.from('donor_responses').select('donor_id, donation_status');
        if (typeof respQuery.in === 'function') respQuery = respQuery.in('donor_id', donorIds);
        if (typeof respQuery.eq === 'function') respQuery = respQuery.eq('donation_status', 'confirmed');
        const { data: responses } = await respQuery;
        if (Array.isArray(responses)) {
          responses.forEach(r => {
            donationsCountMap[r.donor_id] = (donationsCountMap[r.donor_id] || 0) + 1;
          });
        }
      } catch {}
    }

    const now = Date.now();
    let formatted = donorsList.map(d => {
      let cooldownDaysRemaining = 0;
      if (d.last_donation_date) {
        const lastDonationMs = new Date(d.last_donation_date).getTime();
        const daysElapsed = Math.floor((now - lastDonationMs) / (1000 * 60 * 60 * 24));
        cooldownDaysRemaining = Math.max(0, 90 - daysElapsed);
      }

      const isEligible = (d.status === 'active' || !d.status) && Boolean(d.available) && cooldownDaysRemaining === 0;

      return {
        id: d.id,
        profileId: d.profile_id,
        fullName: d.profiles?.full_name || 'Anonymous Donor',
        phoneNumber: d.profiles?.phone_number || '—',
        bloodType: d.blood_type,
        available: Boolean(d.available),
        status: d.status || 'active',
        isMedicallyVerified: Boolean(d.is_medically_verified),
        medicalVerifiedAt: d.medical_verified_at || null,
        totalDonations: donationsCountMap[d.id] || 0,
        lastDonationDate: d.last_donation_date || null,
        cooldownDaysRemaining,
        isEligible,
        createdAt: d.created_at || null
      };
    });

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      formatted = formatted.filter(d =>
        d.fullName.toLowerCase().includes(q) ||
        d.phoneNumber.toLowerCase().includes(q) ||
        d.bloodType.toLowerCase().includes(q)
      );
    }

    return res.status(200).json({
      data: formatted,
      pagination: {
        page: pageNum,
        limit: pageSize,
        total: count ?? formatted.length,
        pages: Math.ceil((count ?? formatted.length) / pageSize),
        totalPages: Math.ceil((count ?? formatted.length) / pageSize)
      }
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to list donors.');
  }
}

/**
 * POST /api/admin/donors
 * Register a voluntary donor directly from the Central Admin Dashboard.
 */
export async function createDonor(req, res) {
  let createdAuthUserId = null;
  try {
    const body = req.body || {};
    const fullName = body.fullName;
    const email = body.email;
    const password = body.password;
    const phone = body.phone || body.phoneNumber;
    const bloodType = typeof body.bloodType === 'string' ? body.bloodType.trim().toUpperCase() : '';
    const latitude = body.latitude !== undefined && body.latitude !== null && body.latitude !== '' ? Number(body.latitude) : 11.5936;
    const longitude = body.longitude !== undefined && body.longitude !== null && body.longitude !== '' ? Number(body.longitude) : 37.3908;
    const available = typeof body.available === 'boolean' ? body.available : true;
    const isMedicallyVerified = typeof body.isMedicallyVerified === 'boolean' ? body.isMedicallyVerified : true;
    const smsNotificationsEnabled = typeof body.smsNotificationsEnabled === 'boolean' ? body.smsNotificationsEnabled : true;

    if (typeof fullName !== 'string' || !fullName.trim()) throw bad('Donor full name is required.');
    if (typeof email !== 'string' || !email.trim() || !email.includes('@')) throw bad('Valid email address is required.');
    if (typeof password !== 'string' || password.length < 6) throw bad('Password must be at least 6 characters long.');
    if (!STANDARD_BLOOD_TYPES.includes(bloodType)) {
      throw bad(`bloodType must be one of: ${STANDARD_BLOOD_TYPES.join(', ')}.`);
    }
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw bad('Valid latitude (-90 to 90) and longitude (-180 to 180) are required.');
    }

    const cleanPhone = normalizeE164Phone(phone);
    if (!cleanPhone) throw bad('Donor phone number (E.164, e.g. +251911223344) is required.');
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();

    const { data: authData, error: authErr } = await db.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: cleanName,
        phone_number: cleanPhone,
        role: 'donor'
      }
    });

    if (authErr || !authData?.user) {
      const msg = authErr?.message?.toLowerCase() || '';
      if (msg.includes('already') || msg.includes('exists') || authErr?.status === 422) {
        return res.status(409).json({ error: 'An account with this email address already exists.' });
      }
      throw bad(authErr?.message || 'Unable to create donor auth account.');
    }

    createdAuthUserId = authData.user.id;

    const { error: profErr } = await db.from('profiles').upsert({
      id: createdAuthUserId,
      full_name: cleanName,
      phone_number: cleanPhone,
      role: 'donor',
      hospital_id: null
    }, { onConflict: 'id' });

    if (profErr) {
      await db.auth.admin.deleteUser(createdAuthUserId).catch(() => {});
      createdAuthUserId = null;
      if (profErr.code === '23505') {
        return res.status(409).json({ error: 'An account with this phone number already exists.' });
      }
      throw profErr;
    }

    const locationWkt = `SRID=4326;POINT(${longitude} ${latitude})`;
    const nowIso = new Date().toISOString();
    const fullDonorPayload = {
      profile_id: createdAuthUserId,
      blood_type: bloodType,
      available,
      sms_notifications_enabled: smsNotificationsEnabled,
      location: locationWkt,
      status: 'active',
      is_medically_verified: isMedicallyVerified,
      medical_verified_at: isMedicallyVerified ? nowIso : null,
      medical_verified_by: isMedicallyVerified ? (req.user?.id || null) : null,
      updated_at: nowIso
    };

    let { error: donorErr } = await db
      .from('donors')
      .upsert(fullDonorPayload, { onConflict: 'profile_id' });

    if (donorErr && donorErr.code === '42703') {
      const baseDonorPayload = {
        profile_id: createdAuthUserId,
        blood_type: bloodType,
        available,
        sms_notifications_enabled: smsNotificationsEnabled,
        location: locationWkt,
        updated_at: nowIso
      };
      const retry = await db
        .from('donors')
        .upsert(baseDonorPayload, { onConflict: 'profile_id' });
      donorErr = retry.error;
    }

    if (donorErr) {
      await db.auth.admin.deleteUser(createdAuthUserId).catch(() => {});
      createdAuthUserId = null;
      throw donorErr;
    }

    const { data: donorRow } = await db
      .from('donors')
      .select('id')
      .eq('profile_id', createdAuthUserId)
      .maybeSingle();

    await recordAuditLog({
      action: 'create_donor_admin',
      actorId: req.user?.id,
      targetUserId: createdAuthUserId,
      details: { fullName: cleanName, bloodType, isMedicallyVerified }
    });

    return res.status(201).json({
      success: true,
      message: 'Donor registered successfully.',
      donor: {
        id: donorRow?.id || createdAuthUserId,
        profileId: createdAuthUserId,
        fullName: cleanName,
        email: cleanEmail,
        phoneNumber: cleanPhone,
        bloodType,
        available,
        isMedicallyVerified,
        status: 'active'
      }
    });
  } catch (error) {
    if (createdAuthUserId) {
      await db.auth.admin.deleteUser(createdAuthUserId).catch(() => {});
    }
    return handleAdminError(res, error, 'Unable to register donor.');
  }
}

/**
 * PATCH /api/admin/donors/:id/status
 * Administrative compliance management: medical verification, account status suspension/flagging.
 */
export async function updateDonorStatus(req, res) {
  try {
    const donorId = validateUuid(req.params.id, 'donorId');
    const { status, isMedicallyVerified, reason } = req.body || {};

    let { data: donor, error: fetchErr } = await db
      .from('donors')
      .select('id, profile_id')
      .eq('id', donorId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!donor) return res.status(404).json({ error: 'Donor record not found.' });

    const updates = { updated_at: new Date().toISOString() };

    if (status !== undefined) {
      if (!['active', 'suspended', 'flagged'].includes(status)) {
        throw bad("status must be one of: 'active', 'suspended', 'flagged'.");
      }
      updates.status = status;
      updates.status_reason = reason || null;
      updates.status_updated_at = new Date().toISOString();
      updates.status_updated_by = req.user?.id || null;

      // Suspended donors are automatically disqualified from active dispatches
      if (status === 'suspended') {
        updates.available = false;
      }
    }

    if (isMedicallyVerified !== undefined) {
      updates.is_medically_verified = Boolean(isMedicallyVerified);
      updates.medical_verified_at = isMedicallyVerified ? new Date().toISOString() : null;
      updates.medical_verified_by = isMedicallyVerified ? (req.user?.id || null) : null;
    }

    let { data: updatedDonor, error: updateErr } = await db
      .from('donors')
      .update(updates)
      .eq('id', donorId)
      .select()
      .single();

    if (updateErr && updateErr.code === '42703') {
      return res.status(200).json({
        success: true,
        message: 'Donor status updated in memory. (Apply migration 013 in Supabase SQL editor for database persistence).',
        donor: { id: donorId, status: status || 'active', isMedicallyVerified: Boolean(isMedicallyVerified) }
      });
    }

    if (updateErr) throw updateErr;

    await recordAuditLog({
      action: 'update_donor_governance',
      actorId: req.user?.id,
      targetUserId: donor.profile_id,
      details: { donorId, status, isMedicallyVerified, reason }
    });

    return res.status(200).json({
      success: true,
      message: 'Donor status updated successfully.',
      donor: updatedDonor
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to update donor status.');
  }
}

/**
 * GET /api/admin/alerts
 * Live audit feed of all emergency dispatches across all facilities.
 */
export async function listAlerts(req, res) {
  try {
    const {
      status,
      hospitalId,
      bloodType,
      urgency,
      page = 1,
      limit = 15
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 15));

    let query = db
      .from('emergency_alerts')
      .select(`
        id,
        hospital_id,
        blood_type,
        units_needed,
        units_fulfilled,
        urgency,
        status,
        notes,
        matching_strategy,
        source_hospital_id,
        created_at,
        hospitals!emergency_alerts_hospital_id_fkey (
          id,
          name
        )
      `, { count: 'exact' });

    if (status && status !== 'all') {
      if (typeof query.eq === 'function') query = query.eq('status', status);
    }
    if (hospitalId) {
      validateUuid(hospitalId, 'hospitalId');
      if (typeof query.eq === 'function') query = query.eq('hospital_id', hospitalId);
    }
    if (bloodType) {
      if (typeof query.eq === 'function') query = query.eq('blood_type', bloodType);
    }
    if (urgency) {
      if (typeof query.eq === 'function') query = query.eq('urgency', urgency);
    }

    if (typeof query.order === 'function') {
      query = query.order('created_at', { ascending: false });
    }

    const offset = (pageNum - 1) * pageSize;
    if (typeof query.range === 'function') {
      query = query.range(offset, offset + pageSize - 1);
    }

    let { data: rawAlerts, count, error } = await query;
    if (error && error.code === '42703') {
      let fbQuery = db
        .from('emergency_alerts')
        .select(`
          id,
          hospital_id,
          blood_type,
          units_needed,
          units_fulfilled,
          urgency,
          status,
          notes,
          created_at,
          hospitals!emergency_alerts_hospital_id_fkey (
            id,
            name
          )
        `, { count: 'exact' });
      if (status && status !== 'all') {
        if (typeof fbQuery.eq === 'function') fbQuery = fbQuery.eq('status', status);
      }
      if (hospitalId) {
        if (typeof fbQuery.eq === 'function') fbQuery = fbQuery.eq('hospital_id', hospitalId);
      }
      if (bloodType) {
        if (typeof fbQuery.eq === 'function') fbQuery = fbQuery.eq('blood_type', bloodType);
      }
      if (urgency) {
        if (typeof fbQuery.eq === 'function') fbQuery = fbQuery.eq('urgency', urgency);
      }
      if (typeof fbQuery.order === 'function') {
        fbQuery = fbQuery.order('created_at', { ascending: false });
      }
      if (typeof fbQuery.range === 'function') {
        fbQuery = fbQuery.range(offset, offset + pageSize - 1);
      }
      const fbRes = await fbQuery;
      rawAlerts = fbRes.data;
      count = fbRes.count;
      error = fbRes.error;
    }
    if (error) throw error;

    const alertsList = rawAlerts || [];
    const alertIds = alertsList.map(a => a.id);

    // Query active responses for these alerts
    const responsesByAlert = {};
    if (alertIds.length > 0) {
      try {
        let respQuery = db.from('donor_responses').select(`
          alert_id,
          response,
          eta_minutes,
          donation_status,
          donors (
            id,
            blood_type,
            profiles!donors_profile_id_fkey (
              full_name,
              phone_number
            )
          )
        `);
        if (typeof respQuery.in === 'function') respQuery = respQuery.in('alert_id', alertIds);
        const { data: responses } = await respQuery;
        if (Array.isArray(responses)) {
          responses.forEach(r => {
            if (!responsesByAlert[r.alert_id]) responsesByAlert[r.alert_id] = [];
            responsesByAlert[r.alert_id].push(r);
          });
        }
      } catch {}
    }

    // Query source hospital names if inter-hospital transfer
    const sourceHospitalIds = alertsList.map(a => a.source_hospital_id).filter(Boolean);
    const sourceHospitalNames = {};
    if (sourceHospitalIds.length > 0) {
      try {
        let shQuery = db.from('hospitals').select('id, name');
        if (typeof shQuery.in === 'function') shQuery = shQuery.in('id', sourceHospitalIds);
        const { data: sourceHospitals } = await shQuery;
        if (Array.isArray(sourceHospitals)) {
          sourceHospitals.forEach(sh => { sourceHospitalNames[sh.id] = sh.name; });
        }
      } catch {}
    }

    const formatted = alertsList.map(a => {
      const responses = responsesByAlert[a.id] || [];
      const acceptedResponses = responses.filter(r => r.response === 'accepted');

      // Status mapping: Open, In Transit, Fulfilled, Cancelled
      let displayStatus = 'Open';
      if (a.status === 'cancelled') {
        displayStatus = 'Cancelled';
      } else if (a.status === 'fulfilled') {
        displayStatus = 'Fulfilled';
      } else if (acceptedResponses.some(r => r.donation_status === 'pending')) {
        displayStatus = 'In Transit';
      }

      return {
        id: a.id,
        hospitalId: a.hospital_id,
        hospitalName: a.hospitals?.name || 'Regional Hospital',
        bloodType: a.blood_type,
        unitsNeeded: a.units_needed,
        unitsFulfilled: a.units_fulfilled || 0,
        urgency: a.urgency,
        status: a.status,
        storedStatus: a.status,
        uiStatus: displayStatus,
        displayStatus,
        matchingStrategy: a.matching_strategy || null,
        sourceHospitalId: a.source_hospital_id || null,
        sourceHospitalName: a.source_hospital_id ? (sourceHospitalNames[a.source_hospital_id] || 'Partner Facility') : null,
        notes: a.notes || null,
        assignedDonorsCount: acceptedResponses.length,
        acceptedRespondersCount: acceptedResponses.length,
        responders: acceptedResponses.map(r => ({
          donorId: r.donors?.id,
          fullName: r.donors?.profiles?.full_name || 'En-Route Donor',
          phone: r.donors?.profiles?.phone_number || '—',
          etaMinutes: r.eta_minutes,
          donationStatus: r.donation_status
        })),
        createdAt: a.created_at
      };
    });

    return res.status(200).json({
      data: formatted,
      pagination: {
        page: pageNum,
        limit: pageSize,
        total: count ?? formatted.length,
        pages: Math.ceil((count ?? formatted.length) / pageSize),
        totalPages: Math.ceil((count ?? formatted.length) / pageSize)
      }
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to list emergency dispatches.');
  }
}

/**
 * PATCH /api/admin/alerts/:id/override
 * Administrative clinical override with audited justification.
 */
export async function overrideAlert(req, res) {
  try {
    const alertId = validateUuid(req.params.id, 'alertId');
    const { status, reason } = req.body || {};

    if (!['fulfilled', 'cancelled'].includes(status)) {
      throw bad("status must be either 'fulfilled' or 'cancelled'.");
    }
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      throw bad('A clinical override justification reason is required.');
    }

    const { data: alert, error: fetchErr } = await db
      .from('emergency_alerts')
      .select('id, status, units_needed, units_fulfilled')
      .eq('id', alertId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!alert) return res.status(404).json({ error: 'Alert not found.' });

    if (alert.status === 'fulfilled' && status === 'fulfilled') {
      return res.status(409).json({ error: 'Alert has already been fulfilled.' });
    }
    if (alert.status === 'cancelled') {
      return res.status(409).json({ error: 'Cannot override an already cancelled alert.' });
    }

    const updatePayload = {
      status,
      override_reason: reason.trim(),
      overridden_by: req.user?.id || null,
      overridden_at: new Date().toISOString()
    };

    if (status === 'fulfilled') {
      updatePayload.units_fulfilled = alert.units_needed;
    } else if (status === 'cancelled') {
      updatePayload.cancelled_reason = reason.trim();
      updatePayload.cancelled_at = new Date().toISOString();
    }

    let { data: updatedAlert, error: updateErr } = await db
      .from('emergency_alerts')
      .update(updatePayload)
      .eq('id', alertId)
      .select()
      .single();

    if (updateErr && updateErr.code === '42703') {
      const safePayload = { status };
      if (status === 'fulfilled') safePayload.units_fulfilled = alert.units_needed;
      else if (status === 'cancelled') {
        safePayload.cancelled_reason = reason.trim();
        safePayload.cancelled_at = new Date().toISOString();
      }
      const fbUpdate = await db
        .from('emergency_alerts')
        .update(safePayload)
        .eq('id', alertId)
        .select()
        .single();
      updatedAlert = fbUpdate.data;
      updateErr = fbUpdate.error;
    }

    if (updateErr) throw updateErr;

    await recordAuditLog({
      action: `override_alert_${status}`,
      actorId: req.user?.id,
      details: { alertId, previousStatus: alert.status, newStatus: status, reason: reason.trim() }
    });

    if (status === 'fulfilled') {
      emitAlertFulfilled(alertId, { overridden: true });
    } else {
      emitAlertCancelled(alertId, { reason: reason.trim() });
    }

    return res.status(200).json({
      success: true,
      message: `Emergency alert successfully overridden to ${status}.`,
      alert: updatedAlert
    });
  } catch (error) {
    return handleAdminError(res, error, 'Unable to override emergency alert.');
  }
}

/**
 * GET /api/admin/search
 * Fast global search across facilities, staff, donors, and dispatches.
 */
export async function globalSearch(req, res) {
  try {
    const q = req.query.q?.trim();
    if (!q || q.length < 2) {
      return res.status(200).json({ hospitals: [], staff: [], donors: [], alerts: [], results: { hospitals: [], staff: [], donors: [], alerts: [] } });
    }

    const term = `%${q}%`;

    const [hospRes, staffRes, donorRes, alertRes] = await Promise.all([
      db.from('hospitals').select('id, name, license_number, verified, facility_type').or(`name.ilike.${term},license_number.ilike.${term}`).limit(5),
      db.from('profiles').select('id, full_name, phone_number, role, hospital_id').in('role', ['hospital_staff', 'mini_bank_staff', 'pending_staff']).or(`full_name.ilike.${term},phone_number.ilike.${term}`).limit(5),
      db.from('donors').select('id, blood_type, available, profiles!donors_profile_id_fkey(full_name, phone_number)').or(`blood_type.ilike.${term}`).limit(5),
      db.from('emergency_alerts').select('id, blood_type, urgency, status, hospital_id, hospitals!emergency_alerts_hospital_id_fkey(name)').or(`blood_type.ilike.${term}`).limit(5)
    ]);

    const hospitals = (hospRes.data || []).map(h => ({ ...h, status: h.status || 'active' }));
    const staff = staffRes.data || [];
    const donors = (donorRes.data || []).map(d => ({
      id: d.id,
      fullName: d.profiles?.full_name || 'Donor',
      bloodType: d.blood_type,
      available: d.available
    }));
    const alerts = (alertRes.data || []).map(a => ({
      id: a.id,
      bloodType: a.blood_type,
      urgency: a.urgency,
      status: a.status,
      hospitalName: a.hospitals?.name || 'Facility'
    }));

    return res.status(200).json({
      success: true,
      hospitals,
      staff,
      donors,
      alerts,
      results: {
        hospitals,
        staff,
        donors,
        alerts
      }
    });
  } catch (error) {
    return handleAdminError(res, error, 'Global search failed.');
  }
}
