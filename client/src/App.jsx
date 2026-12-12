/**
 * PulseLink Protected Application Router & Main Controller
 * 
 * Implements strict role-based route guards and authentic layout:
 * - Public: /login, /signup, /check-email, /auth/callback, /forgot-password, /reset-password
 * - Protected Donor: /onboarding/donor, /donor
 * - Protected Staff: /hospital
 * - Protected Admin: /admin
 */

import { dashboardPath } from './lib/roleRouting.js';
import React, { Suspense, lazy, useState } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import { useSocket } from './context/SocketContext.jsx';
import Navbar from './components/common/Navbar.jsx';
import RouteExperience from './components/common/RouteExperience.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import LoadingSpinner from './components/common/LoadingSpinner.jsx';
import AuthView from './views/AuthView.jsx';
import LandingPage from './pages/LandingPage.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import HospitalRegister from './pages/HospitalRegister.jsx';
import RegistrationPending from './pages/RegistrationPending.jsx';
const DonorOnboardingView = lazy(() => import('./views/DonorOnboardingView.jsx'));
const HospitalDashboard = lazy(() => import('./views/HospitalDashboard.jsx'));
const DonorDashboard = lazy(() => import('./views/DonorDashboard.jsx'));
const AdminDashboard = lazy(() => import('./views/AdminDashboard.jsx'));
import CreateAlertModal from './components/hospital/CreateAlertModal.jsx';
import ClinicalVerifyModal from './components/hospital/ClinicalVerifyModal.jsx';
import useAlerts from './hooks/useAlerts.js';
import { CheckCircle2 } from 'lucide-react';


/**
 * Route Guard for public-only screens (redirects logged-in users to permitted dashboard)
 */
function PublicOnlyRoute({ children }) {
  const { user, role, loading, needsDonorOnboarding, isUnassignedStaff } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#090D16] flex items-center justify-center">
        <LoadingSpinner size="lg" className="text-[#DC2626]" />
      </div>
    );
  }

  if (user && role) {
    return <Navigate to={dashboardPath(role, { needsDonorOnboarding, isUnassignedStaff })} replace />;
  }

  return children;
}

/**
 * Layout wrapper providing dynamic Navbar and modals for authenticated dashboards
 */
function DashboardLayout({ activeTab, onTabChange, children }) {
  const { user, profile, role, hospitalId, isStaff, isAdmin, signOut } = useAuth();
  const { isConnected } = useSocket();
  const navigate = useNavigate();

  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [verifyTargetDonor, setVerifyTargetDonor] = useState('PL-0248');
  const [globalToast, setGlobalToast] = useState(null);

  // Derive hospital assignment
  const defaultHospital = {
    id: hospitalId || '22222222-2222-2222-2222-222222222222',
    name: profile?.staff?.hospitalName || 'Felege Hiwot Comprehensive Specialized Hospital'
  };
  const [selectedHospital, setSelectedHospital] = useState(defaultHospital);

  const { createDispatch } = useAlerts(selectedHospital.id);

  const userInitials = React.useMemo(() => {
    const fullName = profile?.fullName;
    const email = user?.email;
    if (fullName) {
      const parts = fullName.trim().split(/\s+/);
      if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
      return fullName.slice(0, 2).toUpperCase();
    }
    if (email) return email.slice(0, 2).toUpperCase();
    return 'PL';
  }, [profile, user]);

  const handleCreateDispatch = async (dispatchData) => {
    try {
      await createDispatch(dispatchData);
      setGlobalToast(`Emergency dispatch for ${dispatchData.bloodType} broadcasted across 15 km radar.`);
    } catch (err) {
      setGlobalToast(`Dispatch error: ${err.message}`);
    }
    setTimeout(() => setGlobalToast(null), 4000);
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const handleVerifyArrival = (donorId) => {
    setVerifyTargetDonor(donorId || 'PL-0248');
    setIsVerifyModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-white flex flex-col font-sans selection:bg-red-500/25 selection:text-white">
      <Navbar
        activeTab={activeTab}
        onTabChange={(tabId) => {
          if (onTabChange) {
            onTabChange(tabId);
          } else {
            if (tabId === 'hospital-operations') navigate('/hospital');
            else if (tabId === 'donor-portal') navigate('/donor');
            else if (tabId === 'admin-registry') navigate('/admin');
          }
        }}
        onCreateDispatch={() => setIsDispatchModalOpen(true)}
        hospitalName={selectedHospital.name}
        onHospitalChange={(hospital) => setSelectedHospital(hospital)}
        userInitials={userInitials}
        userName={profile?.fullName || 'PulseLink Member'}
        userEmail={user?.email || ''}
        userRole={role || 'donor'}
        socketConnected={isConnected}
        socketCluster="CLUSTER 01 / 24 ms"
        isDemo={false}
        onSignOut={handleSignOut}
        showCreateDispatch={isStaff || isAdmin}
      />

      {/* Global Status Toast */}
      {globalToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#111827] border border-[#10B981]/50 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-xs animate-in slide-in-from-bottom-2">
          <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
          <span>{globalToast}</span>
        </div>
      )}

      {/* Main View Area */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 space-y-5">
        {React.cloneElement(children, {
          hospitalId: selectedHospital.id,
          onVerifyArrival: handleVerifyArrival
        })}
      </main>

      {/* Modals for staff/admin */}
      {(isStaff || isAdmin) && (
        <>
          <CreateAlertModal
            isOpen={isDispatchModalOpen}
            onClose={() => setIsDispatchModalOpen(false)}
            onSubmit={handleCreateDispatch}
          />

          <ClinicalVerifyModal
            isOpen={isVerifyModalOpen}
            onClose={() => setIsVerifyModalOpen(false)}
            alertId="e1024000-0000-4000-8000-000000001024"
            alertNumber="EM-9042"
            donorId="66666666-6666-6666-6666-666666666666"
            donorLabel={verifyTargetDonor}
            bloodType="B-"
            hospitalName={selectedHospital.name}
            doctorName={profile?.fullName || 'Staff Clinician'}
            onDonationConfirmed={(data) => {
              setGlobalToast(`${data.unitsDonated} unit of ${data.bloodType} verified and credited to reserves.`);
              setTimeout(() => setGlobalToast(null), 4000);
            }}
            onDonorNoShow={() => {
              setGlobalToast('Donor marked as no-show. Emergency alert reopened to searching pool.');
              setTimeout(() => setGlobalToast(null), 4000);
            }}
          />
        </>
      )}
    </div>
  );
}

/**
 * Donor dashboard wrapper resolving real donor attributes
 */
function DonorViewWrapper() {
  return <DonorDashboard />;
}

/**
 * Root redirector matching authenticated state
 */
function RootRedirect() {
  const { user, role, loading, needsDonorOnboarding, isUnassignedStaff } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#090D16] flex items-center justify-center">
        <LoadingSpinner size="lg" className="text-[#DC2626]" />
      </div>
    );
  }

  if (!user) {
    return <LandingPage />;
  }

  if (isUnassignedStaff) {
    return <Navigate to="/access-denied" replace />;
  }

  if (role === 'pending_staff') {
    return <Navigate to="/registration-pending" replace />;
  }

  if (role === 'donor') {
    if (needsDonorOnboarding) return <Navigate to="/onboarding/donor" replace />;
    return <Navigate to="/donor/dashboard" replace />;
  }

  if (role === 'hospital_staff' || role === 'mini_bank_staff') {
    return <Navigate to="/hospital/dashboard" replace />;
  }

  if (role === 'admin' || role === 'central_admin') {
    return <Navigate to="/admin/dashboard" replace />;
  }

  return <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <>
      <RouteExperience />
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#090D16] flex items-center justify-center">
            <LoadingSpinner size="lg" className="text-[#DC2626]" />
          </div>
        }
      >
      <Routes>
      {/* ─────────────────────────────────────────────────────────────
          1. PUBLIC AUTHENTICATION ROUTES
         ───────────────────────────────────────────────────────────── */}
      <Route path="/login" element={<PublicOnlyRoute><Login /></PublicOnlyRoute>} />
      <Route path="/signup" element={<PublicOnlyRoute><Signup /></PublicOnlyRoute>} />
      <Route path="/register-hospital" element={<HospitalRegister />} />
      <Route path="/registration-pending" element={<RegistrationPending />} />
      <Route path="/check-email" element={<AuthView initialMode="check-email" />} />
      <Route path="/auth/callback" element={<AuthView initialMode="callback" />} />
      <Route path="/forgot-password" element={<AuthView initialMode="forgot-password" />} />
      <Route path="/reset-password" element={<AuthView initialMode="reset-password" />} />
      <Route path="/access-denied" element={<AuthView initialMode="access-denied" />} />

      {/* ─────────────────────────────────────────────────────────────
          2. PROTECTED ONBOARDING & DASHBOARD ROUTES
         ───────────────────────────────────────────────────────────── */}
      <Route
        path="/onboarding/donor"
        element={
          <ProtectedRoute allowedRoles={['donor']}>
            <DonorOnboardingView />
          </ProtectedRoute>
        }
      />

      {/* Protected Donor Routes */}
      <Route
        path="/donor/dashboard/*"
        element={
          <ProtectedRoute allowedRoles={['donor']}>
            <DonorViewWrapper />
          </ProtectedRoute>
        }
      />
      <Route
        path="/donor/*"
        element={
          <ProtectedRoute allowedRoles={['donor']}>
            <DonorViewWrapper />
          </ProtectedRoute>
        }
      />

      {/* Protected Hospital & Mini Blood Bank Routes */}
      <Route
        path="/hospital/dashboard/*"
        element={
          <ProtectedRoute allowedRoles={['hospital_staff', 'mini_bank_staff', 'admin', 'central_admin']}>
            <HospitalDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/hospital/*"
        element={
          <ProtectedRoute allowedRoles={['hospital_staff', 'mini_bank_staff', 'admin', 'central_admin']}>
            <HospitalDashboard />
          </ProtectedRoute>
        }
      />

      {/* Protected Central Blood Bank / Admin Routes */}
      <Route
        path="/admin/dashboard/*"
        element={
          <ProtectedRoute allowedRoles={['admin', 'central_admin']}>
            <AdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/*"
        element={
          <ProtectedRoute allowedRoles={['admin', 'central_admin']}>
            <AdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={['admin', 'central_admin']}>
            <AdminDashboard />
          </ProtectedRoute>
        }
      />

      {/* ─────────────────────────────────────────────────────────────
          3. ROOT & CATCH-ALL ROUTE
         ───────────────────────────────────────────────────────────── */}
      <Route path="/landing" element={<LandingPage />} />
      <Route path="/" element={<RootRedirect />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
    </>
  );
}
