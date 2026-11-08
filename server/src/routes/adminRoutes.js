import { Router } from 'express';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import { listStaff, assignStaff, removeStaff, inviteStaff } from '../controllers/adminController.js';

export const adminRoutes = Router();

adminRoutes.get('/staff', authenticateUser, requireRole('admin'), listStaff);
adminRoutes.post('/staff', authenticateUser, requireRole('admin'), assignStaff);
adminRoutes.post('/staff/invite', authenticateUser, requireRole('admin'), inviteStaff);
adminRoutes.delete('/staff/:userId', authenticateUser, requireRole('admin'), removeStaff);
