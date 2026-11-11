/**
 * PulseLink Facility Registration Pending Screen
 * 
 * Displayed when a healthcare facility has submitted registration credentials
 * and is awaiting official verification from the System Administrator.
 */

import React, { useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import {
  Clock,
  ShieldCheck,
  Building2,
  RefreshCw,
  LogOut,
  AlertCircle,
  CheckCircle2,
  Droplet
} from 'lucide-react';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';

export default function RegistrationPending() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, refreshProfile, signOut } = useAuth();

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

  // Check if admin has already approved the hospital
  const handleCheckStatus = async () => {
    setRefreshing(true);
    setNotice(null);
    try {
      const updatedProfile = await refreshProfile();
      if (updatedProfile?.role === 'hospital_staff') {
        setNotice({
          type: 'success',
          text: 'Congratulations! Your hospital registration has been approved. Redirecting to your dashboard...'
        });
        setTimeout(() => {
          navigate('/hospital/dashboard', { replace: true });
        }, 1200);
      } else {
        setNotice({
          type: 'info',
          text: 'Your registration is still undergoing verification by the Regional Health Bureau.'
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
    <div className="min-h-screen bg-[#090D16] text-white flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden font-sans">
      {/* Decorative backdrop glows */}
      <div className="absolute top-1/4 -right-32 w-96 h-96 bg-amber-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-32 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-xl relative z-10">
        {/* Brand header */}
        <div className="flex flex-col items-center mb-8 text-center">
          <Link to="/" className="flex items-center gap-2.5 mb-2 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#DC2626] to-[#EF4444] flex items-center justify-center shadow-[0_0_20px_rgba(220,38,38,0.45)] group-hover:scale-105 transition-transform">
              <Droplet className="w-5 h-5 text-white fill-white" />
            </div>
            <span className="text-2xl font-black tracking-tight text-white flex items-center gap-1">
              Pulse<span className="text-[#DC2626]">Link</span>
            </span>
          </Link>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#111827] border border-[#1F2937] text-[10.5px] font-mono text-[#9CA3AF] uppercase tracking-wider">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            Regional Accreditation Gateway
          </div>
        </div>

        {/* Card Container */}
        <div className="bg-[#111827] border border-[#1F2937] rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl space-y-6">
          {/* Status Icon Header */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shadow-[0_0_24px_rgba(245,158,11,0.2)]">
              <Clock className="w-8 h-8 text-amber-400 animate-pulse" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Facility Registration Under Review
              </h1>
              <p className="text-xs text-[#9CA3AF] mt-1.5 max-w-md mx-auto leading-relaxed">
                Your facility registration is under review by the Regional Health Bureau. You will receive access once credentials are confirmed.
              </p>
            </div>
          </div>

          {/* Notice Banner */}
          {notice && (
            <div
              className={`p-3.5 rounded-xl text-xs flex items-start gap-2.5 animate-in slide-in-from-top-1 ${
                notice.type === 'success'
                  ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-200'
                  : notice.type === 'info'
                  ? 'bg-blue-950/60 border border-blue-500/40 text-blue-200'
                  : 'bg-red-950/60 border border-red-500/40 text-red-200'
              }`}
            >
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 leading-relaxed">{notice.text}</div>
            </div>
          )}

          {/* Facility Summary Panel */}
          <div className="p-4 bg-[#090D16] border border-[#1F2937] rounded-xl space-y-3 text-xs">
            <div className="text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#3B82F6]" />
              Submitted Application Metadata
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <span className="text-gray-500 text-[11px]">Facility Name:</span>
                <div className="font-semibold text-white mt-0.5">{hospitalName}</div>
              </div>
              <div>
                <span className="text-gray-500 text-[11px]">License ID:</span>
                <div className="font-mono font-semibold text-[#22D3EE] mt-0.5">{licenseNumber}</div>
              </div>
              <div>
                <span className="text-gray-500 text-[11px]">Representative:</span>
                <div className="font-semibold text-white mt-0.5">{adminEmail}</div>
              </div>
              <div>
                <span className="text-gray-500 text-[11px]">Verification Status:</span>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-950/70 border border-amber-500/40 text-amber-300 font-mono text-[10px] mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                  PENDING_STAFF_APPROVAL
                </div>
              </div>
            </div>
          </div>

          {/* Multi-Step Review Progress */}
          <div className="space-y-3 pt-2">
            <div className="text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider">
              Verification Pipeline
            </div>
            <div className="space-y-2.5">
              <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[#090D16]/60 border border-emerald-500/30 text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-emerald-200 font-medium">1. Facility Data & Geolocation Pin Submitted</span>
              </div>
              <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[#090D16]/60 border border-amber-500/30 text-xs">
                <Clock className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
                <span className="text-amber-200 font-medium">2. Regional Health Bureau MOH License Validation (Current Step)</span>
              </div>
              <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[#090D16]/60 border border-[#1F2937] text-xs text-gray-500">
                <ShieldCheck className="w-4 h-4 shrink-0 text-gray-600" />
                <span>3. Transfusion Command Console & Blood Inventory Activation</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handleCheckStatus}
              disabled={refreshing}
              className="flex-1 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold py-3 rounded-xl transition-all shadow-[0_0_16px_rgba(37,99,235,0.35)] flex items-center justify-center gap-2 cursor-pointer"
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
              className="px-4 py-3 rounded-xl bg-[#090D16] hover:bg-[#182233] border border-[#1F2937] text-xs font-semibold text-gray-300 hover:text-white transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
