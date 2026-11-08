import React, { useState } from 'react';
import { Mail, Phone, Droplet, User } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useDonorPortal } from './portalContext.js';
export default function MyProfilePage() {
  const { profile, user, records, donorLabel, refreshProfile, mutate, busy } = useDonorPortal();
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phoneNumber, setPhoneNumber] = useState(profile?.phoneNumber || '');
  async function save(event) {
    event.preventDefault();
    if (await mutate(async () => { await api.patch('/api/profiles/me', { fullName, phoneNumber }); await refreshProfile(); }, 'Profile updated.')) setEditing(false);
  }
  return <><div className="portal-page-title"><h1>My Profile</h1><p>Manage your personal donor information.</p></div><section className="portal-profile"><div className="portal-profile-banner"><span className="donor-avatar">{(profile?.fullName || 'Donor').split(/\s+/).map(part => part[0]).slice(0,2).join('')}</span><div><h2>{profile?.fullName}</h2><p>Donor ID: {donorLabel}</p><span className="personal-blood-type">{records?.donor.blood_type || '—'}</span></div><button className="donor-secondary" onClick={() => { setFullName(profile?.fullName || ''); setPhoneNumber(profile?.phoneNumber || ''); setEditing(!editing); }}>{editing ? 'Cancel' : 'Edit Profile'}</button></div>{editing ? <form className="portal-form" onSubmit={save}><label>Full name<input required maxLength={200} value={fullName} onChange={event => setFullName(event.target.value)} /></label><label>Phone number<input type="tel" required pattern="\+[1-9][0-9]{7,14}" placeholder="+251912345678" value={phoneNumber} onChange={event => setPhoneNumber(event.target.value)} /></label><button className="donor-primary" disabled={busy}>Save changes</button></form> : <dl className="portal-profile-fields"><dt><User size={18} />Name</dt><dd>{profile?.fullName}</dd><dt><Mail size={18} />Email</dt><dd>{user?.email}</dd><dt><Phone size={18} />Phone</dt><dd>{profile?.phoneNumber || 'Not provided'}</dd><dt><Droplet size={18} />Blood type</dt><dd>{records?.donor.blood_type || 'Not recorded'}</dd></dl>}</section></>;
}
