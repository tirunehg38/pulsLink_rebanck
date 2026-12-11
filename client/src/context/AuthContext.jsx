/**
 * PulseLink Authentication & RBAC Context
 * Manages Supabase Auth session, profile sync, role permissions, and graceful fallbacks.
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase.js';
import { api } from '../lib/api.js';
import { disconnectSocket } from '../lib/socket.js';

export const AuthStatus = Object.freeze({
  INITIALIZING: 'INITIALIZING',
  SIGNED_OUT: 'SIGNED_OUT',
  CONFIRMATION_PENDING: 'CONFIRMATION_PENDING',
  PROFILE_LOADING: 'PROFILE_LOADING',
  READY: 'READY',
  ERROR: 'ERROR'
});

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [status, setStatus] = useState(AuthStatus.INITIALIZING);
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authError, setAuthError] = useState(null);

  // Sequence ref to discard stale responses and avoid race conditions
  const latestRequestIdRef = useRef(0);
  const inFlightPromiseRef = useRef(null);

  /**
   * Internal profile fetcher with request deduplication, stale response prevention,
   * and multi-tier fallback to direct Supabase queries if the backend API is unreachable.
   */
  const fetchProfileInternal = useCallback(async (userId) => {
    if (!userId) return null;

    if (inFlightPromiseRef.current) {
      return inFlightPromiseRef.current;
    }

    const currentRequestId = ++latestRequestIdRef.current;
    setStatus(AuthStatus.PROFILE_LOADING);

    const promise = (async () => {
      try {
        let profileData = null;

        // 1. Primary Path: Aggregated profile through backend API
        try {
          profileData = await api.get('/api/profiles/me');
        } catch (apiErr) {
          if (apiErr?.status === 401) {
            await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
            if (currentRequestId === latestRequestIdRef.current) {
              setSession(null);
              setUser(null);
              setProfile(null);
              setAuthError('Your session has expired. Please sign in again.');
              setStatus(AuthStatus.SIGNED_OUT);
              disconnectSocket();
            }
            return null;
          }
          console.warn('[AuthContext] Backend /api/profiles/me failed, falling back to direct Supabase query:', apiErr.message);

          // 2. Direct Supabase Fallback: query public.profiles
          const { data: profileRow, error: pError } = await supabase
            .from('profiles')
            .select('id, full_name, phone_number, role, hospital_id')
            .eq('id', userId)
            .maybeSingle();

          if (pError) throw pError;

          if (profileRow) {
            profileData = {
              id: profileRow.id,
              fullName: profileRow.full_name,
              phoneNumber: profileRow.phone_number,
              role: profileRow.role,
              email: (await supabase.auth.getUser())?.data?.user?.email || ''
            };

            // If facility staff (hospital_staff or mini_bank_staff), query public.hospital_staff
            if (profileRow.role === 'hospital_staff' || profileRow.role === 'mini_bank_staff') {
              let assignedHospId = profileRow.hospital_id || null;
              let staffRole = 'staff';

              const { data: staffRow } = await supabase
                .from('hospital_staff')
                .select('hospital_id, staff_role')
                .eq('user_id', userId)
                .maybeSingle();

              if (staffRow) {
                assignedHospId = staffRow.hospital_id || assignedHospId;
                staffRole = staffRow.staff_role || staffRole;
              }

              if (assignedHospId) {
                profileData.staff = {
                  hospitalId: assignedHospId,
                  staffRole,
                  hospitalName: 'Assigned Hospital',
                  verified: true
                };
                profileData.hospital_id = assignedHospId;
              }
            } else if (profileRow.role === 'donor') {
              const { data: donorRow } = await supabase
                .from('donors')
                .select('id, blood_type, available, last_donation_date')
                .eq('profile_id', userId)
                .maybeSingle();

              if (donorRow) {
                profileData.donor = donorRow;
              }
            }
          }
        }

        // Stale response guard
        if (currentRequestId !== latestRequestIdRef.current) {
          return null;
        }

        // 3. Metadata Fallback: Handle newly registered user before DB triggers finish
        if (!profileData) {
          const authUser = (await supabase.auth.getUser())?.data?.user;
          const userMeta = authUser?.user_metadata || {};
          profileData = {
            id: userId,
            fullName: userMeta.full_name || 'PulseLink Member',
            phoneNumber: userMeta.phone_number || null,
            role: userMeta.role || 'donor',
            email: authUser?.email || ''
          };
        }

        setProfile(profileData);
        setAuthError(null);
        setStatus(AuthStatus.READY);
        return profileData;
      } catch (err) {
        if (currentRequestId !== latestRequestIdRef.current) {
          return null;
        }

        console.warn('[AuthContext] Unable to load profile, providing safe fallback:', err.message);

        // Safe fallback so user is never locked in a blank loading screen
        const safeFallback = {
          id: userId,
          fullName: 'PulseLink Member',
          role: 'donor'
        };
        setProfile(safeFallback);
        setAuthError(err.message || 'Unable to load profile.');
        setStatus(AuthStatus.READY);
        return safeFallback;
      } finally {
        inFlightPromiseRef.current = null;
      }
    })();

    inFlightPromiseRef.current = promise;
    return promise;
  }, []);

  const refreshProfile = useCallback(async () => {
    return await fetchProfileInternal(user?.id);
  }, [fetchProfileInternal, user?.id]);

  useEffect(() => {
    let mounted = true;

    // 1. Initial session check on mount
    async function initSession() {
      try {
        const { data: { session: initialSession }, error } = await supabase.auth.getSession();
        if (error) throw error;

        if (!mounted) return;

        if (initialSession?.user) {
          setSession(initialSession);
          setUser(initialSession.user);
          await fetchProfileInternal(initialSession.user.id);
        } else {
          setSession(null);
          setUser(null);
          setProfile(null);
          setStatus(AuthStatus.SIGNED_OUT);
        }
      } catch (err) {
        if (mounted) {
          console.error('[AuthContext] Session initialization error:', err);
          setSession(null);
          setUser(null);
          setProfile(null);
          setAuthError(err.message);
          setStatus(AuthStatus.ERROR);
        }
      }
    }

    initSession();

    // 2. Auth State Change Listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!mounted) return;

      if (event === 'SIGNED_OUT' || !newSession?.user) {
        latestRequestIdRef.current++;
        inFlightPromiseRef.current = null;
        setSession(null);
        setUser(null);
        setProfile(null);
        setAuthError(null);
        setStatus(AuthStatus.SIGNED_OUT);
        disconnectSocket();
      } else if (newSession?.user) {
        setSession(newSession);
        setUser(newSession.user);
        if (event !== 'TOKEN_REFRESHED') {
          queueMicrotask(() => {
            if (mounted) {
              fetchProfileInternal(newSession.user.id);
            }
          });
        }
      }
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [fetchProfileInternal]);

  /**
   * Dual-signature sign-in: supports signIn({ email, password }) or signIn(email, password)
   */
  const signIn = async (arg1, arg2) => {
    setAuthError(null);
    setStatus(AuthStatus.PROFILE_LOADING);

    let email, password;
    if (typeof arg1 === 'object' && arg1 !== null) {
      email = arg1.email;
      password = arg1.password;
    } else {
      email = arg1;
      password = arg2;
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      setSession(data.session);
      setUser(data.user);
      const userProfile = await fetchProfileInternal(data.user.id);
      return { user: data.user, session: data.session, profile: userProfile };
    } catch (err) {
      setAuthError(err.message);
      setStatus(AuthStatus.SIGNED_OUT);
      throw err;
    }
  };

  /**
   * Public registration helper:
   * Accepts { email, password, fullName, phone, role, bloodType, hospitalId }
   */
  const signUp = async (payload) => {
    setAuthError(null);
    setStatus(AuthStatus.PROFILE_LOADING);

    const { email, password, fullName, phone, role = 'donor', bloodType, hospitalId } = payload || {};

    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            phone_number: phone || null,
            role: role || 'donor',
            blood_type: bloodType || null,
            hospital_id: hospitalId || null
          }
        }
      });
      if (error) throw error;

      if (!data.session) {
        setSession(null);
        setUser(null);
        setProfile(null);
        setStatus(AuthStatus.CONFIRMATION_PENDING);
        return { needsConfirmation: true, user: data.user };
      }

      setSession(data.session);
      setUser(data.user);
      const userProfile = await fetchProfileInternal(data.user.id);
      return { needsConfirmation: false, user: data.user, session: data.session, profile: userProfile };
    } catch (err) {
      setAuthError(err.message);
      setStatus(AuthStatus.SIGNED_OUT);
      throw err;
    }
  };

  /**
   * Authenticated sign out with explicit socket teardown and state reset.
   */
  const signOut = async () => {
    setStatus(AuthStatus.PROFILE_LOADING);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (err) {
      console.error('[AuthContext] Sign out error:', err);
      throw err;
    } finally {
      latestRequestIdRef.current++;
      inFlightPromiseRef.current = null;
      setSession(null);
      setUser(null);
      setProfile(null);
      setAuthError(null);
      setStatus(AuthStatus.SIGNED_OUT);
      disconnectSocket();
    }
  };

  const avatarStorageKey = useCallback((uid) => (uid ? `pulselink_avatar_${uid}` : null), []);

  const readCachedAvatar = useCallback((uid) => {
    const key = avatarStorageKey(uid);
    if (!key) return null;
    try {
      return localStorage.getItem(key) || null;
    } catch {
      return null;
    }
  }, [avatarStorageKey]);

  const writeCachedAvatar = useCallback((uid, nextUrl) => {
    const key = avatarStorageKey(uid);
    if (!key) return;
    try {
      if (nextUrl) {
        localStorage.setItem(key, nextUrl);
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [avatarStorageKey]);

  const updateProfileAvatar = useCallback(async (nextAvatarUrl) => {
    const cleanUrl = nextAvatarUrl ? String(nextAvatarUrl).trim() : null;
    const uid = user?.id || profile?.id;
    const res = await api.put('/api/profiles/me/avatar', { avatarUrl: cleanUrl });
    const savedUrl = res?.avatarUrl ?? cleanUrl ?? null;
    writeCachedAvatar(uid, savedUrl);
    setProfile((prev) => (prev ? { ...prev, avatarUrl: savedUrl } : prev));
    return savedUrl;
  }, [user?.id, profile?.id, writeCachedAvatar]);

  // Role helpers
  const role = profile?.role || null;
  const hospitalId = profile?.staff?.hospitalId || profile?.hospital_id || profile?.hospitalId || null;
  const avatarUrl =
    profile?.avatarUrl ||
    readCachedAvatar(user?.id || profile?.id) ||
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    '';
  const isDonor = role === 'donor';
  const isStaff = role === 'hospital_staff' || role === 'mini_bank_staff';
  const isMiniBankStaff = role === 'mini_bank_staff';
  const isAdmin = role === 'admin' || role === 'central_admin';
  const isPendingStaff = role === 'pending_staff';

  // State flags
  const needsDonorOnboarding = isDonor && (!profile?.donor || !profile?.donor?.blood_type);
  const isUnassignedStaff = isStaff && !hospitalId;

  const isInitializing = status === AuthStatus.INITIALIZING;
  const isSignedOut = status === AuthStatus.SIGNED_OUT;
  const isConfirmationPending = status === AuthStatus.CONFIRMATION_PENDING;
  const isProfileLoading = status === AuthStatus.PROFILE_LOADING;
  const isReady = status === AuthStatus.READY;
  const isError = status === AuthStatus.ERROR;
  const loading = isInitializing || isProfileLoading;

  const value = {
    status,
    session,
    user,
    profile,
    role,
    hospitalId,
    avatarUrl,
    isDonor,
    isStaff,
    isMiniBankStaff,
    isAdmin,
    isPendingStaff,
    needsDonorOnboarding,
    isUnassignedStaff,
    isInitializing,
    isSignedOut,
    isConfirmationPending,
    isProfileLoading,
    isReady,
    isError,
    loading,
    authError,
    signIn,
    signUp,
    signOut,
    refreshProfile,
    updateProfileAvatar
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
