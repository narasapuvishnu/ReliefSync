import crypto from 'crypto';
import { env } from '../config/env.js';

function getDerivedKey() {
  return crypto.createHash('sha256').update(env.jwtSecret).digest();
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateSixDigitOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

export function computeOtpDigest(otp, assignmentId) {
  return crypto
    .createHmac('sha256', getDerivedKey())
    .update(`${String(assignmentId)}:${String(otp)}`)
    .digest('hex');
}

export function verifyOtpDigest(otp, assignmentId, expectedDigest) {
  if (!otp || !expectedDigest) return false;
  const candidate = computeOtpDigest(otp, assignmentId);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(expectedDigest, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function encryptRecipientOtp(otp) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getDerivedKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(otp), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${encrypted.toString('hex')}`;
}

export function decryptRecipientOtp(payload) {
  if (!payload) return null;
  const parts = String(payload).split('.');
  if (parts.length !== 3) return null;
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getDerivedKey(),
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function generateRequestCode() {
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const year = new Date().getUTCFullYear();
  return `SOS-${year}-${suffix}`;
}
