import { Router } from 'express';
import { supabaseAdmin as db } from '../config/supabaseClient.js';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import { badRequest, locationPoint, queryResult, routeFailure } from './routeHelpers.js';

export const donorRoutes = Router();
donorRoutes.use(authenticateUser, requireRole('donor'));
for (const field of ['location', 'availability']) {
  donorRoutes.patch(`/me/${field}`, async (req, res) => {
    try {
      let update;
      if (field === 'location') update = { location: locationPoint(req.body) };
      else {
        if (typeof req.body?.available !== 'boolean') throw badRequest('available must be a boolean.');
        update = { available: req.body.available };
      }
      const donor = await queryResult(db.from('donors').update(update)
        .eq('profile_id', req.user.id).select().maybeSingle());
      if (!donor) return res.status(404).json({ error: 'Donor not found.' });
      return res.json(donor);
    } catch (error) { return routeFailure(res, error); }
  });
}
donorRoutes.get('/me/history', async (req, res) => {
  try {
    const donor = await queryResult(db.from('donors').select('id').eq('profile_id', req.user.id).maybeSingle());
    if (!donor) return res.status(404).json({ error: 'Donor not found.' });
    const history = await queryResult(db.from('donor_responses').select('*').eq('donor_id', donor.id));
    return res.json(history);
  } catch (error) { return routeFailure(res, error); }
});
