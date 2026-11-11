import { Router } from 'express';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import { timingSafeEqual } from 'node:crypto';
import {
  createDispatch,
  acceptDispatch,
  inboundSms,
  getAlerts,
  getAlertById,
  cancelAlert,
  confirmDonation,
  markNoShow
} from '../controllers/dispatchController.js';
import { handleAiEmergencyMatch } from '../controllers/hospitalDispatchController.js';

// Trusted backend integration tokens; never expose these in a browser bundle.
function requireToken(variable) {
  return (req, res, next) => {
    const expected = process.env[variable];
    if (!expected) return res.status(500).json({ error: 'Endpoint authentication is not configured.' });
    const actual = req.get('authorization') || '';
    const token = `Bearer ${expected}`;
    if (Buffer.byteLength(actual) !== Buffer.byteLength(token) || !timingSafeEqual(Buffer.from(actual), Buffer.from(token))) {
      return res.status(401).json({ error: 'Unauthorized.' });
    }
    next();
  };
}

export const dispatchRoutes = Router();

// 1. Alert Querying
dispatchRoutes.get('/alerts', authenticateUser, getAlerts);
dispatchRoutes.get('/alerts/:alertId', authenticateUser, getAlertById);

// 2. Alert Dispatch & Acceptance
dispatchRoutes.post('/alerts', authenticateUser, requireRole('hospital_staff', 'admin'), createDispatch);
dispatchRoutes.post('/alerts/ai-match', authenticateUser, requireRole('hospital_staff', 'admin'), handleAiEmergencyMatch);
dispatchRoutes.post('/alerts/:alertId/accept', authenticateUser, requireRole('donor'), acceptDispatch);
dispatchRoutes.patch('/alerts/:alertId/cancel', authenticateUser, requireRole('hospital_staff', 'admin'), cancelAlert);

// 3. Clinical Confirmation & Donor Attendance
dispatchRoutes.post('/alerts/:alertId/confirm-donation', authenticateUser, requireRole('hospital_staff', 'admin'), confirmDonation);
dispatchRoutes.post('/alerts/:alertId/no-show', authenticateUser, requireRole('hospital_staff', 'admin'), markNoShow);

// 4. Inbound SMS Webhook
dispatchRoutes.post('/sms/inbound', requireToken('SMS_WEBHOOK_TOKEN'), inboundSms);
