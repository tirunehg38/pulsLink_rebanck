import { Router } from 'express';
import { supabaseAdmin as db } from '../config/supabaseClient.js';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import { getHospitalOperations } from '../controllers/hospitalOperationsController.js';
import { badRequest, validateId, locationPoint, queryResult, routeFailure } from './routeHelpers.js';
import {
  getHospitalStock,
  updateHospitalStock,
  reserveHospitalStock
} from '../controllers/hospitalStockController.js';
import {
  listBloodUnits,
  intakeBloodUnit,
  separateBloodUnit,
  updateBloodUnitStatus,
  sweepExpiredBloodUnits
} from '../controllers/bloodUnitController.js';
import {
  getVoluntaryDonationDesk,
  checkInVoluntaryAppointment,
  reviewDonorScreening,
  completeVoluntaryAppointment,
  updateVoluntaryAppointmentOutcome
} from '../controllers/voluntaryDonationController.js';
import {
  getHospitals,
  getHospitalById,
  updateHospital
} from '../controllers/hospitalController.js';
import { registerRemoteHospital } from '../controllers/hospitalRegistrationController.js';

export const hospitalRoutes = Router();

// Public remote facility self-registration
hospitalRoutes.post('/register-remote', registerRemoteHospital);

hospitalRoutes.get('/:id/operations', authenticateUser, requireRole('hospital_staff', 'admin'), getHospitalOperations);

/**
 * Optional authentication helper:
 * If an Authorization header is supplied, validates the token using authenticateUser.
 * If no Authorization header is provided, allows public unauthenticated access.
 */
function optionalAuthenticateUser(req, res, next) {
  if (req.headers && req.headers.authorization) {
    return authenticateUser(req, res, next);
  }
  return next();
}

// 1. Stock Endpoints
// GET /api/hospitals/:id/stock -> Public or Authenticated read
hospitalRoutes.get('/:id/stock', optionalAuthenticateUser, getHospitalStock);

// PUT /api/hospitals/:id/stock -> Protected by authenticateUser and requireRole('hospital_staff', 'admin')
hospitalRoutes.put('/:id/stock', authenticateUser, requireRole('hospital_staff', 'admin'), updateHospitalStock);

// POST /api/hospitals/:id/stock/reserve and /api/hospitals/stock/reserve
hospitalRoutes.post('/stock/reserve', authenticateUser, requireRole('hospital_staff', 'admin'), reserveHospitalStock);
hospitalRoutes.post('/:id/stock/reserve', authenticateUser, requireRole('hospital_staff', 'admin'), reserveHospitalStock);

// 1b. Cold-Chain Blood Bag / Batch Ledger & Component Separation
hospitalRoutes.get('/:id/units', authenticateUser, requireRole('hospital_staff', 'admin'), listBloodUnits);
hospitalRoutes.post('/:id/units', authenticateUser, requireRole('hospital_staff', 'admin'), intakeBloodUnit);
hospitalRoutes.post('/:id/units/sweep-expired', authenticateUser, requireRole('hospital_staff', 'admin'), sweepExpiredBloodUnits);
hospitalRoutes.post('/:id/units/:unitId/separate', authenticateUser, requireRole('hospital_staff', 'admin'), separateBloodUnit);
hospitalRoutes.patch('/:id/units/:unitId/status', authenticateUser, requireRole('hospital_staff', 'admin'), updateBloodUnitStatus);

// 1c. Voluntary Donor Check-In, Screening Review & Donation Completion Desk
hospitalRoutes.get('/:id/voluntary-desk', authenticateUser, requireRole('hospital_staff', 'admin'), getVoluntaryDonationDesk);
hospitalRoutes.post('/:id/appointments/:appointmentId/check-in', authenticateUser, requireRole('hospital_staff', 'admin'), checkInVoluntaryAppointment);
hospitalRoutes.post('/:id/appointments/:appointmentId/complete', authenticateUser, requireRole('hospital_staff', 'admin'), completeVoluntaryAppointment);
hospitalRoutes.post('/:id/appointments/:appointmentId/miss', authenticateUser, requireRole('hospital_staff', 'admin'), updateVoluntaryAppointmentOutcome);
hospitalRoutes.post('/:id/screenings/:screeningId/review', authenticateUser, requireRole('hospital_staff', 'admin'), reviewDonorScreening);

// 2. Hospital Directory Endpoints
// GET /api/hospitals -> List hospitals (supports ?lat=&lng=&radius=&verified=)
hospitalRoutes.get('/', optionalAuthenticateUser, getHospitals);

// POST /api/hospitals -> Admin creates a hospital
hospitalRoutes.post('/', authenticateUser, requireRole('admin'), async (req, res) => {
  try {
    const { name } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.length > 200) {
      throw badRequest('name is required and must be at most 200 characters.');
    }
    const hospital = await queryResult(db.from('hospitals').insert({
      name: name.trim(),
      location: locationPoint(req.body)
    }).select().single());
    return res.status(201).json(hospital);
  } catch (error) {
    return routeFailure(res, error);
  }
});

// GET /api/hospitals/:id -> Retrieve hospital details & stock
hospitalRoutes.get('/:id', optionalAuthenticateUser, getHospitalById);

// PATCH /api/hospitals/:id -> Update hospital details (Staff or Admin)
hospitalRoutes.patch('/:id', authenticateUser, requireRole('hospital_staff', 'admin'), updateHospital);

// PATCH /api/hospitals/:id/verify -> Verify hospital (Admin only)
hospitalRoutes.patch('/:id/verify', authenticateUser, requireRole('admin'), async (req, res) => {
  try {
    validateId(req.params.id);
    const hospital = await queryResult(db.from('hospitals').update({ verified: true })
      .eq('id', req.params.id).select().maybeSingle());
    if (!hospital) return res.status(404).json({ error: 'Hospital not found.' });
    return res.json(hospital);
  } catch (error) {
    return routeFailure(res, error);
  }
});
