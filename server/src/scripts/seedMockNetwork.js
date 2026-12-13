/**
 * PulseLink Idempotent Mock Network Seeder
 *
 * Seeds realistic Central Blood Bank stock, Mini Blood Banks, Hospitals,
 * Staff login accounts, and Verified Donors around Bahir Dar for end-to-end testing.
 *
 * Usage:
 *   node src/scripts/seedMockNetwork.js
 */

import '../config/supabaseAdmin.js';
import { supabaseAdmin as db } from '../config/supabaseAdmin.js';
import { adjustInventoryFallback } from '../controllers/bloodUnitController.js';

const MOCK_PASSWORD = process.env.MOCK_SEED_PASSWORD || 'PulseLinkMock2026!';

const FACILITIES = [
  {
    key: 'mini1',
    name: 'Bahir Dar Central Mini Blood Bank',
    license_number: 'MOH-MBB-BD-101',
    official_email: 'minibank1@pulselink.org',
    contact_phone: '+251582210101',
    address: 'Kebele 04, Near Lake Tana Shore, Bahir Dar',
    facility_type: 'mini_blood_bank',
    parentKey: 'central',
    accepts_voluntary_donors: true,
    daily_donor_capacity: 30,
    latitude: 11.5912,
    longitude: 37.3865,
    staff: {
      email: 'minibank1@pulselink.org',
      fullName: 'Selamawit Tadesse (Mini Bank Lead)',
      phone: '+251918010101',
      role: 'mini_bank_staff',
      staffRole: 'mini_bank_admin'
    },
    initialUnits: [
      { bloodType: 'O+', bloodComponent: 'whole_blood', units: 8 },
      { bloodType: 'O-', bloodComponent: 'whole_blood', units: 4 },
      { bloodType: 'A+', bloodComponent: 'red_blood_cells', units: 6 },
      { bloodType: 'B+', bloodComponent: 'whole_blood', units: 5 }
    ]
  },
  {
    key: 'mini2',
    name: 'Tana North Mini Blood Bank',
    license_number: 'MOH-MBB-BD-102',
    official_email: 'minibank2@pulselink.org',
    contact_phone: '+251582210102',
    address: 'Kebele 14, Tana Sub-City, Bahir Dar',
    facility_type: 'mini_blood_bank',
    parentKey: 'central',
    accepts_voluntary_donors: true,
    daily_donor_capacity: 25,
    latitude: 11.6115,
    longitude: 37.4015,
    staff: {
      email: 'minibank2@pulselink.org',
      fullName: 'Dawit Mekonnen (Mini Bank Officer)',
      phone: '+251918010102',
      role: 'mini_bank_staff',
      staffRole: 'mini_bank_admin'
    },
    initialUnits: [
      { bloodType: 'O+', bloodComponent: 'whole_blood', units: 6 },
      { bloodType: 'A-', bloodComponent: 'whole_blood', units: 3 },
      { bloodType: 'B-', bloodComponent: 'whole_blood', units: 2 },
      { bloodType: 'AB+', bloodComponent: 'plasma', units: 4 }
    ]
  },
  {
    key: 'felege',
    name: 'Felege Hiwot Comprehensive Specialized Hospital',
    license_number: 'MOH-HSP-BD-201',
    official_email: 'felege@pulselink.org',
    contact_phone: '+251582200201',
    address: 'Peda Campus Road, Bahir Dar',
    facility_type: 'hospital',
    parentKey: 'mini1',
    accepts_voluntary_donors: false,
    daily_donor_capacity: 0,
    latitude: 11.5936,
    longitude: 37.3916,
    staff: {
      email: 'felege@pulselink.org',
      fullName: 'Dr. Abebe Kebede (Felege Hiwot Blood Desk)',
      phone: '+251918020201',
      role: 'hospital_staff',
      staffRole: 'hospital_admin'
    },
    // Intentionally low/zero on O- and B- for emergency dispatch & transfer testing
    initialUnits: [
      { bloodType: 'A+', bloodComponent: 'whole_blood', units: 3 },
      { bloodType: 'O+', bloodComponent: 'whole_blood', units: 2 }
    ]
  },
  {
    key: 'tibebe',
    name: 'Tibebe Ghion Specialized Hospital',
    license_number: 'MOH-HSP-BD-202',
    official_email: 'tibebe@pulselink.org',
    contact_phone: '+251582200202',
    address: 'Zenzelima Campus, Bahir Dar',
    facility_type: 'hospital',
    parentKey: 'mini2',
    accepts_voluntary_donors: false,
    daily_donor_capacity: 0,
    latitude: 11.6050,
    longitude: 37.4080,
    staff: {
      email: 'tibebe@pulselink.org',
      fullName: 'Dr. Tigist Alemu (Tibebe Ghion Transfusion)',
      phone: '+251918020202',
      role: 'hospital_staff',
      staffRole: 'hospital_admin'
    },
    initialUnits: [
      { bloodType: 'O+', bloodComponent: 'whole_blood', units: 6 },
      { bloodType: 'A+', bloodComponent: 'whole_blood', units: 5 },
      { bloodType: 'B+', bloodComponent: 'whole_blood', units: 4 }
    ]
  },
  {
    key: 'gamby',
    name: 'GAMBY Teaching General Hospital',
    license_number: 'MOH-HSP-BD-203',
    official_email: 'gamby@pulselink.org',
    contact_phone: '+251582200203',
    address: 'Kebele 06, Bahir Dar',
    facility_type: 'hospital',
    parentKey: 'mini1',
    accepts_voluntary_donors: false,
    daily_donor_capacity: 0,
    latitude: 11.5833,
    longitude: 37.3750,
    staff: {
      email: 'gamby@pulselink.org',
      fullName: 'Hanna Tesfaye (GAMBY Lab Lead)',
      phone: '+251918020203',
      role: 'hospital_staff',
      staffRole: 'hospital_admin'
    },
    initialUnits: [
      { bloodType: 'O+', bloodComponent: 'whole_blood', units: 4 },
      { bloodType: 'AB+', bloodComponent: 'whole_blood', units: 3 }
    ]
  }
];

const CENTRAL_UNITS = [
  { bloodType: 'O-', bloodComponent: 'whole_blood', units: 10 },
  { bloodType: 'O+', bloodComponent: 'whole_blood', units: 18 },
  { bloodType: 'A+', bloodComponent: 'whole_blood', units: 14 },
  { bloodType: 'A-', bloodComponent: 'red_blood_cells', units: 6 },
  { bloodType: 'B+', bloodComponent: 'whole_blood', units: 12 },
  { bloodType: 'B-', bloodComponent: 'whole_blood', units: 5 },
  { bloodType: 'AB+', bloodComponent: 'plasma', units: 8 },
  { bloodType: 'AB-', bloodComponent: 'platelets', units: 4 }
];

const MOCK_DONORS = [
  {
    email: 'donor1@pulselink.org',
    fullName: 'Yonas Demissie',
    phone: '+251911300101',
    bloodType: 'O-',
    latitude: 11.5948,
    longitude: 37.3929
  },
  {
    email: 'donor2@pulselink.org',
    fullName: 'Mekdes Assefa',
    phone: '+251911300102',
    bloodType: 'O+',
    latitude: 11.5895,
    longitude: 37.3880
  },
  {
    email: 'donor3@pulselink.org',
    fullName: 'Bereket Hailu',
    phone: '+251911300103',
    bloodType: 'A+',
    latitude: 11.6020,
    longitude: 37.4035
  },
  {
    email: 'donor4@pulselink.org',
    fullName: 'Rahel Girma',
    phone: '+251911300104',
    bloodType: 'B-',
    latitude: 11.5855,
    longitude: 37.3790
  },
  {
    email: 'donor5@pulselink.org',
    fullName: 'Samuel Bekele',
    phone: '+251911300105',
    bloodType: 'AB+',
    latitude: 11.5975,
    longitude: 37.3960
  }
];

function addDaysIso(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

async function ensureAuthUser(existingUsers, { email, fullName, phone, role }) {
  const cleanEmail = email.toLowerCase();
  let user = existingUsers.find((u) => u.email?.toLowerCase() === cleanEmail);
  if (!user) {
    const { data, error } = await db.auth.admin.createUser({
      email: cleanEmail,
      password: MOCK_PASSWORD,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        phone_number: phone,
        role
      }
    });
    if (error) throw error;
    user = data.user;
    existingUsers.push(user);
  }
  return user;
}

async function seedUnitsIfEmpty(hospitalId, unitDefs, sourceType = 'manual_entry') {
  const { data: existing } = await db
    .from('blood_units')
    .select('id')
    .eq('hospital_id', hospitalId)
    .limit(1);

  if (Array.isArray(existing) && existing.length > 0) {
    return 0;
  }

  const today = new Date().toISOString().slice(0, 10);
  let seeded = 0;

  for (let idx = 0; idx < unitDefs.length; idx++) {
    const item = unitDefs[idx];
    const shelfDays = item.bloodComponent === 'platelets' ? 5 : item.bloodComponent === 'plasma' ? 180 : 35;
    const bagCode = `MOCK-${hospitalId.slice(-4).toUpperCase()}-${item.bloodType.replace('+', 'P').replace('-', 'N')}-${idx + 1}`;

    const { error } = await db.from('blood_units').insert({
      hospital_id: hospitalId,
      bag_code: bagCode,
      blood_type: item.bloodType,
      blood_component: item.bloodComponent,
      units: item.units,
      collection_date: today,
      expiry_date: addDaysIso(shelfDays),
      source_type: sourceType,
      status: 'available',
      notes: 'Seeded mock cold-chain batch'
    });

    if (!error) {
      await adjustInventoryFallback(hospitalId, item.bloodType, item.bloodComponent, item.units);
      seeded++;
    }
  }
  return seeded;
}

async function run() {
  console.info('[Mock Seed] Loading existing auth users and Central Blood Bank...');
  const { data: usersData, error: usersErr } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (usersErr) throw usersErr;
  const authUsers = usersData?.users || [];

  const { data: centralBank, error: centralErr } = await db
    .from('hospitals')
    .select('id, name')
    .eq('facility_type', 'central_blood_bank')
    .limit(1)
    .maybeSingle();

  if (centralErr || !centralBank) {
    throw new Error('Central Blood Bank not found. Run bootstrapAdmin.js first.');
  }

  const facilityIds = { central: centralBank.id };
  const centralSeeded = await seedUnitsIfEmpty(centralBank.id, CENTRAL_UNITS, 'central_intake');
  console.info(`[Mock Seed] Central Blood Bank (${centralBank.name}): ${centralSeeded} new bag batches seeded.`);

  // 1. Ensure Facilities + Staff Logins + Stock
  for (const fac of FACILITIES) {
    const staffUser = await ensureAuthUser(authUsers, fac.staff);
    const parentId = facilityIds[fac.parentKey] || centralBank.id;

    let { data: existingHosp } = await db
      .from('hospitals')
      .select('id, name')
      .eq('license_number', fac.license_number)
      .maybeSingle();

    if (!existingHosp) {
      const { data: createdHosp, error: hospErr } = await db
        .from('hospitals')
        .insert({
          name: fac.name,
          license_number: fac.license_number,
          official_email: fac.official_email,
          contact_phone: fac.contact_phone,
          address: fac.address,
          facility_type: fac.facility_type,
          parent_facility_id: parentId,
          accepts_voluntary_donors: fac.accepts_voluntary_donors,
          daily_donor_capacity: fac.daily_donor_capacity,
          operating_hours: { mon_fri: '08:00-17:00', sat: '08:00-13:00', sun: 'closed' },
          verified: true,
          status: 'active',
          location: `SRID=4326;POINT(${fac.longitude} ${fac.latitude})`,
          approved_at: new Date().toISOString(),
          applicant_user_id: staffUser.id
        })
        .select('id, name')
        .single();
      if (hospErr) throw hospErr;
      existingHosp = createdHosp;
    }

    facilityIds[fac.key] = existingHosp.id;

    await db.from('profiles').upsert({
      id: staffUser.id,
      full_name: fac.staff.fullName,
      phone_number: fac.staff.phone,
      role: fac.staff.role,
      hospital_id: existingHosp.id
    }, { onConflict: 'id' });

    await db.from('hospital_staff').upsert({
      user_id: staffUser.id,
      hospital_id: existingHosp.id,
      staff_role: fac.staff.staffRole
    }, { onConflict: 'user_id' });

    const unitsSeeded = await seedUnitsIfEmpty(existingHosp.id, fac.initialUnits, 'manual_entry');
    console.info(`[Mock Seed] Facility ready: ${existingHosp.name} (${fac.staff.email}) · ${unitsSeeded} new bag batches.`);
  }

  // 2. Ensure Verified Donors
  for (const d of MOCK_DONORS) {
    const donorUser = await ensureAuthUser(authUsers, {
      email: d.email,
      fullName: d.fullName,
      phone: d.phone,
      role: 'donor'
    });

    await db.from('profiles').upsert({
      id: donorUser.id,
      full_name: d.fullName,
      phone_number: d.phone,
      role: 'donor',
      hospital_id: null
    }, { onConflict: 'id' });

    await db.from('donors').upsert({
      profile_id: donorUser.id,
      blood_type: d.bloodType,
      available: true,
      sms_notifications_enabled: true,
      status: 'active',
      is_medically_verified: true,
      medical_verified_at: new Date().toISOString(),
      location: `SRID=4326;POINT(${d.longitude} ${d.latitude})`
    }, { onConflict: 'profile_id' });

    const { data: donorRow } = await db
      .from('donors')
      .select('id')
      .eq('profile_id', donorUser.id)
      .maybeSingle();

    if (donorRow?.id) {
      await db.from('donor_preferences').upsert({
        donor_id: donorRow.id,
        email_notifications: true,
        location_sharing: true,
        updated_at: new Date().toISOString()
      }, { onConflict: 'donor_id' });

      const { data: existingScreening } = await db
        .from('donor_screenings')
        .select('id')
        .eq('donor_id', donorRow.id)
        .limit(1);

      if (!Array.isArray(existingScreening) || existingScreening.length === 0) {
        await db.from('donor_screenings').insert({
          donor_id: donorRow.id,
          answers: {
            chronicIllness: false,
            medication: false,
            recentDonation: false,
            feelingUnwell: false,
            recentProcedure: false,
            recentTravel: false
          },
          status: d.email === 'donor5@pulselink.org' ? 'cleared' : 'pending_review'
        });
      }

      if (d.email === 'donor5@pulselink.org' && facilityIds.mini1) {
        const { data: existingAppt } = await db
          .from('donor_appointments')
          .select('id')
          .eq('donor_id', donorRow.id)
          .limit(1);

        if (!Array.isArray(existingAppt) || existingAppt.length === 0) {
          const pastIso = new Date(Date.now() - 120 * 86400000).toISOString();
          await db.from('donor_appointments').insert({
            donor_id: donorRow.id,
            hospital_id: facilityIds.mini1,
            scheduled_at: pastIso,
            status: 'completed',
            units_donated: 1,
            blood_type: d.bloodType,
            bag_code: 'MOCK-HIST-AB1',
            confirmed_at: pastIso,
            notes: 'Sample completed voluntary donation (past 90-day cooldown)'
          });
        }
      }
    }

    console.info(`[Mock Seed] Donor ready: ${d.fullName} (${d.email} · ${d.bloodType})`);
  }

  // 3. Seed 1 sample completed inter-facility transfer if none exist yet
  if (facilityIds.mini1 && facilityIds.felege) {
    const { data: existingTransfers } = await db
      .from('blood_transfer_requests')
      .select('id')
      .limit(1);

    if (!Array.isArray(existingTransfers) || existingTransfers.length === 0) {
      const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString();
      const yesterday = new Date(Date.now() - 86400000).toISOString();
      await db.from('blood_transfer_requests').insert({
        requester_facility_id: facilityIds.felege,
        supplier_facility_id: facilityIds.mini1,
        blood_type: 'O+',
        blood_component: 'whole_blood',
        units_requested: 2,
        units_dispatched: 2,
        urgency: 'high',
        status: 'delivered',
        courier_name: 'Abebe Transport',
        courier_phone: '+251918000999',
        vehicle_info: 'Cold-Box Van 02',
        notes: 'Sample completed branch transfer for testing history & cold-chain audit',
        dispatched_at: twoDaysAgo,
        delivered_at: yesterday
      });
      console.info('[Mock Seed] Sample delivered inter-facility transfer seeded (Mini Bank -> Felege Hiwot).');
    }
  }

  console.info(`\nMock network seeding complete! Shared password for seeded staff/donors: ${MOCK_PASSWORD}`);
}

run().catch((err) => {
  console.error('[Mock Seed] Failed:', err);
  process.exit(1);
});
