import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { AppError, asyncHandler } from '../utils/errors.js';

function extractToken(req) {
  if (req.cookies && req.cookies[env.cookieName]) {
    return req.cookies[env.cookieName];
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export const authenticate = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw new AppError('Authentication required. Please log in.', 401);
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError('Session expired or invalid. Please log in again.', 401);
  }

  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new AppError('Account no longer exists.', 401);
  }
  if (user.isSuspended) {
    throw new AppError('Account is suspended. Contact an incident commander.', 403);
  }

  req.user = user;
  next();
});

export const optionalAuthenticate = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(decoded.sub);
    if (user && !user.isSuspended) {
      req.user = user;
    }
  } catch {
    // Ignore invalid optional token for guest endpoints
  }
  next();
});

export const authorizeRoles = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return next(new AppError('Authentication required.', 401));
  }
  if (!allowedRoles.includes(req.user.role)) {
    return next(
      new AppError('Forbidden: you do not have permission to perform this action.', 403)
    );
  }
  next();
};

/**
 * CSRF protection for cookie-authenticated state-changing requests.
 * Checks Origin/Referer when cookies are present on mutating requests.
 */
export function csrfOriginGuard(req, res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  const hasAuthCookie = Boolean(req.cookies && req.cookies[env.cookieName]);
  if (!hasAuthCookie) return next();

  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const allowedOrigins = [env.clientUrl, 'http://localhost:5173', 'http://127.0.0.1:5173'].filter(Boolean);

  if (origin && !allowedOrigins.some((o) => origin.startsWith(o))) {
    return next(new AppError('Blocked by CSRF origin policy.', 403));
  }
  if (!origin && referer && !allowedOrigins.some((o) => referer.startsWith(o))) {
    return next(new AppError('Blocked by CSRF referer policy.', 403));
  }
  next();
}
