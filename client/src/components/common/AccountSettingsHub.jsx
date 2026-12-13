import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  Download,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Palette,
  Phone,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Sliders,
  Sun,
  User,
  UserRoundX
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { supabase } from '../../lib/supabase.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { AvatarCircle } from './ProfileAvatarMenu.jsx';
import LocationPicker from './LocationPicker.jsx';
import { getInitials, resizeImageToDataUrl, roleDisplayLabel } from '../../lib/avatarUtils.js';

function ToggleSwitch({ checked, disabled, onChange, label }) {
  return (
    <button
      type="button"
      className={`portal-toggle ${checked ? 'on' : ''}`}
      role="switch"
      aria-label={label}
      aria-checked={Boolean(checked)}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

function parsePoint(location) {
  if (!location) return { latitude: '', longitude: '' };
  if (typeof location === 'object' && Array.isArray(location.coordinates)) {
    return {
      longitude: String(location.coordinates[0] ?? ''),
      latitude: String(location.coordinates[1] ?? '')
    };
  }
  if (typeof location === 'string') {
    const match = location.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) {
      return { longitude: match[1], latitude: match[2] };
    }
  }
  return { latitude: '', longitude: '' };
}

/**
 * Full-featured, role-aware Profile & Account Settings Hub shared across all 3 portals:
 * - Donor Portal (/donor/settings)
 * - Hospital & Mini Blood Bank Portal (/hospital/settings)
 * - Central Blood Bank Admin Portal (/admin/settings)
 */
export default function AccountSettingsHub({
  portal = 'donor', // 'donor' | 'hospital' | 'admin'
  donorContext = null,
  facilityId = null,
  onFacilityUpdated = null,
  onNavigateTab = null
}) {
  const { user, profile, role, avatarUrl, refreshProfile, updateProfileAvatar, signOut } = useAuth();
  const { darkMode, setDarkMode } = useTheme();
  const { isConnected } = useSocket();

  const [activeSection, setActiveSection] = useState('profile');
  const [banner, setBanner] = useState(null); // { type: 'success' | 'error' | 'info', text: string }
  const [busyKey, setBusyKey] = useState('');

  // 1. Profile & Avatar state
  const fileInputRef = useRef(null);
  const [avatarUrlInput, setAvatarUrlInput] = useState('');
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phoneNumber, setPhoneNumber] = useState(profile?.phoneNumber || '');
  const [newEmail, setNewEmail] = useState(user?.email || '');

  // 2. Facility Settings state (hospital / mini bank / central bank)
  const [facilityLoading, setFacilityLoading] = useState(false);
  const [facilityMeta, setFacilityMeta] = useState(null);
  const [facilityName, setFacilityName] = useState('');
  const [acceptsVoluntary, setAcceptsVoluntary] = useState(false);
  const [dailyCapacity, setDailyCapacity] = useState('0');
  const [hoursMonFri, setHoursMonFri] = useState('08:00-17:00');
  const [hoursSat, setHoursSat] = useState('08:00-13:00');
  const [hoursSun, setHoursSun] = useState('closed');
  const [facilityLat, setFacilityLat] = useState('');
  const [facilityLng, setFacilityLng] = useState('');
  const [showDonorMapPicker, setShowDonorMapPicker] = useState(false);

  // 3. Appearance & local UI prefs
  const uiPrefKey = user?.id ? `pulselink_ui_prefs_${user.id}` : 'pulselink_ui_prefs_guest';
  const [uiPrefs, setUiPrefs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(uiPrefKey) || '{}');
      return {
        liveToasts: saved.liveToasts ?? true,
        compactTables: saved.compactTables ?? false,
        dispatchSound: saved.dispatchSound ?? true
      };
    } catch {
      return { liveToasts: true, compactTables: false, dispatchSound: true };
    }
  });

  // 4. Security & Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // 5. Donor Deletion confirmation
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  // Sync profile inputs when profile changes
  useEffect(() => {
    setFullName(profile?.fullName || '');
    setPhoneNumber(profile?.phoneNumber || '');
  }, [profile?.fullName, profile?.phoneNumber]);

  useEffect(() => {
    setNewEmail(user?.email || '');
  }, [user?.email]);

  // Load facility details for Hospital / Mini Bank / Central Admin
  useEffect(() => {
    if (!facilityId || portal === 'donor') return;
    let active = true;
    async function loadFacility() {
      setFacilityLoading(true);
      try {
        const fac = await api.get(`/api/hospitals/${facilityId}`);
        if (!active || !fac) return;
        setFacilityMeta(fac);
        setFacilityName(fac.name || '');
        setAcceptsVoluntary(Boolean(fac.accepts_voluntary_donors));
        setDailyCapacity(String(fac.daily_donor_capacity ?? 0));
        setHoursMonFri(fac.operating_hours?.mon_fri || '08:00-17:00');
        setHoursSat(fac.operating_hours?.sat || '08:00-13:00');
        setHoursSun(fac.operating_hours?.sun || 'closed');
        const pt = parsePoint(fac.location);
        setFacilityLat(pt.latitude);
        setFacilityLng(pt.longitude);
      } catch {
        // Non-blocking
      } finally {
        if (active) setFacilityLoading(false);
      }
    }
    loadFacility();
    return () => {
      active = false;
    };
  }, [facilityId, portal]);

  const displayName = profile?.fullName || user?.user_metadata?.full_name || user?.email || 'PulseLink Member';
  const initials = getInitials(displayName, user?.email, 'PL');
  const hasCustomAvatar = Boolean(
    profile?.avatarUrl ||
    (typeof window !== 'undefined' && (user?.id || profile?.id) && localStorage.getItem(`pulselink_avatar_${user?.id || profile?.id}`))
  );

  const showNotice = (type, text) => setBanner({ type, text });

  const handleAvatarUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBusyKey('avatar');
    setBanner(null);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 160);
      await updateProfileAvatar(dataUrl);
      showNotice('success', 'Profile image updated across all pages.');
    } catch (err) {
      showNotice('error', err.message || 'Unable to update profile image.');
    } finally {
      setBusyKey('');
    }
  };

  const handleAvatarUrlSave = async (e) => {
    e.preventDefault();
    if (!avatarUrlInput.trim()) return;
    setBusyKey('avatar');
    setBanner(null);
    try {
      await updateProfileAvatar(avatarUrlInput.trim());
      setAvatarUrlInput('');
      showNotice('success', 'Profile image URL saved.');
    } catch (err) {
      showNotice('error', err.message || 'Invalid image URL.');
    } finally {
      setBusyKey('');
    }
  };

  const handleResetAvatar = async () => {
    setBusyKey('avatar');
    setBanner(null);
    try {
      await updateProfileAvatar(null);
      showNotice('info', 'Profile image reset to default.');
    } catch (err) {
      showNotice('error', err.message || 'Unable to reset profile image.');
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setBanner(null);

    const cleanName = fullName.trim();
    const normalizedPhone = phoneNumber.trim().replace(/[\s\-()]/g, '');
    if (!cleanName) {
      showNotice('error', 'Full name cannot be empty.');
      return;
    }
    if (normalizedPhone && !/^\+[1-9][0-9]{7,14}$/.test(normalizedPhone)) {
      showNotice('error', 'Phone number must be in E.164 format (e.g. +251911223344).');
      return;
    }

    setBusyKey('profile');
    try {
      const payload = { fullName: cleanName };
      if (normalizedPhone) payload.phoneNumber = normalizedPhone;
      await api.patch('/api/profiles/me', payload);
      await refreshProfile();
      showNotice('success', 'Personal profile details saved.');
    } catch (err) {
      showNotice('error', err.message || 'Unable to update profile.');
    } finally {
      setBusyKey('');
    }
  };

  const handleRequestEmailChange = async (e) => {
    e.preventDefault();
    const clean = newEmail.trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      showNotice('error', 'Enter a valid email address.');
      return;
    }
    if (clean === user?.email?.toLowerCase()) {
      showNotice('info', 'This is already your active email address.');
      return;
    }
    setBusyKey('email');
    setBanner(null);
    try {
      const { error } = await supabase.auth.updateUser({ email: clean });
      if (error) throw error;
      showNotice('success', `Confirmation link sent to ${clean}. Verify it to complete your email change.`);
    } catch (err) {
      showNotice('error', err.message || 'Unable to update email address.');
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveFacility = async (e) => {
    e.preventDefault();
    if (!facilityId) return;
    setBanner(null);

    const payload = {
      name: facilityName.trim(),
      acceptsVoluntaryDonors: acceptsVoluntary,
      dailyDonorCapacity: Number(dailyCapacity) || 0,
      operatingHours: {
        mon_fri: hoursMonFri.trim() || '08:00-17:00',
        sat: hoursSat.trim() || '08:00-13:00',
        sun: hoursSun.trim() || 'closed'
      }
    };

    const lat = Number(facilityLat);
    const lng = Number(facilityLng);
    if (facilityLat !== '' && facilityLng !== '') {
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        showNotice('error', 'Please enter valid coordinates (Lat -90 to 90, Lng -180 to 180).');
        return;
      }
      payload.latitude = lat;
      payload.longitude = lng;
    }

    setBusyKey('facility');
    try {
      const updated = await api.patch(`/api/hospitals/${facilityId}`, payload);
      setFacilityMeta((prev) => ({ ...(prev || {}), ...(updated || {}) }));
      if (onFacilityUpdated) await onFacilityUpdated();
      showNotice('success', 'Facility configuration updated.');
    } catch (err) {
      showNotice('error', err.message || 'Unable to save facility settings.');
    } finally {
      setBusyKey('');
    }
  };

  const handleCaptureFacilityGps = () => {
    if (!navigator.geolocation) {
      showNotice('error', 'Browser geolocation is unavailable.');
      return;
    }
    setBusyKey('gps');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFacilityLat(pos.coords.latitude.toFixed(6));
        setFacilityLng(pos.coords.longitude.toFixed(6));
        setBusyKey('');
        showNotice('info', 'GPS coordinates captured. Click Save Facility Settings to apply.');
      },
      (err) => {
        setBusyKey('');
        showNotice('error', `GPS capture failed: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const updateUiPref = (key, val) => {
    const next = { ...uiPrefs, [key]: val };
    setUiPrefs(next);
    try {
      localStorage.setItem(uiPrefKey, JSON.stringify(next));
    } catch {}
    showNotice('success', 'Interface preference saved.');
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setBanner(null);

    if (!currentPassword) {
      showNotice('error', 'Enter your current password to verify your identity.');
      return;
    }
    if (newPassword.length < 6) {
      showNotice('error', 'New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      showNotice('error', 'New passwords do not match.');
      return;
    }

    setBusyKey('password');
    try {
      if (user?.email) {
        const { error: verifyErr } = await supabase.auth.signInWithPassword({
          email: user.email,
          password: currentPassword
        });
        if (verifyErr) throw new Error('Current password is incorrect.');
      }

      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) throw updateErr;

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showNotice('success', 'Password updated successfully.');
    } catch (err) {
      showNotice('error', err.message || 'Unable to change password.');
    } finally {
      setBusyKey('');
    }
  };

  const handleSendResetEmail = async () => {
    if (!user?.email) return;
    setBusyKey('reset-email');
    setBanner(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${window.location.origin}/reset-password`
      });
      if (error) throw error;
      showNotice('success', `Password reset email dispatched to ${user.email}.`);
    } catch (err) {
      showNotice('error', err.message || 'Unable to send password reset email.');
    } finally {
      setBusyKey('');
    }
  };

  const handleSignOutOthers = async () => {
    setBusyKey('sessions');
    setBanner(null);
    try {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) throw error;
      showNotice('success', 'All other active browser sessions have been signed out.');
    } catch (err) {
      showNotice('error', err.message || 'Unable to sign out other sessions.');
    } finally {
      setBusyKey('');
    }
  };

  const handleExportData = () => {
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      portal,
      account: {
        id: profile?.id || user?.id,
        email: user?.email,
        fullName: profile?.fullName,
        phoneNumber: profile?.phoneNumber,
        role,
        lastSignInAt: user?.last_sign_in_at || null
      },
      ...(portal === 'donor' && donorContext?.records
        ? {
            donorRecords: {
              donor: donorContext.records.donor,
              daysRemaining: donorContext.records.daysRemaining,
              donations: donorContext.records.donations,
              appointments: donorContext.records.appointments,
              preferences: donorContext.records.preferences
            }
          }
        : {}),
      ...(facilityMeta ? { facility: facilityMeta } : {})
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulselink-${portal}-profile-export.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('success', 'Account data exported as JSON.');
  };

  const donorRecords = donorContext?.records;
  const donorPreferences = donorRecords?.preferences;

  const updateDonorPref = (key, value) => {
    if (!donorContext?.mutate) return;
    donorContext.mutate(async () => {
      await api.patch('/api/donors/me/preferences', { [key]: value });
      if (key === 'location_sharing' && !value) donorContext.setPosition?.(null);
    }, 'Donor preference saved.');
  };

  const tabs = [
    { id: 'profile', label: 'Profile & Avatar', icon: User },
    {
      id: 'operations',
      label: portal === 'donor' ? 'Dispatch & Alerts' : portal === 'admin' ? 'Central Bank & Ops' : 'Facility Operations',
      icon: Sliders
    },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'security', label: 'Security & Sessions', icon: Lock },
    { id: 'data', label: 'Data & Account', icon: Shield }
  ];

  const cardCls = `rounded-2xl border p-5 sm:p-6 transition-colors ${
    darkMode
      ? 'bg-[#111827] border-slate-800 text-slate-100'
      : 'bg-white border-slate-200/90 text-slate-900 shadow-xs'
  }`;

  const inputCls = `w-full rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm outline-none transition-colors ${
    darkMode
      ? 'bg-[#090D16] border-slate-700 text-white placeholder:text-slate-500 focus:border-[#3B82F6]'
      : 'bg-slate-50/70 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#1D63FF]'
  }`;

  const labelCls = `block text-xs font-semibold mb-1.5 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`;
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="space-y-5 max-w-[1150px]">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight m-0">
            Account &amp; Workspace Settings
          </h1>
          <p className={`text-xs sm:text-sm mt-1 ${mutedCls}`}>
            Manage your identity, profile image, {portal === 'donor' ? 'dispatch readiness' : 'facility operations'}, security, and appearance.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border self-start sm:self-auto ${
            darkMode ? 'bg-blue-950/50 border-blue-500/30 text-sky-300' : 'bg-blue-50 border-blue-200 text-[#1D63FF]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{roleDisplayLabel(role)}</span>
        </span>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            banner.type === 'error'
              ? darkMode ? 'bg-red-950/60 border-red-500/40 text-red-200' : 'bg-red-50 border-red-200 text-red-700'
              : banner.type === 'info'
                ? darkMode ? 'bg-blue-950/60 border-blue-500/40 text-blue-200' : 'bg-blue-50 border-blue-200 text-blue-800'
                : darkMode ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-bold opacity-75 hover:opacity-100 bg-transparent border-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Two-Column Settings Shell */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Navigation Tabs */}
        <aside className={`lg:col-span-3 ${cardCls} p-2.5! space-y-1`}>
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveSection(tab.id);
                  setBanner(null);
                }}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-[13px] font-semibold transition-all cursor-pointer border-0 text-left ${
                  active
                    ? 'bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white shadow-sm'
                    : darkMode
                      ? 'bg-transparent text-slate-300 hover:bg-slate-800/80'
                      : 'bg-transparent text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Right Content Area */}
        <div className="lg:col-span-9 space-y-5">
          {/* ═══════════════════════════════════════════════════
              TAB 1: PROFILE & AVATAR
             ═══════════════════════════════════════════════════ */}
          {activeSection === 'profile' && (
            <>
              <section className={cardCls}>
                <h2 className="text-base font-bold mb-1">Profile Picture</h2>
                <p className={`text-xs mb-4 ${mutedCls}`}>
                  Your avatar appears in the top navigation bar across all portals. Current initials or OAuth photo are used by default.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />

                <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                  <AvatarCircle
                    avatarUrl={avatarUrl}
                    initials={initials}
                    alt={displayName}
                    className="donor-avatar shadow-md"
                    sizePx={80}
                  />
                  <div className="flex-1 space-y-3">
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        disabled={busyKey === 'avatar'}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold shadow-sm hover:brightness-110 cursor-pointer border-0 disabled:opacity-50"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{busyKey === 'avatar' ? 'Uploading…' : 'Upload New Photo'}</span>
                      </button>

                      {hasCustomAvatar && (
                        <button
                          type="button"
                          disabled={busyKey === 'avatar'}
                          onClick={handleResetAvatar}
                          className="donor-secondary"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset to Default</span>
                        </button>
                      )}
                    </div>

                    <form onSubmit={handleAvatarUrlSave} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        value={avatarUrlInput}
                        onChange={(e) => setAvatarUrlInput(e.target.value)}
                        placeholder="Or paste an HTTPS image URL (https://...)"
                        className={inputCls}
                      />
                      <button
                        type="submit"
                        disabled={busyKey === 'avatar' || !avatarUrlInput.trim()}
                        className="donor-secondary shrink-0"
                      >
                        Apply URL
                      </button>
                    </form>
                  </div>
                </div>
              </section>

              <section className={cardCls}>
                <h2 className="text-base font-bold mb-1">Personal Information</h2>
                <p className={`text-xs mb-4 ${mutedCls}`}>
                  Keep your legal name and emergency E.164 phone number up to date.
                </p>

                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelCls}>Full Name</label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                        <input
                          type="text"
                          required
                          maxLength={200}
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className={`${inputCls} pl-10`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={labelCls}>Phone Number (E.164)</label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                        <input
                          type="tel"
                          placeholder="+251911223344"
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          className={`${inputCls} pl-10 font-mono`}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={busyKey === 'profile'}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-bold shadow-sm hover:brightness-110 cursor-pointer border-0 disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{busyKey === 'profile' ? 'Saving…' : 'Save Personal Details'}</span>
                    </button>
                  </div>
                </form>

                <div className={`mt-5 pt-5 border-t ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                  <form onSubmit={handleRequestEmailChange} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label className={labelCls}>Login Email Address</label>
                      <span className="text-[11px] font-semibold text-emerald-500">
                        {user?.email_confirmed_at ? 'Verified' : 'Active'}
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                        <input
                          type="email"
                          required
                          value={newEmail}
                          onChange={(e) => setNewEmail(e.target.value)}
                          className={`${inputCls} pl-10`}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busyKey === 'email' || newEmail.trim().toLowerCase() === user?.email?.toLowerCase()}
                        className="donor-secondary shrink-0"
                      >
                        {busyKey === 'email' ? 'Sending…' : 'Update Email'}
                      </button>
                    </div>
                  </form>
                </div>
              </section>
            </>
          )}

          {/* ═══════════════════════════════════════════════════
              TAB 2: ROLE-SPECIFIC OPERATIONS & PREFERENCES
             ═══════════════════════════════════════════════════ */}
          {activeSection === 'operations' && (
            <>
              {portal === 'donor' ? (
                <>
                  <section className={cardCls}>
                    <div className="flex items-center gap-2.5 mb-3">
                      <Activity className="w-5 h-5 text-emerald-500" />
                      <div>
                        <h2 className="text-base font-bold m-0">Emergency Dispatch Readiness</h2>
                        <p className={`text-xs m-0 ${mutedCls}`}>
                          Control whether your profile appears in 15 km emergency blood matching.
                        </p>
                      </div>
                    </div>

                    <div className={`divide-y ${darkMode ? 'divide-slate-800' : 'divide-slate-200'}`}>
                      <label className="flex items-center justify-between gap-4 py-3 text-xs sm:text-sm cursor-pointer">
                        <div>
                          <div className="font-semibold">Available for Emergency Requests</div>
                          <div className={`text-xs ${mutedCls}`}>
                            Eligible for immediate SMS &amp; live portal alerts when not in 90-day recovery cooldown.
                          </div>
                        </div>
                        <ToggleSwitch
                          label="Available for emergency requests"
                          checked={donorRecords?.donor?.available}
                          disabled={donorContext?.busy || !donorRecords}
                          onChange={(val) => donorContext?.changeAvailability?.(val)}
                        />
                      </label>

                      <label className="flex items-center justify-between gap-4 py-3 text-xs sm:text-sm cursor-pointer">
                        <div>
                          <div className="font-semibold">Emergency SMS Alerts</div>
                          <div className={`text-xs ${mutedCls}`}>
                            Receive instant SMS notifications with alert UUID when your blood type matches.
                          </div>
                        </div>
                        <ToggleSwitch
                          label="Emergency SMS alerts"
                          checked={donorRecords?.donor?.sms_notifications_enabled}
                          disabled={donorContext?.busy || !donorRecords}
                          onChange={(val) => updateDonorPref('sms_notifications_enabled', val)}
                        />
                      </label>

                      <label className="flex items-center justify-between gap-4 py-3 text-xs sm:text-sm cursor-pointer">
                        <div>
                          <div className="font-semibold">Email Notifications</div>
                          <div className={`text-xs ${mutedCls}`}>
                            Receive appointment reminders and donation confirmation summaries.
                          </div>
                        </div>
                        <ToggleSwitch
                          label="Email notifications"
                          checked={donorPreferences?.email_notifications}
                          disabled={donorContext?.busy || !donorRecords}
                          onChange={(val) => updateDonorPref('email_notifications', val)}
                        />
                      </label>
                    </div>
                  </section>

                  <section className={cardCls}>
                    <div className="flex items-center gap-2.5 mb-3">
                      <MapPin className="w-5 h-5 text-[#1D63FF]" />
                      <div>
                        <h2 className="text-base font-bold m-0">Location &amp; Medical Readiness</h2>
                        <p className={`text-xs m-0 ${mutedCls}`}>
                          Manage GPS proximity matching and check your recovery status.
                        </p>
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-4 py-3 text-xs sm:text-sm cursor-pointer border-b border-slate-200 dark:border-slate-800">
                      <div>
                        <div className="font-semibold">Share GPS Location for Matching</div>
                        <div className={`text-xs ${mutedCls}`}>
                          Turning this off clears saved coordinates until you share GPS again.
                        </div>
                      </div>
                      <ToggleSwitch
                        label="Location sharing"
                        checked={donorPreferences?.location_sharing}
                        disabled={donorContext?.busy || !donorRecords}
                        onChange={(val) => updateDonorPref('location_sharing', val)}
                      />
                    </label>

                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={donorContext?.busy || !donorRecords}
                        onClick={() => donorContext?.shareLocation?.()}
                        className="donor-secondary"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>Update Current GPS Location</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDonorMapPicker((prev) => !prev)}
                        className="donor-secondary"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{showDonorMapPicker ? 'Hide Map Pin Picker' : 'Pin Location on Map'}</span>
                      </button>
                      <Link to="/donor/health" className="donor-secondary no-underline">
                        Health Screening ({donorRecords?.screening?.status || 'Pending'}) →
                      </Link>
                    </div>

                    {showDonorMapPicker && (
                      <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                        <LocationPicker
                          latitude={donorContext?.position?.[0] ?? 11.5936}
                          longitude={donorContext?.position?.[1] ?? 37.3908}
                          height={200}
                          showManualInputs={false}
                          onChange={({ latitude, longitude }) => {
                            void donorContext?.updateLocationCoordinates?.(Number(latitude), Number(longitude));
                          }}
                        />
                      </div>
                    )}
                  </section>
                </>
              ) : (
                <>
                  <section className={cardCls}>
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <div className="flex items-center gap-2.5">
                        <Building2 className="w-5 h-5 text-[#1D63FF]" />
                        <div>
                          <h2 className="text-base font-bold m-0">
                            {portal === 'admin' ? 'Central Blood Bank Node Settings' : 'Facility & Donor Hub Configuration'}
                          </h2>
                          <p className={`text-xs m-0 ${mutedCls}`}>
                            {facilityMeta?.verified ? 'Verified Facility' : 'Active Network Facility'} · {facilityMeta?.facility_type || (portal === 'admin' ? 'central_blood_bank' : 'hospital')}
                          </p>
                        </div>
                      </div>
                    </div>

                    {facilityLoading ? (
                      <div className={`text-xs py-6 ${mutedCls}`}>Loading facility configuration…</div>
                    ) : !facilityId ? (
                      <div className={`text-xs py-4 ${mutedCls}`}>No facility is currently selected or assigned to this profile.</div>
                    ) : (
                      <form onSubmit={handleSaveFacility} className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="sm:col-span-2">
                            <label className={labelCls}>Facility Name</label>
                            <input
                              type="text"
                              required
                              maxLength={200}
                              value={facilityName}
                              onChange={(e) => setFacilityName(e.target.value)}
                              className={inputCls}
                            />
                          </div>

                          <div className={`sm:col-span-2 flex flex-wrap items-center justify-between gap-4 p-3.5 rounded-xl border ${darkMode ? 'bg-[#090D16] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                            <div>
                              <div className="text-xs font-bold">Accepts Voluntary Blood Donors</div>
                              <div className={`text-[11px] ${mutedCls}`}>
                                Enables this facility to appear in the donor Find Hospitals &amp; Booking directory.
                              </div>
                            </div>
                            <ToggleSwitch
                              label="Accepts voluntary blood donors"
                              checked={acceptsVoluntary}
                              onChange={setAcceptsVoluntary}
                            />
                          </div>

                          <div>
                            <label className={labelCls}>Daily Voluntary Donor Capacity</label>
                            <input
                              type="number"
                              min={0}
                              max={5000}
                              value={dailyCapacity}
                              onChange={(e) => setDailyCapacity(e.target.value)}
                              className={inputCls}
                            />
                          </div>

                          <div>
                            <label className={labelCls}>Mon–Fri Operating Hours</label>
                            <div className="relative">
                              <Clock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                              <input
                                type="text"
                                value={hoursMonFri}
                                onChange={(e) => setHoursMonFri(e.target.value)}
                                placeholder="08:00-17:00"
                                className={`${inputCls} pl-10`}
                              />
                            </div>
                          </div>

                          <div>
                            <label className={labelCls}>Saturday Hours</label>
                            <input
                              type="text"
                              value={hoursSat}
                              onChange={(e) => setHoursSat(e.target.value)}
                              placeholder="08:00-13:00"
                              className={inputCls}
                            />
                          </div>

                          <div>
                            <label className={labelCls}>Sunday Hours</label>
                            <input
                              type="text"
                              value={hoursSun}
                              onChange={(e) => setHoursSun(e.target.value)}
                              placeholder="closed"
                              className={inputCls}
                            />
                          </div>

                        </div>

                        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                          <label className={`${labelCls} mb-2`}>Facility Map Coordinates &amp; GPS</label>
                          <LocationPicker
                            latitude={facilityLat}
                            longitude={facilityLng}
                            height={200}
                            onChange={({ latitude, longitude }) => {
                              setFacilityLat(String(latitude));
                              setFacilityLng(String(longitude));
                            }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                          <button
                            type="submit"
                            disabled={busyKey === 'facility'}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-bold shadow-sm hover:brightness-110 cursor-pointer border-0 disabled:opacity-50"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{busyKey === 'facility' ? 'Saving…' : 'Save Facility Settings'}</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </section>

                  {portal === 'admin' && (
                    <section className={cardCls}>
                      <h2 className="text-base font-bold mb-1">Network Telemetry &amp; Quick Governance</h2>
                      <p className={`text-xs mb-4 ${mutedCls}`}>
                        Real-time WebSocket cluster status and shortcuts to administrative modules.
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 mb-4">
                        <span className="text-xs font-semibold">Real-Time Socket.IO Stream</span>
                        <span className={`text-xs font-bold ${isConnected ? 'text-emerald-500' : 'text-amber-500'}`}>
                          {isConnected ? '● Connected & Syncing' : '○ Offline / Reconnecting'}
                        </span>
                      </div>
                      {onNavigateTab && (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => onNavigateTab('hospitals')} className="donor-secondary">
                            Manage Mini Banks &amp; Hospitals →
                          </button>
                          <button type="button" onClick={() => onNavigateTab('staff')} className="donor-secondary">
                            Staff &amp; Role Governance →
                          </button>
                          <button type="button" onClick={() => onNavigateTab('donors')} className="donor-secondary">
                            Donor Registry →
                          </button>
                        </div>
                      )}
                    </section>
                  )}
                </>
              )}
            </>
          )}

          {/* ═══════════════════════════════════════════════════
              TAB 3: APPEARANCE & INTERFACE
             ═══════════════════════════════════════════════════ */}
          {activeSection === 'appearance' && (
            <section className={cardCls}>
              <h2 className="text-base font-bold mb-1">Theme &amp; Workspace Preferences</h2>
              <p className={`text-xs mb-4 ${mutedCls}`}>
                Personalize your visual workspace across every PulseLink portal.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setDarkMode(false);
                    showNotice('info', 'Switched to Daylight Clinical Mode.');
                  }}
                  className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                    !darkMode
                      ? 'border-[#1D63FF] bg-blue-50/70 text-slate-900'
                      : 'border-slate-700 bg-[#090D16] text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm mb-1">
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span>Daylight Clinical</span>
                  </div>
                  <div className="text-xs opacity-75">Crisp high-contrast light surface for bright clinical stations.</div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDarkMode(true);
                    showNotice('info', 'Switched to Midnight Dark Mode.');
                  }}
                  className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                    darkMode
                      ? 'border-[#3B82F6] bg-blue-950/40 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm mb-1">
                    <Moon className="w-4 h-4 text-sky-400" />
                    <span>Midnight Dark</span>
                  </div>
                  <div className="text-xs opacity-75">Low-glare dark workspace for night shifts &amp; dispatch rooms.</div>
                </button>
              </div>

              <div className={`divide-y ${darkMode ? 'divide-slate-800' : 'divide-slate-200'}`}>
                <label className="flex items-center justify-between gap-4 py-3 text-xs sm:text-sm cursor-pointer">
                  <div className="flex items-center gap-2.5">
                    <Bell className="w-4 h-4 text-[#1D63FF]" />
                    <div>
                      <div className="font-semibold">Live Dispatch Toast Alerts</div>
                      <div className={`text-xs ${mutedCls}`}>Display real-time status notifications when events arrive.</div>
                    </div>
                  </div>
                  <ToggleSwitch
                    label="Live dispatch toast alerts"
                    checked={uiPrefs.liveToasts}
                    onChange={(val) => updateUiPref('liveToasts', val)}
                  />
                </label>

                <label className="flex items-center justify-between gap-4 py-3 text-xs sm:text-sm cursor-pointer">
                  <div className="flex items-center gap-2.5">
                    <Sliders className="w-4 h-4 text-[#1D63FF]" />
                    <div>
                      <div className="font-semibold">Compact Table Density</div>
                      <div className={`text-xs ${mutedCls}`}>Show denser rows across inventory and directory tables.</div>
                    </div>
                  </div>
                  <ToggleSwitch
                    label="Compact table density"
                    checked={uiPrefs.compactTables}
                    onChange={(val) => updateUiPref('compactTables', val)}
                  />
                </label>
              </div>
            </section>
          )}

          {/* ═══════════════════════════════════════════════════
              TAB 4: SECURITY & SESSIONS
             ═══════════════════════════════════════════════════ */}
          {activeSection === 'security' && (
            <>
              <section className={cardCls}>
                <div className="flex items-center gap-2 mb-1">
                  <KeyRound className="w-4 h-4 text-[#1D63FF]" />
                  <h2 className="text-base font-bold m-0">Change Password</h2>
                </div>
                <p className={`text-xs mb-4 ${mutedCls}`}>
                  Update your password directly or request a recovery email link.
                </p>

                <form onSubmit={handleChangePassword} className="space-y-3.5">
                  <div>
                    <label className={labelCls}>Current Password</label>
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className={inputCls}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>New Password (min. 6 chars)</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Confirm New Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      disabled={busyKey === 'reset-email' || !user?.email}
                      onClick={handleSendResetEmail}
                      className="donor-secondary"
                    >
                      {busyKey === 'reset-email' ? 'Sending…' : 'Send Reset Email Instead'}
                    </button>
                    <button
                      type="submit"
                      disabled={busyKey === 'password'}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-bold shadow-sm hover:brightness-110 cursor-pointer border-0 disabled:opacity-50"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{busyKey === 'password' ? 'Updating…' : 'Update Password'}</span>
                    </button>
                  </div>
                </form>
              </section>

              <section className={cardCls}>
                <div className="flex items-center gap-2 mb-3">
                  <Laptop className="w-4 h-4 text-[#1D63FF]" />
                  <h2 className="text-base font-bold m-0">Active Session &amp; Device Security</h2>
                </div>
                <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl border text-xs mb-4 ${darkMode ? 'bg-[#090D16] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <div>
                    <span className={mutedCls}>Signed-In Email</span>
                    <div className="font-semibold mt-0.5 break-all">{user?.email || '—'}</div>
                  </div>
                  <div>
                    <span className={mutedCls}>Auth Provider</span>
                    <div className="font-semibold mt-0.5 capitalize">{user?.app_metadata?.provider || 'email'}</div>
                  </div>
                  <div>
                    <span className={mutedCls}>Last Sign-In</span>
                    <div className="font-semibold mt-0.5">
                      {user?.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString() : 'Current session'}
                    </div>
                  </div>
                  <div>
                    <span className={mutedCls}>Account ID</span>
                    <div className="font-mono text-[11px] mt-0.5 truncate">{user?.id || profile?.id || '—'}</div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={busyKey === 'sessions'}
                    onClick={handleSignOutOthers}
                    className="donor-secondary"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>{busyKey === 'sessions' ? 'Revoking…' : 'Sign Out All Other Devices'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => signOut()}
                    className="donor-secondary text-rose-500!"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out This Device</span>
                  </button>
                </div>
              </section>
            </>
          )}

          {/* ═══════════════════════════════════════════════════
              TAB 5: DATA & ACCOUNT
             ═══════════════════════════════════════════════════ */}
          {activeSection === 'data' && (
            <>
              <section className={cardCls}>
                <h2 className="text-base font-bold mb-1">Export Account Data</h2>
                <p className={`text-xs mb-4 ${mutedCls}`}>
                  Download a portable JSON copy of your PulseLink profile, role assignment, and {portal === 'donor' ? 'donation history' : 'facility configuration'}.
                </p>
                <button type="button" onClick={handleExportData} className="donor-secondary">
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Account JSON</span>
                </button>
              </section>

              <section className={cardCls}>
                <div className="flex items-center gap-2 mb-1">
                  <UserRoundX className="w-4 h-4 text-rose-500" />
                  <h2 className="text-base font-bold m-0">
                    {portal === 'donor' ? 'Account Deletion Request' : 'Role & Account Governance'}
                  </h2>
                </div>

                {portal === 'donor' ? (
                  donorRecords?.accountRequest ? (
                    <p className={`text-xs mt-2 ${mutedCls}`}>
                      Your account deletion request is currently pending review by the Central Blood Bank administrator.
                    </p>
                  ) : (
                    <>
                      <p className={`text-xs mt-1 mb-4 ${mutedCls}`}>
                        Submit a formal deletion request for review by the PulseLink administrator. Donation audit records are retained per clinical compliance rules.
                      </p>
                      {deleting ? (
                        <form
                          className="space-y-3"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (!donorContext?.mutate) return;
                            const ok = await donorContext.mutate(
                              () => api.post('/api/donors/me/deletion-request', { confirmation: deleteConfirmText }),
                              'Account deletion requested.'
                            );
                            if (ok) {
                              setDeleting(false);
                              setDeleteConfirmText('');
                            }
                          }}
                        >
                          <div>
                            <label className={labelCls}>Type DELETE to confirm</label>
                            <input
                              type="text"
                              required
                              pattern="DELETE"
                              value={deleteConfirmText}
                              onChange={(e) => setDeleteConfirmText(e.target.value)}
                              placeholder="DELETE"
                              className={inputCls}
                            />
                          </div>
                          <div className="flex gap-2">
                            <button type="button" className="donor-secondary" onClick={() => setDeleting(false)}>
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={donorContext?.busy || deleteConfirmText !== 'DELETE'}
                              className="donor-primary"
                            >
                              Request Account Deletion
                            </button>
                          </div>
                        </form>
                      ) : (
                        <button
                          type="button"
                          disabled={!donorRecords}
                          onClick={() => setDeleting(true)}
                          className="donor-text-link text-rose-500!"
                        >
                          Request account deletion →
                        </button>
                      )}
                    </>
                  )
                ) : (
                  <p className={`text-xs mt-2 leading-relaxed ${mutedCls}`}>
                    {portal === 'admin'
                      ? 'Central Admin accounts and staff role revocations are logged in auth_audit_logs. Use Staff & Roles to revoke or reassign clinical staff access.'
                      : 'Your facility staff access is linked to an accredited facility and governed by the Central Blood Bank administrator. Contact your administrator to transfer or deactivate your staff seat.'}
                  </p>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
