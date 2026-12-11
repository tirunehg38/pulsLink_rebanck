/**
 * PulseLink Remote Healthcare Facility Self-Registration Page
 * 
 * Multi-section registration:
 * 1. Facility Details: Hospital Legal Name, Regional MOH License Number, Official Phone, Official Email, Address
 * 2. Precise Geolocation Picker: Embedded Leaflet mini-map centered on Bahir Dar with pin placement + GPS capture
 * 3. Hospital Representative Credentials: Admin Name, Work Email, Password
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap, useMapEvents } from 'react-leaflet';
import {
  Building2,
  FileCheck2,
  Mail,
  Phone,
  MapPin,
  Lock,
  User,
  ShieldAlert,
  AlertCircle,
  ArrowRight,
  Crosshair,
  CheckCircle2
} from 'lucide-react';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import PublicNavbar from '../components/common/PublicNavbar.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { api } from '../lib/api.js';

const BAHIR_DAR_CENTER = [11.5936, 37.3908];

// Map Click Listener Component
function MapClickPicker({ position, onChange }) {
  useMapEvents({
    click(e) {
      onChange([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]);
    }
  });

  return position ? (
    <CircleMarker
      center={position}
      radius={11}
      pathOptions={{
        color: '#ffffff',
        fillColor: '#DC2626',
        fillOpacity: 1,
        weight: 3
      }}
    >
      <Popup>
        <div className="text-xs font-mono font-semibold text-gray-900">
          Selected Facility Coordinates:
          <br />
          {position[0]}° N, {position[1]}° E
        </div>
      </Popup>
    </CircleMarker>
  ) : null;
}

// Map Panner to sync programmatically when coordinates change
function MapCenterController({ position }) {
  const map = useMap();
  useEffect(() => {
    if (position && Array.isArray(position) && position.length === 2) {
      map.flyTo(position, 14, { duration: 0.8 });
    }
  }, [position, map]);
  return null;
}

export default function HospitalRegister() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { signIn } = useAuth();
  const { darkMode } = useTheme();

  const initialType = searchParams.get('type') === 'hospital' ? 'hospital' : 'mini_blood_bank';

  // 1. Facility Details State
  const [facilityType, setFacilityType] = useState(initialType); // 'mini_blood_bank' | 'hospital'
  const [parentFacilityId, setParentFacilityId] = useState('');
  const [parentOptions, setParentOptions] = useState([]);
  const [acceptsVoluntaryDonors, setAcceptsVoluntaryDonors] = useState(initialType === 'mini_blood_bank');
  const [dailyDonorCapacity, setDailyDonorCapacity] = useState(25);
  const [hospitalName, setHospitalName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [officialEmail, setOfficialEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  // 2. Geolocation State
  const [position, setPosition] = useState(BAHIR_DAR_CENTER);
  const [gpsCapturing, setGpsCapturing] = useState(false);
  const [gpsMessage, setGpsMessage] = useState(null);

  // 3. Administrator Credentials State
  const [adminFullName, setAdminFullName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Load verified parent branches (Central Blood Bank & Mini Blood Banks)
  useEffect(() => {
    let active = true;
    async function loadBranches() {
      try {
        const list = await api.get('/api/hospitals?verified=true');
        if (!active || !Array.isArray(list)) return;
        const hubs = list.filter((h) => ['central_blood_bank', 'mini_blood_bank'].includes(h.facility_type));
        setParentOptions(hubs);
        const central = hubs.find((h) => h.facility_type === 'central_blood_bank') || hubs[0];
        if (central && !parentFacilityId) {
          setParentFacilityId(central.id);
        }
      } catch {
        // Non-blocking if public directory is empty/offline
      }
    }
    loadBranches();
    return () => { active = false; };
  }, []);

  const handleFacilityTypeChange = (nextType) => {
    setFacilityType(nextType);
    if (nextType === 'mini_blood_bank') {
      setAcceptsVoluntaryDonors(true);
      const central = parentOptions.find((h) => h.facility_type === 'central_blood_bank');
      if (central) setParentFacilityId(central.id);
    } else {
      setAcceptsVoluntaryDonors(false);
    }
  };

  // Capture device GPS
  const handleCaptureGps = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGpsMessage({ type: 'error', text: 'Geolocation is not supported by your browser.' });
      return;
    }

    setGpsCapturing(true);
    setGpsMessage(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setPosition([lat, lng]);
        setGpsMessage({ type: 'success', text: `Captured: ${lat}° N, ${lng}° E` });
        setGpsCapturing(false);
      },
      (err) => {
        setGpsMessage({ type: 'error', text: `GPS error: ${err.message}` });
        setGpsCapturing(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    // Validations
    if (!hospitalName.trim()) {
      setError('Hospital Legal Name is required.');
      return;
    }
    if (!licenseNumber.trim()) {
      setError('Regional MOH License Number is required.');
      return;
    }
    if (!officialEmail.trim() || !officialEmail.includes('@')) {
      setError('Valid official facility email is required.');
      return;
    }
    if (!phone.trim()) {
      setError('Official facility contact phone is required.');
      return;
    }
    const normalizedPhone = phone.trim().replace(/[\s\-()]/g, '');
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setError('Contact phone must follow international E.164 format (e.g. +251582201234).');
      return;
    }
    if (!adminFullName.trim()) {
      setError('Hospital representative full name is required.');
      return;
    }
    if (!adminEmail.trim() || !adminEmail.includes('@')) {
      setError('Valid administrator email address is required.');
      return;
    }
    if (adminPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (adminPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    // Coordinate validation within Ethiopian boundaries (lat: 3–15, lng: 33–48)
    const lat = position[0];
    const lng = position[1];
    if (lat < 3.0 || lat > 15.0 || lng < 33.0 || lng > 48.0) {
      setError('Pin location must be inside Ethiopian territory (latitude 3°–15° N, longitude 33°–48° E).');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        hospitalName: hospitalName.trim(),
        facilityType,
        parentFacilityId: parentFacilityId || null,
        acceptsVoluntaryDonors,
        dailyDonorCapacity: acceptsVoluntaryDonors ? Number(dailyDonorCapacity) || 25 : 0,
        licenseNumber: licenseNumber.trim(),
        officialEmail: officialEmail.trim(),
        phone: normalizedPhone,
        address: address.trim() || 'Bahir Dar, Amhara Region',
        latitude: lat,
        longitude: lng,
        adminFullName: adminFullName.trim(),
        adminEmail: adminEmail.trim(),
        adminPassword
      };

      await api.post('/api/hospitals/register-remote', payload);

      // Sign the representative in immediately so /registration-pending has a live session
      await signIn({ email: adminEmail.trim(), password: adminPassword }).catch(() => {});

      // On successful submission redirect to pending screen
      navigate('/registration-pending', {
        replace: true,
        state: {
          hospitalName: hospitalName.trim(),
          licenseNumber: licenseNumber.trim(),
          adminEmail: adminEmail.trim()
        }
      });
    } catch (err) {
      console.warn('[HospitalRegister] Submission error:', err.message);
      setError(err.message || 'Registration failed. Please review your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const fieldCls = `w-full border text-xs rounded-xl px-3.5 py-2.5 outline-none transition-colors ${
    darkMode
      ? 'bg-[#090D16]/90 border-slate-700/80 focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white placeholder:text-slate-500'
      : 'bg-white/95 border-slate-200 focus:border-[#1D63FF] focus:ring-2 focus:ring-blue-500/15 text-slate-900 placeholder:text-slate-400'
  }`;

  const iconFieldCls = `w-full border text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none transition-colors ${
    darkMode
      ? 'bg-[#090D16]/90 border-slate-700/80 focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white placeholder:text-slate-500'
      : 'bg-white/95 border-slate-200 focus:border-[#1D63FF] focus:ring-2 focus:ring-blue-500/15 text-slate-900 placeholder:text-slate-400'
  }`;

  return (
    <div
      className={`min-h-screen w-full transition-colors duration-300 relative overflow-hidden font-sans ${
        darkMode
          ? 'bg-[#090D16] text-slate-100'
          : 'bg-gradient-to-b from-[#F4F8FF] via-white to-[#F4F8FF] text-slate-900'
      }`}
    >
      <PublicNavbar activeNav="Resources" />

      {/* Background glow effects matching Landing Page */}
      <div className="absolute top-28 -right-40 w-[440px] h-[440px] bg-[#1D63FF]/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-16 -left-40 w-[440px] h-[440px] bg-sky-400/15 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-3xl mx-auto px-4 pt-24 sm:pt-28 pb-12 relative z-10">
        {/* Page Header Badge */}
        <div className="flex flex-col items-center mb-6 text-center">
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold shadow-xs ${
              darkMode
                ? 'bg-slate-900/80 border-blue-500/35 text-sky-300'
                : 'bg-white/95 border-blue-100 text-[#1D63FF]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Healthcare Facility Remote Self-Registration</span>
          </div>
        </div>

        {/* Main Frosted Card */}
        <div
          className={`rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl border transition-colors ${
            darkMode
              ? 'bg-[#111827]/90 border-slate-800'
              : 'bg-white/92 border-slate-200/90 shadow-[0_20px_60px_rgba(15,23,42,0.08)]'
          }`}
        >
          <div className={`mb-6 pb-4 border-b ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
            <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${darkMode ? 'text-white' : 'text-[#0F172A]'}`}>
              Hospital &amp; Clinic Facility Onboarding
            </h1>
            <p className={`text-xs mt-1.5 leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Register your hospital into Bahir Dar’s emergency blood network. Submitted credentials undergo rigorous administrative review by the Regional Health Bureau before dispatch authority is granted.
            </p>
          </div>

          {/* Verification Process Notice */}
          <div
            className={`mb-6 p-4 rounded-2xl border text-xs flex items-start gap-3 ${
              darkMode
                ? 'bg-amber-950/40 border-amber-500/30 text-amber-200'
                : 'bg-amber-50/90 border-amber-200 text-amber-900'
            }`}
          >
            <ShieldAlert className={`w-5 h-5 shrink-0 mt-0.5 ${darkMode ? 'text-amber-400' : 'text-amber-600'}`} />
            <div className="flex-1 space-y-1">
              <div className={`font-semibold ${darkMode ? 'text-white' : 'text-amber-950'}`}>
                Multi-Step Verification Protocol
              </div>
              <p className={`leading-relaxed ${darkMode ? 'text-slate-300' : 'text-amber-800/90'}`}>
                To prevent unauthorized or fraudulent blood dispatches, new healthcare facilities remain in a{' '}
                <span className={`font-mono font-semibold ${darkMode ? 'text-amber-300' : 'text-amber-900'}`}>
                  verified = FALSE
                </span>{' '}
                state until authorized credentials and medical licensing are confirmed by the System Administrator.
              </p>
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div
              className={`mb-6 p-4 rounded-2xl border text-xs flex items-start gap-2.5 ${
                darkMode
                  ? 'bg-red-950/60 border-red-500/40 text-red-200'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <AlertCircle className={`w-4 h-4 shrink-0 mt-0.5 ${darkMode ? 'text-red-400' : 'text-red-600'}`} />
              <div className="flex-1 leading-relaxed">{error}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* ─────────────────────────────────────────────────────────────
                SECTION 1: FACILITY DETAILS
               ───────────────────────────────────────────────────────────── */}
            <div className="space-y-4">
              <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                <span className="w-5 h-5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white flex items-center justify-center text-[10px] shadow-xs">
                  1
                </span>
                Facility Classification, Branch &amp; Accreditation
              </div>

              {/* Facility Type Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleFacilityTypeChange('hospital')}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    facilityType === 'hospital'
                      ? darkMode
                        ? 'bg-blue-950/50 border-[#3B82F6] ring-1 ring-[#3B82F6]'
                        : 'bg-blue-50/90 border-[#1D63FF] ring-1 ring-[#1D63FF] shadow-sm'
                      : darkMode
                        ? 'bg-[#090D16] border-slate-800 hover:border-slate-700'
                        : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className={`text-xs font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    Hospital / Transfusion Clinic
                  </div>
                  <div className={`text-[11px] mt-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    Connects to a Mini Blood Bank or Central Blood Bank for blood supply &amp; emergency dispatch.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleFacilityTypeChange('mini_blood_bank')}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    facilityType === 'mini_blood_bank'
                      ? darkMode
                        ? 'bg-red-950/40 border-[#DC2626] ring-1 ring-[#DC2626]'
                        : 'bg-rose-50/90 border-rose-500 ring-1 ring-rose-500 shadow-sm'
                      : darkMode
                        ? 'bg-[#090D16] border-slate-800 hover:border-slate-700'
                        : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className={`text-xs font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    Mini Blood Bank Branch
                  </div>
                  <div className={`text-[11px] mt-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    Regional collection &amp; distribution sub-center under Central Blood Bank; accepts nearby voluntary donors.
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Parent Branch (Central / Mini Blood Bank)
                  </label>
                  <select
                    value={parentFacilityId}
                    onChange={(e) => setParentFacilityId(e.target.value)}
                    className={fieldCls}
                  >
                    <option value="">Auto-assign to Central Blood Bank</option>
                    {parentOptions
                      .filter((h) => facilityType === 'hospital' || h.facility_type === 'central_blood_bank')
                      .map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} ({h.facility_type === 'central_blood_bank' ? 'Central Bank' : 'Mini Blood Bank'})
                        </option>
                      ))}
                  </select>
                </div>

                <div
                  className={`flex flex-col justify-end gap-2 border rounded-xl px-3.5 py-2.5 ${
                    darkMode ? 'bg-[#090D16]/90 border-slate-800' : 'bg-slate-50/80 border-slate-200'
                  }`}
                >
                  <label className={`flex items-center justify-between gap-2 text-xs cursor-pointer ${darkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                    <span>Accepts Voluntary Donors</span>
                    <input
                      type="checkbox"
                      checked={acceptsVoluntaryDonors}
                      onChange={(e) => setAcceptsVoluntaryDonors(e.target.checked)}
                      className="accent-[#1D63FF] w-4 h-4"
                    />
                  </label>
                  {acceptsVoluntaryDonors && (
                    <div className={`flex items-center justify-between gap-2 text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      <span>Daily Donor Slot Capacity:</span>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={dailyDonorCapacity}
                        onChange={(e) => setDailyDonorCapacity(e.target.value)}
                        className={`w-20 border rounded-lg px-2 py-1 text-xs text-right ${
                          darkMode
                            ? 'bg-[#111827] border-slate-700 text-white'
                            : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Hospital Legal Name *
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={hospitalName}
                      onChange={(e) => setHospitalName(e.target.value)}
                      placeholder="e.g. Addis Alem General Hospital"
                      className={iconFieldCls}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    MOH Regional License Number *
                  </label>
                  <div className="relative">
                    <FileCheck2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      placeholder="e.g. MOH-ETH-BD-2026-9042"
                      className={iconFieldCls}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Official Facility Email *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={officialEmail}
                      onChange={(e) => setOfficialEmail(e.target.value)}
                      placeholder="director@addisalem.gov.et"
                      className={iconFieldCls}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Facility Contact Phone *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+251 58 220 1234"
                      className={iconFieldCls}
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Physical Address (Kebele / Sub-city / Street)
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="e.g. Kebele 04, Belay Zeleke Sub-City, Bahir Dar"
                      className={iconFieldCls}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* ─────────────────────────────────────────────────────────────
                SECTION 2: PRECISE GEOLOCATION PICKER
               ───────────────────────────────────────────────────────────── */}
            <div className={`space-y-4 pt-3 border-t ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                  <span className="w-5 h-5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white flex items-center justify-center text-[10px] shadow-xs">
                    2
                  </span>
                  Precise Geolocation Coordinates
                </div>

                <button
                  type="button"
                  onClick={handleCaptureGps}
                  disabled={gpsCapturing}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
                    darkMode
                      ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
                      : 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-[#1D63FF]'
                  }`}
                >
                  <Crosshair className={`w-3.5 h-3.5 ${gpsCapturing ? 'animate-spin' : ''}`} />
                  <span>{gpsCapturing ? 'Acquiring GPS...' : 'Capture Current GPS'}</span>
                </button>
              </div>

              <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                Click anywhere on the Bahir Dar map to position your facility’s triage dispatch pin, or capture current browser coordinates.
              </p>

              {/* Map Preview Container */}
              <div className={`rounded-2xl overflow-hidden border h-64 w-full relative z-0 ${darkMode ? 'border-slate-800' : 'border-slate-200 shadow-inner'}`}>
                <MapContainer
                  center={BAHIR_DAR_CENTER}
                  zoom={13}
                  scrollWheelZoom={false}
                  className="w-full h-full"
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <MapClickPicker position={position} onChange={(pos) => setPosition(pos)} />
                  <MapCenterController position={position} />
                </MapContainer>
              </div>

              {/* Coordinate confirmation display */}
              <div
                className={`p-3 border rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono ${
                  darkMode ? 'bg-[#090D16] border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className={`flex items-center gap-2 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  <MapPin className="w-4 h-4 text-[#DC2626]" />
                  <span>
                    Lat: <strong className={darkMode ? 'text-white' : 'text-slate-900'}>{position[0]}</strong>, Lng:{' '}
                    <strong className={darkMode ? 'text-white' : 'text-slate-900'}>{position[1]}</strong>
                  </span>
                </div>
                {gpsMessage && (
                  <span
                    className={`flex items-center gap-1 text-[11px] ${
                      gpsMessage.type === 'success'
                        ? darkMode ? 'text-emerald-400' : 'text-emerald-600'
                        : darkMode ? 'text-red-400' : 'text-red-600'
                    }`}
                  >
                    {gpsMessage.type === 'success' && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {gpsMessage.text}
                  </span>
                )}
              </div>
            </div>

            {/* ─────────────────────────────────────────────────────────────
                SECTION 3: REPRESENTATIVE CREDENTIALS
               ───────────────────────────────────────────────────────────── */}
            <div className={`space-y-4 pt-3 border-t ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                <span className="w-5 h-5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white flex items-center justify-center text-[10px] shadow-xs">
                  3
                </span>
                Facility Administrator Account
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Administrator Full Legal Name *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={adminFullName}
                      onChange={(e) => setAdminFullName(e.target.value)}
                      placeholder="e.g. Dr. Dawit Alemu"
                      className={iconFieldCls}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Administrator Work Email *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="dawit.admin@addisalem.gov.et"
                      className={iconFieldCls}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Admin Password (min. 6 characters) *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="password"
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className={iconFieldCls}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Confirm Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className={iconFieldCls}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Submit Action */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 disabled:opacity-50 text-white text-xs sm:text-sm font-bold py-3.5 rounded-full transition-all shadow-[0_12px_28px_rgba(29,99,255,0.32)] flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <LoadingSpinner size="sm" />
                ) : (
                  <>
                    <span>Submit Facility Registration for Review</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Alternate link */}
          <div className={`mt-6 pt-5 border-t text-center text-xs ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-600'}`}>
            <span>Already registered as a hospital representative? </span>
            <Link to="/login" className="text-[#1D63FF] font-semibold hover:underline">
              Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
