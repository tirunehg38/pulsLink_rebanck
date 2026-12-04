import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
process.env.NODE_ENV = 'test';

const {
  verifyAccessToken,
  setJwksCacheForTest,
  resetJwksCache
} = await import('../src/services/authTokenVerifier.js');
const { authenticateUser } = await import('../src/middleware/auth.js');
const { supabaseAdmin } = await import('../src/config/supabaseClient.js');

function signEs256Jwt(payload, privateKey, kid = 'test-kid-1') {
  const header = Buffer.from(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = Buffer.from(`${header}.${body}`, 'utf8');
  const sig = crypto.sign('sha256', signingInput, { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `${header}.${body}.${sig.toString('base64url')}`;
}

test('verifyAccessToken validates ES256 JWT locally via JWKS without calling auth.getUser', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-kid-1', alg: 'ES256', use: 'sig' };
  setJwksCacheForTest({ keys: [jwk] });

  const now = Math.floor(Date.now() / 1000);
  const jwt = signEs256Jwt(
    {
      sub: 'user-123',
      email: 'user@example.com',
      iss: 'http://127.0.0.1:54321/auth/v1',
      exp: now + 3600
    },
    privateKey
  );

  let getUserCalled = false;
  const fakeClient = {
    auth: {
      getUser: async () => {
        getUserCalled = true;
        throw new Error('Should not be called');
      }
    }
  };

  try {
    const res = await verifyAccessToken(jwt, fakeClient);
    assert.equal(getUserCalled, false);
    assert.equal(res.error, null);
    assert.deepEqual(res.user, { id: 'user-123', email: 'user@example.com' });
  } finally {
    resetJwksCache();
  }
});

test('verifyAccessToken rejects expired, tampered, and wrong-issuer ES256 JWTs with 401', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-kid-1', alg: 'ES256', use: 'sig' };
  setJwksCacheForTest({ keys: [jwk] });

  const now = Math.floor(Date.now() / 1000);
  const fakeClient = {
    auth: { getUser: async () => ({ data: { user: null }, error: { message: 'Should not reach getUser' } }) }
  };

  try {
    const expiredJwt = signEs256Jwt(
      { sub: 'user-123', iss: 'http://127.0.0.1:54321/auth/v1', exp: now - 60 },
      privateKey
    );
    const expiredRes = await verifyAccessToken(expiredJwt, fakeClient);
    assert.equal(expiredRes.user, null);
    assert.equal(expiredRes.error?.status, 401);

    const validJwt = signEs256Jwt(
      { sub: 'user-123', iss: 'http://127.0.0.1:54321/auth/v1', exp: now + 3600 },
      privateKey
    );
    const tamperedParts = validJwt.split('.');
    tamperedParts[1] = Buffer.from(
      JSON.stringify({ sub: 'admin-999', iss: 'http://127.0.0.1:54321/auth/v1', exp: now + 3600 })
    ).toString('base64url');
    const tamperedRes = await verifyAccessToken(tamperedParts.join('.'), fakeClient);
    assert.equal(tamperedRes.user, null);
    assert.equal(tamperedRes.error?.status, 401);

    const wrongIssJwt = signEs256Jwt(
      { sub: 'user-123', iss: 'https://other-project.supabase.co/auth/v1', exp: now + 3600 },
      privateKey
    );
    const wrongIssRes = await verifyAccessToken(wrongIssJwt, fakeClient);
    assert.equal(wrongIssRes.user, null);
    assert.equal(wrongIssRes.error?.status, 401);
  } finally {
    resetJwksCache();
  }
});

test('verifyAccessToken and authenticateUser return 503 instead of 401 when Supabase Auth has a network failure', async () => {
  resetJwksCache();
  const originalGetUser = supabaseAdmin.auth.getUser;
  supabaseAdmin.auth.getUser = async () => ({
    data: { user: null },
    error: { name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' }
  });

  try {
    const verifyRes = await verifyAccessToken('non-jwt-fallback-token', supabaseAdmin);
    assert.equal(verifyRes.user, null);
    assert.equal(verifyRes.error?.status, 503);
    assert.equal(verifyRes.error?.isNetworkError, true);

    let statusCode = null;
    let jsonBody = null;
    const req = { headers: { authorization: 'Bearer non-jwt-fallback-token' } };
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(body) {
        jsonBody = body;
        return this;
      }
    };
    let nextCalled = false;
    await authenticateUser(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(statusCode, 503);
    assert.match(jsonBody.error, /temporarily unreachable/i);
  } finally {
    supabaseAdmin.auth.getUser = originalGetUser;
  }
});
