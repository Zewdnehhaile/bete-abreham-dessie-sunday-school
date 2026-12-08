import crypto from 'crypto';
import {
  Bot,
  InlineKeyboardButton,
  InputFile,
  Message,
} from 'node-telegram-bot-api/node';
import { DEPARTMENTS, DepartmentCode, StudentEditableFields, StudentRecord } from '../types.js';
import { MAX_PHOTO_BYTES } from '../utils/crypto.js';
import {
  BotWizardSession,
  createStudent,
  createSupportTicket,
  deleteBotSession,
  findAdminByTelegramId,
  findStudentByVerifiedPhone,
  findStudentsByTelegramId,
  getBotSession,
  listAlumniMemories,
  listStudents,
  saveBotSession,
  savePortalCode,
  updateStudent,
} from './datastore.js';
import { compressPhotoBufferToDataUrl, generateStudentIdCardPng } from './idCardGenerator.js';

let botInstance: Bot | null = null;
let botStarted = false;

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

export function isTelegramBotActive(): boolean {
  return Boolean(botInstance);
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

async function clearStaleBotDescriptions(bot: Bot): Promise<void> {
  try {
    for (const lang of ['', 'am', 'en']) {
      await bot.api
        .setMyDescription({
          description:
            lang === 'am'
              ? 'የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት — ፶ኛ ዓመት ኢዮቤልዩ የምዝገባ እና የመታወቂያ ቦት።'
              : 'Dessie Debre Betel Cathedral Bete Abreham Sunday School — 50th Jubilee Registration & ID Bot.',
          language_code: lang || undefined,
        })
        .catch(() => undefined);

      await bot.api
        .deleteMyCommands({
          language_code: lang || undefined,
        })
        .catch(() => undefined);
    }

    await bot.api.setMyCommands({
      commands: [
        { command: 'start', description: 'Start / ጀምር' },
        { command: 'register', description: 'Register Student / ምዝገባ' },
        { command: 'status', description: 'Check Status / ሁኔታ ፈትሽ' },
        { command: 'idcard', description: 'Download PNG ID Card / መታወቂያ አውርድ' },
        { command: 'edit', description: 'Edit Profile / መረጃ አስተካክል' },
        { command: 'portal_code', description: 'Parent Portal Code / የወላጅ ኮድ' },
        { command: 'support', description: 'Leave or Inquiry / ጥያቄ እና ፈቃድ' },
        { command: 'lang', description: 'Switch Amharic / English' },
      ],
    });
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

function t(lang: 'am' | 'en', am: string, en: string): string {
  return lang === 'am' ? am : en;
}

function mainMenuInline(lang: 'am' | 'en', isAdmin: boolean): InlineKeyboardButton[][] {
  const rows: InlineKeyboardButton[][] = [
    [
      {
        text: t(lang, '📝 አዲስ ምዝገባ (10 ደረጃዎች)', '📝 New Registration (10 Steps)'),
        callback_data: 'menu:register',
      },
    ],
    [
      { text: t(lang, '🔍 ሁኔታ ፈትሽ', '🔍 Check Status'), callback_data: 'menu:status' },
      { text: t(lang, '🪪 PNG መታወቂያ', '🪪 Download ID Card'), callback_data: 'menu:idcard' },
    ],
    [
      { text: t(lang, '✏️ መረጃ አስተካክል', '✏️ Edit Profile'), callback_data: 'menu:edit' },
      { text: t(lang, '💬 ፈቃድ / ጥያቄ', '💬 Support / Leave'), callback_data: 'menu:support' },
    ],
    [
      { text: t(lang, '🔐 የወላጅ ፖርታል ኮድ', '🔐 Parent Portal Code'), callback_data: 'menu:portal_code' },
      { text: lang === 'am' ? '🌐 Switch to English' : '🌐 ወደ አማርኛ ቀይር', callback_data: 'menu:toggle_lang' },
    ],
  ];
  if (isAdmin) {
    rows.push([{ text: t(lang, '🛡️ የአስተዳዳሪ ማጠቃለያ', '🛡️ Admin Summary'), callback_data: 'menu:admin_stats' }]);
  }
  return rows;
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
    console.warn('[telegram] TELEGRAM_BOT_TOKEN is not set. Telegram bot polling is paused until configured.');
    return;
  }

  const bot = new Bot(token);
  botInstance = bot;

  clearStaleBotDescriptions(bot);
  console.log('[telegram] @BeteAbrehamRegistrationBot polling started.');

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
      `ሰላም! ወደ የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት ቦት እንኳን በደህና መጡ።\n፶ኛ ዓመት ወርቃማ ኢዮቤልዩ (1969–2019 ዓ.ም)${adminBanner}`,
      `Welcome to Dessie Debre Betel Cathedral — Bete Abreham Sunday School Bot.\n50th Golden Jubilee (1969–2019 E.C.)${adminBanner}`
    );

    await bot.api.sendMessage({
      chat_id: chatId,
      text,
      reply_markup: { inline_keyboard: mainMenuInline(lang, Boolean(adminUser)) },
    });
  };

  const promptRegistrationStep = async (chatId: number, session: BotWizardSession) => {
    const l = session.lang;
    switch (session.step) {
      case 1:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(l, '1/10 — ሙሉ ስምዎን (ከነአያት) ያስገቡ፦', '1/10 — Enter your Full Name:'),
          reply_markup: { remove_keyboard: true },
        });
        break;
      case 2:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(l, '2/10 — የክርስትና ስምዎን ያስገቡ፦', '2/10 — Enter your Baptismal Name:'),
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
        });
        break;
      case 5:
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(l, '5/10 — የትምህርት ደረጃዎን ያስገቡ (ለምሳሌ 8ኛ ክፍል፣ ዲግሪ)፦', '5/10 — Enter your Education Level:'),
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
            keyboard: [[{ text: t(l, '📱 ስልክ ቁጥሬን አጋራ / Share Contact', '📱 Share Verified Phone'), request_contact: true }]],
            resize_keyboard: true,
            one_time_keyboard: true,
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
        });
        break;
    }
  };

  const handleVerifiedAction = async (
    chatId: number,
    telegramId: string,
    action: 'status' | 'idcard' | 'edit' | 'portal_code',
    lang: 'am' | 'en'
  ) => {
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
          keyboard: [[{ text: t(lang, '📱 ስልኬን አረጋግጥ / Verify My Phone', '📱 Verify My Phone'), request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true,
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
          `📋 የምዝገባ ሁኔታ\nስም: ${student.fullName}\nመለያ ቁጥር: ${student.idNumber}\nክፍል: ${dept?.nameAm || student.department}\nሁኔታ: ${student.status.toUpperCase()}\nየለውጥ ጥያቄ: ${student.editStatus === 'pending' ? 'በመጠባበቅ ላይ (Pending)' : 'የለም'}`,
          `📋 Registration Status\nName: ${student.fullName}\nID Number: ${student.idNumber}\nDepartment: ${dept?.nameEn || student.department}\nStatus: ${student.status.toUpperCase()}\nEdit Request: ${student.editStatus === 'pending' ? 'Pending Approval' : 'None'}`
        ),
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
            `Your registration status is "${student.status}". PNG ID Cards are issued once approved by Sunday School admins.`
          ),
        });
        return;
      }
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(lang, '🪪 PNG መታወቂያ በማዘጋጀት ላይ...', '🪪 Generating your PNG ID Card...'),
      });
      const pngBuffer = await generateStudentIdCardPng(student, 'combined');
      await bot.api.sendPhoto({
        chat_id: chatId,
        photo: new InputFile(new Uint8Array(pngBuffer), {
          filename: `${student.idNumber}.png`,
          contentType: 'image/png',
        }),
        caption: `${student.fullName} · ${student.idNumber}`,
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

  bot.on('callback_query', async (ctx) => {
    const query = ctx.callbackQuery;
    if (!query) return;
    const chatId = query.message?.chat.id;
    const telegramId = String(query.from.id);
    const data = query.data || '';
    if (!chatId) return;

    await ctx.answerCallbackQuery().catch(() => undefined);
    const session = await getOrInitSession(String(chatId));

    if (data === 'menu:toggle_lang') {
      session.lang = session.lang === 'am' ? 'en' : 'am';
      await saveBotSession(session);
      await sendMainMenu(chatId, telegramId, session.lang);
      return;
    }

    if (data === 'menu:register') {
      session.flow = 'register';
      session.step = 1;
      session.data = { telegramUsername: query.from.username || '' };
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
      return;
    }

    if (data === 'menu:status') {
      await handleVerifiedAction(chatId, telegramId, 'status', session.lang);
      return;
    }

    if (data === 'menu:idcard') {
      await handleVerifiedAction(chatId, telegramId, 'idcard', session.lang);
      return;
    }

    if (data === 'menu:edit') {
      await handleVerifiedAction(chatId, telegramId, 'edit', session.lang);
      return;
    }

    if (data === 'menu:portal_code') {
      await handleVerifiedAction(chatId, telegramId, 'portal_code', session.lang);
      return;
    }

    if (data === 'menu:support') {
      session.flow = 'support';
      session.step = 1;
      session.data = {};
      await saveBotSession(session);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          session.lang,
          '💬 የፈቃድ ጥያቄዎን ወይም መልዕክትዎን ይጻፉ፦',
          '💬 Write your leave request or inquiry for the Sunday School office:'
        ),
      });
      return;
    }

    if (data === 'menu:admin_stats') {
      const adminUser = await findAdminByTelegramId(telegramId);
      if (!adminUser) return;
      const [students, alumni] = await Promise.all([listStudents(), listAlumniMemories(false)]);
      const pendingReg = students.filter((s) => s.status === 'pending').length;
      const pendingEdits = students.filter((s) => s.editStatus === 'pending').length;
      const approved = students.filter((s) => s.status === 'approved').length;
      const pendingAlumni = alumni.filter((a) => a.status === 'pending').length;
      await bot.api.sendMessage({
        chat_id: chatId,
        text: `🛡️ Admin Summary (${adminUser.fullName})\n• Approved Students: ${approved}\n• Pending Registrations: ${pendingReg}\n• Pending Profile Edits: ${pendingEdits}\n• Pending Alumni Memories: ${pendingAlumni}`,
      });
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
            keyboard: [[{ text: t(session.lang, '📱 ስልክ አጋራ', '📱 Share Contact'), request_contact: true }]],
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        });
      } else if (fieldKey === 'photoDataUrl') {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, 'አዲሱን ፎቶዎን ይላኩ (<= 5 MB)፦', 'Send your new photo (<= 5 MB):'),
        });
      } else {
        const meta = EDITABLE_FIELD_KEYS.find((f) => f.key === fieldKey);
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, `አዲሱን ${meta?.am || fieldKey} ያስገቡ፦`, `Enter new value for ${meta?.en || fieldKey}:`),
        });
      }
      return;
    }

    if (data.startsWith('edit_gender:') && session.flow === 'edit' && session.editStudentId) {
      const gender = data.split(':')[1] === 'Female' ? 'Female' : 'Male';
      await queueStudentPendingEdit(chatId, session, { gender }, bot);
      return;
    }

    if (data.startsWith('edit_dept:') && session.flow === 'edit' && session.editStudentId) {
      const dept = data.split(':')[1] as DepartmentCode;
      if (!VALID_DEPARTMENTS.includes(dept)) return;
      await queueStudentPendingEdit(chatId, session, { department: dept }, bot);
    }
  });

  bot.on('message', async (ctx) => {
    const msg = ctx.message;
    if (!msg) return;
    const chatId = msg.chat.id;
    const telegramId = String(msg.from?.id || '');
    const text = (msg.text || '').trim();
    if (!telegramId) return;

    const session = await getOrInitSession(String(chatId));

    if (text === '/start') {
      await deleteBotSession(String(chatId));
      await sendMainMenu(chatId, telegramId, session.lang);
      return;
    }
    if (text === '/lang') {
      session.lang = session.lang === 'am' ? 'en' : 'am';
      await saveBotSession(session);
      await sendMainMenu(chatId, telegramId, session.lang);
      return;
    }
    if (text === '/register') {
      session.flow = 'register';
      session.step = 1;
      session.data = { telegramUsername: msg.from?.username || '' };
      await saveBotSession(session);
      await promptRegistrationStep(chatId, session);
      return;
    }
    if (text === '/status') {
      await handleVerifiedAction(chatId, telegramId, 'status', session.lang);
      return;
    }
    if (text === '/idcard') {
      await handleVerifiedAction(chatId, telegramId, 'idcard', session.lang);
      return;
    }
    if (text === '/edit') {
      await handleVerifiedAction(chatId, telegramId, 'edit', session.lang);
      return;
    }
    if (text === '/portal_code') {
      await handleVerifiedAction(chatId, telegramId, 'portal_code', session.lang);
      return;
    }
    if (text === '/support') {
      session.flow = 'support';
      session.step = 1;
      await saveBotSession(session);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(session.lang, '💬 መልዕክትዎን ይጻፉ፦', '💬 Enter your leave request or inquiry:'),
      });
      return;
    }
    if (text === '/admin_stats') {
      const adminUser = await findAdminByTelegramId(telegramId);
      if (!adminUser) {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, 'ይህ ትዕዛዝ ለአስተዳዳሪዎች ብቻ ነው።', 'This command is restricted to verified admins.'),
        });
        return;
      }
      const [students, alumni] = await Promise.all([listStudents(), listAlumniMemories(false)]);
      await bot.api.sendMessage({
        chat_id: chatId,
        text: `🛡️ ${adminUser.fullName} (${adminUser.role})\nApproved Students: ${students.filter((s) => s.status === 'approved').length}\nPending Students: ${students.filter((s) => s.status === 'pending').length}\nPending Edits: ${students.filter((s) => s.editStatus === 'pending').length}\nPending Alumni: ${alumni.filter((a) => a.status === 'pending').length}`,
      });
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
        session.data.phone = msg.contact.phone_number;
        session.step = 7;
        await saveBotSession(session);
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, '✅ ስልክ ተረጋግጧል።', '✅ Phone verified.'),
          reply_markup: { remove_keyboard: true },
        });
        await promptRegistrationStep(chatId, session);
        return;
      }

      if (session.flow === 'edit' && session.editField === 'phone' && session.editStudentId) {
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, '✅ አዲሱ ስልክ ተቀብሏል።', '✅ New verified phone received.'),
          reply_markup: { remove_keyboard: true },
        });
        await queueStudentPendingEdit(chatId, session, { phone: msg.contact.phone_number }, bot);
        return;
      }

      if (session.flow === 'status_verify' || session.flow === 'card_verify') {
        const phoneMatches = await findStudentByVerifiedPhone(msg.contact.phone_number);
        const safeMatch = phoneMatches.find((s) => !s.telegramId || s.telegramId === telegramId);
        const conflict = phoneMatches.find((s) => s.telegramId && s.telegramId !== telegramId);
        if (conflict && !safeMatch) {
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(
              session.lang,
              '⚠️ ይህ ስልክ ቁጥር ቀደም ሲል ከሌላ የቴሌግራም መለያ ጋር ተያይዟል። እባክዎ የሰንበት ት/ቤቱን አስተዳደር ያነጋግሩ።',
              '⚠️ This phone number is linked to a different Telegram account. Please contact the Sunday School admin desk.'
            ),
            reply_markup: { remove_keyboard: true },
          });
          await deleteBotSession(String(chatId));
          return;
        }
        if (!safeMatch) {
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(session.lang, 'በዚህ የተረጋገጠ ስልክ የተመዘገበ ተማሪ አልተገኘም።', 'No registration found for this verified phone.'),
            reply_markup: { remove_keyboard: true },
          });
          await deleteBotSession(String(chatId));
          return;
        }

        if (!safeMatch.telegramId) {
          await updateStudent(safeMatch.id, { telegramId, telegramUsername: msg.from?.username || '' });
        }
        const pendingAction = (session.data.pendingAction as 'status' | 'idcard' | 'edit' | 'portal_code') || 'status';
        await deleteBotSession(String(chatId));
        await bot.api.sendMessage({
          chat_id: chatId,
          text: t(session.lang, '✅ ማንነትዎ ተረጋግጧል።', '✅ Ownership verified.'),
          reply_markup: { remove_keyboard: true },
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
          const photoRes = await downloadAndCompressTelegramPhoto(bot, msg);
          if (!photoRes.ok) {
            if (photoRes.error === 'TOO_LARGE') {
              await bot.api.sendMessage({
                chat_id: chatId,
                text: t(session.lang, '❌ ፎቶው ከ5 MB በላይ ነው። እባክዎ አነስ ያለ ፎቶ ይላኩ።', '❌ Photo exceeds 5 MB. Please send a smaller photo.'),
              });
            } else {
              await bot.api.sendMessage({
                chat_id: chatId,
                text: t(
                  session.lang,
                  '❌ የመታወቂያ ፎቶ ግዴታ ነው። እባክዎ ፎቶ ይላኩ (ጽሑፍ ወይም ሌላ ፋይል አይቀበልም)።',
                  '❌ Student ID Photo is MANDATORY. Please send a photo image.'
                ),
              });
            }
            return;
          }

          const existingOwned = await findStudentsByTelegramId(telegramId);
          if (existingOwned.length > 0) {
            await bot.api.sendMessage({
              chat_id: chatId,
              text: t(
                session.lang,
                `ℹ️ በዚህ የቴሌግራም መለያ ቀደም ሲል የተመዘገበ መረጃ አለ (${existingOwned[0].idNumber})። ለማስተካከል /edit ይጠቀሙ።`,
                `ℹ️ A registration already exists for your Telegram account (${existingOwned[0].idNumber}). Use /edit to request updates.`
              ),
            });
            await deleteBotSession(String(chatId));
            return;
          }

          const created = await createStudent({
            fullName: String(session.data.fullName),
            baptismalName: String(session.data.baptismalName),
            gender: (session.data.gender as 'Male' | 'Female') || 'Male',
            age: Number(session.data.age || 18),
            educationLevel: String(session.data.educationLevel),
            phone: String(session.data.phone),
            department: (session.data.department as DepartmentCode) || 'GEN',
            occupation: String(session.data.occupation),
            emergencyContact: String(session.data.emergencyContact),
            photoDataUrl: photoRes.dataUrl,
            telegramId,
            telegramUsername: msg.from?.username || '',
            status: 'pending',
          });

          await deleteBotSession(String(chatId));
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(
              session.lang,
              `✅ ምዝገባዎ በተሳካ ሁኔታ ተልኳል!\nመለያ ቁጥር: ${created.idNumber}\nሁኔታ: በመጠባበቅ ላይ (Pending Approval)\nአስተዳዳሪዎች ሲያጸድቁት የPNG መታወቂያዎን በ /idcard ማውረድ ይችላሉ።`,
              `✅ Registration submitted!\nID Number: ${created.idNumber}\nStatus: Pending Admin Approval\nOnce approved, use /idcard to download your PNG ID Card.`
            ),
          });
          return;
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
          });
          return;
        }
        await queueStudentPendingEdit(chatId, session, { photoDataUrl: photoRes.dataUrl }, bot);
        return;
      }

      if (field === 'age') {
        const age = Number.parseInt(text, 10);
        if (Number.isNaN(age) || age < 4 || age > 99) {
          await bot.api.sendMessage({
            chat_id: chatId,
            text: t(session.lang, 'ትክክለኛ ዕድሜ (4–99) ያስገቡ።', 'Enter valid age (4–99).'),
          });
          return;
        }
        await queueStudentPendingEdit(chatId, session, { age }, bot);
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
      await queueStudentPendingEdit(chatId, session, { [field]: text } as Partial<StudentEditableFields>, bot);
      return;
    }

    // Active Support / Leave Desk Flow
    if (session.flow === 'support') {
      if (text.length < 3) return;
      const matches = await resolveVerifiedStudents(telegramId);
      const student = matches[0];
      await createSupportTicket({
        studentId: student?.id,
        studentName: student?.fullName || `${msg.from?.first_name || 'Member'} ${msg.from?.last_name || ''}`.trim(),
        telegramId,
        department: student?.department || 'GEN',
        type: text.toLowerCase().includes('leave') || text.includes('ፈቃድ') ? 'leave' : 'inquiry',
        message: text,
      });
      await deleteBotSession(String(chatId));
      await bot.api.sendMessage({
        chat_id: chatId,
        text: t(
          session.lang,
          '✅ መልዕክትዎ ለሰንበት ት/ቤቱ ጽ/ቤት ደርሷል። ምላሹ በዚሁ ቦት ይላክልዎታል።',
          '✅ Your inquiry has been forwarded to the Sunday School desk. Replies will arrive right here.'
        ),
      });
      return;
    }

    await sendMainMenu(chatId, telegramId, session.lang);
  });

  bot.startPolling().catch((err) => {
    console.error('[telegram] Polling stopped:', (err as Error).message);
  });
}

async function queueStudentPendingEdit(
  chatId: number,
  session: BotWizardSession,
  patch: Partial<StudentEditableFields>,
  bot: Bot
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
  await deleteBotSession(String(chatId));
  await bot.api.sendMessage({
    chat_id: chatId,
    text: t(
      session.lang,
      '✅ የለውጥ ጥያቄዎ ተመዝግቧል። አስተዳዳሪዎች ሲያጸድቁት በመታወቂያዎ ላይ ይዘምናል።',
      '✅ Your edit request has been queued for Admin approval before updating your official card.'
    ),
  });
}
