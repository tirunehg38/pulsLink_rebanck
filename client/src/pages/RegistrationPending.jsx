/**
 * PulseLink Facility Registration Pending Screen
 * 
 * Displayed when a healthcare facility has submitted registration credentials
 * and is awaiting official verification from the System Administrator.
 */

import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { dashboardPath } from '../lib/roleRouting.js';
import { useTheme } from '../context/ThemeContext.jsx';
import {
  Clock,
  ShieldCheck,
  Building2,
  RefreshCw,
  LogOut,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import PublicNavbar from '../components/common/PublicNavbar.jsx';

export default function RegistrationPending() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { darkMode } = useTheme();

  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState(null);

  // Extract facility details from location state or profile
  const hospitalName =
    location.state?.hospitalName ||
    profile?.pendingHospital?.name ||
    'Registered Healthcare Facility';
  const licenseNumber =
    location.state?.licenseNumber ||
    profile?.pendingHospital?.license_number ||
    'MOH Credentials Under Review';
  const adminEmail =
    location.state?.adminEmail ||
    user?.email ||
    '—';

  // Automatically redirect once approved
  useEffect(() => {
    if (['hospital_staff', 'mini_bank_staff', 'admin', 'central_admin'].includes(profile?.role)) {
      const dest = dashboardPath(profile.role);
      navigate(dest === '/hospital' ? '/hospital/dashboard' : dest === '/admin' ? '/admin/dashboard' : dest, { replace: true });
    }
  }, [profile?.role, navigate]);

  // Check if admin has already approved the facility
  const handleCheckStatus = async () => {
    if (!user) {
      navigate('/login', { state: { from: { pathname: '/registration-pending' } } });
      return;
    }
    setRefreshing(true);
    setNotice(null);
    try {
      const updatedProfile = await refreshProfile();
      if (['hospital_staff', 'mini_bank_staff', 'admin', 'central_admin'].includes(updatedProfile?.role)) {
        const dest = dashboardPath(updatedProfile.role);
        setNotice({
          type: 'success',
          text: 'Congratulations! Your facility registration has been approved. Redirecting to your dashboard...'
        });
        setTimeout(() => {
          navigate(dest === '/hospital' ? '/hospital/dashboard' : dest === '/admin' ? '/admin/dashboard' : dest, { replace: true });
        }, 900);
      } else {
        setNotice({
          type: 'info',
          text: 'Your registration is still undergoing verification by the Central Blood Bank Admin.'
        });
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.message || 'Unable to refresh status. Please try again in a moment.'
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div
      className={`min-h-screen w-full flex flex-col justify-center items-center px-4 pt-24 pb-12 relative overflow-hidden font-sans transition-colors duration-300 ${
        darkMode
          ? 'bg-[#090D16] text-white'
          : 'bg-gradient-to-b from-[#F4F8FF] via-white to-[#F4F8FF] text-slate-900'
      }`}
    >
      <PublicNavbar />

      {/* Decorative backdrop glows */}
      <div className="absolute top-1/4 -right-32 w-96 h-96 bg-amber-500/12 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-32 w-96 h-96 bg-[#1D63FF]/15 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-xl relative z-10">
        <div className="flex flex-col items-center mb-6 text-center">
          <div
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-[11px] font-semibold uppercase tracking-wider shadow-xs ${
              darkMode
                ? 'bg-slate-900/80 border-slate-700 text-amber-300'
                : 'bg-white border-amber-200 text-amber-700'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            Regional Accreditation Gateway
          </div>
        </div>

        {/* Card Container */}
        <div
          className={`rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl space-y-6 border ${
            darkMode
              ? 'bg-[#111827]/90 border-slate-800'
              : 'bg-white/95 border-slate-200 shadow-[0_20px_60px_rgba(15,23,42,0.08)]'
          }`}
        >
          {/* Status Icon Header */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div
              className={`w-16 h-16 rounded-2xl border flex items-center justify-center shadow-[0_0_24px_rgba(245,158,11,0.18)] ${
                darkMode
                  ? 'bg-amber-500/10 border-amber-500/30'
                  : 'bg-amber-50 border-amber-200'
              }`}
            >
              <Clock className="w-8 h-8 text-amber-500 animate-pulse" />
            </div>
            <div>
              <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                Facility Registration Under Review
              </h1>
              <p className={`text-xs mt-1.5 max-w-md mx-auto leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                Your facility registration is under review by the Regional Health Bureau. You will receive access once credentials are confirmed.
              </p>
            </div>
          </div>

          {/* Notice Banner */}
          {notice && (
            <div
              className={`p-3.5 rounded-xl text-xs flex items-start gap-2.5 border ${
                notice.type === 'success'
                  ? darkMode ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : notice.type === 'info'
                    ? darkMode ? 'bg-blue-950/60 border-blue-500/40 text-blue-200' : 'bg-blue-50 border-blue-200 text-blue-800'
                    : darkMode ? 'bg-red-950/60 border-red-500/40 text-red-200' : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 leading-relaxed">{notice.text}</div>
            </div>
          )}

          {/* Facility Summary Panel */}
          <div
            className={`p-4 border rounded-2xl space-y-3 text-xs ${
              darkMode ? 'bg-[#090D16] border-slate-800' : 'bg-slate-50/90 border-slate-200'
            }`}
          >
            <div className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-2 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              <Building2 className="w-4 h-4 text-[#1D63FF]" />
              Submitted Application Metadata
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <span className={`text-[11px] ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>Facility Name:</span>
                <div className={`font-semibold mt-0.5 ${darkMode ? 'text-white' : 'text-slate-900'}`}>{hospitalName}</div>
              </div>
              <div>
                <span className={`text-[11px] ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>License ID:</span>
                <div className="font-mono font-semibold text-[#1D63FF] mt-0.5">{licenseNumber}</div>
              </div>
              <div>
                <span className={`text-[11px] ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>Representative:</span>
                <div className={`font-semibold mt-0.5 ${darkMode ? 'text-white' : 'text-slate-900'}`}>{adminEmail}</div>
              </div>
              <div>
                <span className={`text-[11px] ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>Verification Status:</span>
                <div
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono text-[10px] mt-0.5 ${
                    darkMode
                      ? 'bg-amber-950/70 border-amber-500/40 text-amber-300'
                      : 'bg-amber-100/80 border-amber-300 text-amber-800'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                  PENDING_STAFF_APPROVAL
                </div>
              </div>
            </div>
          </div>

          {/* Multi-Step Review Progress */}
          <div className="space-y-3 pt-1">
            <div className={`text-[11px] font-bold uppercase tracking-wider ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Verification Pipeline
            </div>
            <div className="space-y-2.5">
              <div
                className={`flex items-center gap-3 p-2.5 rounded-xl border text-xs ${
                  darkMode ? 'bg-[#090D16]/60 border-emerald-500/30 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="font-medium">1. Facility Data &amp; Geolocation Pin Submitted</span>
              </div>
              <div
                className={`flex items-center gap-3 p-2.5 rounded-xl border text-xs ${
                  darkMode ? 'bg-[#090D16]/60 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                <Clock className="w-4 h-4 text-amber-500 shrink-0 animate-pulse" />
                <span className="font-medium">2. Regional Health Bureau MOH License Validation (Current Step)</span>
              </div>
              <div
                className={`flex items-center gap-3 p-2.5 rounded-xl border text-xs ${
                  darkMode ? 'bg-[#090D16]/60 border-slate-800 text-slate-500' : 'bg-slate-50 border-slate-200 text-slate-400'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>3. Transfusion Command Console &amp; Blood Inventory Activation</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={handleCheckStatus}
                  disabled={refreshing}
                  className="flex-1 bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 disabled:opacity-50 text-white text-xs font-bold py-3 rounded-full transition-all shadow-[0_10px_24px_rgba(29,99,255,0.3)] flex items-center justify-center gap-2 cursor-pointer"
                >
                  {refreshing ? (
                    <LoadingSpinner size="sm" />
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Check Verification Status</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSignOut}
                  className={`px-5 py-3 rounded-full border text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                    darkMode
                      ? 'bg-[#090D16] hover:bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700 hover:text-slate-900'
                  }`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="flex-1 bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] hover:brightness-110 text-white text-xs font-bold py-3 rounded-full transition-all shadow-[0_10px_24px_rgba(29,99,255,0.3)] flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Sign In to Check Verification Status</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
