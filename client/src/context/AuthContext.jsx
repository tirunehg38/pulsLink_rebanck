/**
 * PulseLink Authentication & RBAC Context
 * Manages Supabase Auth session, profile sync, and role permissions.
 */

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase.js';
import { api } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const fetchProfile = useCallback(async () => {
    try {
      const data = await api.get('/api/profiles/me');
      setProfile(data);
      return data;
    } catch (err) {
      console.warn('[AuthContext] Unable to load profile:', err.message);
      setProfile(null);
      return null;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    return await fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    let mounted = true;

    async function initSession() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user && mounted) {
          setUser(session.user);
          await fetchProfile();
        }
      } catch (err) {
        console.error('[AuthContext] Session init error:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    initSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        setUser(session.user);
        await fetchProfile();
      } else {
        setUser(null);
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [fetchProfile]);

  const signIn = async (email, password) => {
    setAuthError(null);
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setUser(data.user);
      const userProfile = await fetchProfile();
      return { user: data.user, profile: userProfile };
    } catch (err) {
      setAuthError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const signUp = async ({ email, password, fullName, phone, role = 'donor', bloodType, latitude, longitude }) => {
    setAuthError(null);
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            phone_number: phone,
            role
          }
        }
      });
      if (error) throw error;

      setUser(data.user);

      // If registered as donor with blood type, register in donors table
      if (data.session && role === 'donor' && bloodType && latitude !== undefined && longitude !== undefined) {
        try {
          await api.post('/api/donors/register', {
            bloodType,
            phone,
            latitude,
            longitude,
            available: true,
            smsNotificationsEnabled: true
          });
        } catch (donorErr) {
          console.warn('[AuthContext] Donor registration deferred:', donorErr.message);
        }
      }

      await fetchProfile();
      return data;
    } catch (err) {
      setAuthError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    setLoading(true);
    try {
      await supabase.auth.signOut();
      setUser(null);
      setProfile(null);
    } catch (err) {
      console.error('[AuthContext] Sign out error:', err);
    } finally {
      setLoading(false);
    }
  };

  const role = profile?.role || 'donor';
  const hospitalId = profile?.staff?.hospitalId || null;
  const isDonor = role === 'donor';
  const isStaff = role === 'hospital_staff';
  const isAdmin = role === 'admin';

  const value = {
    user,
    profile,
    role,
    hospitalId,
    isDonor,
    isStaff,
    isAdmin,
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
