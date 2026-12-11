import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, LayoutDashboard, LogOut, RotateCcw, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';

export function getInitials(name, email, fallback = 'PL') {
  const source = (name || '').trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return source.slice(0, 2).toUpperCase();
  }
  if (email) return email.slice(0, 2).toUpperCase();
  return fallback;
}

function roleLabel(role) {
  if (role === 'admin' || role === 'central_admin') return 'Central Bank Admin';
  if (role === 'mini_bank_staff') return 'Mini Bank Staff';
  if (role === 'hospital_staff') return 'Hospital Staff';
  if (role === 'pending_staff') return 'Pending Review';
  return 'Voluntary Donor';
}

function resizeImageToDataUrl(file, size = 160) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, or WebP).'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('Image file must be smaller than 8 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser canvas is unavailable.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function AvatarCircle({
  avatarUrl,
  initials,
  alt = 'Profile avatar',
  className = 'donor-avatar small',
  sizePx
}) {
  const style = sizePx ? { width: sizePx, height: sizePx, overflow: 'hidden' } : { overflow: 'hidden' };
  return (
    <span className={className} style={style}>
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={alt}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', borderRadius: '50%' }}
        />
      ) : (
        initials
      )}
    </span>
  );
}

/**
 * Compact top-right profile avatar button shared across all pages.
 * Renders only the circular avatar on the topbar; clicking opens profile details,
 * Change Profile Image upload, Reset to Default, and navigation/sign-out actions.
 */
export default function ProfileAvatarMenu({
  portalPath,
  portalLabel,
  profileRoute,
  profileRouteLabel = 'My Profile',
  onSignOutRedirect = '/login',
  size = 42
}) {
  const { user, profile, role, avatarUrl, updateProfileAvatar, signOut } = useAuth();
  const { darkMode } = useTheme();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const menuRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const onOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const displayName = profile?.fullName || user?.user_metadata?.full_name || user?.email || 'PulseLink User';
  const initials = getInitials(displayName, user?.email, 'PL');
  const hasCustomAvatar = Boolean(
    profile?.avatarUrl ||
    (typeof window !== 'undefined' && (user?.id || profile?.id) && localStorage.getItem(`pulselink_avatar_${user?.id || profile?.id}`))
  );

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setSaving(true);
    setError(null);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 160);
      await updateProfileAvatar(dataUrl);
    } catch (err) {
      setError(err.message || 'Unable to update profile image.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetAvatar = async () => {
    setSaving(true);
    setError(null);
    try {
      await updateProfileAvatar(null);
    } catch (err) {
      setError(err.message || 'Unable to reset profile image.');
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    setOpen(false);
    try {
      await signOut();
      navigate(onSignOutRedirect, { replace: true });
    } catch {
      // Ignore sign-out transition errors
    }
  };

  const itemCls = `w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-left border-0 bg-transparent ${
    darkMode ? 'text-slate-200 hover:bg-slate-800/90' : 'text-slate-700 hover:bg-blue-50/80'
  }`;

  return (
    <div ref={menuRef} className="relative shrink-0">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
      />

      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen((prev) => !prev);
        }}
        aria-label="Open profile menu"
        aria-expanded={open}
        title={displayName}
        className="p-0.5 rounded-full border-0 bg-transparent cursor-pointer transition-transform hover:scale-105 focus:outline-none"
      >
        <AvatarCircle
          avatarUrl={avatarUrl}
          initials={initials}
          alt={displayName}
          className="donor-avatar small shadow-sm"
          sizePx={size}
        />
      </button>

      {open && (
        <div
          className={`absolute right-0 mt-2 w-64 rounded-2xl shadow-2xl border p-2.5 z-50 backdrop-blur-xl ${
            darkMode
              ? 'bg-slate-900/95 text-slate-100 border-slate-700/90'
              : 'bg-white/98 text-slate-900 border-slate-200/90'
          }`}
        >
          <div
            className={`px-3 py-2.5 mb-2 rounded-xl border ${
              darkMode ? 'bg-[#090D16] border-slate-800' : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <AvatarCircle
                avatarUrl={avatarUrl}
                initials={initials}
                alt={displayName}
                className="donor-avatar small"
                sizePx={40}
              />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{displayName}</div>
                {user?.email && (
                  <div className={`text-[10.5px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {user.email}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/15 text-[#1D63FF]">
              <ShieldCheck className="w-3 h-3" />
              {roleLabel(role)}
            </div>
          </div>

          {error && (
            <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-500">
              {error}
            </div>
          )}

          {portalPath && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate(portalPath);
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold shadow-sm hover:brightness-110 transition-all cursor-pointer mb-1 border-0"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>{portalLabel || 'Open My Portal'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => fileInputRef.current?.click()}
            className={itemCls}
          >
            <Camera className="w-3.5 h-3.5 text-[#1D63FF]" />
            <span>{saving ? 'Updating image…' : 'Change Profile Image'}</span>
          </button>

          {hasCustomAvatar && (
            <button
              type="button"
              disabled={saving}
              onClick={handleResetAvatar}
              className={itemCls}
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>Use Default Avatar</span>
            </button>
          )}

          {profileRoute && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate(profileRoute);
              }}
              className={itemCls}
            >
              <User className="w-3.5 h-3.5 text-[#1D63FF]" />
              <span>{profileRouteLabel}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-left border-0 bg-transparent ${
              darkMode ? 'text-rose-400 hover:bg-rose-950/40' : 'text-rose-600 hover:bg-rose-50'
            }`}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      )}
    </div>
  );
}
