// Recipient -> compatible red blood cell donor groups (not plasma compatibility).
const compatibility = Object.freeze({
  'O-': ['O-'], 'O+': ['O-', 'O+'], 'A-': ['O-', 'A-'],
  'A+': ['O-', 'O+', 'A-', 'A+'], 'B-': ['O-', 'B-'],
  'B+': ['O-', 'O+', 'B-', 'B+'], 'AB-': ['O-', 'A-', 'B-', 'AB-'],
  'AB+': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+']
});
export function compatibleBloodTypes(value) {
  const type = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return compatibility[type] ? [...compatibility[type]] : null;
}
