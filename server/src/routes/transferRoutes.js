import { Router } from 'express';
import { authenticateUser, requireRole } from '../middleware/auth.js';
import {
  listTransfers,
  listTransferSuppliers,
  createTransferRequest,
  dispatchTransferRequest,
  deliverTransferRequest,
  rejectTransferRequest,
  cancelTransferRequest
} from '../controllers/transferController.js';

export const transferRoutes = Router();

transferRoutes.use(authenticateUser, requireRole('hospital_staff', 'admin'));

transferRoutes.get('/', listTransfers);
transferRoutes.get('/suppliers', listTransferSuppliers);
transferRoutes.post('/', createTransferRequest);
transferRoutes.post('/:id/dispatch', dispatchTransferRequest);
transferRoutes.post('/:id/deliver', deliverTransferRequest);
transferRoutes.post('/:id/reject', rejectTransferRequest);
transferRoutes.post('/:id/cancel', cancelTransferRequest);
