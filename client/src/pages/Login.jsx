/**
 * PulseLink Login Page
 * 
 * Features:
 * - Email and password input with client-side validation
 * - Automatic role-based redirect upon authentication:
 *   - 'donor' -> /donor/dashboard (or /onboarding/donor)
 *   - 'hospital_staff' -> /hospital/dashboard (or /access-denied)
 *   - 'admin' -> /admin/dashboard
 * - Honors return destination from location.state.from
 */

import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { loginDestination } from '../lib/roleRouting.js';
import {
  Mail,
  Lock,
  AlertCircle,
  Activity,
  Droplet,
  ArrowRight,
  Building2
} from 'lucide-react';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      const { profile } = await signIn({ email: cleanEmail, password });

      // Determine return location
      const returnUrl = location.state?.from?.pathname;
      const targetDestination = loginDestination(profile, returnUrl);

      // Map root role routes to dashboard endpoints as needed
      let destination = targetDestination;
      if (destination === '/donor') destination = '/donor/dashboard';
      else if (destination === '/hospital') destination = '/hospital/dashboard';
      else if (destination === '/admin') destination = '/admin/dashboard';

      navigate(destination, { replace: true });
    } catch (err) {
      console.warn('[Login] Authentication error:', err.message);
      setError(err.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-white flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden font-sans">
      {/* Decorative backdrop elements */}
      <div className="absolute top-1/4 -left-32 w-96 h-96 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-32 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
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
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#111827] border border-[#1F2937] text-[10px] font-mono text-[#9CA3AF] uppercase tracking-wider">
            <Activity className="w-3 h-3 text-[#DC2626] animate-pulse" />
            Metropolitan Blood Transfusion Network
          </div>
        </div>

        {/* Card Container */}
        <div className="bg-[#111827] border border-[#1F2937] rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          <div className="mb-6">
            <h1 className="text-xl font-bold text-white tracking-tight">Sign In</h1>
            <p className="text-xs text-[#9CA3AF] mt-1">
              Access clinical operations, donor dispatch, or administrative controls.
            </p>
          </div>

          {/* Error Message */}
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5 animate-in slide-in-from-top-1">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{error}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                <input
                  type="email"
                  required
                  autoFocus
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@example.com"
                  className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-gray-300">
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-[11px] text-[#22D3EE] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-3 pointer-events-none" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-[#090D16] border border-[#1F2937] focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] text-white text-xs rounded-xl pl-10 pr-3.5 py-2.5 transition-colors placeholder:text-gray-600 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs font-bold py-3 rounded-xl transition-all shadow-[0_0_16px_rgba(220,38,38,0.35)] flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <LoadingSpinner size="sm" />
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>

          {/* Alternate action */}
          <div className="mt-6 pt-5 border-t border-[#1F2937] text-center text-xs text-[#9CA3AF]">
            <span>Don't have an account? </span>
            <Link
              to="/signup"
              className="text-[#22D3EE] font-semibold hover:underline"
            >
              Register here
            </Link>
          </div>

          {/* Prominent Hospital Facility Registration */}
          <div className="mt-4 p-3 rounded-xl bg-[#090D16] border border-[#1F2937] flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-gray-300">
              <Building2 className="w-4 h-4 text-[#3B82F6]" />
              <span className="text-[11px] text-[#9CA3AF]">Healthcare Facility?</span>
            </div>
            <Link
              to="/register-hospital"
              className="text-[#3B82F6] hover:text-[#60A5FA] font-bold inline-flex items-center gap-1 transition-colors text-xs"
            >
              <span>Register a Hospital or Clinic</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
