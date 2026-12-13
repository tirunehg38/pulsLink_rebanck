import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  LogIn,
  Menu,
  X
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { dashboardPath } from '../../lib/roleRouting.js';
import PulseLinkLogo from './PulseLinkLogo.jsx';
import { ThemeToggleButton } from './InteractiveUI.jsx';
import ProfileAvatarMenu from './ProfileAvatarMenu.jsx';

const FEATURES_MENU = [
  { title: 'Real-Time Dispatch', desc: '15 km spatial donor & hospital matching', modal: 'signup', portalTab: 'dispatch' },
  { title: 'AI Demand Prediction', desc: '7 & 14-day regional shortage intelligence', modal: 'signup', portalTab: 'predictions' },
  { title: 'Cold-Chain Inventory', desc: 'Component separation & FIFO bag tracking', to: '/register-hospital', portalTab: 'inventory' }
];

const RESOURCES_MENU = [
  { title: 'Donor Registration', desc: 'Join Ethiopia’s voluntary donor network', modal: 'signup' },
  { title: 'Facility Onboarding', desc: 'Connect a Hospital or Mini Blood Bank', to: '/register-hospital' },
  { title: 'Member Sign In', desc: 'Access your clinical or donor portal', modal: 'signin' }
];

/**
 * Shared Fixed Frosted-Glass Public Navbar.
 * When the visitor is already signed in, displays their profile avatar & portal menu
 * instead of the Login button, and keeps Home navigation on `/landing` without logging out.
 */
export default function PublicNavbar({
  activeNav: controlledActiveNav,
  onSelectSection,
  onOpenAuth,
  isBlurred = false,
  rightAction = null
}) {
  const { darkMode } = useTheme();
  const { user, role, needsDonorOnboarding, isUnassignedStaff } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isLanding =
    location.pathname === '/' ||
    location.pathname === '/landing' ||
    location.pathname === '/login' ||
    location.pathname === '/signup';
  const [internalActiveNav, setInternalActiveNav] = useState(() => {
    if (location.pathname === '/register-hospital') return 'Resources';
    return isLanding ? 'Home' : '';
  });
  const activeNav = controlledActiveNav ?? internalActiveNav;

  const [openDropdown, setOpenDropdown] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const headerRef = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (headerRef.current && !headerRef.current.contains(e.target)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const myPortalPath = role
    ? dashboardPath(role, { needsDonorOnboarding, isUnassignedStaff })
    : '/donor';

  const homeTarget = '/';

  const handleSection = (sectionId, navName) => {
    setInternalActiveNav(navName);
    setOpenDropdown(null);
    setMobileNavOpen(false);
    if (onSelectSection) {
      onSelectSection(sectionId, navName);
      return;
    }
    navigate(`${homeTarget}#${sectionId}`);
  };

  const handleAuthOrPortal = (mode) => {
    setOpenDropdown(null);
    setMobileNavOpen(false);
    if (user && role) {
      navigate(myPortalPath);
      return;
    }
    if (onOpenAuth) {
      onOpenAuth(mode);
      return;
    }
    navigate(mode === 'signup' ? '/signup' : '/login');
  };

  const handleFeaturePortalRoute = (item) => {
    setOpenDropdown(null);
    setMobileNavOpen(false);
    if (user && role) {
      if (role === 'donor') {
        navigate(item.portalTab === 'dispatch' ? '/donor/emergency' : '/donor/hospitals');
      } else if (role === 'hospital_staff' || role === 'mini_bank_staff') {
        if (item.portalTab === 'dispatch') navigate('/hospital/dispatches');
        else if (item.portalTab === 'predictions') navigate('/hospital/predictions');
        else navigate('/hospital/inventory');
      } else if (role === 'admin' || role === 'central_admin') {
        if (item.portalTab === 'dispatch') navigate('/admin/dispatches');
        else if (item.portalTab === 'predictions') navigate('/admin/ai-engine');
        else navigate('/admin/central-bank');
      } else {
        navigate(myPortalPath);
      }
      return;
    }
    if (item.to) {
      navigate(item.to);
    } else {
      handleAuthOrPortal(item.modal || 'signup');
    }
  };

  const navLinkCls = (isActive) =>
    `px-3.5 py-1.5 rounded-full text-sm font-semibold transition-all cursor-pointer ${
      isActive
        ? 'bg-[#1D63FF] text-white shadow-md shadow-blue-500/25'
        : darkMode
          ? 'text-slate-200 hover:text-white hover:bg-slate-800/70'
          : 'text-slate-800 hover:text-[#1D63FF] hover:bg-blue-50/80'
    }`;

  const dropdownPanelCls = `absolute left-0 mt-2 w-72 rounded-2xl shadow-2xl border p-2 z-50 backdrop-blur-xl ${
    darkMode
      ? 'bg-slate-900/95 text-slate-100 border-slate-700/90'
      : 'bg-white/95 text-slate-900 border-slate-200/90'
  }`;

  const dropdownItemCls = `block w-full text-left px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer ${
    darkMode ? 'hover:bg-slate-800/90' : 'hover:bg-blue-50/80'
  }`;

  return (
    <header
      ref={headerRef}
      className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 backdrop-blur-xl border-b ${
        darkMode
          ? 'bg-[#090D16]/90 border-slate-800/80 shadow-[0_6px_24px_rgba(0,0,0,0.45)]'
          : 'bg-white/92 border-slate-200/80 shadow-[0_6px_24px_rgba(15,23,42,0.06)]'
      } ${isBlurred ? 'blur-[6px] brightness-95 pointer-events-none select-none' : ''}`}
    >
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 h-[68px] flex items-center justify-between gap-4">
        {/* Brand Logo (never triggers logout; keeps logged-in users on /landing) */}
        <Link to={homeTarget} className="group shrink-0">
          <PulseLinkLogo darkMode={darkMode} />
        </Link>

        {/* Center Navigation Links */}
        <nav className="hidden lg:flex items-center gap-1.5" aria-label="Primary navigation">
          <button
            type="button"
            onClick={() => handleSection('home', 'Home')}
            className={navLinkCls(activeNav === 'Home')}
          >
            Home
          </button>

          <button
            type="button"
            onClick={() => handleSection('vision', 'About')}
            className={navLinkCls(activeNav === 'About')}
          >
            About
          </button>

          {/* Features Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown(openDropdown === 'features' ? null : 'features')}
              className={`inline-flex items-center gap-1 ${navLinkCls(activeNav === 'Features')}`}
            >
              <span>Features</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-80" />
            </button>
            {openDropdown === 'features' && (
              <div className={dropdownPanelCls}>
                {FEATURES_MENU.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => handleFeaturePortalRoute(item)}
                    className={dropdownItemCls}
                  >
                    <div className="text-xs font-bold">{item.title}</div>
                    <div className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      {item.desc}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleSection('partners', 'Projects')}
            className={navLinkCls(activeNav === 'Projects')}
          >
            Projects
          </button>

          {/* Resources Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown(openDropdown === 'resources' ? null : 'resources')}
              className={`inline-flex items-center gap-1 ${navLinkCls(activeNav === 'Resources')}`}
            >
              <span>Resources</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-80" />
            </button>
            {openDropdown === 'resources' && (
              <div className={dropdownPanelCls}>
                {RESOURCES_MENU.filter((item) => !(user && item.modal === 'signin')).map((item) =>
                  item.modal ? (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => handleAuthOrPortal(item.modal)}
                      className={dropdownItemCls}
                    >
                      <div className="text-xs font-bold">
                        {user && item.modal === 'signup' ? 'Go to My Portal' : item.title}
                      </div>
                      <div className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                        {item.desc}
                      </div>
                    </button>
                  ) : (
                    <Link
                      key={item.title}
                      to={item.to}
                      onClick={() => setOpenDropdown(null)}
                      className={dropdownItemCls}
                    >
                      <div className="text-xs font-bold">{item.title}</div>
                      <div className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                        {item.desc}
                      </div>
                    </Link>
                  )
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleSection('site-footer', 'Contact')}
            className={navLinkCls(activeNav === 'Contact')}
          >
            Contact
          </button>
        </nav>

        {/* Right Controls: Theme Toggle + User Profile Avatar (when signed in) OR Login */}
        <div className="flex items-center gap-2.5">
          <ThemeToggleButton />

          {rightAction ? (
            rightAction
          ) : user ? (
            <div className="flex items-center gap-2">
              {role && (
                <Link
                  to={myPortalPath}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 text-white text-xs font-semibold shadow-sm transition-all no-underline"
                >
                  Open My Portal
                </Link>
              )}
              <ProfileAvatarMenu
                portalPath={myPortalPath}
                portalLabel="Open My Portal"
                settingsRoute={
                  role === 'donor'
                    ? '/donor/settings'
                    : role === 'hospital_staff' || role === 'mini_bank_staff'
                      ? '/hospital/settings'
                      : role === 'admin' || role === 'central_admin'
                        ? '/admin/settings'
                        : undefined
                }
                settingsLabel="Profile & Settings"
                profileRoute={role === 'donor' ? '/donor/profile' : undefined}
                profileRouteLabel="Digital Donor Pass"
                onSignOutRedirect="/"
                size={38}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleAuthOrPortal('signin')}
              className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 text-white text-sm font-semibold shadow-md shadow-blue-500/25 transition-all cursor-pointer"
            >
              <span>Login</span>
              <LogIn className="w-4 h-4" />
            </button>
          )}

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
        <div
          className={`lg:hidden mx-4 mb-3 rounded-2xl backdrop-blur-xl shadow-2xl border p-4 space-y-2 ${
            darkMode
              ? 'bg-slate-900/95 text-slate-100 border-slate-700'
              : 'bg-white/98 text-slate-900 border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSection('home', 'Home')}
            className={`block w-full text-left px-3 py-2 rounded-xl font-semibold text-sm ${
              darkMode ? 'bg-blue-500/20 text-sky-300' : 'bg-blue-50 text-[#1D63FF]'
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => handleSection('vision', 'About')}
            className={`block w-full text-left px-3 py-2 rounded-xl font-medium text-sm ${
              darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            About &amp; Vision
          </button>
          {user && role ? (
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                navigate(myPortalPath);
              }}
              className="block w-full text-left px-3 py-2 rounded-xl font-semibold text-sm bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white cursor-pointer"
            >
              Open My Portal
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleAuthOrPortal('signup')}
              className={`block w-full text-left px-3 py-2 rounded-xl font-medium text-sm cursor-pointer ${
                darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
            >
              Create Donor / Staff Account
            </button>
          )}
          <Link
            to="/register-hospital"
            onClick={() => setMobileNavOpen(false)}
            className={`block px-3 py-2 rounded-xl font-medium text-sm ${
              darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            Register Hospital / Mini Blood Bank
          </Link>
          <button
            type="button"
            onClick={() => handleSection('site-footer', 'Contact')}
            className={`block w-full text-left px-3 py-2 rounded-xl font-medium text-sm ${
              darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            Contact &amp; Support
          </button>
        </div>
      )}
    </header>
  );
}
