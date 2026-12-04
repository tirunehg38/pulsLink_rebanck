import crypto from 'node:crypto';
import { resilientFetch, supabaseAdmin } from '../config/supabaseAdmin.js';

const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;
const JWKS_REFRESH_COOLDOWN_MS = 30 * 1000;

const ALG_HASH_MAP = {
  ES256: 'sha256',
  ES384: 'sha384',
  ES512: 'sha512',
  RS256: 'sha256',
  RS384: 'sha384',
  RS512: 'sha512'
};

let jwksCache = {
  keysByKid: new Map(),
  fetchedAt: 0,
  inFlight: null
};

function decodeBase64UrlJson(segment) {
  const raw = Buffer.from(segment, 'base64url').toString('utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JWT JSON segment');
  }
  return parsed;
}

function getExpectedIssuer() {
  const baseUrl = process.env.SUPABASE_URL?.trim()?.replace(/\/+$/, '');
  return baseUrl ? `${baseUrl}/auth/v1` : null;
}

function isNetworkAuthError(error) {
  if (!error) return false;
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return true;
  const message = String(error.message || '');
  return /fetch failed|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/i.test(message);
}

/**
 * Clears the in-memory JWKS key cache (primarily for unit tests).
 */
export function resetJwksCache() {
  jwksCache = {
    keysByKid: new Map(),
    fetchedAt: 0,
    inFlight: null
  };
}

/**
 * Seeds the in-memory JWKS cache from a JWKS document (primarily for unit tests).
 */
export function setJwksCacheForTest(jwksDocument) {
  const keysByKid = new Map();
  for (const jwk of jwksDocument?.keys || []) {
    if (jwk?.kid) {
      keysByKid.set(jwk.kid, crypto.createPublicKey({ key: jwk, format: 'jwk' }));
    }
  }
  jwksCache = {
    keysByKid,
    fetchedAt: Date.now(),
    inFlight: null
  };
}

async function fetchJwksKeys({ force = false } = {}) {
  const now = Date.now();
  if (!force && jwksCache.keysByKid.size > 0 && now - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS) {
    return jwksCache.keysByKid;
  }
  if (force && now - jwksCache.fetchedAt < JWKS_REFRESH_COOLDOWN_MS && jwksCache.keysByKid.size > 0) {
    return jwksCache.keysByKid;
  }
  if (jwksCache.inFlight) {
    return jwksCache.inFlight;
  }

  const baseUrl = process.env.SUPABASE_URL?.trim()?.replace(/\/+$/, '');
  if (!baseUrl) return null;

  jwksCache.inFlight = (async () => {
    try {
      const response = await resilientFetch(`${baseUrl}/auth/v1/.well-known/jwks.json`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) {
        throw new Error(`JWKS HTTP ${response.status}`);
      }
      const data = await response.json();
      const nextKeys = new Map();
      for (const jwk of data?.keys || []) {
        if (jwk?.kid) {
          nextKeys.set(jwk.kid, crypto.createPublicKey({ key: jwk, format: 'jwk' }));
        }
      }
      if (nextKeys.size > 0) {
        jwksCache.keysByKid = nextKeys;
        jwksCache.fetchedAt = Date.now();
      }
      return jwksCache.keysByKid;
    } catch (err) {
      console.warn('[Auth] Unable to fetch Supabase JWKS:', err?.message || err);
      return jwksCache.keysByKid.size > 0 ? jwksCache.keysByKid : null;
    } finally {
      jwksCache.inFlight = null;
    }
  })();

  return jwksCache.inFlight;
}

function verifySignatureWithPublicKey(alg, signingInput, signatureBytes, publicKey) {
  if (alg === 'EdDSA') {
    return crypto.verify(null, signingInput, publicKey, signatureBytes);
  }
  const hashAlg = ALG_HASH_MAP[alg];
  if (!hashAlg) return false;
  if (alg.startsWith('ES')) {
    return crypto.verify(hashAlg, signingInput, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signatureBytes);
  }
  return crypto.verify(hashAlg, signingInput, publicKey, signatureBytes);
}

function verifyHs256Signature(signingInput, signatureSegment, secret) {
  const expected = crypto.createHmac('sha256', secret).update(signingInput).digest();
  const provided = Buffer.from(signatureSegment, 'base64url');
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(expected, provided);
}

async function tryVerifyJwtLocally(token) {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { handled: false };
  }

  let header;
  let payload;
  try {
    header = decodeBase64UrlJson(parts[0]);
    payload = decodeBase64UrlJson(parts[1]);
  } catch {
    return {
      handled: true,
      user: null,
      error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
    };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === 'number' && payload.exp <= nowSeconds) {
    return {
      handled: true,
      user: null,
      error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
    };
  }
  if (typeof payload.nbf === 'number' && payload.nbf > nowSeconds + 5) {
    return {
      handled: true,
      user: null,
      error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
    };
  }

  const expectedIssuer = getExpectedIssuer();
  if (expectedIssuer && payload.iss && payload.iss !== expectedIssuer) {
    return {
      handled: true,
      user: null,
      error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
    };
  }

  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    return {
      handled: true,
      user: null,
      error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
    };
  }

  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
  const alg = header.alg;

  // HS256 verification when SUPABASE_JWT_SECRET is explicitly configured
  const jwtSecret = process.env.SUPABASE_JWT_SECRET?.trim();
  if (alg === 'HS256' && jwtSecret) {
    const valid = verifyHs256Signature(signingInput, parts[2], jwtSecret);
    return valid
      ? { handled: true, user: { id: payload.sub, email: payload.email || null }, error: null }
      : {
          handled: true,
          user: null,
          error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
        };
  }

  // Asymmetric JWKS verification (ES256 / RS256 / EdDSA)
  if ((ALG_HASH_MAP[alg] || alg === 'EdDSA') && header.kid) {
    // Skip remote JWKS calls during unit tests unless cache was explicitly seeded by the test
    if (process.env.NODE_ENV === 'test' && jwksCache.keysByKid.size === 0) {
      return { handled: false };
    }

    let keys = await fetchJwksKeys({ force: false });

    let publicKey = keys?.get(header.kid);
    if (!publicKey && process.env.NODE_ENV !== 'test') {
      keys = await fetchJwksKeys({ force: true });
      publicKey = keys?.get(header.kid);
    }

    if (publicKey) {
      let valid = false;
      try {
        const signatureBytes = Buffer.from(parts[2], 'base64url');
        valid = verifySignatureWithPublicKey(alg, signingInput, signatureBytes, publicKey);
      } catch {
        valid = false;
      }
      return valid
        ? { handled: true, user: { id: payload.sub, email: payload.email || null }, error: null }
        : {
            handled: true,
            user: null,
            error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
          };
    }
  }

  return { handled: false };
}

/**
 * Verifies a Supabase access token locally via JWKS/JWT secret when possible,
 * falling back to supabaseAdmin.auth.getUser(token) with distinct handling for
 * upstream network failures vs. invalid/expired tokens.
 */
export async function verifyAccessToken(token, authClient = supabaseAdmin) {
  if (!token || typeof token !== 'string') {
    return {
      user: null,
      error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
    };
  }

  // In test mode, honor monkeypatched authClient.auth.getUser unless JWKS cache was explicitly seeded
  const hasSeededTestJwks = process.env.NODE_ENV === 'test' && jwksCache.keysByKid.size > 0;
  if (process.env.NODE_ENV !== 'test' || hasSeededTestJwks) {
    const localResult = await tryVerifyJwtLocally(token);
    if (localResult.handled) {
      return { user: localResult.user, error: localResult.error };
    }
  }

  try {
    const authentication = await authClient.auth.getUser(token);
    const { data: { user } = {}, error: authError } = authentication || {};
    if (authError || !user) {
      if (isNetworkAuthError(authError)) {
        console.error('[Auth] Supabase Auth unreachable:', authError?.message || authError);
        return {
          user: null,
          error: {
            status: 503,
            message: 'Authentication service temporarily unreachable. Please retry.',
            isNetworkError: true
          }
        };
      }
      return {
        user: null,
        error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
      };
    }
    return { user, error: null };
  } catch (err) {
    if (isNetworkAuthError(err)) {
      console.error('[Auth] Supabase Auth request threw network error:', err?.message || err);
      return {
        user: null,
        error: {
          status: 503,
          message: 'Authentication service temporarily unreachable. Please retry.',
          isNetworkError: true
        }
      };
    }
    return {
      user: null,
      error: { status: 401, message: 'Unauthorized: Invalid or expired token.', isNetworkError: false }
    };
  }
}
