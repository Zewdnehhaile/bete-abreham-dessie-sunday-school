import dotenv from 'dotenv';
import { createBackendApp } from './app.js';
import { startTelegramBot } from './services/telegramBot.js';

dotenv.config();

const app = createBackendApp();
const PORT = Number(process.env.PORT || 3001);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[backend] Bete Abreham API listening on port ${PORT}`);
  startTelegramBot();
});
