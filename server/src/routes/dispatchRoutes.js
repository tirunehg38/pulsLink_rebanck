import { Router } from 'express';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import { timingSafeEqual } from 'node:crypto';
import { createDispatch, acceptDispatch, inboundSms } from '../controllers/dispatchController.js';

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
dispatchRoutes.post('/alerts', authenticateUser, requireRole('hospital_staff', 'admin'), createDispatch);
dispatchRoutes.post('/alerts/:alertId/accept', authenticateUser, requireRole('donor'), acceptDispatch);
dispatchRoutes.post('/sms/inbound', requireToken('SMS_WEBHOOK_TOKEN'), inboundSms);
