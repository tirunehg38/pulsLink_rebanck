
import dns from 'node:dns';
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {}

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from server/.env
dotenv.config({
  path: path.resolve(__dirname, '../../.env'),
  quiet: true
});

const supabaseUrl = process.env.SUPABASE_URL?.trim();

const supabaseKey = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY
)?.trim();

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in server/.env'
  );
}

// Validate Supabase URL
let parsedUrl;

try {
  parsedUrl = new URL(supabaseUrl);
} catch {
  throw new Error('SUPABASE_URL must be a valid HTTP(S) URL.');
}

if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
  throw new Error('SUPABASE_URL must use HTTP or HTTPS.');
}

// Validate service-role or secret key
const isSecretKey = supabaseKey.startsWith('sb_secret_');

let isServiceRoleJwt = false;

if (!isSecretKey) {
  try {
    const payload = JSON.parse(
      Buffer.from(supabaseKey.split('.')[1], 'base64url').toString()
    );

    isServiceRoleJwt = payload.role === 'service_role';
  } catch {
    isServiceRoleJwt = false;
  }
}

if (!isSecretKey && !isServiceRoleJwt) {
  throw new Error(
    'SUPABASE_SERVICE_ROLE_KEY must be a valid service_role JWT or Supabase secret key.'
  );
}

// Create Supabase admin client
const supabaseAdmin = createClient(
  supabaseUrl,
  supabaseKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false
    }
  }
);

export { supabaseAdmin };
export default supabaseAdmin;
