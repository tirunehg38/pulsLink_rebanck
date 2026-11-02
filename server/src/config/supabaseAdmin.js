
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');

// Resolve from this file so startup works from either the repo or server directory.
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const supabaseKey = process.env.SUPABASE_SECRET_KEY?.trim();

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in server/.env or the server environment.');
}

let url;
try {
  url = new URL(supabaseUrl);
} catch {
  throw new Error('SUPABASE_URL must be a valid HTTP(S) URL.');
}
if (!['http:', 'https:'].includes(url.protocol)) {
  throw new Error('SUPABASE_URL must be a valid HTTP(S) URL.');
}
if (!supabaseKey.startsWith('sb_secret_')) {
  throw new Error('SUPABASE_SECRET_KEY must be a Supabase secret key (sb_secret_...).');
}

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

module.exports = { supabaseAdmin };
