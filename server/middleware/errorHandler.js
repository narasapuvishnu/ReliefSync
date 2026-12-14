import multer from 'multer';
import { env } from '../config/env.js';

export function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let details = err.details || undefined;

  if (err instanceof multer.MulterError) {
    statusCode = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Uploaded image exceeds 3 MB limit.' : err.message;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    message = details[0]?.message || 'Database validation failed';
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid identifier format for ${err.path}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const keys = Object.keys(err.keyPattern || {});
    message = `Duplicate value for ${keys.join(', ') || 'unique field'}.`;
  }

  if (statusCode >= 500 && !env.isProd) {
    console.error('[Server Error]', err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(details ? { details } : {}),
  });
}
