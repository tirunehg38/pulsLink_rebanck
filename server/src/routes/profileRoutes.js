import { Router } from 'express';
import { authenticateUser } from '../middleware/auth.js';
import { getProfile, updateProfile, updateAvatar } from '../controllers/profileController.js';

export const profileRoutes = Router();

profileRoutes.get('/me', authenticateUser, getProfile);
profileRoutes.patch('/me', authenticateUser, updateProfile);
profileRoutes.put('/me/avatar', authenticateUser, updateAvatar);
