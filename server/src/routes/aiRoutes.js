import { Router } from 'express';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import { getDemandPrediction } from '../controllers/aiDemandController.js';

export const aiRoutes = Router();

// GET /api/ai/demand-prediction?days=7
// Protected: Hospital staff and admins only
aiRoutes.get(
  '/demand-prediction',
  authenticateUser,
  requireRole('hospital_staff', 'admin'),
  getDemandPrediction
);
