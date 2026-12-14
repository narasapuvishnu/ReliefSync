import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (env.smtp.host && env.smtp.user && env.smtp.pass) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  } else {
    transporter = nodemailer.createTransport({
      jsonTransport: true,
    });
  }
  return transporter;
}

export async function sendEmail({ to, subject, html, text }) {
  if (!to) return { skipped: true };
  try {
    const mailer = getTransporter();
    const info = await mailer.sendMail({
      from: env.smtp.from,
      to,
      subject,
      html,
      text,
    });
    return { delivered: true, messageId: info.messageId };
  } catch (err) {
    if (!env.isProd) {
      console.warn('[Email Fallback Warning]:', err.message);
    }
    return { delivered: false, error: err.message };
  }
}
