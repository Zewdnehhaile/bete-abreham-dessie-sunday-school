import crypto from 'crypto';
import { Request } from 'express';

const FALLBACK_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  return (
    process.env.JWT_SECRET?.trim() ||
    process.env.AUTH_TOKEN_SECRET?.trim() ||
    FALLBACK_EPHEMERAL_SECRET
  );
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function constantTimeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB raw upload limit
export const MAX_FIRESTORE_DATA_URL_LENGTH = 550_000; // ~400KB binary safely within Firestore 1MB doc limit

export function validatePhotoDataUrl(dataUrl: unknown): { valid: boolean; reason?: string; value?: string } {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
    return { valid: false, reason: 'Photo is required.' };
  }
  const trimmed = dataUrl.trim();
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (!match) {
    return { valid: false, reason: 'Photo must be a valid JPG, PNG, or WebP image.' };
  }
  const base64Payload = match[2];
  const approxBytes = Math.floor((base64Payload.length * 3) / 4);
  if (approxBytes > MAX_PHOTO_BYTES) {
    return { valid: false, reason: 'Photo exceeds maximum allowed size of 5 MB.' };
  }
  if (trimmed.length > MAX_FIRESTORE_DATA_URL_LENGTH) {
    return {
      valid: false,
      reason: 'Compressed photo exceeds document storage budget. Please upload a smaller or lower-resolution photo.',
    };
  }
  return { valid: true, value: trimmed };
}

export function verifyTelegramWidgetAuth(
  payload: Record<string, string | number | undefined>,
  botToken: string
): boolean {
  const hash = typeof payload.hash === 'string' ? payload.hash : '';
  const authDate = Number(payload.auth_date || 0);
  if (!hash || !authDate || !botToken) return false;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - authDate) > 86400) {
    return false;
  }

  const checkEntries = Object.entries(payload)
    .filter(([key, val]) => key !== 'hash' && val !== undefined && val !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => `${key}=${val}`);

  const dataCheckString = checkEntries.join('\n');
  const secretKey = crypto.createHash('sha256').update(botToken).digest();
  const hmac = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  return constantTimeEqualString(hmac, hash);
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const fwdProto = req.headers['x-forwarded-proto'];
  if (typeof fwdProto === 'string') {
    return fwdProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}
