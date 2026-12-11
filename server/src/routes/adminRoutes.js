import { Router } from 'express';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import {
  getDashboardStats,
  listHospitals,
  createHospital,
  updateHospitalStatus,
  listStaff,
  assignStaff,
  removeStaff,
  inviteStaff,
  listDonors,
  createDonor,
  updateDonorStatus,
  listAlerts,
  overrideAlert,
  globalSearch
} from '../controllers/adminController.js';
import {
  getPendingHospitals,
  approveHospital,
  rejectHospital
} from '../controllers/hospitalRegistrationController.js';
import {
  triggerRegionalAnalysis,
  getRegionalOverview,
  getHospitalPredictions,
  getTransferRecommendations,
  approveTransferRecommendation,
  rejectTransferRecommendation,
  getDonorCampaigns,
  launchDonorCampaign
} from '../controllers/adminAiController.js';
import {
  getCentralBankOverview,
  intakeCentralBankUnit,
  separateCentralBankUnit,
  updateCentralBankUnitStatus,
  sweepCentralBankExpired
} from '../controllers/bloodUnitController.js';

export const adminRoutes = Router();

// Protect all admin routes with authentication and strict 'admin' role check
adminRoutes.use(authenticateUser, requireRole('admin'));

// 1. Regional Command Center & Aggregate Metrics
adminRoutes.get('/dashboard-stats', getDashboardStats);
adminRoutes.get('/search', globalSearch);

// 1b. Central Blood Bank Cold-Chain Inventory, Component Separation & FIFO Ledger
adminRoutes.get('/central-bank', getCentralBankOverview);
adminRoutes.post('/central-bank/units', intakeCentralBankUnit);
adminRoutes.post('/central-bank/units/sweep-expired', sweepCentralBankExpired);
adminRoutes.post('/central-bank/units/:unitId/separate', separateCentralBankUnit);
adminRoutes.patch('/central-bank/units/:unitId/status', updateCentralBankUnitStatus);

// 2. Hospital Network Registry & Approvals
adminRoutes.get('/hospitals', listHospitals);
adminRoutes.post('/hospitals', createHospital);
adminRoutes.post('/hospitals/:id/approve', approveHospital);
adminRoutes.delete('/hospitals/:id/reject', rejectHospital);
adminRoutes.patch('/hospitals/:id/status', updateHospitalStatus);

// 3. Staff & Role Governance
adminRoutes.get('/staff', listStaff);
adminRoutes.post('/staff', assignStaff);
adminRoutes.patch('/staff/:userId/assign', assignStaff);
adminRoutes.post('/staff/invite', inviteStaff);
adminRoutes.delete('/staff/:userId', removeStaff);

// 4. Donor Directory & Medical Compliance
adminRoutes.get('/donors', listDonors);
adminRoutes.post('/donors', createDonor);
adminRoutes.patch('/donors/:id/status', updateDonorStatus);

// 5. Emergency Dispatch & Clinical Audit Feed
adminRoutes.get('/alerts', listAlerts);
adminRoutes.patch('/alerts/:id/override', overrideAlert);

// 6. Regional AI Blood Demand Prediction & Smart Dispatch Engine
adminRoutes.post('/ai/analyze', triggerRegionalAnalysis);
adminRoutes.get('/ai/overview', getRegionalOverview);
adminRoutes.get('/ai/hospital-predictions', getHospitalPredictions);
adminRoutes.get('/ai/transfer-recommendations', getTransferRecommendations);
adminRoutes.post('/ai/recommendations/:id/approve', approveTransferRecommendation);
adminRoutes.post('/ai/recommendations/:id/reject', rejectTransferRecommendation);
adminRoutes.get('/ai/donor-campaigns', getDonorCampaigns);
adminRoutes.post('/ai/donor-campaigns/:id/launch', launchDonorCampaign);

// ─────────────────────────────────────────────────────────────────────────────
// Legacy Compatibility Routes
// ─────────────────────────────────────────────────────────────────────────────
adminRoutes.get('/pending-hospitals', getPendingHospitals);
adminRoutes.post('/approve-hospital/:id', approveHospital);
adminRoutes.post('/reject-hospital/:id', rejectHospital);
