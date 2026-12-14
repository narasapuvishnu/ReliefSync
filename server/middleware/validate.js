import { validationResult } from 'express-validator';
import { AppError } from '../utils/errors.js';

export function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = errors.array().map((e) => ({
      field: e.path || e.param,
      message: e.msg,
    }));
    return next(new AppError(formatted[0]?.message || 'Validation failed', 400, formatted));
  }
  next();
}
