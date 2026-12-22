import {
  ChannelIntegrationAdminView,
  ChannelIntegrationStatus,
} from '../types.js';
import { getChannelIntegrationConfig } from './datastore.js';

export interface ResolvedChannelCredentials {
  channelHandle: string;
  botToken: string;
  botMode: 'dedicated' | 'shared' | 'missing';
  hasDedicatedToken: boolean;
  hasSharedEnvToken: boolean;
  updatedAt?: string;
}

export function normalizeChannelHandle(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Allow numeric chat IDs (e.g., -1001234567890)
  if (/^-?\d{5,}$/.test(trimmed)) return trimmed;
  // Convert t.me/channelname links to @channelname
  const tmeMatch = /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{4,})/i.exec(trimmed);
  if (tmeMatch) return `@${tmeMatch[1]}`;
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

export async function resolveChannelCredentials(): Promise<ResolvedChannelCredentials> {
  const stored = await getChannelIntegrationConfig();
  const dedicatedToken = stored?.botToken?.trim() || '';
  const sharedEnvToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  const botToken = dedicatedToken || sharedEnvToken;
  const botMode: 'dedicated' | 'shared' | 'missing' = dedicatedToken
    ? 'dedicated'
    : sharedEnvToken
    ? 'shared'
    : 'missing';

  return {
    channelHandle: stored?.channelHandle ? normalizeChannelHandle(stored.channelHandle) : '',
    botToken,
    botMode,
    hasDedicatedToken: Boolean(dedicatedToken),
    hasSharedEnvToken: Boolean(sharedEnvToken),
    updatedAt: stored?.updatedAt,
  };
}

interface TelegramApiResponse<T = unknown> {
  ok: boolean;
  result?: T;
  description?: string;
}

export async function fetchTelegramBotUsername(botToken: string): Promise<{ ok: boolean; username?: string; error?: string }> {
  if (!botToken) return { ok: false, error: 'No bot token configured.' };
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const data = (await res.json()) as TelegramApiResponse<{ username?: string }>;
    if (!data.ok) {
      return { ok: false, error: data.description || 'Invalid Telegram bot token.' };
    }
    return { ok: true, username: data.result?.username };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function verifyChannelAccess(
  botToken: string,
  channelHandle: string
): Promise<{ ok: boolean; botUsername?: string; channelTitle?: string; error?: string }> {
  const me = await fetchTelegramBotUsername(botToken);
  if (!me.ok) return { ok: false, error: me.error };

  const normalized = normalizeChannelHandle(channelHandle);
  if (!normalized) {
    return { ok: false, botUsername: me.username, error: 'Channel @username or chat ID is required.' };
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/getChat?chat_id=${encodeURIComponent(normalized)}`
    );
    const data = (await res.json()) as TelegramApiResponse<{ title?: string; username?: string }>;
    if (!data.ok) {
      return {
        ok: false,
        botUsername: me.username,
        error:
          data.description ||
          'Bot could not access the channel. Confirm the @username/ID and add the bot as an Admin.',
      };
    }
    return {
      ok: true,
      botUsername: me.username,
      channelTitle: data.result?.title || data.result?.username || normalized,
    };
  } catch (err) {
    return { ok: false, botUsername: me.username, error: (err as Error).message };
  }
}

export async function getPublicChannelStatus(): Promise<ChannelIntegrationStatus> {
  const creds = await resolveChannelCredentials();
  const configured = Boolean(creds.channelHandle && creds.botToken);
  let botUsername: string | undefined;
  if (configured) {
    const me = await fetchTelegramBotUsername(creds.botToken);
    if (me.ok) botUsername = me.username;
  }
  return {
    configured,
    channelHandle: creds.channelHandle,
    botMode: creds.botMode,
    ...(botUsername ? { botUsername } : {}),
  };
}

export async function getSuperAdminChannelView(): Promise<ChannelIntegrationAdminView> {
  const creds = await resolveChannelCredentials();
  const configured = Boolean(creds.channelHandle && creds.botToken);
  let botUsername: string | undefined;
  if (creds.botToken) {
    const me = await fetchTelegramBotUsername(creds.botToken);
    if (me.ok) botUsername = me.username;
  }
  return {
    configured,
    channelHandle: creds.channelHandle,
    botMode: creds.botMode,
    hasDedicatedToken: creds.hasDedicatedToken,
    hasSharedEnvToken: creds.hasSharedEnvToken,
    ...(botUsername ? { botUsername } : {}),
    ...(creds.updatedAt ? { updatedAt: creds.updatedAt } : {}),
  };
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; filename: string } {
  const match = /^data:(image\/(jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
  if (!match) {
    throw new Error('Invalid image format.');
  }
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[3], 'base64');
  return {
    blob: new Blob([buffer], { type: mime }),
    filename: `channel_post.${ext}`,
  };
}

async function sendChannelText(botToken: string, channelHandle: string, text: string): Promise<number | undefined> {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: channelHandle,
      text,
      disable_web_page_preview: false,
    }),
  });
  const data = (await res.json()) as TelegramApiResponse<{ message_id?: number }>;
  if (!data.ok) {
    throw new Error(data.description || 'Failed to publish message to Telegram channel.');
  }
  return data.result?.message_id;
}

export async function publishToOfficialChannel(params: {
  text: string;
  imageDataUrl?: string;
}): Promise<{ channelHandle: string; telegramMessageId?: number }> {
  const creds = await resolveChannelCredentials();
  if (!creds.channelHandle || !creds.botToken) {
    throw new Error('Channel integration is not configured yet. Please contact the system administrator.');
  }

  const trimmedText = params.text.trim();
  if (!trimmedText && !params.imageDataUrl) {
    throw new Error('Please write a message or attach an image to publish.');
  }

  if (!params.imageDataUrl) {
    const messageId = await sendChannelText(creds.botToken, creds.channelHandle, trimmedText);
    return { channelHandle: creds.channelHandle, telegramMessageId: messageId };
  }

  const { blob, filename } = dataUrlToBlob(params.imageDataUrl);
  const fitsInCaption = trimmedText.length <= 1024;
  const form = new FormData();
  form.append('chat_id', creds.channelHandle);
  form.append('photo', blob, filename);
  if (trimmedText && fitsInCaption) {
    form.append('caption', trimmedText);
  }

  const res = await fetch(`https://api.telegram.org/bot${creds.botToken}/sendPhoto`, {
    method: 'POST',
    body: form,
  });
  const data = (await res.json()) as TelegramApiResponse<{ message_id?: number }>;
  if (!data.ok) {
    throw new Error(data.description || 'Failed to publish image to Telegram channel.');
  }

  let messageId = data.result?.message_id;
  // If the post exceeds Telegram's 1024-char photo caption limit, send the full text right underneath.
  if (trimmedText && !fitsInCaption) {
    messageId = await sendChannelText(creds.botToken, creds.channelHandle, trimmedText);
  }

  return { channelHandle: creds.channelHandle, telegramMessageId: messageId };
}
