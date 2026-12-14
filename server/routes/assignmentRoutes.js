import { Router } from 'express';
import { body } from 'express-validator';
import {
  createAssignment,
  getMyTasks,
  acceptAssignment,
  declineAssignment,
  startDelivery,
  reportDeliveryIssue,
  reassignAssignment,
} from '../controllers/assignmentController.js';
import { authenticate, authorizeRoles } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.post(
  '/',
  authenticate,
  authorizeRoles('admin'),
  [
    body('sosRequestId').notEmpty().withMessage('SOS request ID is required'),
    body('volunteerId').notEmpty().withMessage('Volunteer ID is required'),
  ],
  validateRequest,
  createAssignment
);

router.get('/my-tasks', authenticate, authorizeRoles('volunteer'), getMyTasks);
router.patch('/:id/accept', authenticate, authorizeRoles('volunteer'), acceptAssignment);
router.patch(
  '/:id/decline',
  authenticate,
  authorizeRoles('volunteer'),
  [body('reason').trim().notEmpty().withMessage('Decline reason is required')],
  validateRequest,
  declineAssignment
);
router.patch('/:id/start', authenticate, authorizeRoles('volunteer'), startDelivery);
router.patch('/:id/report-issue', authenticate, authorizeRoles('volunteer', 'admin'), reportDeliveryIssue);
router.patch('/:id/reassign', authenticate, authorizeRoles('admin'), reassignAssignment);

export default router;
