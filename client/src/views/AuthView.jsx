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
  Hospital,
  Droplet
} from 'lucide-react';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';

export default function AuthView({ initialMode = 'login' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // Mode can be: 'login' | 'signup' | 'check-email' | 'callback' | 'forgot-password' | 'reset-password' | 'access-denied'
  const mode = initialMode || 'login';

  const {
    user,
    role,
    isUnassignedStaff,
    signIn,
    signUp,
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
    if (phone.trim() && !/^\+[1-9]\d{7,14}$/.test(phone.trim())) {
      setError('Phone number must follow international E.164 format (e.g. +251911223344).');
      return;
    }

    setLoading(true);
    try {
      const result = await signUp({
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: phone.trim() || null
      });

      if (result.needsConfirmation) {
        navigate(`/check-email?email=${encodeURIComponent(email.trim())}`);
      } else {
        // Immediate session
        navigate('/onboarding/donor', { replace: true });
      }
    } catch {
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
    } catch {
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
    } catch {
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
        } catch {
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

  return (
    <div className="min-h-screen bg-[#090D16] text-white flex flex-col justify-center items-center px-4 py-8 font-sans selection:bg-red-500/25 selection:text-white">
      {/* Brand Header */}
      <div className="flex flex-col items-center mb-8">
        <div className="w-12 h-12 rounded-2xl bg-[#DC2626] flex items-center justify-center shadow-[0_0_24px_rgba(220,38,38,0.45)] ring-1 ring-red-400/30 mb-3">
          <Droplet className="w-6 h-6 text-white fill-white" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white">PulseLink</h1>
        <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-[#9CA3AF] mt-1">
          BAHIR DAR / BLOOD RESPONSE COMMAND
        </p>
      </div>

      {/* Main Auth Card */}
      <div className="w-full max-w-md bg-[#111827] border border-[#1F2937] rounded-2xl p-6 sm:p-8 shadow-2xl relative overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Error Notification */}
        {error && (
          <div className="mb-5 p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5 animate-in slide-in-from-top-1">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{error}</div>
          </div>
        )}

        {/* Success Notification */}
        {successMessage && (
          <div className="mb-5 p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2.5 animate-in slide-in-from-top-1">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{successMessage}</div>
          </div>
        )}

        {/* 1. LOGIN SCREEN */}
        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white tracking-tight">Sign In to PulseLink</h2>
              <p className="text-xs text-[#9CA3AF]">
                Access clinical operations, donor dispatch, or system administration.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="officer@felegehiwot.gov.et"
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-gray-300">
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-[11px] text-[#22D3EE] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs font-bold py-3 rounded-xl transition-all shadow-[0_0_16px_rgba(220,38,38,0.35)] flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? <LoadingSpinner size="sm" /> : <span>Sign In</span>}
            </button>

            <div className="pt-2 text-center text-xs text-[#9CA3AF]">
              <span>Need a donor account? </span>
              <Link to="/signup" className="text-[#22D3EE] font-semibold hover:underline">
                Create Account
              </Link>
            </div>
          </form>
        )}

        {/* 2. SIGNUP SCREEN */}
        {mode === 'signup' && (
          <form onSubmit={handleSignup} className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white tracking-tight">Create PulseLink Account</h2>
              <p className="text-xs text-[#9CA3AF]">
                Register to receive emergency blood alerts and save lives in Bahir Dar.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Abebe Bikila"
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="donor@example.com"
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Phone Number (Optional)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+251911223344"
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none font-mono"
                  />
                </div>
                <span className="text-[10px] text-[#6B7280] mt-1 block">
                  International E.164 format for emergency SMS dispatches.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs font-bold py-3 rounded-xl transition-all shadow-[0_0_16px_rgba(220,38,38,0.35)] flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? <LoadingSpinner size="sm" /> : <span>Create Account</span>}
            </button>

            <div className="pt-2 text-center text-xs text-[#9CA3AF]">
              <span>Already registered? </span>
              <Link to="/login" className="text-[#22D3EE] font-semibold hover:underline">
                Sign In
              </Link>
            </div>
          </form>
        )}

        {/* 3. CHECK EMAIL SCREEN */}
        {mode === 'check-email' && (
          <div className="text-center space-y-4 py-2">
            <div className="w-12 h-12 rounded-full bg-cyan-950/60 border border-cyan-800 text-[#22D3EE] flex items-center justify-center mx-auto">
              <Mail className="w-6 h-6 animate-pulse" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-white tracking-tight">Check Your Inbox</h2>
              <p className="text-xs text-gray-300">
                We have dispatched a verification link to:
              </p>
              <p className="text-xs font-mono font-bold text-[#22D3EE] bg-[#090D16] py-1.5 px-3 rounded-lg border border-[#1F2937] break-all">
                {email || searchParams.get('email') || 'your email address'}
              </p>
            </div>

            <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
              Click the link in the message to activate your session and access the regional emergency network.
            </p>

            <div className="pt-2 space-y-2.5">
              <button
                type="button"
                onClick={handleResendConfirmation}
                disabled={loading || resendCooldown > 0}
                className="w-full bg-[#182233] hover:bg-[#1E293B] disabled:opacity-50 text-white text-xs font-semibold py-2.5 rounded-xl border border-[#374151] transition-all flex items-center justify-center gap-2 cursor-pointer"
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
                className="block text-xs text-[#9CA3AF] hover:text-white transition-colors"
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
                <LoadingSpinner size="lg" className="mx-auto text-[#22D3EE]" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-white">Verifying Telemetry Credentials</h3>
                  <p className="text-xs text-[#9CA3AF]">
                    Synchronizing your authentication session with PulseLink...
                  </p>
                </div>
              </>
            ) : error ? (
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-full bg-red-950/60 border border-red-500/40 text-red-400 flex items-center justify-center mx-auto">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-white">Verification Incomplete</h3>
                <p className="text-xs text-red-300 leading-relaxed">{error}</p>
                <div className="pt-2">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-semibold"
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
              <h2 className="text-lg font-bold text-white tracking-tight">Password Recovery</h2>
              <p className="text-xs text-[#9CA3AF]">
                Enter your verified email address to receive password reset instructions.
              </p>
            </div>

            <div className="pt-2">
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.gov.et"
                  className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs font-bold py-3 rounded-xl transition-all shadow-[0_0_16px_rgba(220,38,38,0.35)] flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? <LoadingSpinner size="sm" /> : <span>Send Recovery Email</span>}
            </button>

            <div className="pt-2 text-center text-xs">
              <Link to="/login" className="text-[#9CA3AF] hover:text-white transition-colors">
                Back to Sign In
              </Link>
            </div>
          </form>
        )}

        {/* 6. RESET PASSWORD SCREEN */}
        {mode === 'reset-password' && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white tracking-tight">Set New Password</h2>
              <p className="text-xs text-[#9CA3AF]">
                Choose a strong password to secure your PulseLink identity.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Confirm New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your password"
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs font-bold py-3 rounded-xl transition-all shadow-[0_0_16px_rgba(220,38,38,0.35)] flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? <LoadingSpinner size="sm" /> : <span>Update Password</span>}
            </button>
          </form>
        )}

        {/* 7. ACCESS DENIED / HOSPITAL ASSIGNMENT PENDING SCREEN */}
        {mode === 'access-denied' && (
          <div className="text-center space-y-4 py-2">
            <div className="w-12 h-12 rounded-full bg-amber-950/60 border border-amber-500/40 text-amber-400 flex items-center justify-center mx-auto">
              <Hospital className="w-6 h-6" />
            </div>

            {isUnassignedStaff ? (
              <div className="space-y-2">
                <h2 className="text-lg font-bold text-white tracking-tight">Hospital Assignment Pending</h2>
                <p className="text-xs text-gray-300 leading-relaxed">
                  Your account has been granted hospital staff credentials, but has not yet been bound to an active clinical facility.
                </p>
                <div className="p-3 bg-[#090D16] border border-[#1F2937] rounded-xl text-left text-xs space-y-1 text-[#9CA3AF]">
                  <div><strong className="text-white">Account:</strong> {user?.email}</div>
                  <div><strong className="text-white">Role:</strong> Hospital Staff</div>
                  <div><strong className="text-white">Status:</strong> Facility allocation pending admin review</div>
                </div>
                <p className="text-[11px] text-[#9CA3AF]">
                  Please contact the Bahir Dar Regional Blood Bank Administrator to finalize your hospital station.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <h2 className="text-lg font-bold text-white tracking-tight">Access Restricted</h2>
                <p className="text-xs text-gray-300 leading-relaxed">
                  You do not possess the required role permissions to view this operational zone.
                </p>
                <div className="p-3 bg-[#090D16] border border-[#1F2937] rounded-xl text-xs text-[#9CA3AF]">
                  Your current operational role is <strong className="text-white uppercase font-mono">{role || 'Unassigned'}</strong>.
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
                  className="w-full bg-[#2563EB] hover:bg-blue-600 disabled:opacity-50 text-white text-xs font-semibold py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5"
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
                  className="w-full bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5"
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
                className="w-full bg-[#182233] hover:bg-[#1E293B] text-gray-300 hover:text-white text-xs font-semibold py-2 rounded-xl border border-[#374151] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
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
