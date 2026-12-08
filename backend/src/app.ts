import cookieParser from 'cookie-parser';
import express, { Express } from 'express';
import { DepartmentCode } from './types.js';
import { requireAdminOrSuper } from './middleware/auth.js';
import adminRoutes, { handleTelegramProxySend } from './routes/admin.js';
import authRoutes from './routes/auth.js';
import parentRoutes from './routes/parent.js';
import publicRoutes from './routes/public.js';

export function createBackendApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    let isSameOrigin = false;
    if (origin && host) {
      try {
        isSameOrigin = new URL(origin).host === host;
      } catch {
        isSameOrigin = false;
      }
    }

    if (origin && (isSameOrigin || allowedOrigins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '6mb' }));
  app.use(express.urlencoded({ extended: true, limit: '6mb' }));

  // Public & Health APIs
  app.use('/api', publicRoutes);

  // Auth APIs
  app.use('/api/auth', authRoutes);

  // Admin & Staff APIs
  app.use('/api/admin', adminRoutes);

  // Parent & Student Portal APIs
  app.use('/api/parent', parentRoutes);

  // Authenticated Telegram Proxy endpoint
  app.post('/api/telegram/send', requireAdminOrSuper, async (req, res) => {
    try {
      const { targetDepartment, message, directChatId } = req.body || {};
      if (typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }
      const validTargets = ['ALL', 'DIRECT', 'EDU', 'MEZ', 'ABN', 'ART', 'DIS', 'FAM', 'GEN'];
      if (!validTargets.includes(targetDepartment)) {
        res.status(400).json({ error: 'Invalid targetDepartment.' });
        return;
      }
      const result = await handleTelegramProxySend(
        req.authUser!.username,
        targetDepartment as DepartmentCode | 'ALL' | 'DIRECT',
        message.trim(),
        typeof directChatId === 'string' ? directChatId.trim() : undefined
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return app;
}
