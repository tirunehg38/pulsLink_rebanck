/**
 * PulseLink Remote Healthcare Facility Self-Registration Page
 * 
 * Multi-section registration:
 * 1. Facility Details: Hospital Legal Name, Regional MOH License Number, Official Phone, Official Email, Address
 * 2. Precise Geolocation Picker: Embedded Leaflet mini-map centered on Bahir Dar with pin placement + GPS capture
 * 3. Hospital Representative Credentials: Admin Name, Work Email, Password
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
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
  CheckCircle2,
  Droplet
} from 'lucide-react';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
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

  // 1. Facility Details State
  const [facilityType, setFacilityType] = useState('hospital'); // 'mini_blood_bank' | 'hospital'
  const [parentFacilityId, setParentFacilityId] = useState('');
  const [parentOptions, setParentOptions] = useState([]);
  const [acceptsVoluntaryDonors, setAcceptsVoluntaryDonors] = useState(false);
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
        phone: phone.trim(),
        address: address.trim() || 'Bahir Dar, Amhara Region',
        latitude: lat,
        longitude: lng,
        adminFullName: adminFullName.trim(),
        adminEmail: adminEmail.trim(),
        adminPassword
      };

      await api.post('/api/hospitals/register-remote', payload);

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

  return (
    <div className="min-h-screen bg-[#090D16] text-white flex flex-col items-center px-4 py-8 sm:py-12 relative overflow-hidden font-sans">
      {/* Background glow effects */}
      <div className="absolute top-1/4 -right-40 w-96 h-96 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-40 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-3xl relative z-10">
        {/* Brand header */}
        <div className="flex flex-col items-center mb-6 text-center">
          <Link to="/" className="flex items-center gap-2.5 mb-2 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#DC2626] to-[#EF4444] flex items-center justify-center shadow-[0_0_20px_rgba(220,38,38,0.45)] group-hover:scale-105 transition-transform">
              <Droplet className="w-5 h-5 text-white fill-white" />
            </div>
            <span className="text-2xl font-black tracking-tight text-white flex items-center gap-1">
              Pulse<span className="text-[#DC2626]">Link</span>
            </span>
          </Link>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#111827] border border-[#1F2937] text-[10.5px] font-mono text-[#9CA3AF] uppercase tracking-wider">
            <Building2 className="w-3.5 h-3.5 text-[#3B82F6]" />
            Healthcare Facility Remote Self-Registration
          </div>
        </div>

        {/* Main Card */}
        <div className="bg-[#111827] border border-[#1F2937] rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          <div className="mb-6 pb-4 border-b border-[#1F2937]">
            <h1 className="text-xl font-bold text-white tracking-tight">
              Hospital & Clinic Facility Onboarding
            </h1>
            <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
              Register your hospital into Bahir Dar’s emergency blood network. Submitted credentials undergo rigorous administrative review by the Regional Health Bureau before dispatch authority is granted.
            </p>
          </div>

          {/* Verification Process Notice */}
          <div className="mb-6 p-4 rounded-xl bg-amber-950/40 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 space-y-1">
              <div className="font-semibold text-white">Multi-Step Verification Protocol</div>
              <p className="text-[#9CA3AF] leading-relaxed">
                To prevent unauthorized or fraudulent blood dispatches, new healthcare facilities remain in a <span className="font-mono text-amber-300">verified = FALSE</span> state until authorized credentials and medical licensing are confirmed by the System Administrator.
              </p>
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="mb-6 p-4 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5 animate-in slide-in-from-top-1">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{error}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* ─────────────────────────────────────────────────────────────
                SECTION 1: FACILITY DETAILS
               ───────────────────────────────────────────────────────────── */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                <span className="w-5 h-5 rounded-full bg-[#DC2626] text-white flex items-center justify-center text-[10px]">
                  1
                </span>
                Facility Classification, Branch & Accreditation
              </div>

              {/* Facility Type Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleFacilityTypeChange('hospital')}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    facilityType === 'hospital'
                      ? 'bg-blue-950/50 border-[#3B82F6] ring-1 ring-[#3B82F6]'
                      : 'bg-[#090D16] border-[#1F2937] hover:border-gray-700'
                  }`}
                >
                  <div className="text-xs font-bold text-white">Hospital / Transfusion Clinic</div>
                  <div className="text-[11px] text-[#9CA3AF] mt-1">
                    Connects to a Mini Blood Bank or Central Blood Bank for blood supply & emergency dispatch.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleFacilityTypeChange('mini_blood_bank')}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    facilityType === 'mini_blood_bank'
                      ? 'bg-red-950/40 border-[#DC2626] ring-1 ring-[#DC2626]'
                      : 'bg-[#090D16] border-[#1F2937] hover:border-gray-700'
                  }`}
                >
                  <div className="text-xs font-bold text-white">Mini Blood Bank Branch</div>
                  <div className="text-[11px] text-[#9CA3AF] mt-1">
                    Regional collection & distribution sub-center under Central Blood Bank; accepts nearby voluntary donors.
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Parent Branch (Central / Mini Blood Bank)
                  </label>
                  <select
                    value={parentFacilityId}
                    onChange={(e) => setParentFacilityId(e.target.value)}
                    className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] text-white text-xs rounded-xl px-3.5 py-2.5 outline-none"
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

                <div className="flex flex-col justify-end gap-2 bg-[#090D16] border border-[#1F2937] rounded-xl px-3.5 py-2.5">
                  <label className="flex items-center justify-between gap-2 text-xs text-gray-200 cursor-pointer">
                    <span>Accepts Voluntary Donors</span>
                    <input
                      type="checkbox"
                      checked={acceptsVoluntaryDonors}
                      onChange={(e) => setAcceptsVoluntaryDonors(e.target.checked)}
                      className="accent-[#DC2626] w-4 h-4"
                    />
                  </label>
                  {acceptsVoluntaryDonors && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
                      <span>Daily Donor Slot Capacity:</span>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={dailyDonorCapacity}
                        onChange={(e) => setDailyDonorCapacity(e.target.value)}
                        className="w-20 bg-[#111827] border border-[#1F2937] rounded-lg px-2 py-1 text-white text-xs text-right"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Hospital Legal Name *
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={hospitalName}
                      onChange={(e) => setHospitalName(e.target.value)}
                      placeholder="e.g. Addis Alem General Hospital"
                      className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none placeholder:text-gray-600 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    MOH Regional License Number *
                  </label>
                  <div className="relative">
                    <FileCheck2 className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      placeholder="e.g. MOH-ETH-BD-2026-9042"
                      className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none placeholder:text-gray-600 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Official Facility Email *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={officialEmail}
                      onChange={(e) => setOfficialEmail(e.target.value)}
                      placeholder="director@addisalem.gov.et"
                      className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none placeholder:text-gray-600 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Facility Contact Phone *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+251 58 220 1234"
                      className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none placeholder:text-gray-600 transition-colors"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Physical Address (Kebele / Sub-city / Street)
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="e.g. Kebele 04, Belay Zeleke Sub-City, Bahir Dar"
                      className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none placeholder:text-gray-600 transition-colors"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* ─────────────────────────────────────────────────────────────
                SECTION 2: PRECISE GEOLOCATION PICKER
               ───────────────────────────────────────────────────────────── */}
            <div className="space-y-4 pt-2 border-t border-[#1F2937]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                  <span className="w-5 h-5 rounded-full bg-[#DC2626] text-white flex items-center justify-center text-[10px]">
                    2
                  </span>
                  Precise Geolocation Coordinates
                </div>

                <button
                  type="button"
                  onClick={handleCaptureGps}
                  disabled={gpsCapturing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#182233] hover:bg-[#1F2E45] border border-[#1F2937] text-xs font-semibold text-[#22D3EE] cursor-pointer transition-colors"
                >
                  <Crosshair className={`w-3.5 h-3.5 ${gpsCapturing ? 'animate-spin' : ''}`} />
                  <span>{gpsCapturing ? 'Acquiring GPS...' : 'Capture Current GPS'}</span>
                </button>
              </div>

              <p className="text-xs text-[#9CA3AF]">
                Click anywhere on the Bahir Dar map to position your facility’s triage dispatch pin, or capture current browser coordinates.
              </p>

              {/* Map Preview Container */}
              <div className="rounded-xl overflow-hidden border border-[#1F2937] h-64 w-full relative z-0">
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
              <div className="p-3 bg-[#090D16] border border-[#1F2937] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
                <div className="flex items-center gap-2 text-gray-300">
                  <MapPin className="w-4 h-4 text-[#DC2626]" />
                  <span>
                    Lat: <strong className="text-white">{position[0]}</strong>, Lng:{' '}
                    <strong className="text-white">{position[1]}</strong>
                  </span>
                </div>
                {gpsMessage && (
                  <span
                    className={`flex items-center gap-1 text-[11px] ${
                      gpsMessage.type === 'success' ? 'text-emerald-400' : 'text-red-400'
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
            <div className="space-y-4 pt-2 border-t border-[#1F2937]">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                <span className="w-5 h-5 rounded-full bg-[#DC2626] text-white flex items-center justify-center text-[10px]">
                  3
                </span>
                Facility Administrator Account
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Administrator Full Legal Name *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={adminFullName}
                      onChange={(e) => setAdminFullName(e.target.value)}
                      placeholder="e.g. Dr. Dawit Alemu"
                      className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none placeholder:text-gray-600 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Administrator Work Email *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="dawit.admin@addisalem.gov.et"
                      className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none placeholder:text-gray-600 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Admin Password (min. 6 characters) *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="password"
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none placeholder:text-gray-600 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                    Confirm Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 outline-none placeholder:text-gray-600 transition-colors"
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
                className="w-full bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs font-bold py-3.5 rounded-xl transition-all shadow-[0_0_20px_rgba(220,38,38,0.35)] flex items-center justify-center gap-2 cursor-pointer"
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
          <div className="mt-6 pt-5 border-t border-[#1F2937] text-center text-xs text-[#9CA3AF]">
            <span>Already registered as a hospital representative? </span>
            <Link to="/login" className="text-[#22D3EE] font-semibold hover:underline">
              Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
