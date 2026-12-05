/**
 * PulseLink Authenticated API Client
 * Injects Supabase Auth JWT token into all requests made to the PulseLink Express API.
 */

import { supabase } from './supabase.js';

const BASE_URL = (import.meta.env.VITE_SERVER_URL || 'http://localhost:5000').trim().replace(/\/+$/, '');
const EXPIRY_REFRESH_BUFFER_MS = 30 * 1000;

let refreshPromise = null;

async function refreshSessionOnce() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const { data, error } = await supabase.auth.refreshSession();
        if (error) {
          const isRetryable = error.name === 'AuthRetryableFetchError' || error.status === 0;
          if (!isRetryable) {
            await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          }
          return null;
        }
        return data?.session?.access_token || null;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function getValidAccessToken({ forceRefresh = false } = {}) {
  try {
    if (forceRefresh) {
      return await refreshSessionOnce();
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return null;

    const expiresAtMs = session.expires_at ? session.expires_at * 1000 : 0;
    if (!session.access_token || (expiresAtMs && expiresAtMs <= Date.now() + EXPIRY_REFRESH_BUFFER_MS)) {
      const refreshedToken = await refreshSessionOnce();
      return refreshedToken || session.access_token || null;
    }

    return session.access_token;
  } catch (err) {
    console.warn('[API Client] Could not resolve session token', err);
    return null;
  }
}

async function getAuthHeader(forceRefresh = false) {
  const token = await getValidAccessToken({ forceRefresh });
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(path, options = {}) {
  const { _retried = false, ...fetchOptions } = options;
  const hasExplicitAuth = Boolean(fetchOptions.headers?.Authorization || fetchOptions.headers?.authorization);
  const authHeaders = hasExplicitAuth ? {} : await getAuthHeader(false);
  const url = path.startsWith('http') ? path : `${BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;

  const headers = {
    'Content-Type': 'application/json',
    ...authHeaders,
    ...fetchOptions.headers
  };

  const config = {
    ...fetchOptions,
    headers
  };

  if (config.body && typeof config.body === 'object' && !(config.body instanceof FormData)) {
    config.body = JSON.stringify(config.body);
  }

  const response = await fetch(url, config);

  if (response.status === 401 && !_retried && !hasExplicitAuth) {
    const refreshedToken = await refreshSessionOnce();
    if (refreshedToken) {
      return request(path, { ...options, _retried: true });
    }
  }

  let data;
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    const errorMessage = data?.error || data?.message || `HTTP Error ${response.status}`;
    const error = new Error(errorMessage);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' })
};

export default api;
