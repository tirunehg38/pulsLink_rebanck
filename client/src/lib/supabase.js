
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in client/.env.local.');
}

let url;
try {
  url = new URL(supabaseUrl);
} catch {
  throw new Error('VITE_SUPABASE_URL must be a valid HTTP(S) URL.');
}
if (!['http:', 'https:'].includes(url.protocol)) {
  throw new Error('VITE_SUPABASE_URL must be a valid HTTP(S) URL.');
}
if (!supabaseKey.startsWith('sb_publishable_')) {
  throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY must be a publishable key (sb_publishable_...). Never use a secret key in the browser.');
}

export const supabase = createClient(
  supabaseUrl,
  supabaseKey
);
