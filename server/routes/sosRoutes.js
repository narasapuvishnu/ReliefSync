import { Router } from 'express';
import { body } from 'express-validator';
import {
  createSOS,
  listSOS,
  getMyRequests,
  getSOSById,
  updateSOSStatus,
  cancelSOS,
} from '../controllers/sosController.js';
import { authenticate, authorizeRoles, optionalAuthenticate } from '../middleware/auth.js';
import { guestSosLimiter } from '../middleware/rateLimit.js';
import { uploadSosImage } from '../middleware/upload.js';
import { validateRequest } from '../middleware/validate.js';
import { EMERGENCY_TYPES, URGENCY_LEVELS } from '../models/SOSRequest.js';

const router = Router();

router.post(
  '/',
  optionalAuthenticate,
  guestSosLimiter,
  uploadSosImage.single('image'),
  [
    body('requesterName').trim().notEmpty().withMessage('Requester name is required'),
    body('contactNumber').trim().isLength({ min: 7, max: 20 }).withMessage('Valid contact number is required'),
    body('emergencyType').isIn(EMERGENCY_TYPES).withMessage('Invalid emergency type'),
    body('urgency').isIn(URGENCY_LEVELS).withMessage('Invalid urgency level'),
    body('address').trim().notEmpty().withMessage('Address or landmark is required'),
  ],
  validateRequest,
  createSOS
);

router.get('/', authenticate, authorizeRoles('admin'), listSOS);
router.get('/my-requests', authenticate, authorizeRoles('citizen', 'admin'), getMyRequests);
router.get('/:id', optionalAuthenticate, getSOSById);
router.patch(
  '/:id/status',
  authenticate,
  authorizeRoles('admin'),
  [body('status').notEmpty().withMessage('Target status is required')],
  validateRequest,
  updateSOSStatus
);
router.patch('/:id/cancel', optionalAuthenticate, cancelSOS);

export default router;
