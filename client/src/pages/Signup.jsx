/**
 * PulseLink Public Registration Page
 * 
 * Features:
 * - Dual Tab Registration:
 *   - Tab 1: Blood Donor Registration (Full Name, Email, Password, Phone, Blood Type, Browser GPS Detection)
 *   - Tab 2: Hospital Staff Registration (Full Name, Email, Password, Phone, Hospital Selection)
 * - Administrative access warning: Admins cannot register publicly; provisioned directly.
 * - Handles email confirmation redirects and immediate session onboarding.
 */

import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import {
  User,
  Mail,
  Lock,
  Phone,
  Droplet,
  Building2,
  MapPin,
  ShieldAlert,
  AlertCircle,
  ArrowRight,
  Activity,
  CheckCircle2
} from 'lucide-react';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const FALLBACK_HOSPITALS = [
  { id: '22222222-2222-2222-2222-222222222222', name: 'Felege Hiwot Comprehensive Specialized Hospital' },
  { id: '33333333-3333-3333-3333-333333333333', name: 'Tibebe Ghion Specialized Hospital' },
  { id: '44444444-4444-4444-4444-444444444444', name: 'Addis Alem Primary Hospital' }
];

export default function Signup() {
  const navigate = useNavigate();
  const { signUp } = useAuth();

  // Mode: 'donor' | 'hospital_staff'
  const [activeTab, setActiveTab] = useState('donor');

  // Form Fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [bloodType, setBloodType] = useState('O+');
  const [hospitalId, setHospitalId] = useState('');

  // Hospital List
  const [hospitals, setHospitals] = useState(FALLBACK_HOSPITALS);

  // GPS Geolocation for Donor
  const [coords, setCoords] = useState(null);
  const [geoStatus, setGeoStatus] = useState('idle'); // 'idle' | 'detecting' | 'success' | 'failed'

  // UI States
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Load hospitals from backend
  useEffect(() => {
    async function loadHospitals() {
      try {
        const data = await api.get('/api/hospitals');
        if (Array.isArray(data) && data.length > 0) {
          setHospitals(data);
          setHospitalId(data[0].id);
        } else {
          setHospitalId(FALLBACK_HOSPITALS[0].id);
        }
      } catch {
        setHospitalId(FALLBACK_HOSPITALS[0].id);
      }
    }
    loadHospitals();
  }, []);

  // Detect GPS on donor tab mount
  useEffect(() => {
    let active = true;
    if (activeTab === 'donor' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!active) return;
          setCoords({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude
          });
          setGeoStatus('success');
        },
        () => {
          if (active) setGeoStatus('failed');
        },
        { enableHighAccuracy: true, timeout: 6000 }
      );
    }
    return () => {
      active = false;
    };
  }, [activeTab]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    // Common validations
    if (!fullName.trim()) {
      setError('Please provide your full legal name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please provide a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (activeTab === 'hospital_staff' && !hospitalId) {
      setError('Please select an affiliated hospital.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        role: activeTab === 'donor' ? 'donor' : 'hospital_staff',
        bloodType: activeTab === 'donor' ? bloodType : null,
        hospitalId: activeTab === 'hospital_staff' ? hospitalId : null,
        coordinates: coords
      };

      const result = await signUp(payload);

      if (result.needsConfirmation) {
        navigate(`/check-email?email=${encodeURIComponent(email.trim())}`);
      } else {
        if (activeTab === 'donor') {
          navigate('/donor/dashboard', { replace: true });
        } else {
          // If staff is pending administrative assignment
          navigate('/access-denied', { replace: true });
        }
      }
    } catch (err) {
      console.warn('[Signup] Registration error:', err.message);
      setError(err.message || 'Registration failed. Please check your information.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-white flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden font-sans">
      {/* Decorative backdrops */}
      <div className="absolute top-1/4 -right-32 w-96 h-96 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-32 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-lg relative z-10">
        {/* Brand header */}
        <div className="flex flex-col items-center mb-8 text-center">
          <Link to="/" className="flex items-center gap-2.5 mb-2 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#DC2626] to-[#EF4444] flex items-center justify-center shadow-[0_0_20px_rgba(220,38,38,0.45)] group-hover:scale-105 transition-transform">
              <Droplet className="w-5 h-5 text-white fill-white" />
            </div>
            <span className="text-2xl font-black tracking-tight text-white flex items-center gap-1">
              Pulse<span className="text-[#DC2626]">Link</span>
            </span>
          </Link>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#111827] border border-[#1F2937] text-[10px] font-mono text-[#9CA3AF] uppercase tracking-wider">
            <Activity className="w-3 h-3 text-[#DC2626] animate-pulse" />
            Role-Based Registration Portal
          </div>
        </div>

        {/* Card Container */}
        <div className="bg-[#111827] border border-[#1F2937] rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          {/* Tab Selection */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#090D16] rounded-xl border border-[#1F2937] mb-6">
            <button
              type="button"
              onClick={() => {
                setActiveTab('donor');
                setError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'donor'
                  ? 'bg-[#DC2626] text-white shadow-md'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Droplet className="w-3.5 h-3.5" />
              <span>Blood Donor</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('hospital_staff');
                setError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'hospital_staff'
                  ? 'bg-[#2563EB] text-white shadow-md'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Hospital Staff</span>
            </button>
          </div>

          <div className="mb-5">
            <h1 className="text-xl font-bold text-white tracking-tight">
              {activeTab === 'donor' ? 'Register as a Blood Donor' : 'Hospital Staff Onboarding'}
            </h1>
            <p className="text-xs text-[#9CA3AF] mt-1">
              {activeTab === 'donor'
                ? 'Join Bahir Dar’s emergency donor grid and receive high-priority dispatched alerts.'
                : 'Connect your clinical account to your hospital’s transfusion inventory and dispatch unit.'}
            </p>
          </div>

          {/* Admin Exclusion Notice */}
          <div className="mb-5 p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">
              <strong>Administrative Security Notice:</strong> System Administrator roles cannot be registered through public signup. System Admins are pre-provisioned directly by network authorities.
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5 animate-in slide-in-from-top-1">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{error}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                Full Legal Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Abebe Bikila"
                  className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                />
              </div>
            </div>

            {/* Email Address */}
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={activeTab === 'donor' ? 'abebe@example.com' : 'officer@hospital.gov.et'}
                  className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                Password (min. 6 characters)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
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

            {/* Phone Number */}
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                Phone Number (E.164 format)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251 91 123 4567"
                  className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                />
              </div>
            </div>

            {/* Donor specific fields */}
            {activeTab === 'donor' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Blood Type
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {BLOOD_TYPES.map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setBloodType(type)}
                        className={`py-2 rounded-xl text-xs font-bold font-mono transition-all border cursor-pointer ${
                          bloodType === type
                            ? 'bg-red-600/20 border-[#DC2626] text-[#EF4444] shadow-[0_0_12px_rgba(220,38,38,0.25)]'
                            : 'bg-[#090D16] border-[#1F2937] text-gray-400 hover:text-white hover:border-gray-600'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Geolocation status pill */}
                <div className="p-3 bg-[#090D16] border border-[#1F2937] rounded-xl flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <MapPin className={`w-4 h-4 ${coords ? 'text-[#10B981]' : 'text-[#6B7280]'}`} />
                    <span className="text-[#9CA3AF]">
                      {coords
                        ? `GPS: ${coords.latitude.toFixed(4)}° N, ${coords.longitude.toFixed(4)}° E`
                        : geoStatus === 'detecting'
                        ? 'Detecting GPS coordinates...'
                        : 'GPS location (optional)'}
                    </span>
                  </div>
                  {coords && (
                    <span className="flex items-center gap-1 text-[11px] text-[#10B981] font-mono">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Detected
                    </span>
                  )}
                </div>
              </>
            )}

            {/* Staff specific fields */}
            {activeTab === 'hospital_staff' && (
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Assigned Hospital
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                  <select
                    value={hospitalId}
                    onChange={(e) => setHospitalId(e.target.value)}
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors outline-none cursor-pointer"
                  >
                    {hospitals.map((hosp) => (
                      <option key={hosp.id} value={hosp.id}>
                        {hosp.name}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11px] text-[#9CA3AF] mt-1.5">
                  Staff credentials will be submitted for verification by the hospital’s system administrator.
                </p>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className={`w-full mt-2 text-white text-xs font-bold py-3 rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'donor'
                  ? 'bg-[#DC2626] hover:bg-[#B91C1C] shadow-[0_0_16px_rgba(220,38,38,0.35)]'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8] shadow-[0_0_16px_rgba(37,99,235,0.35)]'
              }`}
            >
              {loading ? (
                <LoadingSpinner size="sm" />
              ) : (
                <>
                  <span>
                    {activeTab === 'donor' ? 'Register as Donor' : 'Submit Staff Registration'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>

          {/* Alternate action */}
          <div className="mt-6 pt-5 border-t border-[#1F2937] text-center text-xs text-[#9CA3AF]">
            <span>Already have an account? </span>
            <Link
              to="/login"
              className="text-[#22D3EE] font-semibold hover:underline"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
