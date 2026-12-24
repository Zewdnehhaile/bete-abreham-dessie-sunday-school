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
import {
  ALL_DEPARTMENT_CODES,
  composeEmergencyContact,
  DepartmentCode,
  deriveAgeFromBirthDate,
  findDepartmentMeta,
  findMainDepartmentMeta,
  formatDepartmentHierarchyLabel,
  getSubDepartmentsForMain,
  MAIN_DEPARTMENTS,
  MainDepartmentCode,
  StudentEditableFields,
  StudentRecord,
} from '../types.js';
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

const VALID_DEPARTMENTS: DepartmentCode[] = ALL_DEPARTMENT_CODES;

const EDITABLE_FIELD_KEYS: Array<{ key: keyof StudentEditableFields; am: string; en: string }> = [
  { key: 'fullName', am: 'ሙሉ ስም', en: 'Full Name' },
  { key: 'serviceTitle', am: 'የአገልግሎት ማዕረግ', en: 'Service Title' },
  { key: 'baptismalName', am: 'የክርስትና ስም', en: 'Baptismal Name' },
  { key: 'gender', am: 'ጾታ', en: 'Gender' },
  { key: 'birthDate', am: 'የትውልድ ቀን', en: 'Birth Date' },
  { key: 'age', am: 'ዕድሜ', en: 'Age' },
  { key: 'birthPlace', am: 'የትውልድ ቦታ', en: 'Birth Place' },
  { key: 'maritalStatus', am: 'የጋብቻ ሁኔታ', en: 'Marital Status' },
  { key: 'motherName', am: 'የእናት ስም', en: "Mother's Name" },
  { key: 'confessorName', am: 'የንስሐ አባት ስም', en: 'Confessor Name' },
  { key: 'confessorPhone', am: 'የንስሐ አባት ስልክ', en: 'Confessor Phone' },
  { key: 'city', am: 'ከተማ', en: 'City' },
  { key: 'subCity', am: 'ክፍለ ከተማ', en: 'Sub-City' },
  { key: 'kebele', am: 'ቀበሌ', en: 'Kebele' },
  { key: 'neighborhood', am: 'ሰፈር', en: 'Neighborhood' },
  { key: 'phone', am: 'ስልክ ቁጥር', en: 'Verified Phone' },
  { key: 'email', am: 'ኢሜል', en: 'Email' },
  { key: 'houseNumber', am: 'የቤት ቁጥር', en: 'House Number' },
  { key: 'emergencyContact', am: 'የአደጋ ጊዜ ተጠሪ', en: 'Emergency Contact' },
  { key: 'educationLevel', am: 'የትምህርት ደረጃ', en: 'Education Level' },
  { key: 'fieldOfStudy', am: 'የትምህርት መስክ', en: 'Field of Study' },
  { key: 'occupation', am: 'የሥራ ሁኔታ', en: 'Occupation' },
  { key: 'workSector', am: 'የሥራ ዘርፍ', en: 'Work Sector' },
  { key: 'spiritualEducationLevel', am: 'መንፈሳዊ ትምህርት', en: 'Spiritual Education' },
  { key: 'yearJoinedEc', am: 'የገቡበት ዘመን', en: 'Year Joined' },
  { key: 'department', am: 'ክፍል', en: 'Department' },
  { key: 'preferredSkills', am: 'ችሎታ / ፍላጎት', en: 'Skills & Service' },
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
  const stripped = normalized.replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase();
  for (const key of Object.keys(MENU_LABELS) as MenuActionKey[]) {
    const pair = MENU_LABELS[key];
    if (normalized === pair.am || normalized === pair.en) {
      return key;
    }
    const amStripped = pair.am.replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase();
    const enStripped = pair.en.replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase();
    if (stripped && (stripped === amStripped || stripped === enStripped)) {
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

function skipInlineKeyboard(step: number, lang: 'am' | 'en'): InlineKeyboardButton[][] {
  return [[{ text: t(lang, '⏭️ ዝለል (አማራጭ)', '⏭️ Skip (Optional)'), callback_data: `reg_skip:${step}` }]];
}

function mainDepartmentInlineKeyboard(prefix: string, lang: 'am' | 'en'): InlineKeyboardButton[][] {
  return MAIN_DEPARTMENTS.map((m) => {
    const label = lang === 'am' ? m.nameAm : m.nameEn;
    const suffix = m.hasSubGroups ? (lang === 'am' ? ' ▸' : ' ▸') : '';
    return [
      {
        text: `${label}${suffix}`,
        callback_data: `${prefix}:${m.code}`,
      },
    ];
  });
}

function subDepartmentInlineKeyboard(
  mainCode: string,
  prefix: string,
  backCallback: string,
  lang: 'am' | 'en'
): InlineKeyboardButton[][] {
  const subs = getSubDepartmentsForMain(mainCode);
  const rows: InlineKeyboardButton[][] = subs.map((d) => [
    {
      text: `${d.code} · ${lang === 'am' ? d.nameAm : d.nameEn}`,
      callback_data: `${prefix}:${d.code}`,
    },
  ]);
  rows.push([{ text: t(lang, '⬅️ ወደ ዋና ማስተባበሪያ ተመለስ', '⬅️ Back to Main Coordinators'), callback_data: backCallback }]);
  return rows;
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
      // ---- Section 1: የግል መረጃ (Personal Information) ----
      case 1:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '📋 የቤተ አብርሃም ሰንበት ት/ቤት የአባላት መረጃ መመዝገቢያ ቅጽ\n\n[ክፍል 1/7 — የግል መረጃ]\nሙሉ ሥምዎን (ከነአያት) ያስገቡ፦',
            '📋 Bete Abreham Sunday School Member Registration Form\n\n[Section 1/7 — Personal Information]\nEnter your Full Name:'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 2:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 1/7 — የግል መረጃ]\nየክህነት ወይም የአገልግሎት ማዕረግ ይምረጡ ወይም ይጻፉ፦',
            '[Section 1/7 — Personal Information]\nSelect or type your Priesthood / Service Title:'
          ),
          reply_markup: {
            inline_keyboard: [
              [
                { text: t(l, 'ምዕመን', 'Laity'), callback_data: 'reg_opt:serviceTitle:ምዕመን' },
                { text: t(l, 'ዲያቆን', 'Deacon'), callback_data: 'reg_opt:serviceTitle:ዲያቆን' },
              ],
              [
                { text: t(l, 'ቄስ', 'Priest'), callback_data: 'reg_opt:serviceTitle:ቄስ' },
                { text: t(l, 'መሪጌታ', 'Merigeta'), callback_data: 'reg_opt:serviceTitle:መሪጌታ' },
              ],
              [{ text: t(l, '⏭️ ዝለል / የለም', '⏭️ Skip / None'), callback_data: 'reg_skip:2' }],
            ],
          },
        });
        break;
      case 3:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(l, '[ክፍል 1/7 — የግል መረጃ]\nጾታ ይምረጡ፦', '[Section 1/7 — Personal Information]\nSelect Gender:'),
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
          text: t(
            l,
            '[ክፍል 1/7 — የግል መረጃ]\nየትውልድ ቀንዎን ያስገቡ (ለምሳሌ 1998-05-12 ወይም 12/09/1990 ዓ.ም)፦',
            '[Section 1/7 — Personal Information]\nEnter your Date of Birth (e.g., 1998-05-12 or Ethiopian date):'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 5:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 1/7 — የግል መረጃ]\nዕድሜዎን በቁጥር ያስገቡ (4–99)፦',
            '[Section 1/7 — Personal Information]\nEnter your current Age (4–99):'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 6:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 1/7 — የግል መረጃ]\nየትውልድ ቦታዎን ያስገቡ (ለምሳሌ ደሴ)፦',
            '[Section 1/7 — Personal Information]\nEnter your Place of Birth (e.g., Dessie):'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 7:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 1/7 — የግል መረጃ]\nየጋብቻ ሁኔታዎን ይምረጡ ወይም ይጻፉ፦',
            '[Section 1/7 — Personal Information]\nSelect your Marital Status:'
          ),
          reply_markup: {
            inline_keyboard: [
              [
                { text: t(l, 'ያላገባ/ች', 'Single'), callback_data: 'reg_opt:maritalStatus:ያላገባ/ች' },
                { text: t(l, 'ያገባ/ች', 'Married'), callback_data: 'reg_opt:maritalStatus:ያገባ/ች' },
              ],
              [{ text: t(l, 'ሌላ', 'Other'), callback_data: 'reg_opt:maritalStatus:ሌላ' }],
            ],
          },
        });
        break;
      case 8:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 1/7 — የግል መረጃ]\nየክርስትና ሥምዎን ያስገቡ፦',
            '[Section 1/7 — Personal Information]\nEnter your Baptismal Name:'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 9:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 1/7 — የግል መረጃ]\nየእናትዎን ሙሉ ስም ያስገቡ፦',
            "[Section 1/7 — Personal Information]\nEnter your Mother's Name:"
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 10:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 1/7 — የግል መረጃ]\nየንስሐ አባት ሥም ያስገቡ (አማራጭ)፦',
            '[Section 1/7 — Personal Information]\nEnter your Confessor (Spiritual Father) Name (optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(10, l) },
        });
        break;
      case 11:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 1/7 — የግል መረጃ]\nየንስሐ አባት ስልክ ቁጥር ያስገቡ (አማራጭ)፦',
            '[Section 1/7 — Personal Information]\nEnter your Confessor Phone Number (optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(11, l) },
        });
        break;

      // ---- Section 2: አድራሻና የመገኛ መረጃ (Address & Contact) ----
      case 12:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 2/7 — አድራሻና የመገኛ መረጃ]\nየሚኖሩበትን ከተማ ይምረጡ ወይም ይጻፉ፦',
            '[Section 2/7 — Address & Contact]\nSelect or type your City:'
          ),
          reply_markup: {
            inline_keyboard: [[{ text: t(l, 'ደሴ (Dessie)', 'Dessie (ደሴ)'), callback_data: 'reg_opt:city:ደሴ' }]],
          },
        });
        break;
      case 13:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 2/7 — አድራሻና የመገኛ መረጃ]\nክፍለ ከተማ ያስገቡ (አማራጭ)፦',
            '[Section 2/7 — Address & Contact]\nEnter your Sub-city (optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(13, l) },
        });
        break;
      case 14:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 2/7 — አድራሻና የመገኛ መረጃ]\nቀበሌዎን ያስገቡ፦',
            '[Section 2/7 — Address & Contact]\nEnter your Kebele:'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 15:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 2/7 — አድራሻና የመገኛ መረጃ]\nሰፈርዎን ያስገቡ (አማራጭ)፦',
            '[Section 2/7 — Address & Contact]\nEnter your Neighborhood / Sefer (optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(15, l) },
        });
        break;
      case 16:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 2/7 — አድራሻና የመገኛ መረጃ]\nየተረጋገጠ ስልክ ቁጥርዎን ከታች ያለውን ቁልፍ በመጫን ያጋሩ (ግዴታ ነው፤ በጽሑፍ መጻፍ አይቻልም)፦',
            '[Section 2/7 — Address & Contact]\nTap the button below to share your verified Telegram phone number (MANDATORY — typed numbers are not accepted):'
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
      case 17:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 2/7 — አድራሻና የመገኛ መረጃ]\nኢሜል አድራሻዎን ያስገቡ (አማራጭ)፦',
            '[Section 2/7 — Address & Contact]\nEnter your Email address (optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(17, l) },
        });
        break;
      case 18:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 2/7 — አድራሻና የመገኛ መረጃ]\nየቤት ቁጥርዎን ያስገቡ (አማራጭ)፦',
            '[Section 2/7 — Address & Contact]\nEnter your House Number (optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(18, l) },
        });
        break;

      // ---- Section 3: የአደጋ ጊዜ ተጠሪ (Emergency Contact) ----
      case 19:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 3/7 — የአደጋ ጊዜ ተጠሪ]\nየአደጋ ጊዜ ተጠሪ ሙሉ ሥም ያስገቡ፦',
            '[Section 3/7 — Emergency Contact]\nEnter Emergency Contact Full Name:'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 20:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 3/7 — የአደጋ ጊዜ ተጠሪ]\nከተጠሪው ጋር ያለዎትን ዝምድና ይምረጡ ወይም ይጻፉ፦',
            '[Section 3/7 — Emergency Contact]\nSelect or type their Relationship to you:'
          ),
          reply_markup: {
            inline_keyboard: [
              [
                { text: t(l, 'ወላጅ', 'Parent'), callback_data: 'reg_opt:emergencyContactRelation:ወላጅ' },
                { text: t(l, 'ወንድም/እህት', 'Sibling'), callback_data: 'reg_opt:emergencyContactRelation:ወንድም/እህት' },
              ],
              [
                { text: t(l, 'ባል/ሚስት', 'Spouse'), callback_data: 'reg_opt:emergencyContactRelation:ባል/ሚስት' },
                { text: t(l, 'ዘመድ', 'Relative'), callback_data: 'reg_opt:emergencyContactRelation:ዘመድ' },
              ],
              [{ text: t(l, 'ጓደኛ', 'Friend'), callback_data: 'reg_opt:emergencyContactRelation:ጓደኛ' }],
            ],
          },
        });
        break;
      case 21:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 3/7 — የአደጋ ጊዜ ተጠሪ]\nየአደጋ ጊዜ ተጠሪ ስልክ ቁጥር ያስገቡ፦',
            '[Section 3/7 — Emergency Contact]\nEnter Emergency Contact Phone Number:'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;

      // ---- Section 4: የትምህርት እና የሙያ መረጃ (Education & Occupation) ----
      case 22:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 4/7 — የትምህርት እና የሙያ መረጃ]\nአሁን ያሉበትን የትምህርት ደረጃ ያስገቡ (ለምሳሌ 8ኛ ክፍል፣ ዲፕሎማ፣ ዲግሪ)፦',
            '[Section 4/7 — Education & Occupation]\nEnter your Current Education Level (e.g., Grade 8, Diploma, Degree):'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 23:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 4/7 — የትምህርት እና የሙያ መረጃ]\nየትምህርት መስክዎን ያስገቡ (አማራጭ)፦',
            '[Section 4/7 — Education & Occupation]\nEnter your Field of Study (optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(23, l) },
        });
        break;
      case 24:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 4/7 — የትምህርት እና የሙያ መረጃ]\nየሥራ ሁኔታዎን ይምረጡ ወይም ይጻፉ፦',
            '[Section 4/7 — Education & Occupation]\nSelect or type your Employment Status / Occupation:'
          ),
          reply_markup: {
            inline_keyboard: [
              [
                { text: t(l, 'ተማሪ', 'Student'), callback_data: 'reg_opt:occupation:ተማሪ' },
                { text: t(l, 'የመንግስት ሠራተኛ', 'Gov. Employee'), callback_data: 'reg_opt:occupation:የመንግስት ሠራተኛ' },
              ],
              [
                { text: t(l, 'የግል ሥራ', 'Private'), callback_data: 'reg_opt:occupation:የግል ሥራ' },
                { text: t(l, 'ሥራ ፈላጊ', 'Job Seeker'), callback_data: 'reg_opt:occupation:ሥራ ፈላጊ' },
              ],
            ],
          },
        });
        break;
      case 25:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 4/7 — የትምህርት እና የሙያ መረጃ]\nየተሰማሩበትን የሥራ ዘርፍ ያስገቡ (አማራጭ)፦',
            '[Section 4/7 — Education & Occupation]\nEnter your Work Sector (optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(25, l) },
        });
        break;

      // ---- Section 5: መንፈሳዊ ሕይወትና የሰንበት ት/ቤት ልምድ ----
      case 26:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 5/7 — መንፈሳዊ ሕይወትና የሰንበት ት/ቤት ልምድ]\nበመንፈሳዊ ትምህርት የደረሱበትን ደረጃ ያስገቡ (አማራጭ)፦',
            '[Section 5/7 — Spiritual Life & Experience]\nEnter your Spiritual Education Level (optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(26, l) },
        });
        break;
      case 27:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 5/7 — መንፈሳዊ ሕይወትና የሰንበት ት/ቤት ልምድ]\nወደ ሰንበት ት/ቤት የገቡበትን ዘመን ያስገቡ (ለምሳሌ 2015 ዓ.ም)፦',
            '[Section 5/7 — Spiritual Life & Experience]\nEnter the Year you Joined Sunday School (e.g., 2015 E.C.):'
          ),
          reply_markup: {
            inline_keyboard: [[{ text: t(l, 'አዲስ አባል / 2019 ዓ.ም', 'New Member / 2019 E.C.'), callback_data: 'reg_opt:yearJoinedEc:2019 ዓ.ም (አዲስ)' }]],
          },
        });
        break;
      case 28:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 5/7 — መንፈሳዊ ሕይወትና የሰንበት ት/ቤት ልምድ]\nበሌላ ሰንበት ት/ቤት አገልግለው ያውቃሉ?',
            '[Section 5/7 — Spiritual Life & Experience]\nHave you served in another Sunday School before?'
          ),
          reply_markup: {
            inline_keyboard: [
              [
                { text: t(l, 'አዎ (Yes)', 'Yes (አዎ)'), callback_data: 'reg_served:yes' },
                { text: t(l, 'የለም (No)', 'No (የለም)'), callback_data: 'reg_served:no' },
              ],
            ],
          },
        });
        break;
      case 29:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 5/7 — መንፈሳዊ ሕይወትና የሰንበት ት/ቤት ልምድ]\nአዎ ከሆነ የሰንበት ት/ቤቱን ሥምና የቆዩበትን ጊዜ ያስገቡ፦',
            '[Section 5/7 — Spiritual Life & Experience]\nPlease enter the previous Sunday School name and how long you served there:'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;

      // ---- Section 6: የክፍልና የአገልግሎት ምርጫ (Org Chart 7 Main -> 7 Sub) ----
      case 30:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 6/7 — የክፍልና የአገልግሎት ምርጫ]\n1) ዋና ማስተባበሪያ ይምረጡ (7 ዋና ማስተባበሪያዎች፤ "▸" ያላቸው ንዑስ ክፍል አላቸው)፦',
            '[Section 6/7 — Department & Service Selection]\n1) Choose a Main Coordinator (7 main units; items with "▸" have sub-departments):'
          ),
          reply_markup: { inline_keyboard: mainDepartmentInlineKeyboard('reg_main_dept', l) },
        });
        break;
      case 31: {
        const mainCode = String(session.data.mainDepartment || '');
        const mainMeta = findMainDepartmentMeta(mainCode);
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            `[ክፍል 6/7 — የክፍልና የአገልግሎት ምርጫ]\n2) በ«${mainMeta?.nameAm || mainCode}» ሥር ያለውን ንዑስ ክፍል ይምረጡ፦`,
            `[Section 6/7 — Department & Service Selection]\n2) Choose a Sub-Department under "${mainMeta?.nameEn || mainCode}":`
          ),
          reply_markup: {
            inline_keyboard: subDepartmentInlineKeyboard(mainCode, 'reg_sub_dept', 'reg_back_main_dept', l),
          },
        });
        break;
      }
      case 32:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 6/7 — የክፍልና የአገልግሎት ምርጫ]\nበሰንበት ት/ቤት ውስጥ መሳተፍ የሚፈልጉበትን ወይም ችሎታ ያለዎትን ያስገቡ (ለምሳሌ መዝሙር፣ ትምህርት፣ ኪነ ጥበብ፣ ሚዲያ — አማራጭ)፦',
            '[Section 6/7 — Department & Service Selection]\nList any skills or areas you would like to participate in (e.g., choir, teaching, arts, media — optional):'
          ),
          reply_markup: { inline_keyboard: skipInlineKeyboard(32, l) },
        });
        break;

      // ---- Section 7: የቃል ኪዳንና የዲስፕሊን ማእቀፍ + የመታወቂያ ፎቶ ----
      case 33:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 7/7 — የቃል ኪዳንና የዲስፕሊን ማእቀፍ]\n\n"ይህ ክፍል አባል መሆን የሚፈልግ ሰው የሰንበት ት/ቤቱን ደንብ ማክበሩን የሚያረጋግጥበት ነው።"\n\nየሰንበት ት/ቤቱን ሕግና ሥርዓት ለማክበር ይስማማሉ?',
            '[Section 7/7 — Covenant & Discipline Pledge]\n\n"This section confirms that anyone wishing to become a member agrees to respect the rules and discipline of Bete Abreham Sunday School."\n\nDo you agree to abide by the rules of the Sunday School?'
          ),
          reply_markup: {
            inline_keyboard: [
              [{ text: t(l, '✅ አዎ፣ እስማማለሁ (I Agree)', '✅ Yes, I Agree'), callback_data: 'reg_pledge:agree' }],
            ],
          },
        });
        break;
      case 34:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[ክፍል 7/7 — የአባሉ ፊርማ]\nቃል ኪዳኑን ለማረጋገጥ ሙሉ ሥምዎን እንደ ዲጂታል ፊርማ ይጻፉ፦',
            '[Section 7/7 — Member Signature]\nType your full name as your digital signature confirming the pledge:'
          ),
          reply_markup: cancelOnlyReplyMarkup(l),
        });
        break;
      case 35:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            l,
            '[መጨረሻ — የመታወቂያ ፎቶ]\nየመታወቂያ ፎቶዎን ይላኩ (ግዴታ ነው፣ ከ5 MB ያልበለጠ JPG/PNG)፦',
            '[Final Step — Member ID Photo]\nSend your Student ID Photo (MANDATORY, <= 5 MB JPG/PNG):'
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
      const deptLabel = formatDepartmentHierarchyLabel(student, lang);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          lang,
          `🔍 የምዝገባ ሁኔታ\nስም: ${student.fullName}\nመለያ ቁጥር: ${student.idNumber}\nክፍል: ${deptLabel}\nሁኔታ: ${student.status.toUpperCase()}\nየለውጥ ጥያቄ: ${student.editStatus === 'pending' ? 'በመጠባበቅ ላይ (Pending)' : 'የለም'}`,
          `🔍 Registration Status\nName: ${student.fullName}\nID Number: ${student.idNumber}\nDepartment: ${deptLabel}\nStatus: ${student.status.toUpperCase()}\nEdit Request: ${student.editStatus === 'pending' ? 'Pending Approval' : 'None'}`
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
        const deptMeta = findDepartmentMeta(sch.code);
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
    if (data === 'menu:leave') {
      await handleMenuAction('LEAVE', chatId, telegramId, query.from.username || '', session);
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

    if (data.startsWith('reg_skip:') && session.flow === 'register') {
      const targetStep = Number.parseInt(data.split(':')[1] || '', 10);
      if (targetStep !== session.step) return;
      if (targetStep === 2) {
        session.data.serviceTitle = '';
        session.step = 3;
      } else if (targetStep === 10) {
        session.data.confessorName = '';
        session.data.confessorPhone = '';
        session.step = 12;
      } else if (targetStep === 11) {
        session.data.confessorPhone = '';
        session.step = 12;
      } else if (targetStep === 13) {
        session.data.subCity = '';
        session.step = 14;
      } else if (targetStep === 15) {
        session.data.neighborhood = '';
        session.step = 16;
      } else if (targetStep === 17) {
        session.data.email = '';
        session.step = 18;
      } else if (targetStep === 18) {
        session.data.houseNumber = '';
        session.step = 19;
      } else if (targetStep === 23) {
        session.data.fieldOfStudy = '';
        session.step = 24;
      } else if (targetStep === 25) {
        session.data.workSector = '';
        session.step = 26;
      } else if (targetStep === 26) {
        session.data.spiritualEducationLevel = '';
        session.step = 27;
      } else if (targetStep === 32) {
        session.data.preferredSkills = '';
        session.step = 33;
      } else {
        return;
      }
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
      return;
    }

    if (data.startsWith('reg_opt:') && session.flow === 'register') {
      const [, fieldKey, ...rest] = data.split(':');
      const val = rest.join(':');
      if (fieldKey === 'serviceTitle' && session.step === 2) {
        session.data.serviceTitle = val;
        session.step = 3;
      } else if (fieldKey === 'maritalStatus' && session.step === 7) {
        session.data.maritalStatus = val;
        session.step = 8;
      } else if (fieldKey === 'city' && session.step === 12) {
        session.data.city = val;
        session.step = 13;
      } else if (fieldKey === 'emergencyContactRelation' && session.step === 20) {
        session.data.emergencyContactRelation = val;
        session.step = 21;
      } else if (fieldKey === 'occupation' && session.step === 24) {
        session.data.occupation = val;
        session.step = 25;
      } else if (fieldKey === 'yearJoinedEc' && session.step === 27) {
        session.data.yearJoinedEc = val;
        session.step = 28;
      } else {
        return;
      }
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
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

    if (data.startsWith('reg_served:') && session.flow === 'register' && session.step === 28) {
      const ans = data.split(':')[1] === 'yes' ? 'yes' : 'no';
      session.data.servedOtherSundaySchool = ans;
      if (ans === 'yes') {
        session.step = 29;
      } else {
        session.data.previousSundaySchoolInfo = '';
        session.step = 30;
      }
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
      return;
    }

    if (data.startsWith('reg_main_dept:') && session.flow === 'register' && session.step === 30) {
      const mainCode = data.split(':')[1] as MainDepartmentCode;
      const mainMeta = findMainDepartmentMeta(mainCode);
      if (!mainMeta) return;
      session.data.mainDepartment = mainMeta.code;
      if (!mainMeta.hasSubGroups && mainMeta.directDepartmentCode) {
        // Standalone main coordinator (PLN or MED) — no sub-group
        session.data.department = mainMeta.directDepartmentCode;
        delete session.data.subDepartment;
        session.step = 32;
        await saveBotSession(session);
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            session.lang,
            `✅ የተመረጠው ክፍል፦ ${mainMeta.nameAm} (${mainMeta.directDepartmentCode})`,
            `✅ Selected: ${mainMeta.nameEn} (${mainMeta.directDepartmentCode})`
          ),
        });
        await promptRegistrationStep(chatId, session);
      } else {
        session.step = 31;
        await saveBotSession(session);
        await promptRegistrationStep(chatId, session);
      }
      return;
    }

    if (data === 'reg_back_main_dept' && session.flow === 'register' && session.step === 31) {
      delete session.data.mainDepartment;
      delete session.data.subDepartment;
      session.step = 30;
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
      return;
    }

    if (data.startsWith('reg_sub_dept:') && session.flow === 'register' && session.step === 31) {
      const subCode = data.split(':')[1] as DepartmentCode;
      const allowedSubs = getSubDepartmentsForMain(String(session.data.mainDepartment || '')).map((d) => d.code);
      if (!VALID_DEPARTMENTS.includes(subCode) || !allowedSubs.includes(subCode)) return;
      session.data.subDepartment = subCode;
      session.data.department = subCode;
      session.step = 32;
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
      return;
    }

    if (data === 'reg_pledge:agree' && session.flow === 'register' && session.step === 33) {
      session.data.pledgeAccepted = true;
      session.data.pledgeSignedAt = new Date().toISOString();
      session.step = 34;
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
          text: t(
            session.lang,
            'አዲሱን ዋና ማስተባበሪያ ይምረጡ ("▸" ያላቸው ንዑስ ክፍል አላቸው)፦',
            'Select new Main Coordinator (items with "▸" have sub-departments):'
          ),
          reply_markup: { inline_keyboard: mainDepartmentInlineKeyboard('edit_main_dept', session.lang) },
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

    if (data.startsWith('edit_main_dept:') && session.flow === 'edit' && session.editStudentId) {
      const mainCode = data.split(':')[1] as MainDepartmentCode;
      const mainMeta = findMainDepartmentMeta(mainCode);
      if (!mainMeta) return;
      if (!mainMeta.hasSubGroups && mainMeta.directDepartmentCode) {
        const isAdmin = await getIsAdmin(telegramId);
        await queueStudentPendingEdit(
          chatId,
          session,
          { mainDepartment: mainMeta.code, department: mainMeta.directDepartmentCode, subDepartment: undefined },
          bot,
          isAdmin
        );
        return;
      }
      session.data.editMainDepartment = mainMeta.code;
      await saveBotSession(session);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          session.lang,
          `በ«${mainMeta.nameAm}» ሥር ያለውን ንዑስ ክፍል ይምረጡ፦`,
          `Choose a Sub-Department under "${mainMeta.nameEn}":`
        ),
        reply_markup: {
          inline_keyboard: subDepartmentInlineKeyboard(mainMeta.code, 'edit_sub_dept', 'edit_back_main_dept', session.lang),
        },
      });
      return;
    }

    if (data === 'edit_back_main_dept' && session.flow === 'edit' && session.editStudentId) {
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          session.lang,
          'አዲሱን ዋና ማስተባበሪያ ይምረጡ ("▸" ያላቸው ንዑስ ክፍል አላቸው)፦',
          'Select new Main Coordinator (items with "▸" have sub-departments):'
        ),
        reply_markup: { inline_keyboard: mainDepartmentInlineKeyboard('edit_main_dept', session.lang) },
      });
      return;
    }

    if (data.startsWith('edit_sub_dept:') && session.flow === 'edit' && session.editStudentId) {
      const subCode = data.split(':')[1] as DepartmentCode;
      const mainCode = String(session.data.editMainDepartment || '') as MainDepartmentCode;
      const allowedSubs = getSubDepartmentsForMain(mainCode).map((d) => d.code);
      if (!VALID_DEPARTMENTS.includes(subCode) || (allowedSubs.length > 0 && !allowedSubs.includes(subCode))) return;
      const isAdmin = await getIsAdmin(telegramId);
      await queueStudentPendingEdit(
        chatId,
        session,
        { mainDepartment: mainCode || undefined, subDepartment: subCode, department: subCode },
        bot,
        isAdmin
      );
      return;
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

      if (session.flow === 'register' && session.step === 16) {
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
        session.step = 17;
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

    // Active Full PDF Registration Wizard (7 Sections + Org Chart 7-Main / 7-Sub)
    if (session.flow === 'register') {
      switch (session.step) {
        case 1:
          if (text.length < 2) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(session.lang, 'እባክዎ ትክክለኛ ሙሉ ስም ያስገቡ።', 'Please enter a valid full name.'),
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
          if (text.length < 1) {
            await promptRegistrationStep(chatId, session);
            return;
          }
          session.data.serviceTitle = text;
          session.step = 3;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 3:
          await promptRegistrationStep(chatId, session);
          return;
        case 4: {
          if (text.length < 4) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(session.lang, 'እባክዎ ትክክለኛ የትውልድ ቀን ያስገቡ (ለምሳሌ 1998-05-12)።', 'Please enter a valid birth date (e.g., 1998-05-12).'),
              reply_markup: cancelOnlyReplyMarkup(session.lang),
            });
            return;
          }
          session.data.birthDate = text;
          const derivedAge = deriveAgeFromBirthDate(text);
          if (derivedAge) {
            session.data.age = derivedAge;
            session.step = 6;
          } else {
            session.step = 5;
          }
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        }
        case 5: {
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
          session.step = 6;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        }
        case 6:
          if (text.length < 2) return;
          session.data.birthPlace = text;
          session.step = 7;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 7:
          if (text.length < 2) {
            await promptRegistrationStep(chatId, session);
            return;
          }
          session.data.maritalStatus = text;
          session.step = 8;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 8:
          if (text.length < 2) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(session.lang, 'እባክዎ የክርስትና ስም ያስገቡ።', 'Please enter your baptismal name.'),
              reply_markup: cancelOnlyReplyMarkup(session.lang),
            });
            return;
          }
          session.data.baptismalName = text;
          session.step = 9;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 9:
          if (text.length < 2) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(session.lang, 'እባክዎ የእናትዎን ሙሉ ስም ያስገቡ።', "Please enter your mother's name."),
              reply_markup: cancelOnlyReplyMarkup(session.lang),
            });
            return;
          }
          session.data.motherName = text;
          session.step = 10;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 10:
          if (text.length < 2) return;
          session.data.confessorName = text;
          session.step = 11;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 11:
          if (text.length < 4) return;
          session.data.confessorPhone = text;
          session.step = 12;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 12:
          if (text.length < 2) return;
          session.data.city = text;
          session.step = 13;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 13:
          if (text.length < 1) return;
          session.data.subCity = text;
          session.step = 14;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 14:
          if (text.length < 1) return;
          session.data.kebele = text;
          session.step = 15;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 15:
          if (text.length < 1) return;
          session.data.neighborhood = text;
          session.step = 16;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 16:
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(
              session.lang,
              '⚠️ በጽሑፍ የተጻፈ ስልክ አይቀበልም። እባክዎ ከታች ያለውን "Share Contact" ቁልፍ ይጫኑ።',
              '⚠️ Typed phone numbers are not accepted. Tap the Share Contact button below.'
            ),
          });
          return;
        case 17:
          if (text.length < 3) return;
          session.data.email = text;
          session.step = 18;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 18:
          if (text.length < 1) return;
          session.data.houseNumber = text;
          session.step = 19;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 19:
          if (text.length < 2) return;
          session.data.emergencyContactName = text;
          session.step = 20;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 20:
          if (text.length < 2) {
            await promptRegistrationStep(chatId, session);
            return;
          }
          session.data.emergencyContactRelation = text;
          session.step = 21;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 21:
          if (text.length < 6) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(session.lang, 'እባክዎ ትክክለኛ ስልክ ቁጥር ያስገቡ።', 'Please enter a valid phone number.'),
              reply_markup: cancelOnlyReplyMarkup(session.lang),
            });
            return;
          }
          session.data.emergencyContactPhone = text;
          session.data.emergencyContact = composeEmergencyContact(
            String(session.data.emergencyContactName || ''),
            String(session.data.emergencyContactRelation || ''),
            text
          );
          session.step = 22;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 22:
          if (text.length < 2) return;
          session.data.educationLevel = text;
          session.step = 23;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 23:
          if (text.length < 2) return;
          session.data.fieldOfStudy = text;
          session.step = 24;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 24:
          if (text.length < 2) {
            await promptRegistrationStep(chatId, session);
            return;
          }
          session.data.occupation = text;
          session.step = 25;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 25:
          if (text.length < 2) return;
          session.data.workSector = text;
          session.step = 26;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 26:
          if (text.length < 2) return;
          session.data.spiritualEducationLevel = text;
          session.step = 27;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 27:
          if (text.length < 2) return;
          session.data.yearJoinedEc = text;
          session.step = 28;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 28:
          await promptRegistrationStep(chatId, session);
          return;
        case 29:
          if (text.length < 2) return;
          session.data.previousSundaySchoolInfo = text;
          session.step = 30;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 30:
        case 31:
          await promptRegistrationStep(chatId, session);
          return;
        case 32:
          if (text.length < 2) return;
          session.data.preferredSkills = text;
          session.step = 33;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 33:
          await promptRegistrationStep(chatId, session);
          return;
        case 34:
          if (text.length < 2) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(session.lang, 'እባክዎ ሙሉ ሥምዎን እንደ ፊርማ ያስገቡ።', 'Please type your full name as your signature.'),
              reply_markup: cancelOnlyReplyMarkup(session.lang),
            });
            return;
          }
          session.data.memberSignature = text;
          session.step = 35;
          await saveBotSession(session);
          await promptRegistrationStep(chatId, session);
          return;
        case 35: {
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

            const deptCode = (draft.department as DepartmentCode) || 'HR';
            const mainDept = (draft.mainDepartment as MainDepartmentCode | undefined) || undefined;
            const subDept = draft.subDepartment ? (draft.subDepartment as DepartmentCode) : undefined;
            const resolvedEmergency = composeEmergencyContact(
              String(draft.emergencyContactName || ''),
              String(draft.emergencyContactRelation || ''),
              String(draft.emergencyContactPhone || ''),
              String(draft.emergencyContact || '')
            );

            let created: StudentRecord;
            try {
              created = await createStudent({
                fullName: String(draft.fullName),
                serviceTitle: draft.serviceTitle ? String(draft.serviceTitle) : undefined,
                baptismalName: String(draft.baptismalName),
                gender: (draft.gender as 'Male' | 'Female') || 'Male',
                birthDate: draft.birthDate ? String(draft.birthDate) : undefined,
                age: Number(draft.age || 18),
                birthPlace: draft.birthPlace ? String(draft.birthPlace) : undefined,
                maritalStatus: draft.maritalStatus ? String(draft.maritalStatus) : undefined,
                motherName: draft.motherName ? String(draft.motherName) : undefined,
                confessorName: draft.confessorName ? String(draft.confessorName) : undefined,
                confessorPhone: draft.confessorPhone ? String(draft.confessorPhone) : undefined,
                city: draft.city ? String(draft.city) : undefined,
                subCity: draft.subCity ? String(draft.subCity) : undefined,
                kebele: draft.kebele ? String(draft.kebele) : undefined,
                neighborhood: draft.neighborhood ? String(draft.neighborhood) : undefined,
                phone: String(draft.phone),
                email: draft.email ? String(draft.email) : undefined,
                houseNumber: draft.houseNumber ? String(draft.houseNumber) : undefined,
                emergencyContactName: draft.emergencyContactName ? String(draft.emergencyContactName) : undefined,
                emergencyContactRelation: draft.emergencyContactRelation ? String(draft.emergencyContactRelation) : undefined,
                emergencyContactPhone: draft.emergencyContactPhone ? String(draft.emergencyContactPhone) : undefined,
                emergencyContact: resolvedEmergency,
                educationLevel: String(draft.educationLevel),
                fieldOfStudy: draft.fieldOfStudy ? String(draft.fieldOfStudy) : undefined,
                occupation: String(draft.occupation),
                workSector: draft.workSector ? String(draft.workSector) : undefined,
                spiritualEducationLevel: draft.spiritualEducationLevel ? String(draft.spiritualEducationLevel) : undefined,
                yearJoinedEc: draft.yearJoinedEc ? String(draft.yearJoinedEc) : undefined,
                servedOtherSundaySchool:
                  draft.servedOtherSundaySchool === 'yes' || draft.servedOtherSundaySchool === 'no'
                    ? draft.servedOtherSundaySchool
                    : undefined,
                previousSundaySchoolInfo: draft.previousSundaySchoolInfo
                  ? String(draft.previousSundaySchoolInfo)
                  : undefined,
                mainDepartment: mainDept,
                subDepartment: subDept,
                department: deptCode,
                preferredSkills: draft.preferredSkills ? String(draft.preferredSkills) : undefined,
                pledgeAccepted: Boolean(draft.pledgeAccepted),
                memberSignature: draft.memberSignature ? String(draft.memberSignature) : undefined,
                pledgeSignedAt: draft.pledgeSignedAt ? String(draft.pledgeSignedAt) : undefined,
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

            const deptSummary = formatDepartmentHierarchyLabel(created, session.lang);
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(
                session.lang,
                `✅ የሰንበት ት/ቤት የውስጥ አባልነት ምዝገባዎ በተሳካ ሁኔታ ተልኳል!\nመለያ ቁጥር: ${created.idNumber}\nክፍል: ${deptSummary}\nሁኔታ: በመጠባበቅ ላይ (Pending Approval)\nአስተዳዳሪዎች ሲያጸድቁት ከታች ባለው "👤 የኔ መታወቂያና QR" ቁልፍ መታወቂያዎን ማውረድ ይችላሉ።`,
                `✅ Sunday School member registration submitted!\nID Number: ${created.idNumber}\nDepartment: ${deptSummary}\nStatus: Pending Admin Approval\nOnce approved, tap "👤 My ID Card & QR" below to receive your official card.`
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
      const caption = (msg.caption || '').trim();
      const hasAttachment = Boolean(msg.photo?.length || msg.document);
      const attachmentNote = msg.document
        ? `[Document attached: ${msg.document.file_name || 'file'}]`
        : msg.photo?.length
        ? '[Photo attached]'
        : '';
      const rawMessage = (text || caption).trim();
      const finalMessage = rawMessage
        ? attachmentNote
          ? `${rawMessage}\n${attachmentNote}`
          : rawMessage
        : attachmentNote;

      if (!finalMessage || (!hasAttachment && rawMessage.length < 2)) {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(
            session.lang,
            'እባክዎ የሚቀሩበትን ቀንና ምክንያት ወይም ጥያቄዎን በጽሑፍ ይላኩ።',
            'Please write a short message with the date(s) and reason (or your question) so the office can review it.'
          ),
          reply_markup: cancelOnlyReplyMarkup(session.lang),
        });
        return;
      }

      const dupCheck = await findRecentDuplicateTicket(telegramId, finalMessage);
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
        session.data.supportType === 'leave' ||
        finalMessage.toLowerCase().includes('leave') ||
        finalMessage.includes('ፈቃድ')
          ? 'leave'
          : 'inquiry';
      await createSupportTicket({
        studentId: student?.id,
        studentName: student?.fullName || `${msg.from?.first_name || 'Member'} ${msg.from?.last_name || ''}`.trim(),
        telegramId,
        department: student?.department || 'GEN',
        type: requestedType,
        message: finalMessage,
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
