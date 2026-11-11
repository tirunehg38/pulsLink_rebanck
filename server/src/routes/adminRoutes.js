import { Router } from 'express';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import { listStaff, assignStaff, removeStaff, inviteStaff } from '../controllers/adminController.js';
import {
  getPendingHospitals,
  approveHospital,
  rejectHospital
} from '../controllers/hospitalRegistrationController.js';

export const adminRoutes = Router();

adminRoutes.get('/staff', authenticateUser, requireRole('admin'), listStaff);
adminRoutes.post('/staff', authenticateUser, requireRole('admin'), assignStaff);
adminRoutes.post('/staff/invite', authenticateUser, requireRole('admin'), inviteStaff);
adminRoutes.delete('/staff/:userId', authenticateUser, requireRole('admin'), removeStaff);

// Facility Remote Self-Registration Approvals
adminRoutes.get('/pending-hospitals', authenticateUser, requireRole('admin'), getPendingHospitals);
adminRoutes.post('/approve-hospital/:id', authenticateUser, requireRole('admin'), approveHospital);
adminRoutes.post('/reject-hospital/:id', authenticateUser, requireRole('admin'), rejectHospital);

