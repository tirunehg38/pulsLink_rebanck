/**
 * PulseLink Red Blood Cell Compatibility & Styling Utilities
 */

export const STANDARD_BLOOD_TYPES = Object.freeze([
  'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'
]);

// Recipient -> Array of compatible donor types
export const RBC_COMPATIBILITY = Object.freeze({
  'AB+': ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'],
  'AB-': ['O-', 'B-', 'A-', 'AB-'],
  'A+': ['O-', 'O+', 'A-', 'A+'],
  'A-': ['O-', 'A-'],
  'B+': ['O-', 'O+', 'B-', 'B+'],
  'B-': ['O-', 'B-'],
  'O+': ['O-', 'O+'],
  'O-': ['O-']
});

export function getCompatibleDonorTypes(recipientType) {
  if (!recipientType) return [];
  const normalized = recipientType.trim().toUpperCase();
  return RBC_COMPATIBILITY[normalized] ? [...RBC_COMPATIBILITY[normalized]] : [];
}

export function isDonorCompatible(donorType, recipientType) {
  const compatible = getCompatibleDonorTypes(recipientType);
  return compatible.includes(donorType?.trim().toUpperCase());
}

export function getUrgencyStyles(urgency) {
  switch (urgency?.toLowerCase()) {
    case 'critical':
      return {
        bg: 'bg-red-500/10 text-red-400 border-red-500/30',
        badge: 'bg-red-600 text-white font-bold animate-pulse',
        ring: 'ring-red-500',
        dot: 'bg-red-500'
      };
    case 'high':
      return {
        bg: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
        badge: 'bg-orange-600 text-white font-semibold',
        ring: 'ring-orange-500',
        dot: 'bg-orange-500'
      };
    case 'medium':
      return {
        bg: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
        badge: 'bg-amber-600 text-white font-medium',
        ring: 'ring-amber-500',
        dot: 'bg-amber-500'
      };
    case 'low':
    default:
      return {
        bg: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
        badge: 'bg-blue-600 text-white font-medium',
        ring: 'ring-blue-500',
        dot: 'bg-blue-500'
      };
  }
}

export function getStatusStyles(status) {
  switch (status?.toLowerCase()) {
    case 'matching':
    case 'pending':
      return {
        bg: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
        label: 'Searching Donors'
      };
    case 'fulfilled':
      return {
        bg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
        label: 'Fulfilled'
      };
    case 'cancelled':
      return {
        bg: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
        label: 'Cancelled'
      };
    default:
      return {
        bg: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
        label: status || 'Unknown'
      };
  }
}
