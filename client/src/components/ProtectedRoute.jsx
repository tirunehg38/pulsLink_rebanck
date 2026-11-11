/**
 * PulseLink Protected Route Guard
 * 
 * Reusable wrapper component for role-based access control:
 * - Shows a clean loading spinner while authentication/profile sync resolves
 * - Redirects unauthenticated visitors to /login preserving return location
 * - Redirects users lacking required roles to their permitted role dashboard
 * - Handles edge-cases (unassigned hospital staff, pending donor onboarding)
 */

import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import LoadingSpinner from './common/LoadingSpinner.jsx';
import { dashboardPath } from '../lib/roleRouting.js';

export default function ProtectedRoute({ allowedRoles = [], children, redirectTo }) {
  const { user, role, loading, needsDonorOnboarding, isUnassignedStaff } = useAuth();
  const location = useLocation();

  // 1. Loading state: render clean loading spinner
  if (loading) {
    return (
      <div className="min-h-screen bg-[#090D16] flex flex-col items-center justify-center gap-3">
        <LoadingSpinner size="lg" className="text-[#DC2626]" />
        <span className="text-xs font-mono text-[#9CA3AF] tracking-wider uppercase">
          Verifying security authorization...
        </span>
      </div>
    );
  }

  // 2. Unauthenticated: redirect to /login with state: { from: location }
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // 3. Pending hospital approval: disallow access to hospital dashboard and redirect to registration-pending
  if (role === 'pending_staff' && location.pathname !== '/registration-pending') {
    return <Navigate to="/registration-pending" replace />;
  }

  // 4. Unassigned staff: redirect to access-denied until hospital assignment is granted
  if (isUnassignedStaff) {
    return <Navigate to="/access-denied" replace />;
  }

  // 5. Incomplete donor onboarding: redirect to donor questionnaire
  if (role === 'donor' && needsDonorOnboarding && location.pathname !== '/onboarding/donor') {
    return <Navigate to="/onboarding/donor" replace />;
  }

  // 6. Unauthorized role: redirect to user's allowed dashboard or custom fallback
  if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    const fallbackPath = redirectTo || dashboardPath(role, { needsDonorOnboarding, isUnassignedStaff });
    return <Navigate to={fallbackPath} replace />;
  }

  // 7. Authorized: render children
  return children;
}

export { ProtectedRoute };
