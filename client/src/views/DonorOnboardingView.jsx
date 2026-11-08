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

const BLOOD_TYPES = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];

export default function DonorOnboardingView() {
  const navigate = useNavigate();
  const { profile, refreshProfile } = useAuth();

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

  return (
    <div className="min-h-screen bg-[#090D16] text-white flex flex-col justify-center items-center px-4 py-8 font-sans selection:bg-red-500/25 selection:text-white">
      {/* Brand Header */}
      <div className="flex flex-col items-center mb-6">
        <div className="w-12 h-12 rounded-2xl bg-[#DC2626] flex items-center justify-center shadow-[0_0_24px_rgba(220,38,38,0.45)] ring-1 ring-red-400/30 mb-2.5">
          <Droplet className="w-6 h-6 text-white fill-white" />
        </div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
          Complete Your Donor Profile
        </h1>
        <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-[#9CA3AF] mt-1">
          BAHIR DAR REGIONAL BLOOD DISPATCH NETWORK
        </p>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-xl bg-[#111827] border border-[#1F2937] rounded-2xl p-6 sm:p-8 shadow-2xl relative space-y-6">
        
        {/* Error notification */}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{error}</div>
          </div>
        )}

        {/* Success notification */}
        {success && (
          <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2.5 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed font-semibold">
              Donor record activated! Redirecting to your personal donor portal...
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          
          {/* Section 1: Verification Details */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider text-[#9CA3AF] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#22D3EE]" />
              <span>1. Contact & Identity Verification</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Abebe Bikila"
                  className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] text-white text-xs rounded-xl px-3.5 py-2.5 outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Emergency Phone (E.164)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+251911223344"
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none transition-colors font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Blood Type Selector */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider text-[#9CA3AF] flex items-center gap-1.5">
                <Droplet className="w-3.5 h-3.5 text-[#EF4444]" />
                <span>2. Select Blood Group</span>
              </h3>
              <span className="text-[11px] font-bold text-[#EF4444] bg-red-950/60 px-2 py-0.5 rounded border border-red-500/30">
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
                        ? 'bg-[#DC2626] border-red-400 text-white shadow-[0_0_12px_rgba(220,38,38,0.5)] scale-105'
                        : 'bg-[#090D16] border-[#1F2937] text-gray-300 hover:border-gray-500 hover:text-white'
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
              <h3 className="text-xs font-bold text-white uppercase tracking-wider text-[#9CA3AF] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#10B981]" />
                <span>3. Geographic Telemetry Location</span>
              </h3>
              <button
                type="button"
                onClick={handleDetectLocation}
                disabled={gpsLoading}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#22D3EE] hover:text-cyan-300 transition-colors cursor-pointer"
              >
                <Navigation className={`w-3 h-3 ${gpsLoading ? 'animate-spin' : ''}`} />
                <span>{gpsLoading ? 'Acquiring GPS...' : 'Auto-Detect GPS'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#9CA3AF] mb-1">
                  Latitude
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#10B981] text-white text-xs rounded-xl px-3.5 py-2 outline-none font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#9CA3AF] mb-1">
                  Longitude
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#10B981] text-white text-xs rounded-xl px-3.5 py-2 outline-none font-mono"
                />
              </div>
            </div>
            <p className="text-[10px] text-[#6B7280]">
              Used strictly for computing spatial proximity during 15 km trauma emergency dispatches.
            </p>
          </div>

          {/* Section 4: Dispatch Readiness Preferences */}
          <div className="space-y-3 pt-1 border-t border-[#1F2937]">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider text-[#9CA3AF] flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#3B82F6]" />
              <span>4. Standby & Notification Preferences</span>
            </h3>

            <div className="space-y-2.5">
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#090D16] border border-[#1F2937] cursor-pointer hover:border-gray-600 transition-colors">
                <div>
                  <div className="text-xs font-semibold text-white">Active Donor Standby Status</div>
                  <div className="text-[11px] text-[#9CA3AF]">
                    Eligible to receive urgent matching dispatches right away.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={available}
                  onChange={(e) => setAvailable(e.target.checked)}
                  className="w-4 h-4 accent-[#DC2626] rounded cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-[#090D16] border border-[#1F2937] cursor-pointer hover:border-gray-600 transition-colors">
                <div>
                  <div className="text-xs font-semibold text-white">SMS Emergency Dispatch Notifications</div>
                  <div className="text-[11px] text-[#9CA3AF]">
                    Receive instant SMS alerts when a critical match occurs within 15 km.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={smsNotificationsEnabled}
                  onChange={(e) => setSmsNotificationsEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting || success}
            className="w-full bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs font-bold py-3.5 rounded-xl transition-all shadow-[0_0_20px_rgba(220,38,38,0.4)] flex items-center justify-center gap-2 cursor-pointer mt-4"
          >
            {submitting ? (
              <LoadingSpinner size="sm" />
            ) : (
              <>
                <span>Complete Onboarding & Enter Portal</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
