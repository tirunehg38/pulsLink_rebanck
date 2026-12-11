import { dashboardPath, loginDestination } from '../lib/roleRouting.js';
/**
 * PulseLink Unified Public Authentication View
 * 
 * Supports:
 * - Login (email/password)
 * - Signup (name, email, password, optional phone)
 * - Check Email (confirmation instructions & resend)
 * - Auth Callback (confirmation, invite, and recovery processor)
 * - Forgot Password (recovery email request with generic message)
 * - Reset Password (accept recovery session and set new password)
 * - Access Denied (explain missing permissions & pending hospital assignment)
 */

import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import {
  Mail,
  Lock,
  User,
  Phone,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  LogOut,
  Hospital
} from 'lucide-react';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import PublicNavbar from '../components/common/PublicNavbar.jsx';
import { useTheme } from '../context/ThemeContext.jsx';

export default function AuthView({ initialMode = 'login' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { darkMode } = useTheme();

  // Mode can be: 'login' | 'signup' | 'check-email' | 'callback' | 'forgot-password' | 'reset-password' | 'access-denied'
  const mode = initialMode || 'login';

  const {
    user,
    role,
    isUnassignedStaff,
    signIn,
    signOut,
    refreshProfile
  } = useAuth();

  // Form State
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Derive default target path by role
  const getDefaultPath = (userRole) => dashboardPath(userRole);

  // ─────────────────────────────────────────────────────────────
  // HANDLERS
  // ─────────────────────────────────────────────────────────────

  // Login Handler
  const handleLogin = async (e) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Please provide both email and password.');
      return;
    }

    setLoading(true);
    try {
      const { profile: authedProfile } = await signIn(email.trim(), password);
      
      navigate(loginDestination(authedProfile, location.state?.from?.pathname), { replace: true });
    } catch (err) {
      console.warn('[AuthView] Sign in error:', err.message);
      setError(err.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  // Signup Handler
  const handleSignup = async (e) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('Please provide your full legal name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    const normalizedPhone = phone.trim() ? phone.trim().replace(/[\s\-()]/g, '') : '';
    if (normalizedPhone && !/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setError('Phone number must follow international E.164 format (e.g. +251911223344).');
      return;
    }

    setLoading(true);
    try {
      await api.post('/api/donors/register-remote', {
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: normalizedPhone || null
      });

      const { profile: authedProfile } = await signIn({
        email: email.trim(),
        password
      });
      navigate(loginDestination(authedProfile), { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  // Resend Confirmation Email
  const handleResendConfirmation = async () => {
    const targetEmail = email.trim() || searchParams.get('email');
    if (!targetEmail) {
      setError('Email address is missing.');
      return;
    }
    if (resendCooldown > 0) return;

    setLoading(true);
    setError(null);
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: targetEmail
      });
      if (resendError) throw resendError;

      setSuccessMessage('A fresh verification link has been sent to your email.');
      setResendCooldown(60);
      const timer = setInterval(() => {
        setResendCooldown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      setError(err.message || 'Failed to resend confirmation email.');
    } finally {
      setLoading(false);
    }
  };

  // Forgot Password Handler
  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const redirectUrl = `${window.location.origin}/auth/callback`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: redirectUrl
      });
      if (resetError) throw resetError;

      // Generic message to prevent user enumeration
      setSuccessMessage('If an account is associated with this email, instructions to reset your password have been sent.');
    } catch {
      // Still show success or generic error for privacy
      setSuccessMessage('If an account is associated with this email, instructions to reset your password have been sent.');
    } finally {
      setLoading(false);
    }
  };

  // Reset Password Handler
  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;

      setSuccessMessage('Your password has been successfully updated.');
      const userProfile = await refreshProfile();
      setTimeout(() => {
        const targetRole = userProfile?.role || 'donor';
        navigate(getDefaultPath(targetRole), { replace: true });
      }, 1500);
    } catch (err) {
      setError(err.message || 'Failed to update password. Your recovery link may have expired.');
    } finally {
      setLoading(false);
    }
  };

  // Auth Callback Processor
  useEffect(() => {
    if (mode !== 'callback') return;

    let active = true;

    async function processCallback() {
      setLoading(true);
      setError(null);

      // Check hash fragment for errors or tokens
      const hash = window.location.hash;
      const params = new URLSearchParams(hash.replace(/^#/, ''));
      const errorDesc = params.get('error_description') || searchParams.get('error_description');
      const type = params.get('type') || searchParams.get('type');

      if (errorDesc) {
        if (active) {
          setError(decodeURIComponent(errorDesc).replace(/\+/g, ' '));
          setLoading(false);
        }
        return;
      }

      // Handle PKCE code if present in URL search params
      const code = searchParams.get('code');
      if (code) {
        try {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
        } catch (err) {
          if (active) {
            setError(err.message || 'Security verification token invalid or expired.');
            setLoading(false);
          }
          return;
        }
      }

      // Check current session
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session) {
        if (active) {
          setError('Verification link is invalid or has expired. Please request a new one.');
          setLoading(false);
        }
        return;
      }

      // If recovery or invite flow, redirect to set/reset password
      if (type === 'recovery' || type === 'invite') {
        if (active) {
          navigate('/reset-password', { replace: true });
        }
        return;
      }

      // Normal signup confirmation or existing session login
      try {
        const userProfile = await refreshProfile();
        if (!active) return;

        const targetRole = userProfile?.role || 'donor';
        if (targetRole === 'donor' && (!userProfile?.donor || !userProfile?.donor?.blood_type)) {
          navigate('/onboarding/donor', { replace: true });
        } else {
          navigate(getDefaultPath(targetRole), { replace: true });
        }
      } catch {
        if (active) {
          setError('Session confirmed, but profile synchronization encountered an error.');
          setLoading(false);
        }
      }
    }

    processCallback();

    return () => {
      active = false;
    };
  }, [mode, navigate, refreshProfile, searchParams]);

  // ─────────────────────────────────────────────────────────────
  // RENDER SECTIONS
  // ─────────────────────────────────────────────────────────────

  const fieldCls = `w-full border text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors outline-none ${
    darkMode
      ? 'bg-[#090D16] border-slate-700/80 focus:border-[#1D63FF] focus:ring-1 focus:ring-[#1D63FF] text-white placeholder:text-slate-500'
      : 'bg-white border-slate-200 focus:border-[#1D63FF] focus:ring-2 focus:ring-blue-500/15 text-slate-900 placeholder:text-slate-400'
  }`;

  const primaryBtnCls =
    'w-full mt-2 bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 disabled:opacity-50 text-white text-xs font-bold py-3 rounded-full transition-all shadow-[0_10px_24px_rgba(29,99,255,0.3)] flex items-center justify-center gap-2 cursor-pointer';

  const secondaryBtnCls = `w-full text-xs font-semibold py-2.5 rounded-full border transition-all flex items-center justify-center gap-2 cursor-pointer ${
    darkMode
      ? 'bg-[#090D16] hover:bg-slate-800 text-slate-200 border-slate-700'
      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
  }`;

  const labelCls = `block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`;
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const headingCls = `text-lg font-extrabold tracking-tight ${darkMode ? 'text-white' : 'text-[#0F172A]'}`;

  return (
    <div
      className={`min-h-screen flex flex-col justify-center items-center px-4 pt-24 pb-10 font-sans relative overflow-hidden transition-colors duration-300 ${
        darkMode
          ? 'bg-[#090D16] text-white'
          : 'bg-gradient-to-b from-[#F4F8FF] via-white to-[#F4F8FF] text-slate-900'
      }`}
    >
      <PublicNavbar />

      <div className="pointer-events-none absolute top-24 -right-32 w-80 h-80 rounded-full bg-[#1D63FF]/15 blur-3xl" />
      <div className="pointer-events-none absolute bottom-16 -left-32 w-80 h-80 rounded-full bg-sky-400/15 blur-3xl" />

      {/* Main Auth Card */}
      <div
        className={`w-full max-w-md border rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl relative z-10 overflow-hidden pl-modal-pop ${
          darkMode
            ? 'bg-[#111827]/90 border-slate-800'
            : 'bg-white/95 border-slate-200 shadow-[0_20px_60px_rgba(15,23,42,0.08)]'
        }`}
      >
        
        {/* Error Notification */}
        {error && (
          <div
            className={`mb-5 p-3 rounded-2xl border text-xs flex items-start gap-2.5 ${
              darkMode ? 'bg-red-950/60 border-red-500/40 text-red-200' : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{error}</div>
          </div>
        )}

        {/* Success Notification */}
        {successMessage && (
          <div
            className={`mb-5 p-3 rounded-2xl border text-xs flex items-start gap-2.5 ${
              darkMode
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{successMessage}</div>
          </div>
        )}

        {/* 1. LOGIN SCREEN */}
        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1">
              <h2 className={headingCls}>Sign In to PulseLink</h2>
              <p className={`text-xs ${mutedCls}`}>
                Access clinical operations, donor dispatch, or system administration.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <div>
                <label className={labelCls}>Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="officer@felegehiwot.gov.et"
                    className={fieldCls}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className={`text-xs font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-[11px] font-semibold text-[#1D63FF] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className={fieldCls}
                  />
                </div>
              </div>
            </div>

            <button type="submit" disabled={loading} className={primaryBtnCls}>
              {loading ? <LoadingSpinner size="sm" /> : <span>Sign In</span>}
            </button>

            <div className={`pt-2 text-center text-xs ${mutedCls}`}>
              <span>Need a donor account? </span>
              <Link to="/signup" className="text-[#1D63FF] font-semibold hover:underline">
                Create Account
              </Link>
            </div>
          </form>
        )}

        {/* 2. SIGNUP SCREEN */}
        {mode === 'signup' && (
          <form onSubmit={handleSignup} className="space-y-4">
            <div className="space-y-1">
              <h2 className={headingCls}>Create PulseLink Account</h2>
              <p className={`text-xs ${mutedCls}`}>
                Register to receive emergency blood alerts and save lives in Bahir Dar.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <div>
                <label className={labelCls}>Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Abebe Bikila"
                    className={fieldCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="donor@example.com"
                    className={fieldCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Phone Number (Optional)</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+251911223344"
                    className={`${fieldCls} font-mono`}
                  />
                </div>
                <span className={`text-[10px] mt-1 block ${mutedCls}`}>
                  International E.164 format for emergency SMS dispatches.
                </span>
              </div>

              <div>
                <label className={labelCls}>Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className={fieldCls}
                  />
                </div>
              </div>
            </div>

            <button type="submit" disabled={loading} className={primaryBtnCls}>
              {loading ? <LoadingSpinner size="sm" /> : <span>Create Account</span>}
            </button>

            <div className={`pt-2 text-center text-xs ${mutedCls}`}>
              <span>Already registered? </span>
              <Link to="/login" className="text-[#1D63FF] font-semibold hover:underline">
                Sign In
              </Link>
            </div>
          </form>
        )}

        {/* 3. CHECK EMAIL SCREEN */}
        {mode === 'check-email' && (
          <div className="text-center space-y-4 py-2">
            <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-[#1D63FF] flex items-center justify-center mx-auto">
              <Mail className="w-6 h-6 animate-pulse" />
            </div>

            <div className="space-y-1.5">
              <h2 className={headingCls}>Check Your Inbox</h2>
              <p className={`text-xs ${mutedCls}`}>
                We have dispatched a verification link to:
              </p>
              <p
                className={`text-xs font-mono font-bold text-[#1D63FF] py-1.5 px-3 rounded-xl border break-all ${
                  darkMode ? 'bg-[#090D16] border-slate-800' : 'bg-blue-50 border-blue-200'
                }`}
              >
                {email || searchParams.get('email') || 'your email address'}
              </p>
            </div>

            <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
              Click the link in the message to activate your session and access the regional emergency network.
            </p>

            <div className="pt-2 space-y-2.5">
              <button
                type="button"
                onClick={handleResendConfirmation}
                disabled={loading || resendCooldown > 0}
                className={secondaryBtnCls}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>
                  {resendCooldown > 0
                    ? `Resend available in ${resendCooldown}s`
                    : 'Resend Confirmation Email'}
                </span>
              </button>

              <Link
                to="/login"
                className="block text-xs font-semibold text-[#1D63FF] hover:underline"
              >
                Return to Sign In
              </Link>
            </div>
          </div>
        )}

        {/* 4. AUTH CALLBACK SCREEN */}
        {mode === 'callback' && (
          <div className="text-center space-y-4 py-4">
            {loading ? (
              <>
                <LoadingSpinner size="lg" className="mx-auto text-[#1D63FF]" />
                <div className="space-y-1">
                  <h3 className={`text-sm font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    Verifying Telemetry Credentials
                  </h3>
                  <p className={`text-xs ${mutedCls}`}>
                    Synchronizing your authentication session with PulseLink...
                  </p>
                </div>
              </>
            ) : error ? (
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-full bg-red-500/15 border border-red-500/40 text-red-500 flex items-center justify-center mx-auto">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <h3 className={`text-sm font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                  Verification Incomplete
                </h3>
                <p className="text-xs text-red-500 leading-relaxed">{error}</p>
                <div className="pt-2">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold"
                  >
                    <span>Proceed to Sign In</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* 5. FORGOT PASSWORD SCREEN */}
        {mode === 'forgot-password' && (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            <div className="space-y-1">
              <h2 className={headingCls}>Password Recovery</h2>
              <p className={`text-xs ${mutedCls}`}>
                Enter your verified email address to receive password reset instructions.
              </p>
            </div>

            <div className="pt-2">
              <label className={labelCls}>Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.gov.et"
                  className={fieldCls}
                />
              </div>
            </div>

            <button type="submit" disabled={loading} className={primaryBtnCls}>
              {loading ? <LoadingSpinner size="sm" /> : <span>Send Recovery Email</span>}
            </button>

            <div className="pt-2 text-center text-xs">
              <Link to="/login" className="text-[#1D63FF] font-semibold hover:underline">
                Back to Sign In
              </Link>
            </div>
          </form>
        )}

        {/* 6. RESET PASSWORD SCREEN */}
        {mode === 'reset-password' && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="space-y-1">
              <h2 className={headingCls}>Set New Password</h2>
              <p className={`text-xs ${mutedCls}`}>
                Choose a strong password to secure your PulseLink identity.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <div>
                <label className={labelCls}>New Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className={fieldCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Confirm New Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your password"
                    className={fieldCls}
                  />
                </div>
              </div>
            </div>

            <button type="submit" disabled={loading} className={primaryBtnCls}>
              {loading ? <LoadingSpinner size="sm" /> : <span>Update Password</span>}
            </button>
          </form>
        )}

        {/* 7. ACCESS DENIED / HOSPITAL ASSIGNMENT PENDING SCREEN */}
        {mode === 'access-denied' && (
          <div className="text-center space-y-4 py-2">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-500 flex items-center justify-center mx-auto">
              <Hospital className="w-6 h-6" />
            </div>

            {isUnassignedStaff ? (
              <div className="space-y-2">
                <h2 className={headingCls}>Hospital Assignment Pending</h2>
                <p className={`text-xs leading-relaxed ${mutedCls}`}>
                  Your account has been granted hospital staff credentials, but has not yet been bound to an active clinical facility.
                </p>
                <div
                  className={`p-3 border rounded-xl text-left text-xs space-y-1 ${
                    darkMode ? 'bg-[#090D16] border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div>
                    <strong>Account:</strong> {user?.email}
                  </div>
                  <div>
                    <strong>Role:</strong> Hospital Staff
                  </div>
                  <div>
                    <strong>Status:</strong> Facility allocation pending admin review
                  </div>
                </div>
                <p className={`text-[11px] ${mutedCls}`}>
                  Please contact the Bahir Dar Regional Blood Bank Administrator to finalize your hospital station.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <h2 className={headingCls}>Access Restricted</h2>
                <p className={`text-xs leading-relaxed ${mutedCls}`}>
                  You do not possess the required role permissions to view this operational zone.
                </p>
                <div
                  className={`p-3 border rounded-xl text-xs ${
                    darkMode ? 'bg-[#090D16] border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  Your current operational role is{' '}
                  <strong className="uppercase font-mono">{role || 'Unassigned'}</strong>.
                </div>
              </div>
            )}

            <div className="pt-2 space-y-2">
              {role ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setLoading(true);
                    try {
                      const p = await refreshProfile();
                      navigate(getDefaultPath(p?.role || role));
                    } catch {
                      navigate(getDefaultPath(role));
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className={primaryBtnCls}
                >
                  {loading ? <LoadingSpinner size="sm" /> : <span>Go to Permitted Dashboard</span>}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setLoading(true);
                    try {
                      const p = await refreshProfile();
                      if (p?.role) {
                        navigate(getDefaultPath(p.role));
                      }
                    } catch {
                      // Profile refresh error handled in context
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className={primaryBtnCls}
                >
                  {loading ? <LoadingSpinner size="sm" /> : <span>Retry Authorization</span>}
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate('/login');
                }}
                className={secondaryBtnCls}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
