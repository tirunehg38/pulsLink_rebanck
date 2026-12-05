import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Brain,
  Building2,
  ChevronDown,
  Droplet,
  Globe,
  HeartPulse,
  LifeBuoy,
  MapPin,
  Phone,
  Play,
  Radio,
  ShieldCheck,
  X
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';
import { ThemeToggleButton } from './InteractiveUI.jsx';
import WatchDemoModal from '../landing/WatchDemoModal.jsx';

const PORTAL_FEATURES = {
  donor: [
    { title: 'Real-Time Emergency Alerts', desc: 'Respond to 15 km matched hospital calls', to: '/donor/emergency', icon: Radio },
    { title: 'Nearest Mini Blood Banks', desc: 'Locate hubs & distance from your GPS', to: '/donor/hospitals', icon: MapPin },
    { title: 'Book Donation Appointment', desc: 'Reserve a voluntary donor slot', to: '/donor/appointments', icon: HeartPulse },
    { title: 'Health Screening & Pass', desc: 'Complete pre-donation review & digital pass', to: '/donor/health', icon: ShieldCheck }
  ],
  hospital: [
    { title: 'Create Emergency Dispatch', desc: 'Broadcast critical unit request (15 km radar)', action: 'create-dispatch', icon: Radio },
    { title: 'AI Demand Prediction', desc: '7 & 14-day shortage risk intelligence', to: '/hospital/predictions', icon: Brain },
    { title: 'Cold-Chain & FIFO Ledger', desc: 'Track blood bags, expiry & components', to: '/hospital/inventory', icon: Droplet },
    { title: 'Supply & Transfers Hub', desc: 'Request stock from Mini / Central Bank', to: '/hospital/transfers', icon: Building2 }
  ],
  admin: [
    { title: 'Regional AI Engine', desc: '7 & 14-day regional shortage forecasts', tab: 'ai-engine', icon: Brain },
    { title: 'Branch Transfers', desc: 'Approve & route inter-facility shipments', tab: 'transfers', icon: Building2 },
    { title: 'Central Bank FIFO Stock', desc: 'Manage central cold-chain & separations', tab: 'central-bank', icon: Droplet },
    { title: 'Mini Banks & Hospitals', desc: 'Verify & manage regional branch tree', tab: 'hospitals', icon: ShieldCheck }
  ]
};

const PORTAL_INFO = {
  docs: {
    title: 'PulseLink Platform Documentation',
    body: 'PulseLink coordinates Voluntary Donors, Mini Blood Banks, Hospitals, and the Central Blood Bank via 15 km PostGIS spatial dispatch, 90-day donor cooldown enforcement, FIFO cold-chain bag tracking, and 7/14-day AI demand forecasting.'
  },
  support: {
    title: '24/7 Emergency Operations & Support',
    body: 'Bahir Dar & Addis Ababa Blood Response Desk · Email: support@pulselink.et · Use this desk for urgent branch verification, transfer escalation, or telemetry assistance.'
  }
};

/**
 * Brings Landing Page navbar elements (Home without logout, role-aware Features,
 * Resources with Interactive Demo / Docs / Support, and Theme Toggle) into all 3 portals.
 * Set variant="sidebar" to render mobile-friendly drawer links for small screens.
 */
export default function PortalQuickNav({
  portal = 'donor',
  variant = 'topbar', // 'topbar' | 'sidebar'
  onCreateDispatch,
  onSelectAdminTab,
  onNavigate
}) {
  const { darkMode } = useTheme();
  const navigate = useNavigate();
  const [openMenu, setOpenMenu] = useState(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const [infoModal, setInfoModal] = useState(null);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const onOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const features = PORTAL_FEATURES[portal] || PORTAL_FEATURES.donor;

  const handleFeatureClick = (item) => {
    setOpenMenu(null);
    onNavigate?.();
    if (item.action === 'create-dispatch' && onCreateDispatch) {
      onCreateDispatch();
      return;
    }
    if (item.tab && onSelectAdminTab) {
      onSelectAdminTab(item.tab);
      return;
    }
    if (item.to) {
      navigate(item.to);
    }
  };

  if (variant === 'sidebar') {
    return (
      <>
        <div className="mt-3 pt-3 border-t border-white/10 space-y-1 xl:hidden">
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-sky-300/80">
            Platform &amp; Support
          </div>
          <Link
            to="/landing"
            onClick={() => onNavigate?.()}
            className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] text-white/95 hover:bg-white/10 transition-colors no-underline"
          >
            <Globe size={18} />
            <span>Landing Home</span>
          </Link>
          <button
            type="button"
            onClick={() => setDemoOpen(true)}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] text-white/95 hover:bg-white/10 transition-colors text-left bg-transparent border-0 cursor-pointer"
          >
            <Play size={18} />
            <span>Interactive Demo</span>
          </button>
          <button
            type="button"
            onClick={() => setInfoModal(PORTAL_INFO.support)}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] text-white/95 hover:bg-white/10 transition-colors text-left bg-transparent border-0 cursor-pointer"
          >
            <LifeBuoy size={18} />
            <span>24/7 Support Desk</span>
          </button>
        </div>

        <WatchDemoModal
          isOpen={demoOpen}
          onClose={() => setDemoOpen(false)}
          onOpenAuth={() => setDemoOpen(false)}
        />

        {infoModal && (
          <div
            className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setInfoModal(null)}
          >
            <div
              className={`w-full max-w-md rounded-3xl p-6 shadow-2xl border pl-modal-pop ${
                darkMode
                  ? 'bg-[#111827] border-slate-800 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-extrabold">{infoModal.title}</h3>
                <button
                  type="button"
                  onClick={() => setInfoModal(null)}
                  aria-label="Close modal"
                  className={`p-1.5 rounded-full cursor-pointer ${
                    darkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
                  }`}
                >
                  <X size={16} />
                </button>
              </div>
              <p className={`text-sm leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                {infoModal.body}
              </p>
              <div className="mt-4 flex items-center gap-2 text-xs text-[#1D63FF] font-semibold">
                <Phone size={14} />
                <span>support@pulselink.et · Ethiopia Blood Response Network</span>
              </div>
              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setInfoModal(null)}
                  className="px-5 py-2 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  const pillCls = `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
    darkMode
      ? 'bg-slate-900/90 border-slate-700 text-slate-200 hover:border-blue-500 hover:text-sky-300'
      : 'bg-white/95 border-slate-200 text-slate-700 hover:border-[#1D63FF] hover:text-[#1D63FF]'
  }`;

  const dropdownCls = `absolute right-0 mt-2 w-72 rounded-2xl border shadow-2xl p-2 z-50 backdrop-blur-xl ${
    darkMode
      ? 'bg-slate-900/95 border-slate-700 text-slate-100'
      : 'bg-white/95 border-slate-200 text-slate-900'
  }`;

  const itemBtnCls = `w-full flex items-start gap-2.5 text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer ${
    darkMode ? 'hover:bg-slate-800/90' : 'hover:bg-blue-50/80'
  }`;

  return (
    <>
      <div ref={wrapperRef} className="portal-topbar-actions">
        {/* Direct Home link to Landing Page — never logs out */}
        <Link to="/landing" className="portal-home-pill" title="View Landing Page (stays signed in)">
          <Globe size={14} />
          <span>Home</span>
        </Link>

        {/* Features Quick Launcher */}
        <div className="relative hidden xl:block">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'features' ? null : 'features')}
            className={pillCls}
          >
            <span>Features</span>
            <ChevronDown size={13} className="opacity-75" />
          </button>

          {openMenu === 'features' && (
            <div className={dropdownCls}>
              {features.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => handleFeatureClick(item)}
                    className={itemBtnCls}
                  >
                    <span className="w-7 h-7 rounded-lg bg-blue-500/15 text-[#1D63FF] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon size={14} />
                    </span>
                    <div>
                      <div className="text-xs font-bold">{item.title}</div>
                      <div className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                        {item.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Resources & Support Dropdown */}
        <div className="relative hidden xl:block">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'resources' ? null : 'resources')}
            className={pillCls}
          >
            <span>Resources</span>
            <ChevronDown size={13} className="opacity-75" />
          </button>

          {openMenu === 'resources' && (
            <div className={dropdownCls}>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setDemoOpen(true);
                }}
                className={itemBtnCls}
              >
                <span className="w-7 h-7 rounded-lg bg-blue-500/15 text-[#1D63FF] flex items-center justify-center shrink-0 mt-0.5">
                  <Play size={14} />
                </span>
                <div>
                  <div className="text-xs font-bold">Interactive Platform Demo</div>
                  <div className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Explore workflow &amp; portal sandbox
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setInfoModal(PORTAL_INFO.docs);
                }}
                className={itemBtnCls}
              >
                <span className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0 mt-0.5">
                  <BookOpen size={14} />
                </span>
                <div>
                  <div className="text-xs font-bold">Platform Documentation</div>
                  <div className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Dispatch rules, FIFO &amp; AI guide
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setInfoModal(PORTAL_INFO.support);
                }}
                className={itemBtnCls}
              >
                <span className="w-7 h-7 rounded-lg bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0 mt-0.5">
                  <LifeBuoy size={14} />
                </span>
                <div>
                  <div className="text-xs font-bold">24/7 Support &amp; Contact</div>
                  <div className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Emergency operations response desk
                  </div>
                </div>
              </button>

              <Link
                to="/register-hospital"
                onClick={() => setOpenMenu(null)}
                className={itemBtnCls}
              >
                <span className="w-7 h-7 rounded-lg bg-violet-500/15 text-violet-500 flex items-center justify-center shrink-0 mt-0.5">
                  <Building2 size={14} />
                </span>
                <div>
                  <div className="text-xs font-bold">Register New Facility</div>
                  <div className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Onboard a Hospital or Mini Bank
                  </div>
                </div>
              </Link>
            </div>
          )}
        </div>

        <ThemeToggleButton />
      </div>

      {/* Interactive Demo Modal inside Portals */}
      <WatchDemoModal
        isOpen={demoOpen}
        onClose={() => setDemoOpen(false)}
        onOpenAuth={() => setDemoOpen(false)}
      />

      {/* Docs / 24/7 Support Modal */}
      {infoModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setInfoModal(null)}
        >
          <div
            className={`w-full max-w-md rounded-3xl p-6 shadow-2xl border pl-modal-pop ${
              darkMode
                ? 'bg-[#111827] border-slate-800 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-extrabold">{infoModal.title}</h3>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                aria-label="Close modal"
                className={`p-1.5 rounded-full cursor-pointer ${
                  darkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
                }`}
              >
                <X size={16} />
              </button>
            </div>
            <p className={`text-sm leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
              {infoModal.body}
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs text-[#1D63FF] font-semibold">
              <Phone size={14} />
              <span>support@pulselink.et · Ethiopia Blood Response Network</span>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="px-5 py-2 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
