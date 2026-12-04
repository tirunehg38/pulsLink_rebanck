export const FACILITY_TYPES = Object.freeze([
  'central_blood_bank',
  'mini_blood_bank',
  'hospital'
]);

export const ADMIN_ROLES = Object.freeze(['admin', 'central_admin']);
export const FACILITY_STAFF_ROLES = Object.freeze(['hospital_staff', 'mini_bank_staff']);

export const DEFAULT_OPERATING_HOURS = Object.freeze({
  mon_fri: '08:00-17:00',
  sat: '08:00-13:00',
  sun: 'closed'
});

export function isAdminRole(role) {
  return ADMIN_ROLES.includes(role);
}

export function isFacilityStaffRole(role) {
  return FACILITY_STAFF_ROLES.includes(role);
}

/**
 * Expands canonical role requirements so 'admin' includes 'central_admin'
 * and 'hospital_staff' includes 'mini_bank_staff'.
 */
export function expandAllowedRoles(allowedRoles = []) {
  const expanded = new Set(allowedRoles);
  if (expanded.has('admin')) expanded.add('central_admin');
  if (expanded.has('central_admin')) expanded.add('admin');
  if (expanded.has('hospital_staff')) expanded.add('mini_bank_staff');
  if (expanded.has('mini_bank_staff')) expanded.add('hospital_staff');
  return expanded;
}

export function normalizeFacilityType(value, fallback = 'hospital') {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.trim().toLowerCase();
  return FACILITY_TYPES.includes(cleaned) ? cleaned : fallback;
}

export function staffProfileRoleForFacility(facilityType) {
  const normalized = normalizeFacilityType(facilityType);
  if (normalized === 'mini_blood_bank') return 'mini_bank_staff';
  if (normalized === 'central_blood_bank') return 'central_admin';
  return 'hospital_staff';
}

export function facilityLabel(facilityType) {
  if (facilityType === 'central_blood_bank') return 'Central Blood Bank';
  if (facilityType === 'mini_blood_bank') return 'Mini Blood Bank';
  return 'Hospital';
}
