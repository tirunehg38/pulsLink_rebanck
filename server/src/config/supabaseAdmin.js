
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {}

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import axios from 'axios';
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

const PRE_CONNECT_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'EAI_AGAIN',
  'ENOTFOUND',
  'ENETUNREACH',
  'EHOSTUNREACH'
]);

const RETRYABLE_NETWORK_CODES = new Set([
  ...PRE_CONNECT_ERROR_CODES,
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNABORTED',
  'ERR_NETWORK',
  'EPIPE',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET'
]);

const httpAgent = new http.Agent({ keepAlive: false });
const httpsAgent = new https.Agent({ keepAlive: false });
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

function matchesNetworkCodes(error, codeSet) {
  if (!error) return false;
  const code = error.code || error.cause?.code;
  if (code && codeSet.has(code)) return true;
  if (Array.isArray(error.errors) && error.errors.some((entry) => codeSet.has(entry?.code))) {
    return true;
  }
  if (Array.isArray(error.cause?.errors)) {
    return error.cause.errors.some((entry) => codeSet.has(entry?.code));
  }
  return false;
}

function isTransientNetworkError(error, method) {
  if (!error) return false;
  // Pre-connect failures never transmit request bytes, so retrying any HTTP method is safe.
  if (matchesNetworkCodes(error, PRE_CONNECT_ERROR_CODES)) return true;
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (matchesNetworkCodes(error, RETRYABLE_NETWORK_CODES)) return true;
  return error.name === 'TypeError' && /fetch failed/i.test(error.message || '');
}

function normalizeHeaders(inputHeaders, initHeaders) {
  const merged = new Headers(inputHeaders || undefined);
  if (initHeaders) {
    new Headers(initHeaders).forEach((value, key) => merged.set(key, value));
  }
  return Object.fromEntries(merged.entries());
}

/**
 * Uses axios over node:http/https instead of undici fetch to avoid stale keep-alive
 * socket errors, exposes exact network error codes, and retries idempotent reads.
 */
export async function resilientFetch(input, init = {}) {
  const isRequestObj = typeof input === 'object' && input !== null && !(input instanceof URL);
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const method = (init?.method || (isRequestObj ? input.method : null) || 'GET').toUpperCase();
  const headers = normalizeHeaders(isRequestObj ? input.headers : undefined, init?.headers);
  let data = init?.body !== undefined ? init.body : (isRequestObj && input.body != null ? input.body : undefined);
  if (data && typeof data.getReader === 'function') {
    data = Buffer.from(await new Response(data).arrayBuffer());
  }
  const signal = init?.signal ?? (isRequestObj ? input.signal : undefined);

  const canRetry = process.env.NODE_ENV !== 'test';
  const maxAttempts = canRetry ? 4 : 1;

  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await axios.request({
        url,
        method,
        headers,
        data,
        signal,
        timeout: 25000,
        httpAgent,
        httpsAgent,
        responseType: 'arraybuffer',
        validateStatus: () => true
      });

      const responseHeaders = new Headers();
      for (const [key, value] of Object.entries(res.headers || {})) {
        if (Array.isArray(value)) {
          value.forEach((v) => responseHeaders.append(key, String(v)));
        } else if (value !== undefined) {
          responseHeaders.set(key, String(value));
        }
      }

      const body = method === 'HEAD' || NULL_BODY_STATUSES.has(res.status) ? null : res.data;
      return new Response(body, {
        status: res.status,
        statusText: res.statusText || '',
        headers: responseHeaders
      });
    } catch (error) {
      if (axios.isCancel(error)) {
        throw Object.assign(new Error(error.message || 'The operation was aborted'), { name: 'AbortError', code: error.code });
      }
      if (error?.code && !String(error.message || '').includes(error.code)) {
        error.message = `${error.message} (${error.code})`;
      }
      lastError = error;
      if (attempt >= maxAttempts || !isTransientNetworkError(error, method)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 250));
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
