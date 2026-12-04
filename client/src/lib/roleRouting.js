export function dashboardPath(role, { needsDonorOnboarding = false, isUnassignedStaff = false } = {}) {
  if (role === 'admin' || role === 'central_admin') return '/admin';
  if (role === 'hospital_staff' || role === 'mini_bank_staff') {
    return isUnassignedStaff ? '/access-denied' : '/hospital';
  }
  if (role === 'donor') return needsDonorOnboarding ? '/onboarding/donor' : '/donor';
  if (role === 'pending_staff') return '/registration-pending';
  return '/access-denied';
}
export function loginDestination(profile, requestedPath) {
  const isStaff = profile?.role === 'hospital_staff' || profile?.role === 'mini_bank_staff';
  const home = dashboardPath(profile?.role, {
    needsDonorOnboarding: profile?.role === 'donor' && !profile?.donor?.blood_type,
    isUnassignedStaff: isStaff && !profile?.staff?.hospitalId
  });
  if (home === '/onboarding/donor' || home === '/access-denied' || home === '/registration-pending') return home;
  return typeof requestedPath === 'string' && (requestedPath === home || requestedPath.startsWith(`${home}/`)) ? requestedPath : home;
}
