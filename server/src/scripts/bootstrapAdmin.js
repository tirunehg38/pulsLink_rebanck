/**
 * PulseLink Admin Bootstrap Script
 *
 * Bootstraps the first administrator account using the trusted Supabase Admin client.
 * Usage:
 *   node src/scripts/bootstrapAdmin.js <email> [password] [fullName]
 * Example:
 *   node src/scripts/bootstrapAdmin.js admin@pulselink.org SecureAdminPass123! "PulseLink Lead Admin"
 */

import '../config/supabaseAdmin.js';
import { supabaseAdmin as db } from '../config/supabaseAdmin.js';

async function bootstrapAdmin() {
  const email = process.argv[2] || process.env.INITIAL_ADMIN_EMAIL;
  const password = process.argv[3] || process.env.INITIAL_ADMIN_PASSWORD || 'PulseLinkAdmin2026!';
  const fullName = process.argv[4] || process.env.INITIAL_ADMIN_NAME || 'PulseLink Super Admin';

  if (!email || !email.includes('@')) {
    console.error('Usage: node src/scripts/bootstrapAdmin.js <email> [password] [fullName]');
    process.exit(1);
  }

  console.info(`[PulseLink Bootstrap] Initializing admin account for: ${email}`);

  try {
    // 1. Check if user already exists in auth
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

    // 2. Upsert profile with admin role
    const { error: profileError } = await db
      .from('profiles')
      .upsert({
        id: user.id,
        full_name: fullName,
        role: 'admin'
      }, { onConflict: 'id' });

    if (profileError) throw profileError;

    // 3. Record audit log
    try {
      await db.from('auth_audit_logs').insert({
        action: 'bootstrap_admin',
        actor_id: user.id,
        target_user_id: user.id,
        details: {
          email: user.email,
          role: 'admin',
          timestamp: new Date().toISOString()
        }
      });
    } catch (auditErr) {
      console.warn('[PulseLink Bootstrap] Audit log note:', auditErr.message);
    }

    console.info(`\n PulseLink Admin bootstrap SUCCESSFUL!`);
    console.info(`  User ID:   ${user.id}`);
    console.info(`  Email:     ${user.email}`);
    console.info(`  Role:      admin`);
    console.info(`  Dashboard: /admin\n`);
  } catch (err) {
    console.error('[PulseLink Bootstrap] Failed:', err);
    process.exit(1);
  }
}

bootstrapAdmin();
