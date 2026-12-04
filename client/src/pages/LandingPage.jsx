import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Brain,
  Building2,
  Check,
  ChevronDown,
  Droplet,
  Eye,
  FileText,
  Heart,
  Landmark,
  LogIn,
  Mail,
  MapPin,
  Menu,
  Moon,
  Phone,
  Play,
  Plus,
  Radio,
  Rocket,
  Shield,
  ShieldCheck,
  Sun,
  Users,
  X
} from 'lucide-react';
import HeroBloodHologram from '../components/landing/HeroBloodHologram.jsx';
import HeroDashboardMockup from '../components/landing/HeroDashboardMockup.jsx';
import WatchDemoModal from '../components/landing/WatchDemoModal.jsx';
import AuthCardModal from '../components/landing/AuthCardModal.jsx';
import cityImg from '../assets/city.jpeg';

const HERO_BADGES = [
  {
    label: 'Real-Time',
    sub: 'Dispatch',
    icon: Droplet,
    color: 'text-red-500 fill-red-500',
    bg: 'bg-red-50'
  },
  {
    label: 'AI Demand',
    sub: 'Prediction',
    icon: Brain,
    color: 'text-[#1D63FF]',
    bg: 'bg-blue-50'
  },
  {
    label: 'Verified',
    sub: 'Institutions',
    icon: ShieldCheck,
    color: 'text-emerald-500',
    bg: 'bg-emerald-50'
  },
  {
    label: 'Community',
    sub: 'Impact',
    icon: Users,
    color: 'text-violet-600',
    bg: 'bg-violet-50'
  }
];

const VISION_BULLETS = [
  'Real-time blood dispatch and donor matching',
  'AI-powered demand forecasting',
  'Secure and easy-to-use platform'
];

const TRUST_PARTNERS = [
  { name: 'Felege Hiwot', sub: 'Referral Hospital', type: 'cross' },
  { name: 'Tibebe Ghion', sub: 'Specialized Hospital', type: 'cross' },
  { name: 'Ethiopian', sub: 'Ministry of Health', type: 'emblem' },
  { name: 'Amhara Health', sub: 'Bureau', type: 'bureau' }
];

const FEATURES_MENU = [
  { title: 'Real-Time Dispatch', desc: '15 km spatial donor & hospital matching', modal: 'signup' },
  { title: 'AI Demand Prediction', desc: '7 & 14-day regional shortage intelligence', modal: 'signup' },
  { title: 'Cold-Chain Inventory', desc: 'Component separation & FIFO bag tracking', to: '/register-hospital' }
];

const RESOURCES_MENU = [
  { title: 'Donor Registration', desc: 'Join Ethiopia’s voluntary donor network', modal: 'signup' },
  { title: 'Facility Onboarding', desc: 'Connect a Hospital or Mini Blood Bank', to: '/register-hospital' },
  { title: 'Member Sign In', desc: 'Access your clinical or donor portal', modal: 'signin' }
];

const FOOTER_INFO = {
  docs: {
    title: 'PulseLink Platform Documentation',
    body: 'PulseLink connects Voluntary Donors, Mini Blood Banks, Hospitals, and the Central Blood Bank via real-time 15 km PostGIS spatial dispatch, FIFO cold-chain blood bag tracking, and 7/14-day AI demand forecasting.'
  },
  contact: {
    title: 'Contact Regional Blood Response Desk',
    body: 'Bahir Dar & Addis Ababa Emergency Operations Network · Email: support@pulselink.et · Facilities can apply directly via the Register Hospital / Mini Blood Bank portal.'
  },
  privacy: {
    title: 'Privacy & Clinical Data Security',
    body: 'All donor identities, health screenings, GPS coordinates, and hospital inventory records are protected with Supabase Row-Level Security (RLS) and role-scoped authorization.'
  },
  terms: {
    title: 'Terms of Service',
    body: 'PulseLink provides real-time blood emergency coordination and supply intelligence for verified healthcare facilities and voluntary donors across Ethiopia.'
  }
};

export default function LandingPage({ initialAuthModal = null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [darkMode, setDarkMode] = useState(false);
  const [activeNav, setActiveNav] = useState('Home');
  const [openDropdown, setOpenDropdown] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState(initialAuthModal);
  const [footerModal, setFooterModal] = useState(null);
  const [usersCount, setUsersCount] = useState(10);
  const [facilitiesCount, setFacilitiesCount] = useState(500);
  const statsRef = useRef(null);
  const animatedOnceRef = useRef(false);

  const openAuthModal = (targetMode = 'signin') => {
    setDemoOpen(false);
    setOpenDropdown(null);
    setMobileNavOpen(false);
    setAuthModalMode(targetMode);
  };

  const closeAuthModal = () => {
    setAuthModalMode(null);
    if (location.pathname === '/login' || location.pathname === '/signup') {
      navigate('/', { replace: true });
    }
  };

  // Subtle count-up animation when impact metrics scroll into view
  useEffect(() => {
    const el = statsRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !animatedOnceRef.current) {
          animatedOnceRef.current = true;
          const start = performance.now();
          const duration = 900;
          const tick = (now) => {
            const p = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            setUsersCount(Math.max(1, Math.round(eased * 10)));
            setFacilitiesCount(Math.max(50, Math.round(eased * 500)));
            if (p < 1) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }
      },
      { threshold: 0.3 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scrollToSection = (id, navName) => {
    setActiveNav(navName);
    setOpenDropdown(null);
    setMobileNavOpen(false);
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleHologramPillClick = (pillId) => {
    if (pillId === 'dispatch' || pillId === 'inventory') {
      setDemoOpen(true);
    } else {
      openAuthModal('signup');
    }
  };

  const isBlurred = Boolean(authModalMode || demoOpen || footerModal);

  return (
    <div
      className={`min-h-screen w-full overflow-x-hidden transition-colors duration-300 ${
        darkMode ? 'bg-[#090D16] text-slate-100' : 'bg-white text-slate-900'
      }`}
      onClick={() => openDropdown && setOpenDropdown(null)}
    >
      {/* Fixed High-Contrast Navbar (kept outside blurred wrapper so fixed positioning stays pinned on scroll) */}
      <header
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 backdrop-blur-xl border-b ${
          darkMode
            ? 'bg-[#090D16]/90 border-slate-800/80 shadow-[0_6px_24px_rgba(0,0,0,0.45)]'
            : 'bg-white/92 border-slate-200/80 shadow-[0_6px_24px_rgba(15,23,42,0.06)]'
        } ${isBlurred ? 'blur-[6px] brightness-95 pointer-events-none select-none' : ''}`}
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 h-[68px] flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <Link to="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="relative w-9 h-9 flex items-center justify-center">
              <svg viewBox="0 0 36 44" className="w-9 h-9 drop-shadow-md group-hover:scale-105 transition-transform">
                <defs>
                  <linearGradient id="navDropGrad" x1="20%" y1="0%" x2="80%" y2="100%">
                    <stop offset="0%" stopColor="#FF3B4E" />
                    <stop offset="55%" stopColor="#DC2626" />
                    <stop offset="100%" stopColor="#880E1B" />
                  </linearGradient>
                </defs>
                <path
                  d="M18 2 C18 2 4 18 4 28 C4 35.7 10.3 42 18 42 C25.7 42 32 35.7 32 28 C32 18 18 2 18 2 Z"
                  fill="url(#navDropGrad)"
                />
                <polyline
                  points="8,28 13,28 15.5,22 18.5,33 21,25 23,28 28,28"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="text-xl sm:text-2xl font-extrabold tracking-tight">
              <span className={darkMode ? 'text-white' : 'text-[#0F172A]'}>Pulse</span>
              <span className="text-[#1D63FF]">Link</span>
            </span>
          </Link>

          {/* Center Navigation Links (High-Contrast Daylight + Dark Mode) */}
          <nav className="hidden lg:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollToSection('home', 'Home')}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-all cursor-pointer ${
                activeNav === 'Home'
                  ? 'bg-[#1D63FF] text-white shadow-md shadow-blue-500/25'
                  : darkMode
                    ? 'text-slate-200 hover:text-white hover:bg-slate-800/70'
                    : 'text-slate-800 hover:text-[#1D63FF] hover:bg-blue-50/80'
              }`}
            >
              Home
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('vision', 'About')}
              className={`px-3.5 py-1.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                activeNav === 'About'
                  ? 'bg-[#1D63FF] text-white shadow-md shadow-blue-500/25'
                  : darkMode
                    ? 'text-slate-200 hover:text-white hover:bg-slate-800/70'
                    : 'text-slate-800 hover:text-[#1D63FF] hover:bg-blue-50/80'
              }`}
            >
              About
            </button>

            {/* Features Dropdown */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === 'features' ? null : 'features')}
                className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                  darkMode
                    ? 'text-slate-200 hover:text-white hover:bg-slate-800/70'
                    : 'text-slate-800 hover:text-[#1D63FF] hover:bg-blue-50/80'
                }`}
              >
                <span>Features</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-80" />
              </button>
              {openDropdown === 'features' && (
                <div className="absolute left-0 mt-2 w-72 rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200/90 p-2 z-50">
                  {FEATURES_MENU.map((item) => (
                    item.modal ? (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => openAuthModal(item.modal)}
                        className="block w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-blue-50/80 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-bold text-slate-900">{item.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                      </button>
                    ) : (
                      <Link
                        key={item.title}
                        to={item.to}
                        className="block px-3.5 py-2.5 rounded-xl hover:bg-blue-50/80 transition-colors"
                      >
                        <div className="text-xs font-bold text-slate-900">{item.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                      </Link>
                    )
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => scrollToSection('partners', 'Projects')}
              className={`px-3.5 py-1.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                activeNav === 'Projects'
                  ? 'bg-[#1D63FF] text-white shadow-md shadow-blue-500/25'
                  : darkMode
                    ? 'text-slate-200 hover:text-white hover:bg-slate-800/70'
                    : 'text-slate-800 hover:text-[#1D63FF] hover:bg-blue-50/80'
              }`}
            >
              Projects
            </button>

            {/* Resources Dropdown */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === 'resources' ? null : 'resources')}
                className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                  darkMode
                    ? 'text-slate-200 hover:text-white hover:bg-slate-800/70'
                    : 'text-slate-800 hover:text-[#1D63FF] hover:bg-blue-50/80'
                }`}
              >
                <span>Resources</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-80" />
              </button>
              {openDropdown === 'resources' && (
                <div className="absolute left-0 mt-2 w-72 rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200/90 p-2 z-50">
                  {RESOURCES_MENU.map((item) => (
                    item.modal ? (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => openAuthModal(item.modal)}
                        className="block w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-blue-50/80 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-bold text-slate-900">{item.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                      </button>
                    ) : (
                      <Link
                        key={item.title}
                        to={item.to}
                        className="block px-3.5 py-2.5 rounded-xl hover:bg-blue-50/80 transition-colors"
                      >
                        <div className="text-xs font-bold text-slate-900">{item.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                      </Link>
                    )
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => scrollToSection('site-footer', 'Contact')}
              className={`px-3.5 py-1.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                activeNav === 'Contact'
                  ? 'bg-[#1D63FF] text-white shadow-md shadow-blue-500/25'
                  : darkMode
                    ? 'text-slate-200 hover:text-white hover:bg-slate-800/70'
                    : 'text-slate-800 hover:text-[#1D63FF] hover:bg-blue-50/80'
              }`}
            >
              Contact
            </button>
          </nav>

          {/* Right Controls: Theme Toggle + Login Button */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Toggle color theme"
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors shadow-xs cursor-pointer ${
                darkMode
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-amber-500'
              }`}
            >
              {darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => openAuthModal('signin')}
              className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 text-white text-sm font-semibold shadow-md shadow-blue-500/25 transition-all cursor-pointer"
            >
              <span>Login</span>
              <LogIn className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className={`lg:hidden w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-white'
                  : 'bg-slate-100 border-slate-200 text-slate-800'
              }`}
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu Drawer */}
        {mobileNavOpen && (
          <div className="lg:hidden mx-4 mb-3 rounded-2xl bg-white/98 backdrop-blur-xl text-slate-900 shadow-2xl border border-slate-200 p-4 space-y-2">
            <button
              type="button"
              onClick={() => scrollToSection('home', 'Home')}
              className="block w-full text-left px-3 py-2 rounded-xl font-semibold text-sm bg-blue-50 text-[#1D63FF]"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('vision', 'About')}
              className="block w-full text-left px-3 py-2 rounded-xl font-medium text-sm hover:bg-slate-100"
            >
              About &amp; Vision
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('signup')}
              className="block w-full text-left px-3 py-2 rounded-xl font-medium text-sm hover:bg-slate-100 cursor-pointer"
            >
              Create Donor / Staff Account
            </button>
            <Link
              to="/register-hospital"
              className="block px-3 py-2 rounded-xl font-medium text-sm hover:bg-slate-100"
            >
              Register Hospital / Mini Blood Bank
            </Link>
            <button
              type="button"
              onClick={() => scrollToSection('site-footer', 'Contact')}
              className="block w-full text-left px-3 py-2 rounded-xl font-medium text-sm hover:bg-slate-100"
            >
              Contact &amp; Support
            </button>
          </div>
        )}
      </header>

      <div
        className={`transition-all duration-300 ${
          isBlurred ? 'blur-[6px] scale-[0.995] brightness-95 pointer-events-none select-none' : ''
        }`}
      >
      {/* ═══════════════════════════════════════════════════════════════════
          1. HERO + NAVIGATION (Atmospheric Blue Clinical Backdrop)
         ═══════════════════════════════════════════════════════════════════ */}
      <section
        id="home"
        className="relative overflow-hidden"
        style={{
          background: darkMode
            ? 'linear-gradient(115deg, #090D16 0%, #0F1D3A 52%, #0B2563 100%)'
            : 'linear-gradient(108deg, #FFFFFF 0%, #F4F8FF 38%, #D7E7FF 56%, #2659C8 80%, #102B7A 100%)'
        }}
      >
        {/* Natural City Skyline (city.jpeg, no blue dimlight) + Lowered IV Blood Bag & Full-Height Pole */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {/* City Skyline from design-v-2/city.jpeg in natural colors behind Map & Drop */}
          <div
            className="absolute inset-y-0 right-0 w-full lg:w-[68%]"
            style={{
              WebkitMaskImage:
                'linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(0,0,0,0.28) 24%, rgba(0,0,0,0.88) 48%, rgba(0,0,0,1) 100%)',
              maskImage:
                'linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(0,0,0,0.28) 24%, rgba(0,0,0,0.88) 48%, rgba(0,0,0,1) 100%)'
            }}
          >
            <img
              src={cityImg}
              alt=""
              aria-hidden="true"
              className="w-full h-full object-cover object-center"
            />
          </div>

          {/* Subtle Radial Halo behind Hologram so Map & Ring stay crisp without dimming city */}
          <div
            className="absolute right-[14%] top-12 w-[560px] h-[560px] rounded-full blur-3xl opacity-35"
            style={{
              background:
                'radial-gradient(circle, rgba(56,189,248,0.45) 0%, rgba(37,99,235,0.18) 48%, rgba(255,255,255,0) 75%)'
            }}
          />

          {/* Lowered Hanging IV Blood Bag with Dropper & Pole reaching the bottom white wave */}
          <div
            className="hidden md:block absolute right-3 sm:right-6 lg:right-8 top-28 sm:top-32 lg:top-36 bottom-0 w-32 sm:w-36 drop-shadow-[0_14px_28px_rgba(4,12,38,0.48)]"
            aria-hidden="true"
          >
            {/* Full-height metallic IV stand pole reaching all the way to the white wave / end of city image */}
            <div
              className="absolute right-[21px] top-[14px] bottom-0 w-[5px] rounded-t-full"
              style={{
                background: 'linear-gradient(90deg, #475569 0%, #F1F5F9 48%, #334155 100%)'
              }}
            />

            <svg viewBox="0 0 140 340" className="w-full h-[340px] overflow-visible relative">
              <defs>
                <linearGradient id="ivPoleMetal" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#475569" />
                  <stop offset="48%" stopColor="#F1F5F9" />
                  <stop offset="100%" stopColor="#334155" />
                </linearGradient>
                <linearGradient id="ivBagShell" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.52" />
                  <stop offset="50%" stopColor="#93C5FD" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#BAE6FD" stopOpacity="0.44" />
                </linearGradient>
                <radialGradient id="ivBloodFill" cx="35%" cy="35%" r="72%">
                  <stop offset="0%" stopColor="#DC2626" />
                  <stop offset="55%" stopColor="#991B1B" />
                  <stop offset="100%" stopColor="#450A0A" />
                </radialGradient>
                <linearGradient id="ivDropperGlass" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.60" />
                  <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.26" />
                  <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0.52" />
                </linearGradient>
              </defs>

              {/* IV Hook from Pole to Bag */}
              <path
                d="M116.5,14 C116.5,2 72,2 72,18 C72,24 76,27 76,32"
                fill="none"
                stroke="url(#ivPoleMetal)"
                strokeWidth="3.8"
                strokeLinecap="round"
              />

              {/* Hanger Loop & Blood Bag Outer Pouch */}
              <path
                d="M42,36 L72,26 L102,36 L106,154 C106,166 96,174 84,174 L60,174 C48,174 38,166 38,154 Z"
                fill="url(#ivBagShell)"
                stroke="#BAE6FD"
                strokeOpacity="0.78"
                strokeWidth="1.6"
              />
              {/* Hanging Slot */}
              <rect x="65" y="32" width="14" height="5" rx="2.5" fill="#0F296D" stroke="#BAE6FD" strokeOpacity="0.75" strokeWidth="1" />

              {/* Deep Ruby Blood Inside Bag */}
              <path
                d="M43,66 Q72,62 101,66 L101,152 C101,161 93,168 83,168 L61,168 C51,168 43,161 43,152 Z"
                fill="url(#ivBloodFill)"
              />
              {/* Glossy Glass Reflection on Bag */}
              <path
                d="M48,74 C52,70 57,72 57,80 L55,148 C55,154 50,156 48,150 Z"
                fill="#FFFFFF"
                opacity="0.24"
              />

              {/* Clinical Bag Label */}
              <rect x="49" y="88" width="46" height="54" rx="4" fill="#F8FAFC" fillOpacity="0.90" />
              <line x1="54" y1="97" x2="76" y2="97" stroke="#0F172A" strokeWidth="2.4" strokeLinecap="round" />
              <line x1="54" y1="104" x2="88" y2="104" stroke="#64748B" strokeWidth="1.4" strokeLinecap="round" />
              <line x1="54" y1="110" x2="82" y2="110" stroke="#64748B" strokeWidth="1.4" strokeLinecap="round" />
              <text x="82" y="101" fontSize="9" fontWeight="800" fill="#DC2626">O+</text>
              <rect x="54" y="120" width="36" height="14" rx="2" fill="#E2E8F0" />
              <path d="M57,123 V131 M61,123 V131 M64,123 V131 M69,123 V131 M73,123 V131 M77,123 V131 M82,123 V131 M86,123 V131" stroke="#334155" strokeWidth="1.4" />

              {/* Top Port & Secondary Sealed Port */}
              <rect x="53" y="173" width="7" height="14" rx="2" fill="#CBD5E1" opacity="0.75" />
              <rect x="69" y="173" width="6" height="13" rx="2" fill="#991B1B" />

              {/* Drip Chamber ("Dropper") */}
              <rect
                x="62"
                y="186"
                width="20"
                height="50"
                rx="7"
                fill="url(#ivDropperGlass)"
                stroke="#BAE6FD"
                strokeOpacity="0.85"
                strokeWidth="1.5"
              />
              {/* Dripper Nozzle Tip */}
              <path d="M70,187 L74,187 L73,195 L71,195 Z" fill="#B91C1C" />
              {/* Lower Blood Pool inside Dripper */}
              <path d="M64,222 L80,222 L80,229 C80,232 77,234 72,234 C67,234 64,232 64,229 Z" fill="#991B1B" />

              {/* Animated Falling Blood Droplet inside Dripper */}
              <g style={{ animation: 'iv-drip 1.9s ease-in infinite' }}>
                <path
                  d="M72 196 C72 196 68.5 201 68.5 203.5 C68.5 205.5 70 207 72 207 C74 207 75.5 205.5 75.5 203.5 C75.5 201 72 196 72 196 Z"
                  fill="#EF4444"
                />
              </g>

              {/* IV Tubing & Roller Clamp */}
              <path
                d="M72,235 C72,262 78,290 74,360"
                fill="none"
                stroke="#991B1B"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                d="M72,235 C72,262 78,290 74,360"
                fill="none"
                stroke="#BAE6FD"
                strokeOpacity="0.55"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <rect x="66" y="264" width="16" height="22" rx="3" fill="#CBD5E1" stroke="#64748B" strokeWidth="1" />
              <circle cx="74" cy="275" r="4" fill="#2563EB" />
            </svg>
          </div>
        </div>

        {/* Hero Split Grid (with top padding for fixed navbar) */}
        <div className="relative z-20 max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 pt-24 sm:pt-28 pb-20 sm:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-4 items-center">
            {/* Left Copy Column */}
            <div className="lg:col-span-6 space-y-5 sm:space-y-6">
              {/* Top Pill */}
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border shadow-sm text-xs font-semibold ${
                  darkMode
                    ? 'bg-slate-900/80 border-blue-500/40 text-sky-300'
                    : 'bg-white/95 border-blue-100 text-[#1D63FF]'
                }`}
              >
                <Rocket className="w-3.5 h-3.5 text-[#1D63FF]" />
                <span>Smart Blood. Stronger Ethiopia.</span>
              </div>

              {/* Giant Title */}
              <div>
                <h1 className="text-5xl sm:text-6xl lg:text-[72px] font-extrabold tracking-tight leading-[1.03]">
                  <span className={darkMode ? 'text-white' : 'text-[#0B1426]'}>Pulse</span>
                  <span className="text-[#1D63FF]">Link</span>
                </h1>
                <h2
                  className={`mt-3 text-xl sm:text-2xl lg:text-[27px] font-bold tracking-tight leading-[1.24] ${
                    darkMode ? 'text-slate-100' : 'text-[#0F172A]'
                  }`}
                >
                  AI-powered Blood Supply Intelligence
                  <br className="hidden sm:inline" /> and Emergency Coordination Platform
                </h2>
              </div>

              {/* Subtitle */}
              <p
                className={`text-sm sm:text-base max-w-[520px] leading-relaxed ${
                  darkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                Connecting donors, hospitals and blood banks for faster response,
                safer transfusions and healthier communities across Ethiopia.
              </p>

              {/* CTA Buttons */}
              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  type="button"
                  onClick={() => openAuthModal('signup')}
                  className="inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 text-white text-sm font-semibold shadow-[0_12px_28px_rgba(29,99,255,0.35)] transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  <Rocket className="w-4 h-4" />
                  <span>Explore Platform</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setDemoOpen(true)}
                  className={`inline-flex items-center gap-2.5 px-6 py-3 rounded-full border text-sm font-semibold transition-all hover:-translate-y-0.5 cursor-pointer ${
                    darkMode
                      ? 'bg-slate-900/70 border-slate-600 text-white hover:bg-slate-800'
                      : 'bg-white/95 border-slate-300 text-slate-900 hover:bg-white shadow-sm'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center">
                    <Play className="w-2.5 h-2.5 fill-white ml-0.5" />
                  </span>
                  <span>Watch Demo</span>
                </button>
              </div>

              {/* 4 Feature Micro-Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 max-w-[560px]">
                {HERO_BADGES.map((badge) => {
                  const Icon = badge.icon;
                  return (
                    <div key={badge.label} className="flex items-center gap-2">
                      <span
                        className={`w-8 h-8 rounded-full ${badge.bg} flex items-center justify-center shrink-0 shadow-xs`}
                      >
                        <Icon className={`w-4 h-4 ${badge.color}`} />
                      </span>
                      <div className="text-[11px] font-semibold leading-tight">
                        <div className={darkMode ? 'text-slate-100' : 'text-slate-800'}>{badge.label}</div>
                        <div className={darkMode ? 'text-slate-400' : 'text-slate-600'}>{badge.sub}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right 3D Hologram + Floating Spring Pills Column */}
            <div className="lg:col-span-6 lg:pr-12">
              <HeroBloodHologram onActionClick={handleHologramPillClick} />
            </div>
          </div>
        </div>

        {/* Bottom Organic White S-Wave Divider */}
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 leading-none">
          <svg
            viewBox="0 0 1440 110"
            preserveAspectRatio="none"
            className="w-full h-14 sm:h-20 lg:h-24 block"
          >
            <path
              d="M0,48 C260,115 580,5 940,56 C1160,86 1320,76 1440,38 L1440,110 L0,110 Z"
              fill={darkMode ? '#090D16' : '#F8FAFF'}
              opacity="0.55"
            />
            <path
              d="M0,72 C320,118 660,12 1040,68 C1240,96 1360,82 1440,52 L1440,110 L0,110 Z"
              fill={darkMode ? '#090D16' : '#FFFFFF'}
            />
          </svg>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════
          2. OUR VISION + 3D DASHBOARD MOCKUP + IMPACT STATS
         ═══════════════════════════════════════════════════════════════════ */}
      <section
        id="vision"
        className={`relative py-10 sm:py-14 ${
          darkMode
            ? 'bg-[#090D16]'
            : 'bg-gradient-to-b from-white via-[#F6FAFF] to-white'
        }`}
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            {/* Left: Tilted 3D Dashboard Mockup */}
            <div className="lg:col-span-5">
              <HeroDashboardMockup darkMode={darkMode} />
            </div>

            {/* Center: Our Vision Copy & Checklist */}
            <div className="lg:col-span-4 space-y-4">
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-semibold ${
                  darkMode
                    ? 'bg-blue-950/70 border border-blue-500/30 text-sky-300'
                    : 'bg-[#EFF6FF] border border-blue-100 text-[#1D63FF]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Our Vision</span>
              </div>

              <h2
                className={`text-2xl sm:text-3xl font-extrabold tracking-tight leading-[1.18] ${
                  darkMode ? 'text-white' : 'text-[#0F172A]'
                }`}
              >
                A Healthier Ethiopia
                <br />
                Through <span className="text-[#1D63FF]">Smart Technology</span>
              </h2>

              <p
                className={`text-sm leading-relaxed ${
                  darkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                PulseLink bridges the gap between blood donors, healthcare institutions
                and emergency needs, ensuring no one dies due to blood shortage.
              </p>

              <ul className="space-y-2.5 pt-1">
                {VISION_BULLETS.map((bullet) => (
                  <li key={bullet} className="flex items-center gap-2.5 text-sm">
                    <span className="w-5 h-5 rounded-full bg-[#1D63FF] text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                    <span className={darkMode ? 'text-slate-200 font-medium' : 'text-slate-700 font-medium'}>
                      {bullet}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => openAuthModal('signup')}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 text-white text-sm font-semibold shadow-lg shadow-blue-500/25 transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  <span>Learn More</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Right: Impact Stats Stack with Vertical Divider */}
            <div
              ref={statsRef}
              className={`lg:col-span-3 lg:border-l lg:pl-8 space-y-6 ${
                darkMode ? 'lg:border-slate-800' : 'lg:border-slate-200'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1D63FF] flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <div className={`text-2xl sm:text-3xl font-extrabold leading-none tabular-nums ${darkMode ? 'text-white' : 'text-[#0F172A]'}`}>
                    {usersCount}K+
                  </div>
                  <div className="text-xs text-slate-500 mt-1 font-medium">Registered Users</div>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1D63FF] flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <div className={`text-2xl sm:text-3xl font-extrabold leading-none tabular-nums ${darkMode ? 'text-white' : 'text-[#0F172A]'}`}>
                    {facilitiesCount}+
                  </div>
                  <div className="text-xs text-slate-500 mt-1 font-medium">Hospitals &amp; Blood Banks</div>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-red-50 text-red-500 flex items-center justify-center shrink-0">
                  <Heart className="w-5 h-5 fill-red-500" />
                </div>
                <div>
                  <div className={`text-lg sm:text-xl font-extrabold leading-tight ${darkMode ? 'text-white' : 'text-[#0F172A]'}`}>
                    Lives Impacted
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 font-medium">Countless</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════
          3. TRUSTED INSTITUTIONS + FLOWING BLUE WAVE FOOTER
         ═══════════════════════════════════════════════════════════════════ */}
      <section
        id="partners"
        className={`relative pt-6 pb-20 sm:pb-24 overflow-hidden ${
          darkMode ? 'bg-[#090D16]' : 'bg-white'
        }`}
      >
        <div className="relative z-10 max-w-[1140px] mx-auto px-4 sm:px-6 text-center">
          <p className={`text-xs sm:text-sm font-bold tracking-tight mb-6 ${darkMode ? 'text-slate-300' : 'text-slate-800'}`}>
            Trusted by Healthcare Institutions Across Ethiopia
          </p>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-0 items-center">
            {TRUST_PARTNERS.map((partner, idx) => (
              <div
                key={partner.name}
                className={`flex items-center justify-center gap-3 px-4 py-2 ${
                  idx > 0
                    ? darkMode
                      ? 'lg:border-l lg:border-slate-800'
                      : 'lg:border-l lg:border-slate-200'
                    : ''
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    darkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {partner.type === 'cross' && <Plus className="w-5 h-5 stroke-[3.2]" />}
                  {partner.type === 'emblem' && <Activity className="w-5 h-5" />}
                  {partner.type === 'bureau' && <Landmark className="w-5 h-5" />}
                </span>
                <div className="text-left">
                  <div className={`text-xs font-bold leading-tight ${darkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                    {partner.name}
                  </div>
                  <div className="text-[11px] text-slate-500 leading-tight">{partner.sub}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Flowing Layered Cobalt & Sky Blue Wave transitioning into Footer */}
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 leading-none">
          <svg
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            className="w-full h-16 sm:h-24 block"
          >
            <defs>
              <linearGradient id="footerWaveMain" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#93C5FD" />
                <stop offset="45%" stopColor="#3B82F6" />
                <stop offset="100%" stopColor="#1D4ED8" />
              </linearGradient>
              <linearGradient id="footerWaveDeep" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.88" />
                <stop offset="55%" stopColor="#0F2C7E" stopOpacity="0.96" />
                <stop offset="100%" stopColor="#0A2264" />
              </linearGradient>
            </defs>
            <path
              d="M0,76 C220,115 480,30 820,66 C1100,96 1280,12 1440,42 L1440,120 L0,120 Z"
              fill="url(#footerWaveMain)"
            />
            <path
              d="M0,92 C320,46 640,118 980,78 C1220,48 1340,74 1440,58 L1440,120 L0,120 Z"
              fill="#0B256B"
            />
          </svg>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════
          4. PROJECT FOOTER (PulseLink Blood Response Network)
         ═══════════════════════════════════════════════════════════════════ */}
      <footer
        id="site-footer"
        className="bg-gradient-to-b from-[#0B256B] via-[#081C52] to-[#061238] text-slate-200 pt-10 pb-8 px-4 sm:px-6 lg:px-10"
      >
        <div className="max-w-[1320px] mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 pb-10 border-b border-white/10">
            {/* Brand & Live Network Status */}
            <div className="lg:col-span-4 space-y-4">
              <div className="flex items-center gap-2.5">
                <svg viewBox="0 0 36 44" className="w-8 h-8">
                  <path
                    d="M18 2 C18 2 4 18 4 28 C4 35.7 10.3 42 18 42 C25.7 42 32 35.7 32 28 C32 18 18 2 18 2 Z"
                    fill="#EF4444"
                  />
                  <polyline
                    points="8,28 13,28 15.5,22 18.5,33 21,25 23,28 28,28"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-xl font-extrabold tracking-tight text-white">
                  Pulse<span className="text-sky-400">Link</span>
                </span>
              </div>
              <p className="text-xs sm:text-sm text-blue-100/80 leading-relaxed max-w-sm">
                AI-powered Blood Supply Intelligence and Emergency Coordination Platform connecting
                voluntary donors, Mini Blood Banks, and Hospitals across Ethiopia.
              </p>
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-sky-200">
                <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                <span>Central Blood Bank · 15 km Dispatch Radar Active</span>
              </div>
            </div>

            {/* Platform Access */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">Platform</h3>
              <ul className="space-y-2 text-xs text-blue-100/85">
                <li>
                  <button
                    type="button"
                    onClick={() => openAuthModal('signup')}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    Become a Blood Donor
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openAuthModal('signin')}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    Member &amp; Staff Login
                  </button>
                </li>
                <li>
                  <Link to="/register-hospital" className="hover:text-white transition-colors">
                    Register Hospital / Mini Bank
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setDemoOpen(true)}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    Interactive Demo
                  </button>
                </li>
              </ul>
            </div>

            {/* Core Capabilities */}
            <div className="lg:col-span-3 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">Capabilities</h3>
              <ul className="space-y-2 text-xs text-blue-100/85">
                <li>Tier 1 &amp; Tier 2 Emergency Dispatch</li>
                <li>7 &amp; 14-Day AI Demand Forecasting</li>
                <li>FIFO Cold-Chain Bag &amp; Component Ledger</li>
                <li>Inter-Facility Blood Transfer Hub</li>
              </ul>
            </div>

            {/* Operations & Legal */}
            <div className="lg:col-span-3 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
                Operations &amp; Support
              </h3>
              <div className="space-y-2 text-xs text-blue-100/85">
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Bahir Dar &amp; Addis Ababa, Ethiopia</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>24/7 Emergency Dispatch Coordination</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setFooterModal(FOOTER_INFO.contact)}
                    className="hover:text-white underline-offset-2 hover:underline cursor-pointer"
                  >
                    support@pulselink.et
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-blue-200/80">
                <button
                  type="button"
                  onClick={() => setFooterModal(FOOTER_INFO.docs)}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  <BookOpen className="w-3 h-3" />
                  <span>Docs</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFooterModal(FOOTER_INFO.privacy)}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  <Shield className="w-3 h-3" />
                  <span>Privacy</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFooterModal(FOOTER_INFO.terms)}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  <span>Terms</span>
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-blue-200/75">
            <div>© 2026 PulseLink Ethiopia. All rights reserved.</div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Powered by Supabase, PostGIS &amp; Socket.IO</span>
            </div>
            <div className="flex items-center gap-1.5 text-white font-medium">
              <span>Made with</span>
              <Heart className="w-3.5 h-3.5 text-red-400 fill-red-400" />
              <span>for Ethiopia</span>
              <span role="img" aria-label="Ethiopia flag">🇪🇹</span>
            </div>
          </div>
        </div>
      </footer>

      </div>

      {/* Interactive Demo Modal */}
      <WatchDemoModal
        isOpen={demoOpen}
        onClose={() => setDemoOpen(false)}
        onOpenAuth={(targetMode) => openAuthModal(targetMode)}
      />

      {/* Centered Blurred-Backdrop Sign In / Sign Up Card Modal */}
      <AuthCardModal
        isOpen={authModalMode !== null}
        initialMode={authModalMode || 'signin'}
        onClose={closeAuthModal}
      />

      {/* Footer Info Modal */}
      {footerModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setFooterModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 text-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold">{footerModal.title}</h3>
              <button
                type="button"
                onClick={() => setFooterModal(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">{footerModal.body}</p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setFooterModal(null)}
                className="px-5 py-2 rounded-full bg-[#1D63FF] text-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
