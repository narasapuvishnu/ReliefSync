import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import VolunteerProfile from '../models/VolunteerProfile.js';
import { env } from '../config/env.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { generateRandomToken, hashToken } from '../utils/crypto.js';
import { sendEmail } from '../utils/email.js';
import { logActivity } from '../services/activityService.js';

function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

function setAuthCookie(res, token) {
  res.cookie(env.cookieName, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function sanitizeUser(user, volunteerProfile = null) {
  return {
    id: user._id,
    _id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    city: user.city,
    isEmailVerified: user.isEmailVerified,
    isSuspended: user.isSuspended,
    isDemoAccount: user.isDemoAccount,
    createdAt: user.createdAt,
    volunteerProfile: volunteerProfile || undefined,
  };
}

export const register = asyncHandler(async (req, res) => {
  const {
    name,
    email,
    phone,
    password,
    role = 'citizen',
    city = 'Tirupati',
    skills,
    availability,
    transportationType,
    emergencyContact,
    locationConsent,
    coordinates,
  } = req.body;

  if (role === 'admin') {
    throw new AppError('Administrator registration is prohibited.', 403);
  }
  if (!['citizen', 'volunteer'].includes(role)) {
    throw new AppError('Invalid registration role.', 400);
  }

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw new AppError('An account with this email already exists.', 409);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const rawVerifyToken = generateRandomToken(24);

  const user = await User.create({
    name,
    email: email.toLowerCase(),
    phone,
    passwordHash,
    role,
    city,
    isEmailVerified: false,
    emailVerificationTokenHash: hashToken(rawVerifyToken),
    emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    lastLoginAt: new Date(),
  });

  let volunteerProfile = null;
  if (role === 'volunteer') {
    const validCoords =
      Array.isArray(coordinates) && coordinates.length === 2
        ? [Number(coordinates[0]), Number(coordinates[1])]
        : [79.4192, 13.6288];

    volunteerProfile = await VolunteerProfile.create({
      user: user._id,
      skills: Array.isArray(skills) && skills.length > 0 ? skills : ['General Assistance'],
      verificationStatus: 'pending',
      availability: 'offline',
      transportationType: transportationType || 'two_wheeler',
      emergencyContact: emergencyContact || {},
      locationConsent: Boolean(locationConsent),
      location: { type: 'Point', coordinates: validCoords },
      lastLocationUpdatedAt: locationConsent ? new Date() : null,
      serviceRadiusKm: env.defaultServiceRadiusKm,
      reliabilityScore: 85,
    });
  }

  const verifyUrl = `${env.clientUrl}/verify-email?token=${rawVerifyToken}`;
  await sendEmail({
    to: user.email,
    subject: 'Verify your ReliefSync account',
    text: `Welcome to ReliefSync, ${user.name}. Verify your email: ${verifyUrl}`,
    html: `<p>Welcome to <strong>ReliefSync</strong>, ${user.name}.</p><p>Verify your email by clicking: <a href="${verifyUrl}">${verifyUrl}</a></p>`,
  });

  await logActivity({
    actor: user,
    action: `USER_REGISTERED_${role.toUpperCase()}`,
    entityType: 'User',
    entityId: user._id,
    details: { email: user.email, role },
    ipAddress: req.ip,
  });

  const token = signToken(user);
  setAuthCookie(res, token);

  res.status(201).json({
    success: true,
    message:
      role === 'volunteer'
        ? 'Volunteer registration submitted. Pending administrator verification.'
        : 'Account created successfully.',
    user: sanitizeUser(user, volunteerProfile),
    ...(env.nodeEnv !== 'production' ? { devEmailVerificationToken: rawVerifyToken } : {}),
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError('Invalid email or password.', 401);
  }
  if (user.isSuspended) {
    throw new AppError('Your account has been suspended. Contact an administrator.', 403);
  }

  user.lastLoginAt = new Date();
  await user.save();

  let volunteerProfile = null;
  if (user.role === 'volunteer') {
    volunteerProfile = await VolunteerProfile.findOne({ user: user._id });
  }

  const token = signToken(user);
  setAuthCookie(res, token);

  await logActivity({
    actor: user,
    action: 'USER_LOGIN',
    entityType: 'User',
    entityId: user._id,
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    user: sanitizeUser(user, volunteerProfile),
  });
});

export const logout = asyncHandler(async (req, res) => {
  res.clearCookie(env.cookieName, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/',
  });
  res.json({ success: true, message: 'Logged out successfully.' });
});

export const getMe = asyncHandler(async (req, res) => {
  let volunteerProfile = null;
  if (req.user.role === 'volunteer') {
    volunteerProfile = await VolunteerProfile.findOne({ user: req.user._id });
  }
  res.json({
    success: true,
    user: sanitizeUser(req.user, volunteerProfile),
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const { name, phone, city, skills, transportationType, emergencyContact, serviceRadiusKm } =
    req.body;

  if (name) req.user.name = name;
  if (phone) req.user.phone = phone;
  if (city) req.user.city = city;
  await req.user.save();

  let volunteerProfile = null;
  if (req.user.role === 'volunteer') {
    volunteerProfile = await VolunteerProfile.findOne({ user: req.user._id });
    if (volunteerProfile) {
      if (Array.isArray(skills) && skills.length > 0) volunteerProfile.skills = skills;
      if (transportationType) volunteerProfile.transportationType = transportationType;
      if (emergencyContact) volunteerProfile.emergencyContact = emergencyContact;
      if (serviceRadiusKm) volunteerProfile.serviceRadiusKm = Number(serviceRadiusKm);
      await volunteerProfile.save();
    }
  }

  res.json({
    success: true,
    message: 'Profile updated successfully.',
    user: sanitizeUser(req.user, volunteerProfile),
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() });

  if (!user) {
    // Prevent email enumeration
    return res.json({
      success: true,
      message: 'If an account matches that email, password reset instructions have been sent.',
    });
  }

  const rawResetToken = generateRandomToken(24);
  user.passwordResetTokenHash = hashToken(rawResetToken);
  user.passwordResetExpires = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();

  const resetUrl = `${env.clientUrl}/reset-password?token=${rawResetToken}`;
  await sendEmail({
    to: user.email,
    subject: 'ReliefSync Password Reset',
    text: `Reset your ReliefSync password: ${resetUrl}`,
    html: `<p>Reset your password using this link (valid for 30 minutes): <a href="${resetUrl}">${resetUrl}</a></p>`,
  });

  res.json({
    success: true,
    message: 'If an account matches that email, password reset instructions have been sent.',
    ...(env.nodeEnv !== 'production' ? { devResetToken: rawResetToken } : {}),
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const tokenHash = hashToken(token);

  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpires: { $gt: new Date() },
  }).select('+passwordResetTokenHash +passwordResetExpires');

  if (!user) {
    throw new AppError('Invalid or expired password reset token.', 400);
  }

  user.passwordHash = await bcrypt.hash(password, 10);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  res.json({
    success: true,
    message: 'Password reset successful. You may now log in.',
  });
});

export const verifyEmail = asyncHandler(async (req, res) => {
  const { token } = req.body;
  const tokenHash = hashToken(token);

  const user = await User.findOne({
    emailVerificationTokenHash: tokenHash,
    emailVerificationExpires: { $gt: new Date() },
  }).select('+emailVerificationTokenHash +emailVerificationExpires');

  if (!user) {
    throw new AppError('Invalid or expired email verification token.', 400);
  }

  user.isEmailVerified = true;
  user.emailVerificationTokenHash = undefined;
  user.emailVerificationExpires = undefined;
  await user.save();

  res.json({
    success: true,
    message: 'Email verified successfully.',
  });
});
