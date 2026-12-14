import { Router } from 'express';
import { body } from 'express-validator';
import {
  generateOtp,
  resendOtp,
  getRecipientOtp,
  verifyOtp,
  commanderExceptionVerify,
} from '../controllers/deliveryController.js';
import { authenticate, authorizeRoles, optionalAuthenticate } from '../middleware/auth.js';
import { otpLimiter } from '../middleware/rateLimit.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.post(
  '/:id/generate-otp',
  authenticate,
  authorizeRoles('volunteer'),
  otpLimiter,
  generateOtp
);

router.post(
  '/:id/resend-otp',
  authenticate,
  authorizeRoles('volunteer'),
  otpLimiter,
  resendOtp
);

router.get('/:id/recipient-otp', optionalAuthenticate, getRecipientOtp);

router.post(
  '/:id/verify-otp',
  authenticate,
  authorizeRoles('volunteer'),
  otpLimiter,
  [
    body('otp')
      .trim()
      .matches(/^\d{6}$/)
      .withMessage('Enter a valid 6-digit OTP'),
  ],
  validateRequest,
  verifyOtp
);

router.post(
  '/:id/commander-exception',
  authenticate,
  authorizeRoles('admin'),
  [body('reason').trim().isLength({ min: 5 }).withMessage('Audit reason is required')],
  validateRequest,
  commanderExceptionVerify
);

export default router;
