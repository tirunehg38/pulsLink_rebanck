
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

const RETRYABLE_NETWORK_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET'
]);

function isTransientNetworkError(error) {
  if (!error) return false;
  const code = error.code || error.cause?.code;
  if (code && RETRYABLE_NETWORK_CODES.has(code)) return true;
  if (Array.isArray(error.cause?.errors)) {
    return error.cause.errors.some((entry) => RETRYABLE_NETWORK_CODES.has(entry?.code));
  }
  return error.name === 'TypeError' && /fetch failed/i.test(error.message || '');
}

/**
 * Retries idempotent read requests on transient TCP/DNS errors (e.g. intermittent ECONNREFUSED).
 */
export async function resilientFetch(input, init = {}) {
  const method = (init?.method || input?.method || 'GET').toUpperCase();
  const canRetry = process.env.NODE_ENV !== 'test' && (method === 'GET' || method === 'HEAD');
  const maxAttempts = canRetry ? 3 : 1;

  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fetch(input, init);
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isTransientNetworkError(error)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 150));
    }
  }
  throw lastError;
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
    },
    global: {
      fetch: resilientFetch
    }
  }
);

export { supabaseAdmin };
export default supabaseAdmin;
