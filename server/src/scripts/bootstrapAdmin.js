/**
 * PulseLink Admin & Central Blood Bank Bootstrap Script
 *
 * Bootstraps the Central Blood Bank facility (if missing) and the first administrator
 * account using the trusted Supabase Admin client.
 * Usage:
 *   node src/scripts/bootstrapAdmin.js <email> [password] [fullName] [centralBankName]
 * Example:
 *   node src/scripts/bootstrapAdmin.js admin@pulselink.org SecureAdminPass123! "PulseLink Lead Admin"
 */

import '../config/supabaseAdmin.js';
import { supabaseAdmin as db } from '../config/supabaseAdmin.js';

const STANDARD_BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const DEFAULT_CENTRAL_BANK_ID = '00000000-0000-4000-8000-000000000001';

async function ensureCentralBloodBank(adminUserId, customName) {
  const bankName = customName || process.env.CENTRAL_BLOOD_BANK_NAME || 'Amhara Regional Central Blood Bank';
  const { data: existing } = await db
    .from('hospitals')
    .select('id, name')
    .eq('facility_type', 'central_blood_bank')
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    return existing;
  }

  const { data: created, error } = await db
    .from('hospitals')
    .upsert({
      id: DEFAULT_CENTRAL_BANK_ID,
      name: bankName,
      facility_type: 'central_blood_bank',
      parent_facility_id: null,
      accepts_voluntary_donors: true,
      daily_donor_capacity: 80,
      operating_hours: { mon_fri: '07:30-19:00', sat: '08:00-16:00', sun: '09:00-13:00' },
      license_number: 'MOH-CBB-BD-001',
      official_email: process.env.INITIAL_ADMIN_EMAIL || 'central@pulselink.org',
      contact_phone: '+251582200001',
      address: 'Bahir Dar Regional Blood Bank Hub, Amhara Region',
      verified: true,
      status: 'active',
      location: 'SRID=4326;POINT(37.3908 11.5936)',
      approved_at: new Date().toISOString(),
      approved_by: adminUserId || null
    }, { onConflict: 'id' })
    .select('id, name')
    .single();

  if (error) {
    console.warn('[PulseLink Bootstrap] Central Blood Bank setup warning:', error.message);
    return null;
  }

  for (const bt of STANDARD_BLOOD_TYPES) {
    await db.from('blood_inventory').upsert({
      hospital_id: created.id,
      blood_type: bt,
      units_available: 0,
      last_updated: new Date().toISOString()
    }, { onConflict: 'hospital_id,blood_type' });
  }

  return created;
}

async function bootstrapAdmin() {
  const email = process.argv[2] || process.env.INITIAL_ADMIN_EMAIL;
  const password = process.argv[3] || process.env.INITIAL_ADMIN_PASSWORD || 'PulseLinkAdmin2026!';
  const fullName = process.argv[4] || process.env.INITIAL_ADMIN_NAME || 'PulseLink Central Director';
  const centralBankName = process.argv[5];

  if (!email || !email.includes('@')) {
    console.error('Usage: node src/scripts/bootstrapAdmin.js <email> [password] [fullName] [centralBankName]');
    process.exit(1);
  }

  console.info(`[PulseLink Bootstrap] Initializing Central Blood Bank admin account for: ${email}`);

  try {
    const { data: usersData, error: listError } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (listError) throw listError;

    let user = usersData.users.find(u => u.email?.toLowerCase() === email.toLowerCase());

    if (!user) {
      console.info('[PulseLink Bootstrap] User not found in auth. Creating new user account...');
      const { data: createData, error: createError } = await db.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName
        }
      });
      if (createError) throw createError;
      user = createData.user;
      console.info(`[PulseLink Bootstrap] Created auth user: ${user.id}`);
    } else {
      console.info(`[PulseLink Bootstrap] Found existing auth user: ${user.id}`);
    }

    const centralBank = await ensureCentralBloodBank(user.id, centralBankName);

    const { error: profileError } = await db
      .from('profiles')
      .upsert({
        id: user.id,
        full_name: fullName,
        role: 'admin',
        hospital_id: centralBank?.id || null
      }, { onConflict: 'id' });

    if (profileError) throw profileError;

    try {
      await db.from('auth_audit_logs').insert({
        action: 'bootstrap_admin',
        actor_id: user.id,
        target_user_id: user.id,
        target_hospital_id: centralBank?.id || null,
        details: {
          email: user.email,
          role: 'admin',
          centralBankId: centralBank?.id || null,
          centralBankName: centralBank?.name || null,
          timestamp: new Date().toISOString()
        }
      });
    } catch (auditErr) {
      console.warn('[PulseLink Bootstrap] Audit log note:', auditErr.message);
    }

    console.info(`\n PulseLink Central Blood Bank Admin bootstrap SUCCESSFUL!`);
    console.info(`  User ID:      ${user.id}`);
    console.info(`  Email:        ${user.email}`);
    console.info(`  Role:         admin (Central Blood Bank)`);
    console.info(`  Central Hub:  ${centralBank?.name || 'Pending migration 015'} (${centralBank?.id || 'n/a'})`);
    console.info(`  Dashboard:    /admin\n`);
  } catch (err) {
    console.error('[PulseLink Bootstrap] Failed:', err);
    process.exit(1);
  }
}

bootstrapAdmin();
