import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  ShieldCheck,
  Building2,
  ChevronDown,
  Bell,
  Droplet,
  Menu,
  X,
  User,
  LogOut,
  Hospital,
  WifiOff,
  Check
} from 'lucide-react';
import Badge from './Badge.jsx';

/**
 * PulseLink Primary Navigation Bar (Design Spec: Photo 2 & Screenshot 11-10-04)
 * 
 * Features:
 * - Row 1 (Header):
 *   - PulseLink brand mark (red squircle with white droplet & glow)
 *   - Navigation tabs dynamically filtered by authorized role
 *   - "+ Create Emergency Dispatch" CTA button (authorized staff & admin only)
 *   - Notification bell with unread badge
 *   - User profile avatar with initials and real operational menu
 * - Row 2 (Context / Status Sub-bar):
 *   - Assigned hospital indicator & dropdown
 *   - Operational context badges
 *   - Real-time Socket.io telemetry status
 */
export default function Navbar({
  activeTab = 'hospital-operations',
  onTabChange,
  onCreateDispatch,
  hospitalName = 'Felege Hiwot Comprehensive Specialized Hospital',
  onHospitalChange,
  userInitials = 'PL',
  userName = 'PulseLink User',
  userRole = 'donor',
  userEmail = '',
  socketConnected = true,
  socketCluster = 'CLUSTER 01 / 24 ms',
  isDemo = false,
  onSignOut,
  permittedNavItems = null,
  showCreateDispatch = false
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [facilityDropdownOpen, setFacilityDropdownOpen] = useState(false);
  const [selectedHospital, setSelectedHospital] = useState(hospitalName);
  const [hasUnreadAlerts] = useState(false);

  const profileRef = useRef(null);
  const facilityRef = useRef(null);

  useEffect(() => {
    if (hospitalName) {
      setSelectedHospital(hospitalName);
    }
  }, [hospitalName]);

  // Determine authorized navigation tabs
  const defaultNavItemsByRole = {
    admin: [
      { id: 'admin-registry', label: 'Admin & Registry', path: '/admin' },
      { id: 'hospital-operations', label: 'Hospital Operations', path: '/hospital' }
    ],
    hospital_staff: [
      { id: 'hospital-operations', label: 'Hospital Operations', path: '/hospital' }
    ],
    donor: [
      { id: 'donor-portal', label: 'Donor Portal', path: '/donor' }
    ]
  };

  const navItems = permittedNavItems || defaultNavItemsByRole[userRole] || defaultNavItemsByRole.donor;

  const bahirDarHospitals = [
    {
      id: '22222222-2222-2222-2222-222222222222',
      name: 'Felege Hiwot Comprehensive Specialized Hospital',
      shortName: 'Felege Hiwot Hospital',
      type: 'Tertiary Referral Center · Command Facility'
    },
    {
      id: '33333333-3333-3333-3333-333333333333',
      name: 'Tibebe Ghion Specialized Hospital',
      shortName: 'Tibebe Ghion Hospital',
      type: 'University Teaching Hospital'
    },
    {
      id: '44444444-4444-4444-4444-444444444444',
      name: 'GAMBY General Hospital',
      shortName: 'GAMBY Hospital',
      type: 'Primary District & Emergency Facility'
    }
  ];

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileDropdownOpen(false);
      }
      if (facilityRef.current && !facilityRef.current.contains(event.target)) {
        setFacilityDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNavClick = (tabId) => {
    if (onTabChange) {
      onTabChange(tabId);
    }
    setMobileMenuOpen(false);
  };

  const handleFacilitySelect = (hospital) => {
    setSelectedHospital(hospital.name);
    setFacilityDropdownOpen(false);
    onHospitalChange?.(hospital);
  };

  const roleLabel = {
    admin: 'Administrator · Regional Blood Network',
    hospital_staff: 'Hospital Staff · Emergency Dispatch',
    donor: 'Registered Blood Donor'
  }[userRole] || 'PulseLink Member';

  return (
    <header className="w-full bg-[#090D16] border-b border-[#1F2937] select-none sticky top-0 z-50">
      {/* ─────────────────────────────────────────────────────────────
          ROW 1: Primary Top Navigation Bar
         ───────────────────────────────────────────────────────────── */}
      <div className="w-full px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[64px]">
          
          {/* Left: PulseLink Brand Mark */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="relative group cursor-pointer" onClick={() => handleNavClick(navItems[0]?.id)}>
              <div className="w-9 h-9 rounded-xl bg-[#DC2626] flex items-center justify-center shadow-[0_0_16px_rgba(220,38,38,0.45)] ring-1 ring-red-400/30 transition-transform duration-200 group-hover:scale-105">
                <svg
                  className="w-5 h-5 text-white fill-none stroke-white"
                  viewBox="0 0 24 24"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                </svg>
              </div>
            </div>

            <div className="flex flex-col">
              <span className="text-[18px] font-bold text-white tracking-tight leading-tight">
                PulseLink
              </span>
              <span className="text-[9px] font-semibold tracking-[0.18em] text-[#9CA3AF] uppercase leading-tight mt-0.5">
                BAHIR DAR / BLOOD RESPONSE
              </span>
            </div>
          </div>

          {/* Center: Segmented Navigation Pill Group */}
          <nav className="hidden md:flex items-center bg-[#111827] border border-[#1F2937] rounded-full p-1 h-10">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`relative px-4 py-1.5 rounded-full text-[13px] font-medium transition-all duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-[#182233] text-white font-semibold shadow-xs'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Emergency CTA & Notification & User Profile */}
          <div className="flex items-center gap-3">
            {/* "+ Create Emergency Dispatch" Button (Staff & Admin only) */}
            {showCreateDispatch && (
              <button
                onClick={() => onCreateDispatch?.()}
                type="button"
                className="group relative inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] active:bg-[#991B1B] text-white text-[13px] font-semibold tracking-tight shadow-[0_2px_8px_rgba(220,38,38,0.35)] hover:shadow-[0_0_16px_rgba(220,38,38,0.5)] transition-all duration-150 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 stroke-[2.75] transition-transform duration-150 group-hover:rotate-90" />
                <span>Create Emergency Dispatch</span>
              </button>
            )}

            {/* Notification Bell */}
            <button
              type="button"
              className="relative p-2 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-[#182233] transition-colors cursor-pointer"
              aria-label="View notifications"
            >
              <Bell className="w-4 h-4" />
              {hasUnreadAlerts && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#EF4444] ring-2 ring-[#090D16]"></span>
              )}
            </button>

            {/* User Profile Avatar */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className="flex items-center gap-1.5 p-1 rounded-full hover:bg-[#182233] transition-all cursor-pointer focus:outline-none"
                aria-label="User profile menu"
                aria-expanded={profileDropdownOpen}
              >
                <div className="w-8 h-8 rounded-full bg-[#182233] border border-[#374151] flex items-center justify-center text-white text-[12px] font-bold tracking-wide shadow-inner">
                  {userInitials}
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
              </button>

              {/* Profile Dropdown Menu */}
              {profileDropdownOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl bg-[#111827] border border-[#1F2937] shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-4 py-3 border-b border-[#1F2937]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-full bg-[#182233] border border-[#374151] flex items-center justify-center text-white font-semibold text-sm">
                        {userInitials}
                      </div>
                      <div className="overflow-hidden">
                        <div className="text-white text-sm font-semibold truncate">{userName}</div>
                        <div className="text-[#9CA3AF] text-xs truncate">{userEmail}</div>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-[#3B82F6] font-medium bg-[#182233]/70 px-2 py-1 rounded-md border border-[#3B82F6]/20">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{roleLabel}</span>
                    </div>
                  </div>

                  <div className="py-1">
                    {navItems.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          handleNavClick(item.id);
                          setProfileDropdownOpen(false);
                        }}
                        className="w-full text-left px-4 py-2 text-xs text-gray-300 hover:bg-[#182233] hover:text-white flex items-center gap-2 cursor-pointer"
                      >
                        {item.id === 'hospital-operations' && <Hospital className="w-4 h-4 text-[#9CA3AF]" />}
                        {item.id === 'donor-portal' && <Droplet className="w-4 h-4 text-[#EF4444]" />}
                        {item.id === 'admin-registry' && <User className="w-4 h-4 text-[#3B82F6]" />}
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="border-t border-[#1F2937] pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        onSignOut?.();
                      }}
                      className="w-full text-left px-4 py-2 text-xs text-red-400 hover:bg-red-950/30 hover:text-red-300 flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out from Station</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Hamburger Menu Toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              type="button"
              className="md:hidden p-2 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-[#1F2937] focus:outline-none"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#1F2937] bg-[#090D16] px-4 pt-2 pb-4 space-y-1">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#182233] text-white font-semibold'
                    : 'text-[#9CA3AF] hover:text-white hover:bg-[#111827]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          ROW 2: Operational Context Sub-bar
         ───────────────────────────────────────────────────────────── */}
      {(userRole === 'hospital_staff' || userRole === 'admin') && (
        <div className="w-full bg-[#0D131F] border-t border-[#1F2937]/70 py-2">
          <div className="w-full px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              
              {/* Left Context: Facility Selector */}
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="relative" ref={facilityRef}>
                  <button
                    type="button"
                    onClick={() => userRole === 'admin' && setFacilityDropdownOpen(!facilityDropdownOpen)}
                    className={`flex items-center gap-2 px-3 py-1 rounded-md bg-[#182233]/90 border border-[#374151] text-white font-medium hover:bg-[#1E293B] transition-colors ${
                      userRole === 'admin' ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5 text-[#3B82F6]" />
                    <span className="text-white text-xs font-semibold">{selectedHospital}</span>
                    {userRole === 'admin' && <ChevronDown className="w-3 h-3 text-[#9CA3AF]" />}
                  </button>

                  {/* Hospital Switcher Dropdown (Admin Only) */}
                  {facilityDropdownOpen && userRole === 'admin' && (
                    <div className="absolute left-0 mt-2 w-80 rounded-xl bg-[#111827] border border-[#1F2937] shadow-2xl py-1 z-50">
                      <div className="px-3.5 py-2 border-b border-[#1F2937] text-[11px] font-bold text-[#9CA3AF] uppercase">
                        Select Monitoring Facility
                      </div>
                      <div className="py-1 max-h-60 overflow-y-auto">
                        {bahirDarHospitals.map((hospital) => {
                          const isSelected = selectedHospital === hospital.name;
                          return (
                            <button
                              key={hospital.name}
                              type="button"
                              onClick={() => handleFacilitySelect(hospital)}
                              className={`w-full text-left px-3.5 py-2 hover:bg-[#182233] transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                                isSelected ? 'bg-[#182233]/70' : ''
                              }`}
                            >
                              <div>
                                <div className="text-white text-xs font-medium">{hospital.name}</div>
                                <div className="text-[11px] text-[#9CA3AF]">{hospital.type}</div>
                              </div>
                              {isSelected && (
                                <Check className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <Badge variant="verified" size="xs" icon={ShieldCheck}>
                  {userRole === 'admin' ? 'Regional Admin' : 'Verified Staff'}
                </Badge>
              </div>

              {/* Right Context: Telemetry & Cluster Status */}
              <div className="flex items-center gap-3 shrink-0">
                {socketConnected ? (
                  <div className="flex items-center gap-1.5">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#22D3EE] opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-[#22D3EE]"></span>
                    </span>
                    <span className="text-[#22D3EE] text-[12px] font-medium tracking-tight">
                      WebSocket connected
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-red-400 text-[12px]">
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>Disconnected</span>
                  </div>
                )}

                <span className="text-[#9CA3AF] font-mono text-[11px] tracking-wider uppercase">
                  {socketCluster}
                </span>

                {isDemo && (
                  <Badge variant="simulation" size="xs">
                    DEMO
                  </Badge>
                )}
              </div>

            </div>
          </div>
        </div>
      )}
    </header>
  );
}
