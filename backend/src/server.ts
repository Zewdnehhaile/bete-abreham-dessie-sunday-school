import dotenv from 'dotenv';
import { createBackendApp } from './app.js';
import {
  ensureTelegramBotRunning,
  getTelegramBotMode,
  isTelegramBotActive,
  startTelegramBot,
} from './services/telegramBot.js';

dotenv.config();

const app = createBackendApp();
const PORT = Number(process.env.PORT || 3001);

app.get('/', (_req, res) => {
  ensureTelegramBotRunning();
  res.json({
    ok: true,
    service: 'Bete Abreham Sunday School API',
    health: '/api/health',
    telegramBotActive: isTelegramBotActive(),
    botMode: getTelegramBotMode(),
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[backend] Bete Abreham API listening on port ${PORT}`);
  startTelegramBot();
});
