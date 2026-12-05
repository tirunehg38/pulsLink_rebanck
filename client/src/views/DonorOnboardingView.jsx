/**
 * PulseLink Donor Onboarding Experience (Phase 7)
 * 
 * Separates donor registration from public signup.
 * Multi-stage onboarding:
 * 1. Confirm full name and phone number (E.164)
 * 2. Select standard blood group (8 groups)
 * 3. Telemetry location (GPS auto-detection or manual coordinates)
 * 4. Dispatch preferences (availability & emergency SMS)
 * 5. Atomic submission to /api/donors/register
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import {
  Droplet,
  MapPin,
  Phone,
  User,
  CheckCircle2,
  AlertCircle,
  Navigation,
  Shield,
  ArrowRight
} from 'lucide-react';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import PublicNavbar from '../components/common/PublicNavbar.jsx';
import { useTheme } from '../context/ThemeContext.jsx';

const BLOOD_TYPES = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];

export default function DonorOnboardingView() {
  const navigate = useNavigate();
  const { profile, refreshProfile } = useAuth();
  const { darkMode } = useTheme();

  // Form State
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phoneNumber || '');
  const [bloodType, setBloodType] = useState('O-');
  const [latitude, setLatitude] = useState(11.5936); // Bahir Dar center default
  const [longitude, setLongitude] = useState(37.3908);
  const [available, setAvailable] = useState(true);
  const [smsNotificationsEnabled, setSmsNotificationsEnabled] = useState(true);

  // Status
  const [gpsLoading, setGpsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  // GPS geolocation detector
  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser. Please enter coordinates manually.');
      return;
    }

    setGpsLoading(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(parseFloat(pos.coords.latitude.toFixed(6)));
        setLongitude(parseFloat(pos.coords.longitude.toFixed(6)));
        setGpsLoading(false);
      },
      (err) => {
        console.warn('[Onboarding] Geolocation error:', err.message);
        setError('Could not retrieve GPS coordinates. Bahir Dar defaults will be used.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  // Submit Handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!phone.trim() || !/^\+[1-9]\d{7,14}$/.test(phone.trim())) {
      setError('Please provide a valid E.164 phone number (e.g. +251911223344).');
      return;
    }

    if (!bloodType) {
      setError('Please select your blood group.');
      return;
    }

    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      setError('Please enter valid coordinates (Latitude -90 to 90, Longitude -180 to 180).');
      return;
    }

    setSubmitting(true);
    try {
      // 1. If name changed, update profile
      if (fullName.trim() && fullName.trim() !== profile?.fullName) {
        try {
          await api.patch('/api/profiles/me', {
            fullName: fullName.trim()
          });
        } catch {
          // Non-blocking if profile update fails
        }
      }

      // 2. Register donor in database
      await api.post('/api/donors/register', {
        bloodType,
        phone: phone.trim(),
        latitude: lat,
        longitude: lng,
        available,
        smsNotificationsEnabled
      });

      setSuccess(true);
      await refreshProfile();

      setTimeout(() => {
        navigate('/donor', { replace: true });
      }, 1200);
    } catch (err) {
      console.error('[Onboarding] Submission failed:', err);
      setError(err.message || 'Donor registration failed. You can safely retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const fieldCls = `w-full border text-xs rounded-xl px-3.5 py-2.5 outline-none transition-colors ${
    darkMode
      ? 'bg-[#090D16] border-slate-700/80 focus:border-[#1D63FF] text-white placeholder:text-slate-500'
      : 'bg-white border-slate-200 focus:border-[#1D63FF] text-slate-900 placeholder:text-slate-400'
  }`;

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
      <div className="pointer-events-none absolute bottom-16 -left-32 w-80 h-80 rounded-full bg-rose-500/10 blur-3xl" />

      {/* Header */}
      <div className="flex flex-col items-center mb-6 text-center relative z-10">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold uppercase tracking-wider mb-2 ${
            darkMode
              ? 'bg-slate-900/80 border-blue-500/30 text-sky-300'
              : 'bg-white border-blue-200 text-[#1D63FF]'
          }`}
        >
          <Droplet className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
          Bahir Dar Regional Blood Dispatch Network
        </span>
        <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${darkMode ? 'text-white' : 'text-[#0F172A]'}`}>
          Complete Your Donor Profile
        </h1>
      </div>

      {/* Main Card */}
      <div
        className={`w-full max-w-xl border rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl relative z-10 space-y-6 ${
          darkMode
            ? 'bg-[#111827]/90 border-slate-800'
            : 'bg-white/95 border-slate-200 shadow-[0_20px_60px_rgba(15,23,42,0.08)]'
        }`}
      >
        {/* Error notification */}
        {error && (
          <div
            className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
              darkMode ? 'bg-red-950/60 border-red-500/40 text-red-200' : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{error}</div>
          </div>
        )}

        {/* Success notification */}
        {success && (
          <div
            className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
              darkMode
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed font-semibold">
              Donor record activated! Redirecting to your personal donor portal...
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Section 1: Verification Details */}
          <div className="space-y-3">
            <h3 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
              <User className="w-3.5 h-3.5 text-[#1D63FF]" />
              <span>1. Contact &amp; Identity Verification</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={`block text-[11px] font-semibold mb-1 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Abebe Bikila"
                  className={fieldCls}
                />
              </div>

              <div>
                <label className={`block text-[11px] font-semibold mb-1 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  Emergency Phone (E.164)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+251911223344"
                    className={`${fieldCls} pl-10 font-mono`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Blood Type Selector */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                <Droplet className="w-3.5 h-3.5 text-rose-500" />
                <span>2. Select Blood Group</span>
              </h3>
              <span className="text-[11px] font-bold text-[#1D63FF] bg-blue-500/10 px-2.5 py-0.5 rounded-full border border-blue-500/25">
                Selected: {bloodType}
              </span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {BLOOD_TYPES.map((type) => {
                const isSelected = bloodType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setBloodType(type)}
                    className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] border-transparent text-white shadow-md shadow-blue-500/30 scale-105'
                        : darkMode
                          ? 'bg-[#090D16] border-slate-800 text-slate-300 hover:border-slate-600'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-300'
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Geographic Telemetry Coordinates */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                <span>3. Geographic Telemetry Location</span>
              </h3>
              <button
                type="button"
                onClick={handleDetectLocation}
                disabled={gpsLoading}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D63FF] hover:underline transition-colors cursor-pointer"
              >
                <Navigation className={`w-3 h-3 ${gpsLoading ? 'animate-spin' : ''}`} />
                <span>{gpsLoading ? 'Acquiring GPS...' : 'Auto-Detect GPS'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={`block text-[11px] mb-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  Latitude
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(parseFloat(e.target.value) || 0)}
                  className={`${fieldCls} font-mono`}
                />
              </div>

              <div>
                <label className={`block text-[11px] mb-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  Longitude
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(parseFloat(e.target.value) || 0)}
                  className={`${fieldCls} font-mono`}
                />
              </div>
            </div>
            <p className={`text-[10.5px] ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>
              Used strictly for computing spatial proximity during 15 km trauma emergency dispatches.
            </p>
          </div>

          {/* Section 4: Dispatch Readiness Preferences */}
          <div className={`space-y-3 pt-2 border-t ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
            <h3 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
              <Shield className="w-3.5 h-3.5 text-[#1D63FF]" />
              <span>4. Standby &amp; Notification Preferences</span>
            </h3>

            <div className="space-y-2.5">
              <label
                className={`flex items-center justify-between p-3 rounded-2xl border cursor-pointer transition-colors ${
                  darkMode
                    ? 'bg-[#090D16] border-slate-800 hover:border-slate-700'
                    : 'bg-slate-50/90 border-slate-200 hover:border-blue-300'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold">Active Donor Standby Status</div>
                  <div className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    Eligible to receive urgent matching dispatches right away.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={available}
                  onChange={(e) => setAvailable(e.target.checked)}
                  className="w-4 h-4 accent-[#1D63FF] rounded cursor-pointer"
                />
              </label>

              <label
                className={`flex items-center justify-between p-3 rounded-2xl border cursor-pointer transition-colors ${
                  darkMode
                    ? 'bg-[#090D16] border-slate-800 hover:border-slate-700'
                    : 'bg-slate-50/90 border-slate-200 hover:border-blue-300'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold">SMS Emergency Dispatch Notifications</div>
                  <div className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    Receive instant SMS alerts when a critical match occurs within 15 km.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={smsNotificationsEnabled}
                  onChange={(e) => setSmsNotificationsEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#1D63FF] rounded cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting || success}
            className="w-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 disabled:opacity-50 text-white text-xs sm:text-sm font-bold py-3.5 rounded-full transition-all shadow-[0_12px_28px_rgba(29,99,255,0.32)] flex items-center justify-center gap-2 cursor-pointer mt-4"
          >
            {submitting ? (
              <LoadingSpinner size="sm" />
            ) : (
              <>
                <span>Complete Onboarding &amp; Enter Portal</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
