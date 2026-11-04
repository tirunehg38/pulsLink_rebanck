import { Router } from 'express';
import { authenticateUser } from '../middleware/auth.js';
import { getProfile, updateProfile } from '../controllers/profileController.js';

export const profileRoutes = Router();

profileRoutes.get('/me', authenticateUser, getProfile);
profileRoutes.patch('/me', authenticateUser, updateProfile);
