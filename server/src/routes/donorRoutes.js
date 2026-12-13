import { Router } from 'express';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import { getPortalRecords, saveAppointment, cancelAppointment, saveScreening, savePreferences, requestDeletion, declineAlert, getNearestDonationCenters, alertNearestHospital } from '../controllers/donorPortalController.js';
import {
  registerRemoteDonor,
  registerDonor,
  updateLocation,
  toggleAvailability,
  getDonorHistoryAndCooldown
} from '../controllers/donorController.js';

export const donorRoutes = Router();

// Public remote donor registration (immediate access, no admin approval required)
donorRoutes.post('/register-remote', registerRemoteDonor);

// Registration: Authenticated user registers as a donor (enforcing donor role)
donorRoutes.post('/register', authenticateUser, requireRole('donor'), registerDonor);

// Donor profile & location actions: Protected for donor role
donorRoutes.patch('/me/location', authenticateUser, requireRole('donor'), updateLocation);
donorRoutes.patch('/me/availability', authenticateUser, requireRole('donor'), toggleAvailability);
donorRoutes.get('/me/history', authenticateUser, requireRole('donor'), getDonorHistoryAndCooldown);
donorRoutes.get('/me/portal', authenticateUser, requireRole('donor'), getPortalRecords);
donorRoutes.get('/me/nearest-centers', authenticateUser, requireRole('donor'), getNearestDonationCenters);
donorRoutes.post('/me/nearest-alert', authenticateUser, requireRole('donor'), alertNearestHospital);
donorRoutes.post('/me/appointments', authenticateUser, requireRole('donor'), saveAppointment);
donorRoutes.patch('/me/appointments/:id', authenticateUser, requireRole('donor'), saveAppointment);
donorRoutes.delete('/me/appointments/:id', authenticateUser, requireRole('donor'), cancelAppointment);
donorRoutes.post('/me/screenings', authenticateUser, requireRole('donor'), saveScreening);
donorRoutes.patch('/me/preferences', authenticateUser, requireRole('donor'), savePreferences);
donorRoutes.post('/me/deletion-request', authenticateUser, requireRole('donor'), requestDeletion);
donorRoutes.post('/me/alerts/:id/decline', authenticateUser, requireRole('donor'), declineAlert);
