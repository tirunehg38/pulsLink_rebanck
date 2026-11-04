import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  ShieldCheck,
  Building2,
  ChevronDown,
  Droplet,
  Menu,
  X,
  User,
  LogOut,
  Hospital,
  WifiOff,
  Check
} from 'lucide-react';

/**
 * PulseLink Primary Navigation Bar (Design Spec: Photo 2 & Photo 5)
 * 
 * Features:
 * - Row 1 (Header):
 *   - PulseLink brand mark (red squircle with white droplet & glow)
 *   - Navigation tabs (Hospital Operations, Donor Portal, Admin & Registry, Bahir Dar City Map)
 *   - Active indicator with bottom coral-red glow
 *   - "+ Create Emergency Dispatch" high-visibility CTA button
 *   - User profile avatar with initials "DT" and operational menu
 * - Row 2 (Context / Status Sub-bar):
 *   - Assigned hospital indicator (Felege Hiwot Comprehensive Specialized Hospital)
 *   - Verified staff selector badge with interactive facility dropdown
 *   - Real-time Socket.io cluster telemetry status indicator
 */
export default function Navbar({
  activeTab = 'hospital-operations',
  onTabChange,
  onCreateDispatch,
  hospitalName = 'Felege Hiwot Comprehensive Specialized Hospital',
  staffName = 'Staff: Dr. Tiruneh (Felege Hiwot Hospital)',
  userInitials = 'DT',
  socketConnected = true,
  socketCluster = 'Cluster 01'
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [facilityDropdownOpen, setFacilityDropdownOpen] = useState(false);
  const [selectedHospital, setSelectedHospital] = useState(hospitalName);

  const profileRef = useRef(null);
  const facilityRef = useRef(null);

  const navItems = [
    { id: 'hospital-operations', label: 'Hospital Operations' },
    { id: 'donor-portal', label: 'Donor Portal' },
    { id: 'admin-registry', label: 'Admin & Registry' },
    { id: 'city-map', label: 'Bahir Dar City Map' },
  ];

  const bahirDarHospitals = [
    {
      name: 'Felege Hiwot Comprehensive Specialized Hospital',
      shortName: 'Felege Hiwot Hospital',
      type: 'Tertiary Referral Center',
      role: 'Dr. Tiruneh (Trauma & Blood Bank)',
      active: true,
    },
    {
      name: 'Tibebe Ghion Specialized Hospital',
      shortName: 'Tibebe Ghion Hospital',
      type: 'University Teaching Hospital',
      role: 'Staff Physician',
      active: false,
    },
    {
      name: 'Addis Alem Primary Hospital',
      shortName: 'Addis Alem Hospital',
      type: 'Primary District Facility',
      role: 'On-Call Medical Officer',
      active: false,
    },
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
  };

  return (
    <header className="w-full bg-[#111827] border-b border-[#1F2937] select-none sticky top-0 z-50">
      {/* ─────────────────────────────────────────────────────────────
          ROW 1: Primary Top Navigation Bar
         ───────────────────────────────────────────────────────────── */}
      <div className="w-full px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[68px]">
          
          {/* Left: PulseLink Brand Mark */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Red Squircle Logo with Blood Droplet */}
            <div className="relative group cursor-pointer">
              <div className="w-10 h-10 rounded-xl bg-[#DC2626] flex items-center justify-center shadow-[0_0_16px_rgba(220,38,38,0.45)] ring-1 ring-red-400/30 transition-transform duration-200 group-hover:scale-105">
                {/* Smooth Blood Droplet Graphic matching Photo 2 */}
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

            {/* Title & Regional Subtitle */}
            <div className="flex flex-col">
              <span className="text-[19px] font-bold text-white tracking-tight leading-tight">
                PulseLink
              </span>
              <span className="text-[9.5px] font-semibold tracking-[0.16em] text-[#9CA3AF] uppercase leading-tight mt-0.5">
                BAHIR DAR / BLOOD RESPONSE
              </span>
            </div>
          </div>

          {/* Center: Desktop Navigation Tabs */}
          <nav className="hidden md:flex items-center space-x-7 lg:space-x-9 h-full">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`relative h-full flex items-center text-[14px] transition-colors duration-150 cursor-pointer font-medium ${
                    isActive
                      ? 'text-white font-semibold'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>

                  {/* Active bottom border accent with subtle coral glow */}
                  {isActive && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#EF4444] rounded-t-sm shadow-[0_0_10px_rgba(239,68,68,0.85)]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Emergency CTA & User Profile */}
          <div className="flex items-center gap-3.5">
            {/* "+ Create Emergency Dispatch" Button */}
            <button
              onClick={() => onCreateDispatch?.()}
              type="button"
              className="group relative inline-flex items-center justify-center gap-1.5 px-4 py-2 sm:py-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] active:bg-[#991B1B] text-white text-[13.5px] font-semibold tracking-tight shadow-[0_2px_8px_rgba(220,38,38,0.35)] hover:shadow-[0_0_16px_rgba(220,38,38,0.5)] transition-all duration-150 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.75] transition-transform duration-150 group-hover:rotate-90" />
              <span>Create Emergency Dispatch</span>
            </button>

            {/* User Profile Avatar with Initials "DT" */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className="w-9 h-9 rounded-full bg-[#182233] border border-[#374151] hover:border-[#6B7280] flex items-center justify-center text-white/90 hover:text-white text-[13px] font-semibold tracking-wide transition-all duration-150 cursor-pointer shadow-inner focus:outline-none focus:ring-2 focus:ring-red-500/40"
                aria-label="User profile menu"
                aria-expanded={profileDropdownOpen}
              >
                {userInitials}
              </button>

              {/* Profile Dropdown Menu */}
              {profileDropdownOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl bg-[#111827] border border-[#1F2937] shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-4 py-3 border-b border-[#1F2937]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-full bg-[#182233] border border-[#374151] flex items-center justify-center text-white font-semibold text-sm">
                        {userInitials}
                      </div>
                      <div>
                        <div className="text-white text-sm font-semibold">Dr. Tiruneh</div>
                        <div className="text-[#9CA3AF] text-xs">Emergency Operations Lead</div>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-[#3B82F6] font-medium bg-[#182233]/70 px-2 py-1 rounded-md border border-[#3B82F6]/20">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Verified Hospital Staff • Trauma Ward 2</span>
                    </div>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        handleNavClick('hospital-operations');
                        setProfileDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs text-gray-300 hover:bg-[#182233] hover:text-white flex items-center gap-2"
                    >
                      <Hospital className="w-4 h-4 text-[#9CA3AF]" />
                      <span>Hospital Command Center</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNavClick('donor-portal');
                        setProfileDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs text-gray-300 hover:bg-[#182233] hover:text-white flex items-center gap-2"
                    >
                      <Droplet className="w-4 h-4 text-[#EF4444]" />
                      <span>Donor Portal Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNavClick('admin-registry');
                        setProfileDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs text-gray-300 hover:bg-[#182233] hover:text-white flex items-center gap-2"
                    >
                      <User className="w-4 h-4 text-[#3B82F6]" />
                      <span>Staff Registry & Assignments</span>
                    </button>
                  </div>

                  <div className="border-t border-[#1F2937] pt-1">
                    <button
                      type="button"
                      onClick={() => setProfileDropdownOpen(false)}
                      className="w-full text-left px-4 py-2 text-xs text-red-400 hover:bg-red-950/30 hover:text-red-300 flex items-center gap-2"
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

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#1F2937] bg-[#111827] px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#182233] text-white font-semibold border-l-2 border-[#EF4444]'
                    : 'text-[#9CA3AF] hover:bg-[#182233]/50 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          ROW 2: Secondary Context Sub-Bar
         ───────────────────────────────────────────────────────────── */}
      <div className="w-full bg-[#0B101B] border-t border-[#1F2937]">
        <div className="w-full px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-10 text-[12px] overflow-x-auto no-scrollbar gap-4">
            
            {/* Left: Assigned Hospital Name */}
            <div className="flex items-center gap-2 text-[#9CA3AF] shrink-0">
              <Building2 className="w-3.5 h-3.5 text-[#9CA3AF]" />
              <span className="font-normal truncate max-w-[280px] sm:max-w-none">
                {selectedHospital}
              </span>
            </div>

            {/* Center: Staff Badge with Interactive Facility Dropdown */}
            <div className="relative shrink-0" ref={facilityRef}>
              <button
                type="button"
                onClick={() => setFacilityDropdownOpen(!facilityDropdownOpen)}
                className="flex items-center gap-1.5 text-gray-200 hover:text-white font-medium transition-colors cursor-pointer py-1 px-1.5 rounded hover:bg-[#182233]"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#3B82F6]" />
                <span className="text-[12px]">{staffName}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#9CA3AF] transition-transform duration-150 ${
                    facilityDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {/* Facility Selection Dropdown */}
              {facilityDropdownOpen && (
                <div className="absolute left-1/2 -translate-x-1/2 mt-1 w-80 rounded-xl bg-[#111827] border border-[#1F2937] shadow-2xl py-2 z-50 animate-in fade-in duration-150">
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-[#9CA3AF] uppercase tracking-wider border-b border-[#1F2937]">
                    Assigned Medical Centers
                  </div>
                  <div className="py-1">
                    {bahirDarHospitals.map((hospital) => {
                      const isSelected = selectedHospital === hospital.name;
                      return (
                        <button
                          key={hospital.name}
                          type="button"
                          onClick={() => handleFacilitySelect(hospital)}
                          className={`w-full text-left px-3.5 py-2 hover:bg-[#182233] transition-colors flex items-start justify-between gap-2 ${
                            isSelected ? 'bg-[#182233]/70' : ''
                          }`}
                        >
                          <div>
                            <div className="text-white text-xs font-medium">
                              {hospital.name}
                            </div>
                            <div className="text-[11px] text-[#9CA3AF]">
                              {hospital.type}
                            </div>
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

            {/* Right: Live Telemetry Socket Indicator */}
            <div className="flex items-center gap-2 shrink-0">
              {socketConnected ? (
                <>
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10B981]"></span>
                  </span>
                  <span className="text-[#10B981] text-[12px] font-medium tracking-normal">
                    Socket: Connected ({socketCluster})
                  </span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-red-500"></span>
                  <span className="text-red-400 text-[12px] font-medium tracking-normal flex items-center gap-1">
                    <WifiOff className="w-3 h-3" />
                    <span>Socket: Disconnected</span>
                  </span>
                </>
              )}
            </div>

          </div>
        </div>
      </div>
    </header>
  );
}
