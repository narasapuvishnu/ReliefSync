import { Router } from 'express';
import { body } from 'express-validator';
import {
  listVolunteers,
  getNearbyVolunteers,
  recommendVolunteers,
  updateAvailability,
  updateLocation,
  verifyVolunteer,
} from '../controllers/volunteerController.js';
import { authenticate, authorizeRoles } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.get('/', authenticate, authorizeRoles('admin'), listVolunteers);
router.get('/nearby', authenticate, authorizeRoles('admin'), getNearbyVolunteers);
router.get('/recommend/:requestId', authenticate, authorizeRoles('admin'), recommendVolunteers);

router.patch(
  '/availability',
  authenticate,
  authorizeRoles('volunteer'),
  [body('availability').isIn(['available', 'offline']).withMessage('Invalid availability value')],
  validateRequest,
  updateAvailability
);

router.patch('/location', authenticate, authorizeRoles('volunteer'), updateLocation);

router.patch(
  '/:id/verify',
  authenticate,
  authorizeRoles('admin'),
  [body('status').isIn(['approved', 'rejected', 'suspended']).withMessage('Invalid verification status')],
  validateRequest,
  verifyVolunteer
);

export default router;
