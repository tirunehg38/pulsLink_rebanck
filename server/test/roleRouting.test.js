import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardPath, loginDestination } from '../../client/src/lib/roleRouting.js';
test('roles resolve to their own dashboards', () => {
  assert.equal(dashboardPath('admin'), '/admin');
  assert.equal(dashboardPath('hospital_staff'), '/hospital');
  assert.equal(dashboardPath('donor'), '/donor');
  assert.equal(dashboardPath('other'), '/access-denied');
  assert.equal(dashboardPath('hospital_staff', { isUnassignedStaff: true }), '/access-denied');
  assert.equal(dashboardPath('donor', { needsDonorOnboarding: true }), '/onboarding/donor');
});
test('login restores only an authorized role-specific return URL', () => {
  const donor = { role: 'donor', donor: { blood_type: 'O+' } };
  const staff = { role: 'hospital_staff', staff: { hospitalId: 'assigned' } };
  assert.equal(loginDestination(donor, '/hospital/inventory'), '/donor');
  assert.equal(loginDestination(donor, '/admin'), '/donor');
  assert.equal(loginDestination(donor, '/donor/history'), '/donor/history');
  assert.equal(loginDestination(staff, '/hospital/dispatches'), '/hospital/dispatches');
  assert.equal(loginDestination(staff, '/donor'), '/hospital');
  assert.equal(loginDestination(staff, '/admin'), '/hospital');
  assert.equal(loginDestination(staff, '/admin/staff'), '/hospital');
  assert.equal(loginDestination({ role: 'admin' }, '/hospital'), '/admin');
  assert.equal(loginDestination(donor, '//example.com'), '/donor');
  assert.equal(loginDestination(donor, '/donor-impostor'), '/donor');
  assert.equal(loginDestination({ role: 'hospital_staff' }, '/hospital'), '/access-denied');
  assert.equal(loginDestination({ role: 'donor' }, '/donor/history'), '/onboarding/donor');
});
