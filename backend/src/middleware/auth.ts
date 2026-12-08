import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AdminRole, DepartmentCode } from '../types.js';
import { getAdminById } from '../services/datastore.js';
import { getJwtSecret, isHttpsRequest } from '../utils/crypto.js';

export interface AuthSessionPayload {
  sub: string;
  username: string;
  fullName: string;
  role: AdminRole | 'parent';
  departments: DepartmentCode[];
  telegramId?: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthSessionPayload;
    }
  }
}

export const SESSION_COOKIE_NAME = 'ba_session';

export function signSessionToken(payload: AuthSessionPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '12h' });
}

export function setSessionCookie(res: Response, req: Request, token: string): void {
  const secure = isHttpsRequest(req);
  if (secure) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=43200`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`
    );
  }
}

export function clearSessionCookie(res: Response, req: Request): void {
  const secure = isHttpsRequest(req);
  if (secure) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
    );
  } else {
    res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  }
}

function extractToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return { token: cookieToken.trim(), viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function passesCsrfCheck(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const { token, viaCookie } = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (viaCookie && !passesCsrfCheck(req)) {
    res.status(403).json({ error: 'CSRF validation failed for cookie-authenticated mutation.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as AuthSessionPayload;
    if (decoded.role !== 'parent') {
      if (decoded.sub !== 'zewdneh_env') {
        const stored = await getAdminById(decoded.sub);
        if (!stored || !stored.active) {
          res.status(401).json({ error: 'Account is inactive or removed.' });
          return;
        }
        decoded.role = stored.role;
        decoded.departments = stored.departments;
        decoded.fullName = stored.fullName;
      }
    }
    req.authUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session.' });
  }
}

export async function requireStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, () => {
    if (!req.authUser || req.authUser.role === 'parent') {
      res.status(403).json({ error: 'Staff privileges required.' });
      return;
    }
    next();
  });
}

export async function requireAdminOrSuper(req: Request, res: Response, next: NextFunction): Promise<void> {
  await requireStaff(req, res, () => {
    if (req.authUser?.role !== 'admin' && req.authUser?.role !== 'super_admin') {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    next();
  });
}

export async function requireSuperAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  await requireStaff(req, res, () => {
    if (req.authUser?.role !== 'super_admin') {
      res.status(403).json({ error: 'Super Admin (Zewdneh) privileges required.' });
      return;
    }
    next();
  });
}

export function canAccessDepartment(user: AuthSessionPayload, dept: DepartmentCode): boolean {
  if (user.role === 'super_admin' || user.role === 'admin') return true;
  return user.departments.includes(dept);
}
