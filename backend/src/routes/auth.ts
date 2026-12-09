import { Router } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  signSessionToken,
} from '../middleware/auth.js';
import {
  consumePortalCode,
  findAdminByEmail,
  findAdminByUsername,
  findStudentsByTelegramId,
  saveAdminUser,
  StoredAdminUser,
} from '../services/datastore.js';
import {
  constantTimeEqualString,
  hashPassword,
  verifyPassword,
  verifyTelegramWidgetAuth,
} from '../utils/crypto.js';

const router = Router();

function isEnvSuperAdminSet(): boolean {
  return Boolean(process.env.SUPER_ADMIN_PASSWORD?.trim());
}

router.get('/admin/status', async (_req, res) => {
  try {
    const zewdneh = await findAdminByUsername('Zewdneh');
    const envConfigured = isEnvSuperAdminSet();
    const needsBootstrap = !envConfigured && (!zewdneh || !zewdneh.passwordHash);
    res.json({ needsBootstrap, envConfigured });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/bootstrap', async (req, res) => {
  try {
    if (isEnvSuperAdminSet()) {
      res.status(409).json({ error: 'Super Admin password is already configured via server environment.' });
      return;
    }

    const existing = await findAdminByUsername('Zewdneh');
    if (existing && existing.passwordHash) {
      res.status(409).json({ error: 'Super Admin account has already been claimed.' });
      return;
    }

    const { password, telegramId } = req.body || {};
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const zewdneh: StoredAdminUser = {
      id: existing?.id || 'admin_zewdneh',
      username: 'Zewdneh',
      fullName: 'Zewdneh',
      role: 'super_admin',
      departments: ['EDU', 'MEZ', 'ABN', 'ART', 'DIS', 'FAM', 'GEN'],
      telegramId: typeof telegramId === 'string' ? telegramId.trim() : '',
      active: true,
      passwordHash: hashPassword(password),
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    await saveAdminUser(zewdneh);

    const token = signSessionToken({
      sub: zewdneh.id,
      username: zewdneh.username,
      fullName: zewdneh.fullName,
      role: zewdneh.role,
      departments: zewdneh.departments,
      telegramId: zewdneh.telegramId,
    });
    setSessionCookie(res, req, token);
    res.status(201).json({
      token,
      user: {
        sub: zewdneh.id,
        username: zewdneh.username,
        fullName: zewdneh.fullName,
        role: zewdneh.role,
        departments: zewdneh.departments,
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const normalizedUser = username.trim().toLowerCase();
    const envPass = process.env.SUPER_ADMIN_PASSWORD?.trim();

    if (normalizedUser === 'zewdneh' && envPass) {
      if (!constantTimeEqualString(password, envPass)) {
        res.status(401).json({ error: 'Invalid credentials.' });
        return;
      }
      const storedZewdneh = await findAdminByUsername('Zewdneh');
      const sub = storedZewdneh?.id || 'zewdneh_env';
      const token = signSessionToken({
        sub,
        username: 'Zewdneh',
        fullName: storedZewdneh?.fullName || 'Zewdneh',
        role: 'super_admin',
        departments: ['EDU', 'MEZ', 'ABN', 'ART', 'DIS', 'FAM', 'GEN'],
        telegramId: storedZewdneh?.telegramId,
      });
      setSessionCookie(res, req, token);
      res.json({
        token,
        user: {
          sub,
          username: 'Zewdneh',
          fullName: storedZewdneh?.fullName || 'Zewdneh',
          role: 'super_admin',
          departments: ['EDU', 'MEZ', 'ABN', 'ART', 'DIS', 'FAM', 'GEN'],
        },
      });
      return;
    }

    const account = await findAdminByUsername(username);
    if (!account || !account.active || !account.passwordHash || !verifyPassword(password, account.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = signSessionToken({
      sub: account.id,
      username: account.username,
      fullName: account.fullName,
      role: account.role,
      departments: account.departments,
      telegramId: account.telegramId,
    });
    setSessionCookie(res, req, token);
    res.json({
      token,
      user: {
        sub: account.id,
        username: account.username,
        fullName: account.fullName,
        role: account.role,
        departments: account.departments,
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/google', async (req, res) => {
  try {
    const { idToken } = req.body || {};
    if (typeof idToken !== 'string' || !idToken.trim()) {
      res.status(400).json({ error: 'Google ID token is required.' });
      return;
    }

    if (getApps().length === 0) {
      initializeApp({ projectId: 'bete-abreham-dessie' });
    }

    const decoded = await getAuth().verifyIdToken(idToken.trim());
    const verifiedEmail = decoded.email?.trim().toLowerCase();
    if (!verifiedEmail || !decoded.email_verified) {
      res.status(401).json({ error: 'Verified Google email address is required.' });
      return;
    }

    let account = await findAdminByEmail(verifiedEmail);

    // Optional server-configured Super Admin email for Zewdneh
    if (!account) {
      const envSuperEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
      if (envSuperEmail && constantTimeEqualString(verifiedEmail, envSuperEmail)) {
        const storedZewdneh = await findAdminByUsername('Zewdneh');
        if (storedZewdneh && !storedZewdneh.active) {
          res.status(403).json({ error: 'Staff account is disabled.' });
          return;
        }
        const sub = storedZewdneh?.id || 'zewdneh_env';
        const token = signSessionToken({
          sub,
          username: 'Zewdneh',
          fullName: storedZewdneh?.fullName || 'Zewdneh',
          role: 'super_admin',
          departments: ['EDU', 'MEZ', 'ABN', 'ART', 'DIS', 'FAM', 'GEN'],
          telegramId: storedZewdneh?.telegramId,
        });
        setSessionCookie(res, req, token);
        res.json({
          token,
          user: {
            sub,
            username: 'Zewdneh',
            fullName: storedZewdneh?.fullName || 'Zewdneh',
            role: 'super_admin',
            departments: ['EDU', 'MEZ', 'ABN', 'ART', 'DIS', 'FAM', 'GEN'],
          },
        });
        return;
      }
    }

    if (!account) {
      res.status(403).json({
        error:
          'No pre-created staff account matches this Google email. Only accounts created in advance by the Super Admin can sign in.',
      });
      return;
    }
    if (!account.active) {
      res.status(403).json({ error: 'This staff account is currently disabled.' });
      return;
    }

    const token = signSessionToken({
      sub: account.id,
      username: account.username,
      fullName: account.fullName,
      role: account.role,
      departments: account.departments,
      telegramId: account.telegramId,
    });
    setSessionCookie(res, req, token);
    res.json({
      token,
      user: {
        sub: account.id,
        username: account.username,
        fullName: account.fullName,
        role: account.role,
        departments: account.departments,
      },
    });
  } catch (err) {
    res.status(401).json({ error: (err as Error).message || 'Google sign-in verification failed.' });
  }
});

router.post('/telegram', async (req, res) => {
  try {
    const { widgetData, portalCode } = req.body || {};
    let verifiedTelegramId = '';
    let verifiedUsername = '';

    if (typeof portalCode === 'string' && portalCode.trim()) {
      const entry = await consumePortalCode(portalCode.trim());
      if (!entry) {
        res.status(401).json({ error: 'Invalid or expired one-time Telegram portal code.' });
        return;
      }
      verifiedTelegramId = entry.telegramId;
      verifiedUsername = entry.telegramUsername || '';
    } else if (widgetData && typeof widgetData === 'object') {
      const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
      if (!botToken) {
        res.status(503).json({ error: 'Telegram Bot token is not configured on the server.' });
        return;
      }
      if (!verifyTelegramWidgetAuth(widgetData as Record<string, string | number | undefined>, botToken)) {
        res.status(401).json({ error: 'Telegram login signature verification failed.' });
        return;
      }
      verifiedTelegramId = String(widgetData.id || '');
      verifiedUsername = String(widgetData.username || '');
    } else {
      res.status(400).json({ error: 'Provide Telegram Login Widget payload or bot portal code.' });
      return;
    }

    const linkedStudents = await findStudentsByTelegramId(verifiedTelegramId);
    const approvedStudents = linkedStudents.filter((s) => s.status === 'approved');
    if (approvedStudents.length === 0) {
      res.status(403).json({
        error:
          'No approved student record is linked to this Telegram ID yet. Complete registration via @BeteAbrehamRegistrationBot and await admin approval.',
      });
      return;
    }

    const primary = approvedStudents[0];
    const token = signSessionToken({
      sub: `tg_${verifiedTelegramId}`,
      username: verifiedUsername || verifiedTelegramId,
      fullName: primary.fullName,
      role: 'parent',
      departments: Array.from(new Set(approvedStudents.map((s) => s.department))),
      telegramId: verifiedTelegramId,
    });
    setSessionCookie(res, req, token);
    res.json({
      token,
      user: {
        sub: `tg_${verifiedTelegramId}`,
        username: verifiedUsername || verifiedTelegramId,
        fullName: primary.fullName,
        role: 'parent',
        departments: Array.from(new Set(approvedStudents.map((s) => s.department))),
        telegramId: verifiedTelegramId,
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/me', (req, res, next) => {
  const hasAuthHeader = Boolean(req.headers.authorization?.startsWith('Bearer '));
  const hasCookie = Boolean(req.cookies?.ba_session);
  if (!hasAuthHeader && !hasCookie) {
    res.json({ user: null });
    return;
  }
  void requireAuth(req, res, () => {
    res.json({ user: req.authUser || null });
  }).catch(next);
});

router.post('/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

export default router;
