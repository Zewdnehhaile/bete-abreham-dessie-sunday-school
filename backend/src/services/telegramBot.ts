import crypto from 'crypto';
import {
  Bot,
  InlineKeyboardButton,
  InputFile,
  KeyboardButton,
  Message,
  ReplyKeyboardMarkup,
  Update,
} from 'node-telegram-bot-api/node';
import { DEPARTMENTS, DepartmentCode, StudentEditableFields, StudentRecord } from '../types.js';
import { MAX_PHOTO_BYTES } from '../utils/crypto.js';
import {
  BotWizardSession,
  createStudent,
  createSupportTicket,
  DuplicateStudentError,
  findAdminByTelegramId,
  findRecentDuplicateTicket,
  findStudentByVerifiedPhone,
  findStudentsByTelegramId,
  getBotSession,
  getPublicSiteConfig,
  listAlumniMemories,
  listAttendance,
  listLessons,
  listStudents,
  saveBotSession,
  savePortalCode,
  updateStudent,
} from './datastore.js';
import { compressPhotoBufferToDataUrl, generateStudentIdCardPng } from './idCardGenerator.js';

export type TelegramBotMode = 'webhook' | 'polling' | 'paused_webhook_active' | 'inactive';

let botInstance: Bot | null = null;
let botStarted = false;
let webhookActive = false;
let pausedForWebhook = false;
let botMode: TelegramBotMode = 'inactive';
let pollingRetryTimer: NodeJS.Timeout | null = null;
let lastHealthHealCheck = 0;
const inFlightRegistrations = new Set<string>();
const processedMediaGroups = new Set<string>();
const processedWebhookUpdates = new Map<number, number>();

const VALID_DEPARTMENTS: DepartmentCode[] = ['EDU', 'MEZ', 'ABN', 'ART', 'DIS', 'FAM', 'GEN'];

const EDITABLE_FIELD_KEYS: Array<{ key: keyof StudentEditableFields; am: string; en: string }> = [
  { key: 'fullName', am: 'ሙሉ ስም', en: 'Full Name' },
  { key: 'baptismalName', am: 'የክርስትና ስም', en: 'Baptismal Name' },
  { key: 'gender', am: 'ጾታ', en: 'Gender' },
  { key: 'age', am: 'ዕድሜ', en: 'Age' },
  { key: 'educationLevel', am: 'የትምህርት ደረጃ', en: 'Education Level' },
  { key: 'phone', am: 'ስልክ ቁጥር', en: 'Verified Phone' },
  { key: 'department', am: 'ክፍል', en: 'Department' },
  { key: 'occupation', am: 'ሥራ', en: 'Occupation' },
  { key: 'emergencyContact', am: 'የአደጋ ጊዜ ተጠሪ', en: 'Emergency Contact' },
  { key: 'photoDataUrl', am: 'ፎቶ', en: 'Student Photo' },
];

const MENU_LABELS = {
  REGISTER: { am: '📝 የተማሪ ምዝገባ', en: '📝 Student Registration' },
  STATUS: { am: '🔍 የምዝገባ ሁኔታ', en: '🔍 Registration Status' },
  IDCARD: { am: '👤 የኔ መታወቂያና QR', en: '👤 My ID Card & QR' },
  ATTENDANCE: { am: '📊 የመገኘት ታሪክ', en: '📊 Attendance History' },
  SCHEDULE: { am: '📅 የትምህርት መርሐ ግብር', en: '📅 Class Schedule' },
  LEAVE: { am: '✉️ የፈቃድ መጠየቂያ', en: '✉️ Leave Request' },
  EDIT: { am: '✏️ መረጃ አስተካክል', en: '✏️ Edit Profile' },
  SUPPORT: { am: '💬 ድጋፍና እርዳታ', en: '💬 Support & Help' },
  PORTAL_CODE: { am: '🔐 የወላጅ ፖርታል ኮድ', en: '🔐 Parent Portal Code' },
  TOGGLE_LANG: { am: '🌐 English', en: '🌐 አማርኛ' },
  ADMIN_STATS: { am: '🛡️ አስተዳዳሪ', en: '🛡️ Staff Summary' },
  CANCEL: { am: '❌ ሰርዝ / ወደ ማውጫ ተመለስ', en: '❌ Cancel / Main Menu' },
} as const;

type MenuActionKey = keyof typeof MENU_LABELS;

function matchMenuAction(text: string): MenuActionKey | null {
  const normalized = text.trim();
  for (const key of Object.keys(MENU_LABELS) as MenuActionKey[]) {
    const pair = MENU_LABELS[key];
    if (normalized === pair.am || normalized === pair.en) {
      return key;
    }
  }
  return null;
}

function getWebhookBaseUrl(): string {
  const raw = (process.env.TELEGRAM_WEBHOOK_URL || process.env.RENDER_EXTERNAL_URL || '')
    .trim()
    .replace(/\/+$/, '');
  return raw.startsWith('https://') ? raw : '';
}

function getWebhookSecretToken(botToken: string): string {
  return crypto
    .createHmac('sha256', botToken)
    .update('bete-abreham-telegram-webhook-v1')
    .digest('hex')
    .slice(0, 48);
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getTelegramBotMode(): TelegramBotMode {
  if (!botInstance) return 'inactive';
  if (webhookActive) return 'webhook';
  if (botMode === 'paused_webhook_active') return 'paused_webhook_active';
  return botInstance.isRunning() ? 'polling' : 'inactive';
}

export function isTelegramBotActive(): boolean {
  if (!botInstance) return false;
  return webhookActive || botInstance.isRunning();
}

export async function handleTelegramWebhookRequest(
  secretHeader: string | undefined,
  update: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botInstance || !token) {
    return { status: 503, body: { ok: false, error: 'Telegram bot is not initialized.' } };
  }

  const expectedSecret = getWebhookSecretToken(token);
  if (!secretHeader || !timingSafeCompare(secretHeader, expectedSecret)) {
    return { status: 401, body: { ok: false, error: 'Invalid Telegram webhook secret.' } };
  }

  if (!update || typeof update !== 'object' || typeof (update as Update).update_id !== 'number') {
    return { status: 400, body: { ok: false, error: 'Invalid Telegram update payload.' } };
  }

  const typedUpdate = update as Update;
  const now = Date.now();
  const seenAt = processedWebhookUpdates.get(typedUpdate.update_id);
  if (seenAt && now - seenAt < 5 * 60_000) {
    return { status: 200, body: { ok: true, deduplicated: true } };
  }

  processedWebhookUpdates.set(typedUpdate.update_id, now);
  if (processedWebhookUpdates.size > 500) {
    for (const [id, ts] of processedWebhookUpdates.entries()) {
      if (now - ts >= 5 * 60_000) processedWebhookUpdates.delete(id);
    }
  }

  void botInstance.handleUpdate(typedUpdate).catch((err) => {
    console.error('[telegram] webhook handleUpdate error:', (err as Error).message);
  });

  return { status: 200, body: { ok: true } };
}

export async function sendTelegramMessage(
  chatId: string | number,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  if (!botInstance) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN is not configured on the server.' };
  }
  try {
    await botInstance.api.sendMessage({ chat_id: chatId, text });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

function t(lang: 'am' | 'en', am: string, en: string): string {
  return lang === 'am' ? am : en;
}

function mainReplyMarkup(lang: 'am' | 'en', isAdmin: boolean): ReplyKeyboardMarkup {
  const rows: KeyboardButton[][] = [
    [
      { text: t(lang, MENU_LABELS.REGISTER.am, MENU_LABELS.REGISTER.en) },
      { text: t(lang, MENU_LABELS.STATUS.am, MENU_LABELS.STATUS.en) },
    ],
    [
      { text: t(lang, MENU_LABELS.IDCARD.am, MENU_LABELS.IDCARD.en) },
      { text: t(lang, MENU_LABELS.ATTENDANCE.am, MENU_LABELS.ATTENDANCE.en) },
    ],
    [
      { text: t(lang, MENU_LABELS.SCHEDULE.am, MENU_LABELS.SCHEDULE.en) },
      { text: t(lang, MENU_LABELS.LEAVE.am, MENU_LABELS.LEAVE.en) },
    ],
    [
      { text: t(lang, MENU_LABELS.EDIT.am, MENU_LABELS.EDIT.en) },
      { text: t(lang, MENU_LABELS.SUPPORT.am, MENU_LABELS.SUPPORT.en) },
    ],
    isAdmin
      ? [
          { text: t(lang, MENU_LABELS.PORTAL_CODE.am, MENU_LABELS.PORTAL_CODE.en) },
          { text: t(lang, MENU_LABELS.ADMIN_STATS.am, MENU_LABELS.ADMIN_STATS.en) },
          { text: t(lang, MENU_LABELS.TOGGLE_LANG.am, MENU_LABELS.TOGGLE_LANG.en) },
        ]
      : [
          { text: t(lang, MENU_LABELS.PORTAL_CODE.am, MENU_LABELS.PORTAL_CODE.en) },
          { text: t(lang, MENU_LABELS.TOGGLE_LANG.am, MENU_LABELS.TOGGLE_LANG.en) },
        ],
  ];

  return {
    keyboard: rows,
    resize_keyboard: true,
    is_persistent: true,
    input_field_placeholder: t(lang, 'ከታች ካለው ማውጫ አገልግሎት ይምረጡ...', 'Choose an action from the bottom menu...'),
  };
}

function cancelOnlyReplyMarkup(lang: 'am' | 'en'): ReplyKeyboardMarkup {
  return {
    keyboard: [[{ text: t(lang, MENU_LABELS.CANCEL.am, MENU_LABELS.CANCEL.en) }]],
    resize_keyboard: true,
    is_persistent: true,
  };
}

async function clearStaleBotDescriptions(bot: Bot): Promise<void> {
  try {
    for (const lang of ['', 'am', 'en']) {
      await bot.api
        .setMyDescription({
          description:
            lang === 'am'
              ? 'የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት — የውስጥ አባላት ምዝገባ፣ መታወቂያ እና አገልግሎት ቦት። ለመጀመር /start ይጫኑ።'
              : 'Dessie Debre Betel Cathedral Bete Abreham Sunday School — Internal Member Registration, ID Card & Office Services Bot. Tap START (/start) to begin.',
          language_code: lang || undefined,
        })
        .catch(() => undefined);

      await bot.api
        .setMyShortDescription({
          short_description:
            lang === 'am'
              ? 'የቤተ አብርሃም ሰንበት ት/ቤት የውስጥ አባላት ምዝገባና መታወቂያ ቦት'
              : 'Bete Abreham Sunday School Internal Member & ID Bot',
          language_code: lang || undefined,
        })
        .catch(() => undefined);

      // Remove slash-command list so no "Menu" pill button appears on the left side
      await bot.api
        .deleteMyCommands({
          language_code: lang || undefined,
        })
        .catch(() => undefined);
    }

    await bot.api
      .setChatMenuButton({
        menu_button: { type: 'default' },
      })
      .catch(() => undefined);
  } catch (err) {
    console.warn('[telegram] Startup description cleanup warning:', (err as Error).message);
  }
}

async function getOrInitSession(chatId: string): Promise<BotWizardSession> {
  const existing = await getBotSession(chatId);
  if (existing) return existing;
  const fresh: BotWizardSession = {
    chatId,
    lang: 'am',
    flow: 'idle',
    step: 0,
    data: {},
    updatedAt: new Date().toISOString(),
  };
  await saveBotSession(fresh);
  return fresh;
}

async function resetSessionToIdle(session: BotWizardSession): Promise<BotWizardSession> {
  session.flow = 'idle';
  session.step = 0;
  session.data = {};
  delete session.editStudentId;
  delete session.editField;
  session.updatedAt = new Date().toISOString();
  await saveBotSession(session);
  return session;
}

function departmentInlineKeyboard(prefix: string, lang: 'am' | 'en'): InlineKeyboardButton[][] {
  return DEPARTMENTS.map((d) => [
    {
      text: `${d.code} — ${lang === 'am' ? d.nameAm : d.nameEn}`,
      callback_data: `${prefix}:${d.code}`,
    },
  ]);
}

async function resolveVerifiedStudents(telegramId: string): Promise<StudentRecord[]> {
  return await findStudentsByTelegramId(telegramId);
}

async function downloadAndCompressTelegramPhoto(
  bot: Bot,
  msg: Message
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return { ok: false, error: 'Bot token missing' };

  let fileId: string | undefined;
  let fileSize = 0;

  if (msg.photo && msg.photo.length > 0) {
    const largest = msg.photo[msg.photo.length - 1];
    fileId = largest.file_id;
    fileSize = largest.file_size || 0;
  } else if (msg.document && msg.document.mime_type?.startsWith('image/')) {
    fileId = msg.document.file_id;
    fileSize = msg.document.file_size || 0;
  }

  if (!fileId) {
    return { ok: false, error: 'NO_PHOTO' };
  }
  if (fileSize > MAX_PHOTO_BYTES) {
    return { ok: false, error: 'TOO_LARGE' };
  }

  try {
    const fileInfo = await bot.api.getFile({ file_id: fileId });
    if ((fileInfo.file_size || 0) > MAX_PHOTO_BYTES) {
      return { ok: false, error: 'TOO_LARGE' };
    }
    const url = `https://api.telegram.org/file/bot${token}/${fileInfo.file_path}`;
    const res = await fetch(url);
    if (!res.ok) return { ok: false, error: 'DOWNLOAD_FAILED' };
    const arrayBuf = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.byteLength > MAX_PHOTO_BYTES) {
      return { ok: false, error: 'TOO_LARGE' };
    }
    const dataUrl = await compressPhotoBufferToDataUrl(buf);
    return { ok: true, dataUrl };
  } catch {
    return { ok: false, error: 'PROCESS_FAILED' };
  }
}

export function startTelegramBot(): void {
  if (botStarted) return;
  botStarted = true;

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    console.warn('[telegram] TELEGRAM_BOT_TOKEN is not set. Telegram bot is paused until configured.');
    return;
  }

  const bot = new Bot(token);
  botInstance = bot;

  clearStaleBotDescriptions(bot);

  const getIsAdmin = async (telegramId: string): Promise<boolean> => {
    const adminUser = await findAdminByTelegramId(telegramId);
    return Boolean(adminUser);
  };

  const sendMainMenu = async (chatId: number, telegramId: string, lang: 'am' | 'en') => {
    const adminUser = await findAdminByTelegramId(telegramId);
    const adminBanner = adminUser
      ? t(
          lang,
          `\n\n🛡️ የተረጋገጠ አስተዳዳሪ: ${adminUser.fullName} (${adminUser.role})`,
          `\n\n🛡️ Verified Staff: ${adminUser.fullName} (${adminUser.role})`
        )
      : '';

    const text = t(
      lang,
      `ሰላም! ወደ የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት የውስጥ አባላት አገልግሎት ቦት እንኳን በደህና መጡ።\nከታች ካለው ቋሚ ማውጫ (Menu Bar) የሚፈልጉትን አገልግሎት ይምረጡ፦${adminBanner}`,
      `Welcome to Dessie Debre Betel Cathedral — Bete Abreham Sunday School Internal Member Services Bot.\nSelect an option from the persistent bottom menu bar:${adminBanner}`
    );

    await bot.api.sendMessage({
      chat_id: chatId,
      text,
      reply_markup: mainReplyMarkup(lang, Boolean(adminUser)),
    });
  };

  const promptRegistrationStep = async (chatId: number, session: BotWizardSession) => {
    const l = session.lang;
    switch (session.step) {
      case 1:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '📝 የሰንበት ት/ቤት የውስጥ አባላት ምዝገባ\n1/10 — ሙሉ ስምዎን (ከነአያት) ያስገቡ፦',
            '📝 Sunday School Internal Member Registration\n1/10 — Enter your Full Name:'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 2:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(l, '2/10 — የክርስትና ስምዎን ያስገቡ፦', '2/10 — Enter your Baptismal Name:'),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 3:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(l, '3/10 — ጾታ ይምረጡ፦', '3/10 — Select Gender:'),
          reply_markup: {
            inline_keyboard: [
              [
                { text: t(l, 'ወንድ (Male)', 'Male'), callback_data: 'reg_gender:Male' },
                { text: t(l, 'ሴት (Female)', 'Female'), callback_data: 'reg_gender:Female' },
              ],
            ],
          },
        });
        break;
      case 4:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(l, '4/10 — ዕድሜዎን በቁጥር ያስገቡ (4–99)፦', '4/10 — Enter your Age (4–99):'),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 5:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(l, '5/10 — የትምህርት ደረጃዎን ያስገቡ (ለምሳሌ 8ኛ ክፍል፣ ዲግሪ)፦', '5/10 — Enter your Education Level:'),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 6:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '6/10 — የተረጋገጠ ስልክ ቁጥርዎን ከታች ያለውን ቁልፍ በመጫን ያጋሩ (በጽሑፍ መጻፍ አይቻልም)፦',
            '6/10 — Tap the button below to share your verified Telegram phone number (typed numbers are not accepted):'
          ),
          reply_markup: {
            keyboard: [
              [{ text: t(l, '📱 ስልክ ቁጥሬን አጋራ / Share Contact', '📱 Share Verified Phone'), request_contact: true }],
              [{ text: t(l, MENU_LABELS.CANCEL.am, MENU_LABELS.CANCEL.en) }],
            ],
            resize_keyboard: true,
            is_persistent: true,
          },
        });
        break;
      case 7:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(l, '7/10 — የሚማሩበትን / የሚያገለግሉበትን ክፍል ይምረጡ፦', '7/10 — Choose your Department:'),
          reply_markup: { inline_keyboard: departmentInlineKeyboard('reg_dept', l) },
        });
        break;
      case 8:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '8/10 — ሥራ / የሙያ ሁኔታ ያስገቡ (ለምሳሌ ተማሪ፣ መምህር፣ ነጋዴ)፦',
            '8/10 — Enter your Occupation (e.g., Student, Teacher):'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 9:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '9/10 — የአደጋ ጊዜ ተጠሪ ስም እና ስልክ ቁጥር ያስገቡ፦',
            '9/10 — Enter Emergency Contact Name & Phone Number:'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 10:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '10/10 — የመታወቂያ ፎቶዎን ይላኩ (ግዴታ ነው፣ ከ5 MB ያልበለጠ JPG/PNG)፦',
            '10/10 — Send your Student ID Photo (MANDATORY, <= 5 MB JPG/PNG):'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
    }
  };

  const handleVerifiedAction = async (
    chatId: number,
    telegramId: string,
    action: 'status' | 'idcard' | 'edit' | 'portal_code' | 'attendance',
    lang: 'am' | 'en'
  ) => {
    const isAdmin = await getIsAdmin(telegramId);
    const matches = await resolveVerifiedStudents(telegramId);
    if (matches.length === 0) {
      const session = await getOrInitSession(String(chatId));
      session.flow = action === 'idcard' ? 'card_verify' : 'status_verify';
      session.step = 1;
      session.data = { pendingAction: action };
      await saveBotSession(session);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          lang,
          'የቴሌግራም መለያዎ ከተመዘገበ አባል ጋር አልተገናኘም። እባክዎ ማንነትዎን ለማረጋገጥ ስልክዎን በቁልፉ ያጋሩ (በጽሑፍ መፈለግ ለደህንነት ሲባል ተከልክሏል)፦',
          'Your Telegram ID is not yet linked to a student record. For privacy, plain-text phone lookup is disabled. Please tap the button below to verify ownership via Telegram Contact:'
        ),
        reply_markup: {
          keyboard: [
            [{ text: t(lang, '📱 ስልኬን አረጋግጥ / Verify My Phone', '📱 Verify My Phone'), request_contact: true }],
            [{ text: t(lang, MENU_LABELS.CANCEL.am, MENU_LABELS.CANCEL.en) }],
          ],
          resize_keyboard: true,
          is_persistent: true,
        },
      });
      return;
    }

    const student = matches[0];
    if (action === 'status') {
      const dept = DEPARTMENTS.find((d) => d.code === student.department);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          lang,
          `🔍 የምዝገባ ሁኔታ\nስም: ${student.fullName}\nመለያ ቁጥር: ${student.idNumber}\nክፍል: ${dept?.nameAm || student.department}\nሁኔታ: ${student.status.toUpperCase()}\nየለውጥ ጥያቄ: ${student.editStatus === 'pending' ? 'በመጠባበቅ ላይ (Pending)' : 'የለም'}`,
          `🔍 Registration Status\nName: ${student.fullName}\nID Number: ${student.idNumber}\nDepartment: ${dept?.nameEn || student.department}\nStatus: ${student.status.toUpperCase()}\nEdit Request: ${student.editStatus === 'pending' ? 'Pending Approval' : 'None'}`
        ),
        reply_markup: mainReplyMarkup(lang, isAdmin),
      });
      return;
    }

    if (action === 'attendance') {
      const records = await listAttendance({ studentId: student.id });
      if (records.length === 0) {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            lang,
            `📊 የመገኘት ታሪክ — ${student.fullName} (${student.idNumber})\n\nእስካሁን የተመዘገበ የመገኘት ታሪክ የለም። በሰንበት ት/ቤት ሲገኙ የQR መታወቂያዎን ያስነብቡ።`,
            `📊 Attendance History — ${student.fullName} (${student.idNumber})\n\nNo attendance check-ins recorded yet. Present your ID Card QR code at assembly.`
          ),
          reply_markup: mainReplyMarkup(lang, isAdmin),
        });
        return;
      }
      const recentLines = records
        .slice(0, 12)
        .map((r, idx) => `${idx + 1}. ${r.date} — ${r.sessionLabel} (${r.method.toUpperCase()})`)
        .join('\n');
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          lang,
          `📊 የመገኘት ታሪክ — ${student.fullName} (${student.idNumber})\nጠቅላላ የተገኙበት ቀናት: ${records.length}\n\nየቅርብ ጊዜ መገኘት፦\n${recentLines}`,
          `📊 Attendance History — ${student.fullName} (${student.idNumber})\nTotal Check-ins: ${records.length}\n\nRecent Sessions:\n${recentLines}`
        ),
        reply_markup: mainReplyMarkup(lang, isAdmin),
      });
      return;
    }

    if (action === 'idcard') {
      if (student.status !== 'approved') {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            lang,
            `መታወቂያዎ ገና አልጸደቀም (ሁኔታ: ${student.status})። አስተዳዳሪዎች ሲያጸድቁት ማውረድ ይችላሉ።`,
            `Your registration status is "${student.status}". PNG ID Cards with QR are issued once approved by Sunday School admins.`
          ),
          reply_markup: mainReplyMarkup(lang, isAdmin),
        });
        return;
      }
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(lang, '👤 የመታወቂያ ካርድና QR በማዘጋጀት ላይ...', '👤 Generating your PNG ID Card & QR...'),
        reply_markup: mainReplyMarkup(lang, isAdmin),
      });
      const pngBuffer = await generateStudentIdCardPng(student, 'combined');
      await bot.api.sendPhoto({
        chat_id: chatId,
        photo: new InputFile(new Uint8Array(pngBuffer), {
          filename: `${student.idNumber}.png`,
          contentType: 'image/png',
        }),
        caption: `${student.fullName} · ${student.idNumber}`,
        reply_markup: mainReplyMarkup(lang, isAdmin),
      });
      return;
    }

    if (action === 'portal_code') {
      if (student.status !== 'approved') {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            lang,
            'የወላጅ/ተማሪ ፖርታል ኮድ የሚሰጠው ምዝገባዎ ከጸደቀ በኋላ ነው።',
            'Portal verification codes are available once your student registration is approved.'
          ),
          reply_markup: mainReplyMarkup(lang, isAdmin),
        });
        return;
      }
      const code = String(crypto.randomInt(100000, 999999));
      await savePortalCode({
        code,
        telegramId,
        telegramUsername: student.telegramUsername,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          lang,
          `🔐 የወላጅ ፖርታል የአንድ ጊዜ ኮድ (ለ5 ደቂቃ ያገለግላል)፦\n\n${code}\n\nይህን ኮድ ለማንም አያጋሩ።`,
          `🔐 One-Time Parent Portal Login Code (valid 5 minutes):\n\n${code}\n\nKeep this code private.`
        ),
        reply_markup: mainReplyMarkup(lang, isAdmin),
      });
      return;
    }

    if (action === 'edit') {
      const keyboard: InlineKeyboardButton[][] = [];
      for (let i = 0; i < EDITABLE_FIELD_KEYS.length; i += 2) {
        const pair = EDITABLE_FIELD_KEYS.slice(i, i + 2).map((f) => ({
          text: lang === 'am' ? f.am : f.en,
          callback_data: `edit_field:${student.id}:${f.key}`,
        }));
        keyboard.push(pair);
      }
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          lang,
          `✏️ የትኛውን መረጃ ማስተካከል ይፈልጋሉ? (ሁሉም ለውጦች የአስተዳዳሪ ማረጋገጫ ያስፈልጋቸዋል)`,
          `✏️ Choose a field to edit for ${student.fullName} (requires Admin approval):`
        ),
        reply_markup: { inline_keyboard: keyboard },
      });
    }
  };

  const handleScheduleAndLessons = async (chatId: number, telegramId: string, lang: 'am' | 'en') => {
    const [isAdmin, matches, config] = await Promise.all([
      getIsAdmin(telegramId),
      resolveVerifiedStudents(telegramId),
      getPublicSiteConfig(),
    ]);
    const student = matches[0];
    const deptCode = student?.department;
    const [lessons] = await Promise.all([listLessons(deptCode)]);

    const scheduleRows = deptCode
      ? config.departmentSchedules.filter((s) => s.code === deptCode)
      : config.departmentSchedules;

    const scheduleText = scheduleRows
      .map((sch) => {
        const deptMeta = DEPARTMENTS.find((d) => d.code === sch.code);
        const title = lang === 'am' ? deptMeta?.nameAm || sch.code : deptMeta?.nameEn || sch.code;
        const when = lang === 'am' ? sch.scheduleAm : sch.scheduleEn;
        const hall = lang === 'am' ? sch.hallAm : sch.hallEn;
        return `• ${title} (${sch.code})\n  🕒 ${when}\n  📍 ${hall}`;
      })
      .join('\n\n');

    const lessonText =
      lessons.length > 0
        ? lessons
            .slice(0, 5)
            .map((l, idx) => `${idx + 1}. ${lang === 'am' ? l.titleAm : l.titleEn}\n   ${l.contentUrlOrBody}`)
            .join('\n')
        : t(lang, 'ለጊዜው የተለጠፈ አዲስ ትምህርት የለም።', 'No lessons posted yet.');

    await bot.api.sendMessage({
      chat_id: chatId,
      text: t(
        lang,
        `📅 የትምህርት መርሐ ግብር\n\n${scheduleText}\n\n📚 የቅርብ ጊዜ ትምህርቶች፦\n${lessonText}`,
        `📅 Class Schedule & Lessons\n\n${scheduleText}\n\n📚 Recent Lessons:\n${lessonText}`
      ),
      reply_markup: mainReplyMarkup(lang, isAdmin),
    });
  };

  const handleMenuAction = async (
    actionKey: MenuActionKey,
    chatId: number,
    telegramId: string,
    username: string,
    session: BotWizardSession
  ) => {
    const isAdmin = await getIsAdmin(telegramId);

    if (actionKey === 'CANCEL') {
      await resetSessionToIdle(session);
      await sendMainMenu(chatId, telegramId, session.lang);
      return;
    }

    if (actionKey === 'TOGGLE_LANG') {
      session.lang = session.lang === 'am' ? 'en' : 'am';
      await resetSessionToIdle(session);
      await sendMainMenu(chatId, telegramId, session.lang);
      return;
    }

    if (actionKey === 'REGISTER') {
      const existingOwned = await findStudentsByTelegramId(telegramId);
      if (existingOwned.length > 0) {
        await resetSessionToIdle(session);
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            session.lang,
            `ℹ️ በዚህ የቴሌግራም መለያ ቀደም ሲል የተመዘገበ መረጃ አለ (${existingOwned[0].idNumber})። ሁለት ጊዜ መመዝገብ አይቻልም፤ ለማስተካከል ከታች "✏️ መረጃ አስተካክል" ይምረጡ።`,
            `ℹ️ You are already registered with this Telegram account (${existingOwned[0].idNumber}). Duplicate registrations are not allowed — tap "✏️ Edit Profile" below if you need changes.`
          ),
          reply_markup: mainReplyMarkup(session.lang, isAdmin),
        });
        return;
      }

      session.flow = 'register';
      session.step = 1;
      session.data = { telegramUsername: username };
      delete session.editStudentId;
      delete session.editField;
      session.updatedAt = new Date().toISOString();
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
      return;
    }

    if (actionKey === 'STATUS') {
      await resetSessionToIdle(session);
      await handleVerifiedAction(chatId, telegramId, 'status', session.lang);
      return;
    }

    if (actionKey === 'IDCARD') {
      await resetSessionToIdle(session);
      await handleVerifiedAction(chatId, telegramId, 'idcard', session.lang);
      return;
    }

    if (actionKey === 'ATTENDANCE') {
      await resetSessionToIdle(session);
      await handleVerifiedAction(chatId, telegramId, 'attendance', session.lang);
      return;
    }

    if (actionKey === 'SCHEDULE') {
      await resetSessionToIdle(session);
      await handleScheduleAndLessons(chatId, telegramId, session.lang);
      return;
    }

    if (actionKey === 'EDIT') {
      await resetSessionToIdle(session);
      await handleVerifiedAction(chatId, telegramId, 'edit', session.lang);
      return;
    }

    if (actionKey === 'PORTAL_CODE') {
      await resetSessionToIdle(session);
      await handleVerifiedAction(chatId, telegramId, 'portal_code', session.lang);
      return;
    }

    if (actionKey === 'LEAVE') {
      session.flow = 'support';
      session.step = 1;
      session.data = { supportType: 'leave' };
      delete session.editStudentId;
      delete session.editField;
      session.updatedAt = new Date().toISOString();
      await saveBotSession(session);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          session.lang,
          '✉️ የፈቃድ መጠየቂያ\nእባክዎ የሚቀሩበትን ቀን እና ምክንያት በዝርዝር ይጻፉ (ለመምህራን/ጽ/ቤት ይላካል)፦',
          '✉️ Leave Request\nWrite the date(s) and reason for your Sunday School absence:'
        ),
        reply_markup: cancelOnlyReplyMarkup(session.lang),
      });
      return;
    }

    if (actionKey === 'SUPPORT') {
      session.flow = 'support';
      session.step = 1;
      session.data = { supportType: 'inquiry' };
      delete session.editStudentId;
      delete session.editField;
      session.updatedAt = new Date().toISOString();
      await saveBotSession(session);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          session.lang,
          '💬 ድጋፍና እርዳታ\nጥያቄዎን ወይም አስተያየትዎን ይጻፉ፤ የሰንበት ት/ቤቱ ጽ/ቤት በዚሁ ቦት ምላሽ ይልክልዎታል፦',
          '💬 Support & Help\nWrite your question or support message for the Sunday School office; replies will arrive right here:'
        ),
        reply_markup: cancelOnlyReplyMarkup(session.lang),
      });
      return;
    }

    if (actionKey === 'ADMIN_STATS') {
      await resetSessionToIdle(session);
      const adminUser = await findAdminByTelegramId(telegramId);
      if (!adminUser) {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, 'ይህ አገልግሎት ለአስተዳዳሪዎች ብቻ ነው።', 'This command is restricted to verified staff.'),
          reply_markup: mainReplyMarkup(session.lang, false),
        });
        return;
      }
      const [students, alumni] = await Promise.all([listStudents(), listAlumniMemories(false)]);
      const pendingReg = students.filter((s) => s.status === 'pending').length;
      const pendingEdits = students.filter((s) => s.editStatus === 'pending').length;
      const approved = students.filter((s) => s.status === 'approved').length;
      const pendingAlumni = alumni.filter((a) => a.status === 'pending').length;
      await bot.api.sendMessage({
        chat_id: chatId,
        text: `🛡️ Staff Summary (${adminUser.fullName})\n• Approved Members: ${approved}\n• Pending Registrations: ${pendingReg}\n• Pending Profile Edits: ${pendingEdits}\n• Pending Alumni Memories: ${pendingAlumni}`,
        reply_markup: mainReplyMarkup(session.lang, isAdmin),
      });
    }
  };

  bot.on('callback_query', async (ctx) => {
    const query = ctx.callbackQuery;
    if (!query) return;
    const chatId = query.message?.chat.id;
    const telegramId = String(query.from.id);
    const data = query.data || '';
    if (!chatId) return;

    await ctx.answerCallbackQuery().catch(() => undefined);
    try {
      const session = await getOrInitSession(String(chatId));

    if (data === 'menu:toggle_lang') {
      await handleMenuAction('TOGGLE_LANG', chatId, telegramId, query.from.username || '', session);
      return;
    }
    if (data === 'menu:register') {
      await handleMenuAction('REGISTER', chatId, telegramId, query.from.username || '', session);
      return;
    }
    if (data === 'menu:status') {
      await handleMenuAction('STATUS', chatId, telegramId, query.from.username || '', session);
      return;
    }
    if (data === 'menu:idcard') {
      await handleMenuAction('IDCARD', chatId, telegramId, query.from.username || '', session);
      return;
    }
    if (data === 'menu:edit') {
      await handleMenuAction('EDIT', chatId, telegramId, query.from.username || '', session);
      return;
    }
    if (data === 'menu:portal_code') {
      await handleMenuAction('PORTAL_CODE', chatId, telegramId, query.from.username || '', session);
      return;
    }
    if (data === 'menu:support') {
      await handleMenuAction('SUPPORT', chatId, telegramId, query.from.username || '', session);
      return;
    }
    if (data === 'menu:admin_stats') {
      await handleMenuAction('ADMIN_STATS', chatId, telegramId, query.from.username || '', session);
      return;
    }

    if (data.startsWith('reg_gender:') && session.flow === 'register' && session.step === 3) {
      const gender = data.split(':')[1] === 'Female' ? 'Female' : 'Male';
      session.data.gender = gender;
      session.step = 4;
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
      return;
    }

    if (data.startsWith('reg_dept:') && session.flow === 'register' && session.step === 7) {
      const dept = data.split(':')[1] as DepartmentCode;
      if (!VALID_DEPARTMENTS.includes(dept)) return;
      session.data.department = dept;
      session.step = 8;
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
      return;
    }

    if (data.startsWith('edit_field:')) {
      const [, studentId, fieldKey] = data.split(':');
      const matches = await resolveVerifiedStudents(telegramId);
      const owned = matches.find((m) => m.id === studentId);
      if (!owned) return;

      session.flow = 'edit';
      session.step = 1;
      session.editStudentId = studentId;
      session.editField = fieldKey;
      await saveBotSession(session);

      if (fieldKey === 'gender') {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, 'አዲሱን ጾታ ይምረጡ፦', 'Select new Gender:'),
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Male / ወንድ', callback_data: 'edit_gender:Male' },
                { text: 'Female / ሴት', callback_data: 'edit_gender:Female' },
              ],
            ],
          },
        });
      } else if (fieldKey === 'department') {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, 'አዲሱን ክፍል ይምረጡ፦', 'Select new Department:'),
          reply_markup: { inline_keyboard: departmentInlineKeyboard('edit_dept', session.lang) },
        });
      } else if (fieldKey === 'phone') {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, 'አዲሱን ስልክ ቁጥርዎን በቁልፉ ያጋሩ፦', 'Share your new verified phone via Telegram Contact button:'),
          reply_markup: {
            keyboard: [
              [{ text: t(session.lang, '📱 ስልክ አጋራ', '📱 Share Contact'), request_contact: true }],
              [{ text: t(session.lang, MENU_LABELS.CANCEL.am, MENU_LABELS.CANCEL.en) }],
            ],
            resize_keyboard: true,
            is_persistent: true,
          },
        });
      } else if (fieldKey === 'photoDataUrl') {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, 'አዲሱን ፎቶዎን ይላኩ (<= 5 MB)፦', 'Send your new photo (<= 5 MB):'),
          reply_markup: cancelOnlyReplyMarkup(session.lang),
        });
      } else {
        const meta = EDITABLE_FIELD_KEYS.find((f) => f.key === fieldKey);
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, `አዲሱን ${meta?.am || fieldKey} ያስገቡ፦`, `Enter new value for ${meta?.en || fieldKey}:`),
          reply_markup: cancelOnlyReplyMarkup(session.lang),
        });
      }
      return;
    }

    if (data.startsWith('edit_gender:') && session.flow === 'edit' && session.editStudentId) {
      const gender = data.split(':')[1] === 'Female' ? 'Female' : 'Male';
      const isAdmin = await getIsAdmin(telegramId);
      await queueStudentPendingEdit(chatId, session, { gender }, bot, isAdmin);
      return;
    }

    if (data.startsWith('edit_dept:') && session.flow === 'edit' && session.editStudentId) {
      const dept = data.split(':')[1] as DepartmentCode;
      if (!VALID_DEPARTMENTS.includes(dept)) return;
      const isAdmin = await getIsAdmin(telegramId);
      await queueStudentPendingEdit(chatId, session, { department: dept }, bot, isAdmin);
    }
    } catch (err) {
      console.error('[telegram] callback_query error:', (err as Error).message);
    }
  });

  bot.on('message', async (ctx) => {
    const msg = ctx.message;
    if (!msg) return;
    const chatId = msg.chat.id;
    const telegramId = String(msg.from?.id || '');
    const username = msg.from?.username || '';
    const text = (msg.text || '').trim();
    if (!telegramId) return;

    try {
    const session = await getOrInitSession(String(chatId));
    const isAdmin = await getIsAdmin(telegramId);

    // Slash commands always override any active step
    if (text === '/start' || text === '/menu' || text === '/cancel') {
      await resetSessionToIdle(session);
      await sendMainMenu(chatId, telegramId, session.lang);
      return;
    }
    if (text === '/lang') {
      await handleMenuAction('TOGGLE_LANG', chatId, telegramId, username, session);
      return;
    }
    if (text === '/register') {
      await handleMenuAction('REGISTER', chatId, telegramId, username, session);
      return;
    }
    if (text === '/status') {
      await handleMenuAction('STATUS', chatId, telegramId, username, session);
      return;
    }
    if (text === '/idcard') {
      await handleMenuAction('IDCARD', chatId, telegramId, username, session);
      return;
    }
    if (text === '/edit') {
      await handleMenuAction('EDIT', chatId, telegramId, username, session);
      return;
    }
    if (text === '/portal_code') {
      await handleMenuAction('PORTAL_CODE', chatId, telegramId, username, session);
      return;
    }
    if (text === '/attendance') {
      await handleMenuAction('ATTENDANCE', chatId, telegramId, username, session);
      return;
    }
    if (text === '/schedule') {
      await handleMenuAction('SCHEDULE', chatId, telegramId, username, session);
      return;
    }
    if (text === '/leave') {
      await handleMenuAction('LEAVE', chatId, telegramId, username, session);
      return;
    }
    if (text === '/support') {
      await handleMenuAction('SUPPORT', chatId, telegramId, username, session);
      return;
    }
    if (text === '/admin_stats') {
      await handleMenuAction('ADMIN_STATS', chatId, telegramId, username, session);
      return;
    }

    // Bottom persistent Menu Bar buttons always work cleanly from any state
    const menuAction = text ? matchMenuAction(text) : null;
    if (menuAction) {
      await handleMenuAction(menuAction, chatId, telegramId, username, session);
      return;
    }

    // Handle native Telegram Contact verification
    if (msg.contact) {
      if (String(msg.contact.user_id || '') !== telegramId) {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            session.lang,
            '❌ ለደህንነት ሲባል የራስዎን የቴሌግራም ስልክ ቁልፍ ብቻ መላክ አለብዎት።',
            '❌ Security check failed: Please share your own Telegram contact using the button.'
          ),
        });
        return;
      }

      if (session.flow === 'register' && session.step === 6) {
        const existingPhoneMatches = await findStudentByVerifiedPhone(msg.contact.phone_number);
        if (existingPhoneMatches.length > 0) {
          await resetSessionToIdle(session);
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(
              session.lang,
              `ℹ️ ይህ ስልክ ቁጥር (${existingPhoneMatches[0].idNumber}) ቀደም ሲል ተመዝግቧል። ሁለት ጊዜ መመዝገብ አይቻልም፤ ለማስተካከል ከታች "🔍 የምዝገባ ሁኔታ" ወይም "✏️ መረጃ አስተካክል" ይጠቀሙ።`,
              `ℹ️ This phone number is already registered (${existingPhoneMatches[0].idNumber}). Duplicate registration is not allowed.`
            ),
            reply_markup: mainReplyMarkup(session.lang, isAdmin),
          });
          return;
        }
        session.data.phone = msg.contact.phone_number;
        session.step = 7;
        await saveBotSession(session);
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, '✅ ስልክ ተረጋግጧል።', '✅ Phone verified.'),
          reply_markup: cancelOnlyReplyMarkup(session.lang),
        });
        await promptRegistrationStep(chatId, session);
        return;
      }

      if (session.flow === 'edit' && session.editField === 'phone' && session.editStudentId) {
        await queueStudentPendingEdit(chatId, session, { phone: msg.contact.phone_number }, bot, isAdmin);
        return;
      }

      if (session.flow === 'status_verify' || session.flow === 'card_verify') {
        const phoneMatches = await findStudentByVerifiedPhone(msg.contact.phone_number);
        const safeMatch = phoneMatches.find((s) => !s.telegramId || s.telegramId === telegramId);
        const conflict = phoneMatches.find((s) => s.telegramId && s.telegramId !== telegramId);
        if (conflict && !safeMatch) {
          await resetSessionToIdle(session);
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(
              session.lang,
              '⚠️ ይህ ስልክ ቁጥር ቀደም ሲል ከሌላ የቴሌግራም መለያ ጋር ተያይዟል። እባክዎ የሰንበት ት/ቤቱን አስተዳደር ያነጋግሩ።',
              '⚠️ This phone number is linked to a different Telegram account. Please contact the Sunday School admin desk.'
            ),
            reply_markup: mainReplyMarkup(session.lang, isAdmin),
          });
          return;
        }
        if (!safeMatch) {
          await resetSessionToIdle(session);
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(session.lang, 'በዚህ የተረጋገጠ ስልክ የተመዘገበ አባል አልተገኘም።', 'No registration found for this verified phone.'),
            reply_markup: mainReplyMarkup(session.lang, isAdmin),
          });
          return;
        }

        if (!safeMatch.telegramId) {
          await updateStudent(safeMatch.id, { telegramId, telegramUsername: username });
        }
        const pendingAction =
          (session.data.pendingAction as 'status' | 'idcard' | 'edit' | 'portal_code' | 'attendance') || 'status';
        await resetSessionToIdle(session);
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, '✅ ማንነትዎ ተረጋግጧል።', '✅ Ownership verified.'),
          reply_markup: mainReplyMarkup(session.lang, isAdmin),
        });
        await handleVerifiedAction(chatId, telegramId, pendingAction, session.lang);
        return;
      }
    }

    // Active 10-Step Registration Wizard
    if (session.flow === 'register') {
      switch (session.step) {
        case 1:
          if (text.length < 2) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(session.lang, 'እባክዎ ትክክለኛ ስም ያስገቡ።', 'Please enter a valid full name.'),
              reply_markup: cancelOnlyReplyMarkup(session.lang),
            });
            return;
          }
          session.data.fullName = text;
          session.step = 2;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 2:
          if (text.length < 2) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(session.lang, 'እባክዎ የክርስትና ስም ያስገቡ።', 'Please enter your baptismal name.'),
              reply_markup: cancelOnlyReplyMarkup(session.lang),
            });
            return;
          }
          session.data.baptismalName = text;
          session.step = 3;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 3:
          await promptRegistrationStep(chatId, session);
          return;
        case 4: {
          const age = Number.parseInt(text, 10);
          if (Number.isNaN(age) || age < 4 || age > 99) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(session.lang, 'እባክዎ ከ4 እስከ 99 ያለ ትክክለኛ ዕድሜ ያስገቡ።', 'Enter a valid age (4–99).'),
              reply_markup: cancelOnlyReplyMarkup(session.lang),
            });
            return;
          }
          session.data.age = age;
          session.step = 5;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        }
        case 5:
          if (text.length < 2) return;
          session.data.educationLevel = text;
          session.step = 6;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 6:
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(
              session.lang,
              '⚠️ በጽሑፍ የተጻፈ ስልክ አይቀበልም። እባክዎ ከታች ያለውን "Share Contact" ቁልፍ ይጫኑ።',
              '⚠️ Typed phone numbers are not accepted. Tap the Share Contact button below.'
            ),
          });
          return;
        case 7:
          await promptRegistrationStep(chatId, session);
          return;
        case 8:
          if (text.length < 2) return;
          session.data.occupation = text;
          session.step = 9;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 9:
          if (text.length < 3) return;
          session.data.emergencyContact = text;
          session.step = 10;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 10: {
          const lockKey = String(chatId);
          if (inFlightRegistrations.has(lockKey)) {
            return;
          }
          if (msg.media_group_id) {
            const groupKey = `${lockKey}:${msg.media_group_id}`;
            if (processedMediaGroups.has(groupKey)) return;
            processedMediaGroups.add(groupKey);
            setTimeout(() => processedMediaGroups.delete(groupKey), 60_000);
          }

          inFlightRegistrations.add(lockKey);
          try {
            const photoRes = await downloadAndCompressTelegramPhoto(bot, msg);
            if (!photoRes.ok) {
              if (photoRes.error === 'TOO_LARGE') {
                await bot.api.sendMessage({
                  chat_id: chatId,
                  text: t(session.lang, '❌ ፎቶው ከ5 MB በላይ ነው። እባክዎ አነስ ያለ ፎቶ ይላኩ።', '❌ Photo exceeds 5 MB. Please send a smaller photo.'),
                  reply_markup: cancelOnlyReplyMarkup(session.lang),
                });
              } else {
                await bot.api.sendMessage({
                  chat_id: chatId,
                  text: t(
                    session.lang,
                    '❌ የመታወቂያ ፎቶ ግዴታ ነው። እባክዎ ፎቶ ይላኩ (ጽሑፍ ወይም ሌላ ፋይል አይቀበልም)።',
                    '❌ Student ID Photo is MANDATORY. Please send a photo image.'
                  ),
                  reply_markup: cancelOnlyReplyMarkup(session.lang),
                });
              }
              return;
            }

            const existingOwned = await findStudentsByTelegramId(telegramId);
            if (existingOwned.length > 0) {
              await resetSessionToIdle(session);
              await bot.api.sendMessage({
                chat_id: chatId,
                text: t(
                  session.lang,
                  `ℹ️ በዚህ የቴሌግራም መለያ ቀደም ሲል የተመዘገበ መረጃ አለ (${existingOwned[0].idNumber})። ለማስተካከል ከታች ካለው ማውጫ "✏️ መረጃ አስተካክል" ይምረጡ።`,
                  `ℹ️ A registration already exists for your Telegram account (${existingOwned[0].idNumber}). Use "✏️ Edit Profile" below to request updates.`
                ),
                reply_markup: mainReplyMarkup(session.lang, isAdmin),
              });
              return;
            }

            const draft = { ...session.data };
            await resetSessionToIdle(session);

            let created: StudentRecord;
            try {
              created = await createStudent({
                fullName: String(draft.fullName),
                baptismalName: String(draft.baptismalName),
                gender: (draft.gender as 'Male' | 'Female') || 'Male',
                age: Number(draft.age || 18),
                educationLevel: String(draft.educationLevel),
                phone: String(draft.phone),
                department: (draft.department as DepartmentCode) || 'GEN',
                occupation: String(draft.occupation),
                emergencyContact: String(draft.emergencyContact),
                photoDataUrl: photoRes.dataUrl,
                telegramId,
                telegramUsername: username,
                status: 'pending',
              });
            } catch (err) {
              if (err instanceof DuplicateStudentError) {
                await bot.api.sendMessage({
                  chat_id: chatId,
                  text: t(
                    session.lang,
                    `ℹ️ በዚህ ስልክ ወይም መለያ ቀደም ሲል ተመዝግበዋል (${err.existingStudent.idNumber})። ሁለት ጊዜ መመዝገብ አይቻልም።`,
                    `ℹ️ A registration already exists (${err.existingStudent.idNumber}). Duplicate registration is not allowed.`
                  ),
                  reply_markup: mainReplyMarkup(session.lang, isAdmin),
                });
                return;
              }
              throw err;
            }

            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(
                session.lang,
                `✅ የሰንበት ት/ቤት የውስጥ አባልነት ምዝገባዎ በተሳካ ሁኔታ ተልኳል!\nመለያ ቁጥር: ${created.idNumber}\nሁኔታ: በመጠባበቅ ላይ (Pending Approval)\nአስተዳዳሪዎች ሲያጸድቁት ከታች ባለው "👤 የኔ መታወቂያና QR" ቁልፍ መታወቂያዎን ማውረድ ይችላሉ።`,
                `✅ Sunday School member registration submitted!\nID Number: ${created.idNumber}\nStatus: Pending Admin Approval\nOnce approved, tap "👤 My ID Card & QR" below to receive your official card.`
              ),
              reply_markup: mainReplyMarkup(session.lang, isAdmin),
            });
            return;
          } finally {
            inFlightRegistrations.delete(lockKey);
          }
        }
      }
    }

    // Active Self-Edit Flow
    if (session.flow === 'edit' && session.editStudentId && session.editField) {
      const field = session.editField as keyof StudentEditableFields;
      if (field === 'photoDataUrl') {
        const photoRes = await downloadAndCompressTelegramPhoto(bot, msg);
        if (!photoRes.ok) {
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(session.lang, '❌ እባክዎ ከ5 MB ያልበለጠ ትክክለኛ ፎቶ ይላኩ።', '❌ Please send a valid photo <= 5 MB.'),
            reply_markup: cancelOnlyReplyMarkup(session.lang),
          });
          return;
        }
        await queueStudentPendingEdit(chatId, session, { photoDataUrl: photoRes.dataUrl }, bot, isAdmin);
        return;
      }

      if (field === 'age') {
        const age = Number.parseInt(text, 10);
        if (Number.isNaN(age) || age < 4 || age > 99) {
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(session.lang, 'ትክክለኛ ዕድሜ (4–99) ያስገቡ።', 'Enter valid age (4–99).'),
            reply_markup: cancelOnlyReplyMarkup(session.lang),
          });
          return;
        }
        await queueStudentPendingEdit(chatId, session, { age }, bot, isAdmin);
        return;
      }

      if (field === 'phone') {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, 'እባክዎ ስልክዎን በቁልፉ ያጋሩ።', 'Please share your phone using the Share Contact button.'),
        });
        return;
      }

      if (text.length < 2) return;
      await queueStudentPendingEdit(chatId, session, { [field]: text } as Partial<StudentEditableFields>, bot, isAdmin);
      return;
    }

    // Active Support / Leave Desk Flow
    if (session.flow === 'support') {
      if (text.length < 3) return;
      const dupCheck = await findRecentDuplicateTicket(telegramId, text);
      if (dupCheck.duplicate || dupCheck.cooldownActive) {
        await resetSessionToIdle(session);
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            session.lang,
            dupCheck.duplicate
              ? 'ℹ️ ይህ ጥያቄ ቀደም ሲል ተልኳል። እባክዎ የሰንበት ት/ቤቱን ጽ/ቤት ምላሽ ይጠብቁ።'
              : '⏳ እባክዎ ሌላ መልዕክት ከመላክዎ በፊት ጥቂት ሰከንዶች ይጠብቁ።',
            dupCheck.duplicate
              ? 'ℹ️ This same request was already submitted and is open at the Sunday School desk.'
              : '⏳ Please wait a few seconds before submitting another ticket.'
          ),
          reply_markup: mainReplyMarkup(session.lang, isAdmin),
        });
        return;
      }

      const matches = await resolveVerifiedStudents(telegramId);
      const student = matches[0];
      const requestedType =
        session.data.supportType === 'leave' || text.toLowerCase().includes('leave') || text.includes('ፈቃድ')
          ? 'leave'
          : 'inquiry';
      await createSupportTicket({
        studentId: student?.id,
        studentName: student?.fullName || `${msg.from?.first_name || 'Member'} ${msg.from?.last_name || ''}`.trim(),
        telegramId,
        department: student?.department || 'GEN',
        type: requestedType,
        message: text,
      });
      await resetSessionToIdle(session);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          session.lang,
          requestedType === 'leave'
            ? '✅ የፈቃድ ጥያቄዎ ለሰንበት ት/ቤቱ ጽ/ቤት ደርሷል። ምላሹ በዚሁ ቦት ይላክልዎታል።'
            : '✅ መልዕክትዎ ለሰንበት ት/ቤቱ ጽ/ቤት ደርሷል። ምላሹ በዚሁ ቦት ይላክልዎታል።',
          requestedType === 'leave'
            ? '✅ Your leave request has been forwarded to the Sunday School desk. Replies will arrive right here.'
            : '✅ Your support inquiry has been forwarded to the Sunday School desk. Replies will arrive right here.'
        ),
        reply_markup: mainReplyMarkup(session.lang, isAdmin),
      });
      return;
    }

    await sendMainMenu(chatId, telegramId, session.lang);
    } catch (err) {
      console.error('[telegram] message handler error:', (err as Error).message);
      await bot.api
        .sendMessage({
          chat_id: chatId,
          text: '⚠️ Something went wrong. Please tap /start or choose an option from the bottom menu.',
        })
        .catch(() => undefined);
    }
  });

  const webhookBaseUrl = getWebhookBaseUrl();
  if (webhookBaseUrl) {
    void configureWebhookWithRetry(bot, webhookBaseUrl, token, 0);
  } else {
    void runPollingLoop(bot, 0);
  }
}

async function configureWebhookWithRetry(
  bot: Bot,
  webhookBaseUrl: string,
  botToken: string,
  attempt: number
): Promise<void> {
  const webhookUrl = `${webhookBaseUrl}/api/telegram/webhook`;
  const secretToken = getWebhookSecretToken(botToken);
  try {
    await bot.api.setWebhook({
      url: webhookUrl,
      secret_token: secretToken,
      drop_pending_updates: false,
    });
    webhookActive = true;
    botMode = 'webhook';
    console.log(`[telegram] Webhook active at ${webhookUrl}`);
  } catch (err) {
    webhookActive = false;
    const msg = (err as Error).message || String(err);
    const delayMs = Math.min(30_000, 5_000 * Math.pow(2, attempt));
    console.error(`[telegram] Failed to set webhook (${msg}); retrying in ${delayMs / 1000}s...`);
    setTimeout(() => {
      void configureWebhookWithRetry(bot, webhookBaseUrl, botToken, Math.min(attempt + 1, 4));
    }, delayMs);
  }
}

async function runPollingLoop(bot: Bot, attempt: number): Promise<void> {
  if (webhookActive || pausedForWebhook) return;
  try {
    botMode = 'polling';
    console.log(
      attempt === 0
        ? '[telegram] @BeteAbrehamRegistrationBot polling started.'
        : `[telegram] Restarting Telegram polling (attempt ${attempt + 1})...`
    );
    await bot.startPolling(undefined, {
      maxConflictRetries: 20,
      conflictRetryDelayMs: 5_000,
    });
    if (pausedForWebhook || webhookActive) return;
  } catch (err) {
    const msg = (err as Error).message || String(err);
    if (msg.includes("can't use getUpdates method while webhook is active")) {
      pausedForWebhook = true;
      botMode = 'paused_webhook_active';
      console.warn(
        '[telegram] Production webhook is active on Telegram; pausing local polling so webhook stays intact.'
      );
      return;
    }
    console.error('[telegram] Polling stopped:', msg);
  }

  botMode = 'inactive';
  const delayMs = Math.min(30_000, 5_000 * Math.pow(2, Math.min(attempt, 3)));
  if (pollingRetryTimer) clearTimeout(pollingRetryTimer);
  pollingRetryTimer = setTimeout(() => {
    pollingRetryTimer = null;
    void runPollingLoop(bot, attempt + 1);
  }, delayMs);
}

export function ensureTelegramBotRunning(): void {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !botInstance) return;

  const now = Date.now();
  if (now - lastHealthHealCheck < 30_000) return;
  lastHealthHealCheck = now;

  const webhookBaseUrl = getWebhookBaseUrl();
  if (webhookBaseUrl) {
    if (!webhookActive) {
      void configureWebhookWithRetry(botInstance, webhookBaseUrl, token, 0);
    }
    return;
  }

  if (!pausedForWebhook && !botInstance.isRunning() && !pollingRetryTimer) {
    void runPollingLoop(botInstance, 0);
  }
}

async function queueStudentPendingEdit(
  chatId: number,
  session: BotWizardSession,
  patch: Partial<StudentEditableFields>,
  bot: Bot,
  isAdmin: boolean
): Promise<void> {
  if (!session.editStudentId) return;
  const matches = await listStudents();
  const student = matches.find((s) => s.id === session.editStudentId);
  if (!student) return;

  const mergedPending = { ...(student.pendingEdits || {}), ...patch };
  await updateStudent(student.id, {
    editStatus: 'pending',
    pendingEdits: mergedPending,
  });
  await resetSessionToIdle(session);
  await bot.api.sendMessage({
    chat_id: chatId,
    text: t(
      session.lang,
      '✅ የለውጥ ጥያቄዎ ተመዝግቧል። አስተዳዳሪዎች ሲያጸድቁት በመታወቂያዎ ላይ ይዘምናል።',
      '✅ Your edit request has been queued for Admin approval before updating your official card.'
    ),
    reply_markup: mainReplyMarkup(session.lang, isAdmin),
  });
}
