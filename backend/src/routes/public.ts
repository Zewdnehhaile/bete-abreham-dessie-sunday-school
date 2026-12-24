import { Router } from 'express';
import { ALUMNI_ERAS, ALL_DEPARTMENT_CODES, DepartmentCode } from '../types.js';
import {
  createAlumniMemory,
  getDatastoreMode,
  getPublicSiteConfig,
  listAlumniMemories,
  listGalleryItems,
} from '../services/datastore.js';
import {
  ensureTelegramBotRunning,
  getTelegramBotMode,
  handleTelegramWebhookRequest,
  isTelegramBotActive,
} from '../services/telegramBot.js';
import { realtimeBus, RealtimeTopic } from '../services/realtimeBus.js';
import { validatePhotoDataUrl } from '../utils/crypto.js';

const router = Router();
const VALID_DEPTS: DepartmentCode[] = ALL_DEPARTMENT_CODES;

router.get('/health', (_req, res) => {
  ensureTelegramBotRunning();
  res.json({
    ok: true,
    datastore: getDatastoreMode(),
    telegramBotActive: isTelegramBotActive(),
    botMode: getTelegramBotMode(),
    sse: true,
    timestamp: new Date().toISOString(),
  });
});

router.post('/telegram/webhook', async (req, res) => {
  const secretHeader = req.header('X-Telegram-Bot-Api-Secret-Token');
  const result = await handleTelegramWebhookRequest(secretHeader, req.body);
  res.status(result.status).json(result.body);
});

router.get('/public/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ topic: 'connected', timestamp: Date.now() })}\n\n`);

  const onUpdate = (payload: { topic: RealtimeTopic; timestamp: number }) => {
    if (payload.topic === 'alumni' || payload.topic === 'config' || payload.topic === 'gallery') {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };
  realtimeBus.on('update', onUpdate);
  const keepalive = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 25_000);

  req.on('close', () => {
    clearInterval(keepalive);
    realtimeBus.off('update', onUpdate);
  });
});

router.get('/public/config', async (_req, res) => {
  try {
    const config = await getPublicSiteConfig();
    res.json(config);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/public/alumni', async (_req, res) => {
  try {
    const approved = await listAlumniMemories(true);
    // Strip private contact handles from public wall responses
    const publicSafe = approved.map(({ contactHandle: _omitted, ...rest }) => rest);
    res.json({ memories: publicSafe });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/public/gallery', async (_req, res) => {
  try {
    const items = await listGalleryItems();
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/public/alumni', async (req, res) => {
  try {
    const { fullName, era, department, contactHandle, attendingJubilee, memoryText, photoDataUrl } = req.body || {};

    if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 120) {
      res.status(400).json({ error: 'Please provide your full name (2–120 characters).' });
      return;
    }
    if (typeof era !== 'string' || !(ALUMNI_ERAS as readonly string[]).includes(era)) {
      res.status(400).json({ error: 'Please select a valid joining era.' });
      return;
    }
    if (typeof department !== 'string' || !VALID_DEPTS.includes(department as DepartmentCode)) {
      res.status(400).json({ error: 'Please select a valid department.' });
      return;
    }
    if (typeof memoryText !== 'string' || memoryText.trim().length < 8 || memoryText.trim().length > 1200) {
      res.status(400).json({ error: 'Please share a memory or blessing (8–1200 characters).' });
      return;
    }

    let safePhoto: string | undefined;
    if (photoDataUrl) {
      const check = validatePhotoDataUrl(photoDataUrl);
      if (!check.valid) {
        res.status(400).json({ error: check.reason });
        return;
      }
      safePhoto = check.value;
    }

    const created = await createAlumniMemory({
      fullName: fullName.trim(),
      era,
      department: department as DepartmentCode,
      contactHandle: typeof contactHandle === 'string' ? contactHandle.trim().slice(0, 80) : '',
      attendingJubilee: Boolean(attendingJubilee),
      memoryText: memoryText.trim(),
      photoDataUrl: safePhoto,
    });

    res.status(201).json({
      id: created.id,
      status: created.status,
      message: 'Submitted for Jubilee committee moderation. It will appear on the Memory Wall once approved.',
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
