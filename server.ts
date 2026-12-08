import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createBackendApp } from './backend/src/app.js';
import { startTelegramBot } from './backend/src/services/telegramBot.js';

dotenv.config();

async function bootstrap() {
  const app = createBackendApp();
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output missing. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[server] Bete Abreham Full-Stack running on http://0.0.0.0:${PORT}`);
    startTelegramBot();
  });
}

bootstrap();
