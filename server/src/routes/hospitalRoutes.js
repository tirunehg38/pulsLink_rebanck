import { Router } from 'express';
import { supabaseAdmin as db } from '../config/supabaseClient.js';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import { badRequest, validateId, locationPoint, queryResult, routeFailure } from './routeHelpers.js';
import { compatibleBloodTypes } from '../services/bloodCompatibility.js';

export const hospitalRoutes = Router();
hospitalRoutes.use(authenticateUser);
hospitalRoutes.put('/:id/stock', requireRole('hospital_staff', 'admin'), async (req, res) => {
  try {
    if (req.user.role === 'hospital_staff' && req.user.hospitalId !== req.params.id) {
      return res.status(403).json({ error: 'Forbidden: You can only update stock for your assigned hospital.' });
    }
    validateId(req.params.id);
    const { bloodType, unitsAvailable } = req.body || {};
    if (!compatibleBloodTypes(bloodType)) throw badRequest('Invalid bloodType.');
    if (!Number.isInteger(unitsAvailable) || unitsAvailable < 0) throw badRequest('unitsAvailable must be a nonnegative integer.');
    const hospital = await queryResult(db.from('hospitals').select('id').eq('id', req.params.id).maybeSingle());
    if (!hospital) return res.status(404).json({ error: 'Hospital not found.' });
    const stock = await queryResult(db.from('hospital_stock').upsert({
      hospital_id: req.params.id, blood_type: bloodType.trim().toUpperCase(), units_available: unitsAvailable
    }, { onConflict: 'hospital_id,blood_type' }).select().single());
    return res.json(stock);
  } catch (error) { return routeFailure(res, error); }
});
hospitalRoutes.post('/', requireRole('admin'), async (req, res) => {
  try {
    const { name } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.length > 200) throw badRequest('name is required and must be at most 200 characters.');
    const hospital = await queryResult(db.from('hospitals').insert({
      name: name.trim(), location: locationPoint(req.body)
    }).select().single());
    return res.status(201).json(hospital);
  } catch (error) { return routeFailure(res, error); }
});
hospitalRoutes.patch('/:id/verify', requireRole('admin'), async (req, res) => {
  try {
    validateId(req.params.id);
    const hospital = await queryResult(db.from('hospitals').update({ verified: true })
      .eq('id', req.params.id).select().maybeSingle());
    if (!hospital) return res.status(404).json({ error: 'Hospital not found.' });
    return res.json(hospital);
  } catch (error) { return routeFailure(res, error); }
});
