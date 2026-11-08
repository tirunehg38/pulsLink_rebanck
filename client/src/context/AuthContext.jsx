/**
 * PulseLink Authentication & RBAC Context
 * Manages Supabase Auth session, profile sync, and role permissions.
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
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authError, setAuthError] = useState(null);

  // Tracks the sequence of profile requests to discard stale responses and prevent duplicate requests
  const latestRequestIdRef = useRef(0);
  const inFlightPromiseRef = useRef(null);

  /**
   * Internal profile fetcher with deduplication and stale response protection.
   */
  const fetchProfileInternal = useCallback(async () => {
    // If a request is already running for the current cycle, reuse it
    if (inFlightPromiseRef.current) {
      return inFlightPromiseRef.current;
    }

    const currentRequestId = ++latestRequestIdRef.current;
    setStatus(AuthStatus.PROFILE_LOADING);

    const promise = (async () => {
      try {
        const data = await api.get('/api/profiles/me');

        // Check if request is stale or user signed out in the meantime
        if (currentRequestId !== latestRequestIdRef.current) {
          return null;
        }

        setProfile(data);
        setAuthError(null);
        setStatus(AuthStatus.READY);
        return data;
      } catch (err) {
        if (currentRequestId !== latestRequestIdRef.current) {
          return null;
        }

        console.warn('[AuthContext] Unable to load profile:', err.message);
        setProfile(null);
        setAuthError(err.message || 'Unable to load profile.');
        setStatus(AuthStatus.ERROR);
        return null;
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

    // 1. Initial session check on application start
    async function initSession() {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error) throw error;

        if (!mounted) return;

        if (session?.user) {
          setUser(session.user);
          await fetchProfileInternal(session.user.id);
        } else {
          setUser(null);
          setProfile(null);
          setStatus(AuthStatus.SIGNED_OUT);
        }
      } catch (err) {
        if (mounted) {
          console.error('[AuthContext] Session initialization error:', err);
          setUser(null);
          setProfile(null);
          setAuthError(err.message);
          setStatus(AuthStatus.ERROR);
        }
      }
    }

    initSession();

    // 2. Auth State Change Listener (Kept strictly SYNCHRONOUS)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (event === 'SIGNED_OUT' || !session?.user) {
        latestRequestIdRef.current++;
        inFlightPromiseRef.current = null;
        setUser(null);
        setProfile(null);
        setAuthError(null);
        setStatus(AuthStatus.SIGNED_OUT);
        disconnectSocket();
      } else if (session?.user) {
        setUser(session.user);
        // Schedule profile fetch outside synchronous callback
        queueMicrotask(() => {
          if (mounted) {
            fetchProfileInternal(session.user.id);
          }
        });
      }
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [fetchProfileInternal]);

  /**
   * Email and password sign in
   */
  const signIn = async (email, password) => {
    setAuthError(null);
    setStatus(AuthStatus.PROFILE_LOADING);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      setUser(data.user);
      const userProfile = await fetchProfileInternal(data.user.id);
      return { user: data.user, profile: userProfile };
    } catch (err) {
      setAuthError(err.message);
      setStatus(AuthStatus.SIGNED_OUT);
      throw err;
    }
  };

  /**
   * Public registration - NO role parameter allowed
   */
  const signUp = async ({ email, password, fullName, phone }) => {
    setAuthError(null);
    setStatus(AuthStatus.PROFILE_LOADING);
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            phone_number: phone || null
          }
        }
      });
      if (error) throw error;

      // If email confirmation is required and no session was returned, user must check email
      if (!data.session) {
        setUser(null);
        setProfile(null);
        setStatus(AuthStatus.CONFIRMATION_PENDING);
        return { needsConfirmation: true, user: data.user };
      }

      // If session was immediately granted
      setUser(data.user);
      const userProfile = await fetchProfileInternal(data.user.id);
      return { needsConfirmation: false, user: data.user, profile: userProfile };
    } catch (err) {
      setAuthError(err.message);
      setStatus(AuthStatus.SIGNED_OUT);
      throw err;
    }
  };

  /**
   * Authenticated sign out with explicit error checking and teardown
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
      setUser(null);
      setProfile(null);
      setAuthError(null);
      setStatus(AuthStatus.SIGNED_OUT);
      disconnectSocket();
    }
  };

  // Safe role resolution: NO default fallback to 'donor' when profile is unavailable
  const role = profile?.role || null;
  const hospitalId = profile?.staff?.hospitalId || null;
  const isDonor = role === 'donor';
  const isStaff = role === 'hospital_staff';
  const isAdmin = role === 'admin';

  // Incomplete donor profile vs error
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
    user,
    profile,
    role,
    hospitalId,
    isDonor,
    isStaff,
    isAdmin,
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
    refreshProfile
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
