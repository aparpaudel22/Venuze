import crypto from 'crypto';
import nodemailer from 'nodemailer';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 30 * 1000; // 30 seconds between sends
const OTP_MAX_ATTEMPTS = 5;
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes

// In-memory stores (sessions, pending OTPs, one-time reset tokens)
const sessions = new Map(); // token -> { userId, role, email, phone, name, expiresAt }
const otpRecords = new Map(); // identifier -> { hash, expiresAt, attempts, lastSentAt, channel }
const resetTokens = new Map(); // tokenHash -> { userId, expiresAt }

export function isValidEmail(value) {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function normalizeNepalPhone(value) {
  const cleaned = String(value ?? '').replace(/[\s\-().]/g, '');
  if (/^\+977\d{10}$/.test(cleaned)) return cleaned;
  if (/^977\d{10}$/.test(cleaned)) return `+${cleaned}`;
  if (/^9\d{9}$/.test(cleaned)) return `+977${cleaned}`;
  return null;
}

export function parseIdentifier(raw) {
  const text = String(raw ?? '').trim();
  if (isValidEmail(text)) {
    return { type: 'email', value: normalizeEmail(text) };
  }
  const phone = normalizeNepalPhone(text);
  if (phone) {
    return { type: 'phone', value: phone };
  }
  return null;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function safeCompareSecret(input, expected) {
  const a = crypto.createHash('sha256').update(String(input)).digest();
  const b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

function hmacHash(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(String(value)).digest('hex');
}

export function getAdminConfig() {
  const email = normalizeEmail(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD ?? '';
  return {
    configured: Boolean(email && password && password !== 'CHANGE_ME_STRONG_PASSWORD'),
    email,
    password,
  };
}

export function isAdminCredentials(identifier, password) {
  const admin = getAdminConfig();
  if (!admin.email || !admin.password) return false;
  if (identifier?.type !== 'email') return false;
  return identifier.value === admin.email && safeCompareSecret(password, admin.password);
}

export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email || null,
    phone: user.phone || null,
    role: user.role === 'admin' ? 'admin' : 'user',
  };
}

export function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  const session = {
    userId: user.id,
    name: user.name,
    email: user.email || null,
    phone: user.phone || null,
    role: user.role === 'admin' ? 'admin' : 'user',
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(token, session);
  return { token, user: publicUser({ id: session.userId, ...session }) };
}

export function getSessionFromHeader(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return { token, ...session };
}

export function destroySession(token) {
  if (token) sessions.delete(token);
}

export function destroyUserSessions(userId) {
  for (const [token, session] of sessions.entries()) {
    if (session.userId === userId) {
      sessions.delete(token);
    }
  }
}

export function requireAuth(req, res, next) {
  const session = getSessionFromHeader(req.headers.authorization);
  if (!session) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  req.authUser = session;
  next();
}

export function requireAdmin(req, res, next) {
  const session = getSessionFromHeader(req.headers.authorization);
  if (!session) {
    res.status(401).json({ error: 'Admin sign-in required.' });
    return;
  }
  if (session.role !== 'admin') {
    res.status(403).json({ error: 'Access denied. Admin account required.' });
    return;
  }
  req.authUser = session;
  next();
}

// --- OTP Generation, Verification & Reset Tokens ---

export function issueOtp(identifierKey, channel) {
  const existing = otpRecords.get(identifierKey);
  if (existing && Date.now() - existing.lastSentAt < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_COOLDOWN_MS - (Date.now() - existing.lastSentAt)) / 1000);
    return { ok: false, waitSec };
  }
  const code = String(crypto.randomInt(100000, 999999));
  otpRecords.set(identifierKey, {
    hash: hmacHash(`${identifierKey}:${code}`),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
    lastSentAt: Date.now(),
    channel,
  });
  return { ok: true, code };
}

export function verifyOtpAndCreateResetToken(identifierKey, rawCode, userId) {
  const record = otpRecords.get(identifierKey);
  if (!record) return { ok: false, error: 'Invalid or expired OTP code.' };
  if (Date.now() > record.expiresAt) {
    otpRecords.delete(identifierKey);
    return { ok: false, error: 'OTP code expired. Please request a new code.' };
  }
  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    otpRecords.delete(identifierKey);
    return { ok: false, error: 'Too many invalid attempts. Request a new OTP.' };
  }
  record.attempts += 1;

  const expected = Buffer.from(record.hash, 'hex');
  const actual = Buffer.from(hmacHash(`${identifierKey}:${String(rawCode).trim()}`), 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return { ok: false, error: 'Incorrect OTP code.' };
  }

  // Consume OTP immediately (single-use)
  otpRecords.delete(identifierKey);

  const resetToken = crypto.randomBytes(32).toString('hex');
  resetTokens.set(hmacHash(resetToken), {
    userId,
    expiresAt: Date.now() + RESET_TOKEN_TTL_MS,
  });
  return { ok: true, resetToken };
}

export function consumeResetToken(resetToken) {
  if (!resetToken) return null;
  const key = hmacHash(resetToken);
  const record = resetTokens.get(key);
  if (!record) return null;
  resetTokens.delete(key);
  if (Date.now() > record.expiresAt) return null;
  return record.userId;
}

// --- Real Delivery Providers (Email SMTP & Meta WhatsApp Cloud API) ---

export async function sendEmailOtp(toEmail, code) {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const from = process.env.SMTP_FROM?.trim() || user || 'no-reply@venuze.com.np';

  if (!host || !user || !pass) {
    console.log(`[Venuze Dev OTP - EMAIL] To: ${toEmail} | Code: ${code} (expires in 10m)`);
    return { delivered: false, mode: 'console' };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from,
    to: toEmail,
    subject: 'Your Venuze Password Reset OTP',
    text: `Your Venuze password reset code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
    html: `<div style="font-family:sans-serif;padding:20px;background:#0b0716;color:#fff;border-radius:12px;">
      <h2 style="margin:0 0 8px;">Venuze Password Reset</h2>
      <p style="color:#cbd5e1;margin:0 0 16px;">Use this one-time code to reset your password (expires in 10 minutes):</p>
      <div style="font-size:28px;font-weight:700;letter-spacing:8px;color:#a78bfa;background:#16102b;padding:12px 18px;border-radius:8px;display:inline-block;">${code}</div>
      <p style="color:#94a3b8;font-size:12px;margin-top:16px;">If you did not request this, you can safely ignore this email.</p>
    </div>`,
  });

  return { delivered: true, mode: 'smtp' };
}

export async function sendWhatsAppOtp(toPhone, code) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME?.trim() || 'otp_verification';

  if (!token || !phoneNumberId) {
    console.log(`[Venuze Dev OTP - WHATSAPP] To: ${toPhone} | Code: ${code} (expires in 10m)`);
    return { delivered: false, mode: 'console' };
  }

  const waRecipient = toPhone.replace(/^\+/, '');
  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: waRecipient,
      type: 'template',
      template: {
        name: templateName,
        language: { code: 'en_US' },
        components: [
          {
            type: 'body',
            parameters: [{ type: 'text', text: code }],
          },
          {
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: code }],
          },
        ],
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`WhatsApp delivery failed: ${errText}`);
  }

  return { delivered: true, mode: 'whatsapp' };
}