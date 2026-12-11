import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Mail, Phone, Droplet, ShieldCheck, Settings, User } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useDonorPortal } from './portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import { GlassTiltCard } from '../../components/common/InteractiveUI.jsx';
import PulseLinkLogo from '../../components/common/PulseLinkLogo.jsx';
import { AvatarCircle } from '../../components/common/ProfileAvatarMenu.jsx';
import { getInitials, resizeImageToDataUrl } from '../../lib/avatarUtils.js';

export default function MyProfilePage() {
  const { profile, user, records, donorLabel, avatarUrl, updateProfileAvatar, refreshProfile, mutate, busy } = useDonorPortal();
  const { darkMode } = useTheme();
  const fileInputRef = useRef(null);
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phoneNumber, setPhoneNumber] = useState(profile?.phoneNumber || '');

  async function handlePhotoUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await mutate(async () => {
      const dataUrl = await resizeImageToDataUrl(file, 160);
      await updateProfileAvatar(dataUrl);
    }, 'Profile image updated.');
  }

  async function save(event) {
    event.preventDefault();
    if (
      await mutate(async () => {
        await api.patch('/api/profiles/me', { fullName, phoneNumber });
        await refreshProfile();
      }, 'Profile updated.')
    ) {
      setEditing(false);
    }
  }

  const initials = getInitials(profile?.fullName, user?.email, 'PL');

  const units = records?.donations?.reduce((sum, item) => sum + item.units_donated, 0) || 0;

  return (
    <>
      <div className="portal-page-title">
        <h1>My Profile</h1>
        <p>Manage your personal donor information and interactive PulseLink Donor Pass.</p>
      </div>

      {/* Interactive 3D Spring-Tilt Digital Donor Pass */}
      <div className="max-w-[460px] mb-6">
        <GlassTiltCard maxTilt={6}>
          <div
            className={`relative overflow-hidden rounded-3xl border p-6 shadow-xl transition-colors ${
              darkMode
                ? 'bg-gradient-to-br from-[#0F172A] via-[#122042] to-[#0B2256] border-blue-500/30 text-white'
                : 'bg-gradient-to-br from-[#0B2256] via-[#133A8F] to-[#1D63FF] border-blue-400/40 text-white'
            }`}
          >
            <div className="pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-white/10 blur-2xl" />
            <div className="flex items-center justify-between gap-3 mb-5">
              <PulseLinkLogo variant="light-text" size="sm" subtitle="Digital Donor Pass" />
              <span className="px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-extrabold tracking-wide">
                {records?.donor.blood_type || '—'}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <AvatarCircle avatarUrl={avatarUrl} initials={initials} alt={profile?.fullName || 'Donor'} className="donor-avatar small border-white/60 shadow-md" />
              <div className="min-w-0">
                <div className="text-base font-extrabold truncate">{profile?.fullName || 'Donor'}</div>
                <div className="text-xs text-blue-100/85 font-mono">Donor ID: {donorLabel}</div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-white/15 flex items-center justify-between text-xs text-blue-100">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
                {records?.donor.available ? 'Active Dispatch Ready' : 'Standby Mode'}
              </span>
              <span className="font-bold text-white">{units} Unit(s) Given</span>
            </div>
          </div>
        </GlassTiltCard>
      </div>

      <section className="portal-profile">
        <div className="portal-profile-banner">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handlePhotoUpload}
            className="hidden"
          />
          <AvatarCircle avatarUrl={avatarUrl} initials={initials} alt={profile?.fullName || 'Donor'} className="donor-avatar" />
          <div>
            <h2>{profile?.fullName}</h2>
            <p>Donor ID: {donorLabel}</p>
            <span className="personal-blood-type">{records?.donor.blood_type || '—'}</span>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className="donor-secondary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Camera size={15} /> Change Photo
            </button>
            <button
              type="button"
              className="donor-secondary"
              onClick={() => {
                setFullName(profile?.fullName || '');
                setPhoneNumber(profile?.phoneNumber || '');
                setEditing(!editing);
              }}
            >
              {editing ? 'Cancel' : 'Edit Profile'}
            </button>
            <Link to="/donor/settings" className="donor-secondary no-underline">
              <Settings size={15} /> Account Settings
            </Link>
          </div>
        </div>

        {editing ? (
          <form className="portal-form" onSubmit={save}>
            <label>
              Full name
              <input
                required
                maxLength={200}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
            </label>
            <label>
              Phone number
              <input
                type="tel"
                required
                pattern="\+[1-9][0-9]{7,14}"
                placeholder="+251912345678"
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
              />
            </label>
            <button className="donor-primary" disabled={busy}>
              Save changes
            </button>
          </form>
        ) : (
          <dl className="portal-profile-fields">
            <dt>
              <User size={18} />
              Name
            </dt>
            <dd>{profile?.fullName}</dd>
            <dt>
              <Mail size={18} />
              Email
            </dt>
            <dd>{user?.email}</dd>
            <dt>
              <Phone size={18} />
              Phone
            </dt>
            <dd>{profile?.phoneNumber || 'Not provided'}</dd>
            <dt>
              <Droplet size={18} />
              Blood type
            </dt>
            <dd>{records?.donor.blood_type || 'Not recorded'}</dd>
          </dl>
        )}
      </section>
    </>
  );
}
