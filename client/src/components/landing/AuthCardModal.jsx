import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  Check,
  Droplet,
  Eye,
  EyeOff,
  Heart,
  Lock,
  LogIn,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../lib/api.js';
import { supabase } from '../../lib/supabase.js';
import { loginDestination } from '../../lib/roleRouting.js';
import LoadingSpinner from '../common/LoadingSpinner.jsx';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const REMEMBER_EMAIL_KEY = 'pulselink_remembered_email';
const DEFAULT_COORDS = { latitude: 11.5936, longitude: 37.3908 };

export default function AuthCardModal({ isOpen, initialMode = 'signin', onClose }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();

  const [mode, setMode] = useState(initialMode);
  const [selectedRole, setSelectedRole] = useState('donor');

  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(localStorage.getItem(REMEMBER_EMAIL_KEY));
    } catch {
      return false;
    }
  });

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [bloodType, setBloodType] = useState('O+');
  const [facilityType, setFacilityType] = useState('mini_blood_bank');
  const [facilityName, setFacilityName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [coords, setCoords] = useState(null);
  const [geoStatus, setGeoStatus] = useState('idle');

  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(null);
  const [error, setError] = useState(null);

  // Sync mode when parent opens modal in a different mode (render-time state adjustment avoids cascading effects)
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [prevInitialMode, setPrevInitialMode] = useState(initialMode);
  if (isOpen !== prevOpen || initialMode !== prevInitialMode) {
    setPrevOpen(isOpen);
    setPrevInitialMode(initialMode);
    if (isOpen) {
      setMode(initialMode);
      setError(null);
    }
  }

  // Close on Escape and lock background scroll while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  // Auto-detect GPS when in Sign Up mode
  useEffect(() => {
    if (!isOpen || mode !== 'signup' || geoStatus !== 'idle') return;
    if (!('geolocation' in navigator)) return;
    let active = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!active) return;
        setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setGeoStatus('success');
      },
      () => {
        if (active) setGeoStatus('failed');
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
    return () => {
      active = false;
    };
  }, [isOpen, mode, geoStatus]);

  if (!isOpen) return null;

  const detectDonorLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoStatus('failed');
      return;
    }
    setGeoStatus('detecting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setGeoStatus('success');
      },
      () => {
        setGeoStatus('failed');
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleSignInSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      if (rememberMe) {
        try {
          localStorage.setItem(REMEMBER_EMAIL_KEY, cleanEmail);
        } catch {}
      } else {
        try {
          localStorage.removeItem(REMEMBER_EMAIL_KEY);
        } catch {}
      }

      const { profile } = await signIn({ email: cleanEmail, password });
      const returnUrl = location.state?.from?.pathname;
      const targetDestination = loginDestination(profile, returnUrl);

      let destination = targetDestination;
      if (destination === '/donor') destination = '/donor/dashboard';
      else if (destination === '/hospital') destination = '/hospital/dashboard';
      else if (destination === '/admin') destination = '/admin/dashboard';

      navigate(destination, { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUpSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const normalizedPhone = phone.trim() ? phone.trim().replace(/[\s\-()]/g, '') : '';

    if (!cleanName) {
      setError('Please enter your full name.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (normalizedPhone && !/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setError('Phone number must be in international E.164 format (e.g. +251911223344).');
      return;
    }

    if (selectedRole !== 'donor') {
      if (!facilityName.trim()) {
        setError('Please enter your Mini Blood Bank or Hospital name.');
        return;
      }
      if (!licenseNumber.trim()) {
        setError('Please enter your MOH license number.');
        return;
      }
      if (!normalizedPhone) {
        setError('Facility contact phone in E.164 format (e.g. +251911223344) is required.');
        return;
      }
    }

    setLoading(true);
    try {
      const lat = coords?.latitude ?? DEFAULT_COORDS.latitude;
      const lng = coords?.longitude ?? DEFAULT_COORDS.longitude;

      if (selectedRole === 'donor') {
        await api.post('/api/donors/register-remote', {
          fullName: cleanName,
          email: cleanEmail,
          password,
          phone: normalizedPhone || null,
          bloodType,
          latitude: lat,
          longitude: lng
        });

        const { profile } = await signIn({ email: cleanEmail, password });
        const dest = loginDestination(profile);
        navigate(dest === '/donor' ? '/donor/dashboard' : dest, { replace: true });
      } else {
        await api.post('/api/hospitals/register-remote', {
          hospitalName: facilityName.trim(),
          facilityType,
          acceptsVoluntaryDonors: facilityType === 'mini_blood_bank',
          dailyDonorCapacity: facilityType === 'mini_blood_bank' ? 30 : 0,
          licenseNumber: licenseNumber.trim(),
          officialEmail: cleanEmail,
          phone: normalizedPhone,
          address: 'Bahir Dar, Amhara Region',
          latitude: lat,
          longitude: lng,
          adminFullName: cleanName,
          adminEmail: cleanEmail,
          adminPassword: password
        });

        await signIn({ email: cleanEmail, password }).catch(() => {});
        navigate('/registration-pending', {
          replace: true,
          state: {
            hospitalName: facilityName.trim(),
            licenseNumber: licenseNumber.trim(),
            adminEmail: cleanEmail
          }
        });
      }
    } catch (err) {
      setError(err.message || 'Registration failed. Please verify your details.');
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthSignIn = async (provider) => {
    setError(null);
    setOauthLoading(provider);
    try {
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`
        }
      });
      if (oauthErr) throw oauthErr;
    } catch (err) {
      setError(err.message || `Unable to sign in with ${provider}. Please use email and password.`);
      setOauthLoading(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="PulseLink Sign In and Sign Up"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[465px] my-auto rounded-[28px] bg-white/98 backdrop-blur-xl border border-white shadow-[0_28px_80px_rgba(9,19,52,0.45)] p-5 sm:p-7 animate-in zoom-in-95 duration-200"
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authentication modal"
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Top Segmented Pill Switcher: Sign In | Sign Up */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-slate-100/90 border border-slate-200/80 mb-5 mr-8">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`py-2.5 px-4 rounded-full text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              mode === 'signin'
                ? 'bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white shadow-md shadow-blue-500/25'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`py-2.5 px-4 rounded-full text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              mode === 'signup'
                ? 'bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white shadow-md shadow-blue-500/25'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>Sign Up</span>
          </button>
        </div>

        {/* Card Title */}
        <div className="text-center mb-4">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#0F172A]">
            {mode === 'signin' ? 'Welcome Back!' : 'Create Account'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'signin'
              ? 'Sign in as Donor, Mini Blood Bank, Hospital, or Admin'
              : 'Register remotely as a Donor (instant) or Mini Bank (admin verified)'}
          </p>
        </div>

        {/* Choose Your Role Selector (Sign Up mode) */}
        {mode === 'signup' && (
        <div className="mb-4 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="w-6 h-6 rounded-lg bg-blue-50 text-[#1D63FF] flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5" />
            </span>
            <div>
              <div className="text-xs font-bold text-slate-800 leading-tight">Choose Your Role</div>
              <div className="text-[11px] text-slate-500 leading-tight">
                {selectedRole === 'donor'
                  ? 'Donors get instant access with no admin approval needed'
                  : 'Mini Banks & Hospitals are reviewed by the Central Admin'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {/* Role Card 1: Donor */}
            <button
              type="button"
              onClick={() => {
                setSelectedRole('donor');
                setError(null);
              }}
              className={`relative overflow-hidden rounded-2xl p-3 text-center border-2 transition-all cursor-pointer ${
                selectedRole === 'donor'
                  ? 'border-[#1D63FF] bg-[#F5F9FF] shadow-sm'
                  : 'border-slate-200/80 bg-slate-50/70 hover:border-slate-300'
              }`}
            >
              {selectedRole === 'donor' && (
                <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#1D63FF] text-white flex items-center justify-center shadow-xs">
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
              )}
              <div className="w-9 h-9 mx-auto mb-1.5 rounded-full bg-red-50 flex items-center justify-center">
                <Heart className="w-5 h-5 text-red-500 fill-red-500" />
              </div>
              <div className="text-xs font-bold text-slate-900">Donor</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Instant remote registration</div>
              <svg
                viewBox="0 0 180 24"
                preserveAspectRatio="none"
                className="pointer-events-none absolute bottom-0 left-0 right-0 w-full h-3.5 opacity-60"
              >
                <path
                  d="M0,18 C50,4 120,24 180,8 L180,24 L0,24 Z"
                  fill={selectedRole === 'donor' ? '#BFDBFE' : '#E2E8F0'}
                />
              </svg>
            </button>

            {/* Role Card 2: Mini Blood Bank / Hospital */}
            <button
              type="button"
              onClick={() => {
                setSelectedRole('hospital_staff');
                setError(null);
              }}
              className={`relative overflow-hidden rounded-2xl p-3 text-center border-2 transition-all cursor-pointer ${
                selectedRole === 'hospital_staff'
                  ? 'border-[#1D63FF] bg-[#F5F9FF] shadow-sm'
                  : 'border-slate-200/80 bg-slate-50/70 hover:border-slate-300'
              }`}
            >
              {selectedRole === 'hospital_staff' && (
                <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#1D63FF] text-white flex items-center justify-center shadow-xs">
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
              )}
              <div className="w-9 h-9 mx-auto mb-1.5 rounded-full bg-blue-50 flex items-center justify-center">
                <Building2 className="w-5 h-5 text-[#1D63FF]" />
              </div>
              <div className="text-xs font-bold text-slate-900 leading-tight">
                Mini Bank / Hospital
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Requires admin approval</div>
              <svg
                viewBox="0 0 180 24"
                preserveAspectRatio="none"
                className="pointer-events-none absolute bottom-0 left-0 right-0 w-full h-3.5 opacity-60"
              >
                <path
                  d="M0,18 C50,4 120,24 180,8 L180,24 L0,24 Z"
                  fill={selectedRole === 'hospital_staff' ? '#BFDBFE' : '#E2E8F0'}
                />
              </svg>
            </button>
          </div>
        </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="mb-3.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        {/* SIGN IN FORM */}
        {mode === 'signin' ? (
          <form onSubmit={handleSignInSubmit} className="space-y-3">
            <div>
              <label className="sr-only" htmlFor="modal-signin-email">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                <input
                  id="modal-signin-email"
                  type="email"
                  required
                  autoFocus
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1D63FF] focus:ring-2 focus:ring-blue-500/20 text-slate-900 text-xs sm:text-sm pl-10 pr-3.5 py-2.5 outline-none transition-all placeholder:text-slate-400"
                />
              </div>
            </div>

            <div>
              <label className="sr-only" htmlFor="modal-signin-password">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                <input
                  id="modal-signin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1D63FF] focus:ring-2 focus:ring-blue-500/20 text-slate-900 text-xs sm:text-sm pl-10 pr-10 py-2.5 outline-none transition-all placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-0.5">
              <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-[#1D63FF] focus:ring-[#1D63FF]"
                />
                <span>Remember me</span>
              </label>
              <Link
                to="/forgot-password"
                onClick={onClose}
                className="text-[#1D63FF] hover:underline font-semibold"
              >
                Forgot Password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 sm:py-3 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-105 disabled:opacity-60 text-white text-sm font-bold shadow-[0_10px_24px_rgba(29,99,255,0.32)] flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              {loading ? (
                <LoadingSpinner size="sm" />
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </form>
        ) : (
          /* ROLE-BASED SIGN UP FORM */
          <form onSubmit={handleSignUpSubmit} className="space-y-2.5">
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5 pointer-events-none" />
              <input
                type="text"
                required
                autoFocus
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full Name"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1D63FF] focus:ring-2 focus:ring-blue-500/20 text-slate-900 text-xs sm:text-sm pl-10 pr-3.5 py-2 outline-none transition-all placeholder:text-slate-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1D63FF] focus:ring-2 focus:ring-blue-500/20 text-slate-900 text-xs pl-9 pr-3 py-2 outline-none transition-all placeholder:text-slate-400"
                />
              </div>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="tel"
                  required={selectedRole !== 'donor'}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251911223344"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1D63FF] focus:ring-2 focus:ring-blue-500/20 text-slate-900 text-xs pl-9 pr-3 py-2 outline-none transition-all placeholder:text-slate-400"
                />
              </div>
            </div>

            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5 pointer-events-none" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create Password (min. 6 characters)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1D63FF] focus:ring-2 focus:ring-blue-500/20 text-slate-900 text-xs sm:text-sm pl-10 pr-10 py-2 outline-none transition-all placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {selectedRole === 'donor' ? (
              <div className="grid grid-cols-12 gap-2.5 items-center">
                <div className="col-span-5 relative">
                  <Droplet className="w-3.5 h-3.5 text-red-500 fill-red-500 absolute left-3 top-2.5 pointer-events-none" />
                  <select
                    value={bloodType}
                    onChange={(e) => setBloodType(e.target.value)}
                    aria-label="Blood type"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1D63FF] text-slate-900 text-xs font-semibold pl-8 pr-2 py-2 outline-none"
                  >
                    {BLOOD_TYPES.map((bt) => (
                      <option key={bt} value={bt}>
                        Blood: {bt}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={detectDonorLocation}
                  className="col-span-7 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50/60 px-2.5 py-2 text-[11px] font-medium text-slate-600 transition-colors cursor-pointer"
                >
                  <MapPin className={`w-3.5 h-3.5 ${geoStatus === 'success' ? 'text-emerald-600' : 'text-[#1D63FF]'}`} />
                  <span className="truncate">
                    {geoStatus === 'success'
                      ? 'GPS Location Ready'
                      : geoStatus === 'detecting'
                        ? 'Detecting GPS...'
                        : 'Detect Location'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFacilityType('mini_blood_bank')}
                    className={`py-1.5 px-2.5 rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                      facilityType === 'mini_blood_bank'
                        ? 'border-[#1D63FF] bg-blue-50 text-[#1D63FF]'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    Mini Blood Bank
                  </button>
                  <button
                    type="button"
                    onClick={() => setFacilityType('hospital')}
                    className={`py-1.5 px-2.5 rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                      facilityType === 'hospital'
                        ? 'border-[#1D63FF] bg-blue-50 text-[#1D63FF]'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    Hospital / Clinic
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <Building2 className="w-3.5 h-3.5 text-[#1D63FF] absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={facilityName}
                      onChange={(e) => setFacilityName(e.target.value)}
                      placeholder={facilityType === 'mini_blood_bank' ? 'Mini Bank Name' : 'Hospital Name'}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1D63FF] text-slate-900 text-xs pl-8 pr-2.5 py-2 outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                    placeholder="MOH License # (e.g. MOH-2026-01)"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1D63FF] text-slate-900 text-xs px-3 py-2 outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
                  <button
                    type="button"
                    onClick={detectDonorLocation}
                    className="inline-flex items-center gap-1 text-[#1D63FF] font-semibold hover:underline cursor-pointer"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>{geoStatus === 'success' ? 'GPS Ready' : 'Detect GPS'}</span>
                  </button>
                  <Link
                    to={`/register-hospital?type=${facilityType}`}
                    onClick={onClose}
                    className="font-semibold text-[#1D63FF] hover:underline"
                  >
                    Open Full Map Picker →
                  </Link>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-105 disabled:opacity-60 text-white text-sm font-bold shadow-[0_10px_24px_rgba(29,99,255,0.32)] flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              {loading ? (
                <LoadingSpinner size="sm" />
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>
                    {selectedRole === 'donor'
                      ? 'Register Donor Account'
                      : `Register ${facilityType === 'mini_blood_bank' ? 'Mini Bank' : 'Hospital'} for Approval`}
                  </span>
                </>
              )}
            </button>
          </form>
        )}

        {/* "or" Divider + Continue with Google */}
        <div className="flex items-center gap-3 my-3.5">
          <span className="h-px flex-1 bg-slate-200" />
          <span className="text-[11px] font-medium text-slate-400">or</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <button
          type="button"
          disabled={oauthLoading !== null}
          onClick={() => handleOAuthSignIn('google')}
          className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 shadow-2xs transition-colors cursor-pointer disabled:opacity-60 mb-3.5"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          <span>{oauthLoading === 'google' ? 'Connecting to Google...' : 'Continue with Google'}</span>
        </button>

        {/* Bottom Supabase Security Box */}
        <div className="rounded-xl bg-[#EEF5FF] border border-blue-100 px-3.5 py-2.5 flex items-center justify-center gap-2.5">
          <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <div className="text-left leading-tight">
            <div className="text-[11px] font-bold text-slate-800">
              Your data is secure and protected
            </div>
            <div className="text-[10px] text-slate-500">Powered by Supabase</div>
          </div>
        </div>
      </div>
    </div>
  );
}
