import { Router } from 'express';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import {
  registerDonor,
  updateLocation,
  toggleAvailability,
  getDonorHistoryAndCooldown
} from '../controllers/donorController.js';

export const donorRoutes = Router();

// Registration: Authenticated user registers as a donor
donorRoutes.post('/register', authenticateUser, registerDonor);

// Donor profile & location actions: Protected for donor role
donorRoutes.patch('/me/location', authenticateUser, requireRole('donor'), updateLocation);
donorRoutes.patch('/me/availability', authenticateUser, requireRole('donor'), toggleAvailability);
donorRoutes.get('/me/history', authenticateUser, requireRole('donor'), getDonorHistoryAndCooldown);
