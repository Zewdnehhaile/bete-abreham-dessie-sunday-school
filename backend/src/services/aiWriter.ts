import { GoogleGenAI } from '@google/genai';
import { ChannelPostCategory, ChannelPostLanguage } from '../types.js';

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('AI Writer is not configured on the server (GEMINI_API_KEY missing).');
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return aiClient;
}

const CATEGORY_LABELS: Record<ChannelPostCategory, { am: string; en: string }> = {
  sunday_lesson: { am: 'የሰንበት ትምህርት', en: 'Sunday Lesson' },
  feast_event: { am: 'በዓልና መርሐ ግብር', en: 'Feast Day & Program' },
  choir_mezmur: { am: 'መዝሙርና ሥነ ጥበብ', en: 'Choir & Hymns' },
  jubilee_update: { am: 'የ50ኛ ዓመት ኢዮቤልዩ መረጃ', en: '50th Jubilee Update' },
  general_notice: { am: 'አጠቃላይ ማስታወቂያ', en: 'General Announcement' },
};

export interface GenerateChannelPostInput {
  topic: string;
  language: ChannelPostLanguage;
  category: ChannelPostCategory;
  includeEmojis?: boolean;
  includeHashtags?: boolean;
}

export async function generateChannelPost(input: GenerateChannelPostInput): Promise<string> {
  const topic = input.topic.trim();
  if (!topic) {
    throw new Error('Please enter a topic or brief note for the AI Writer.');
  }

  const ai = getAiClient();
  const cat = CATEGORY_LABELS[input.category] || CATEGORY_LABELS.general_notice;

  const languageRule =
    input.language === 'am'
      ? 'Write strictly in natural, reverent, well-crafted Amharic (አማርኛ).'
      : input.language === 'en'
      ? 'Write strictly in clear, dignified English.'
      : 'Write a clean bilingual post: first the full Amharic (አማርኛ) version, followed by a subtle divider line (———) and the matching English version.';

  const emojiRule =
    input.includeEmojis === false
      ? 'Do NOT use emojis.'
      : 'Use a few tasteful, dignified emojis appropriate for an Ethiopian Orthodox Sunday School channel (e.g., ✝️, 🕊️, 📖, 🎵, 📅, 📍, 🔔, ✨).';

  const hashtagRule =
    input.includeHashtags === false
      ? 'Do NOT include hashtags.'
      : 'End with 3–5 clean, searchable Amharic/English hashtags (e.g., #ቤተአብርሃም #ደሴ #BeteAbreham #SundaySchool #50thJubilee).';

  const systemInstruction = [
    'You are the official communications writer for Bete Abreham Cathedral Sunday School (ደሴ ቅድስት ቤተ አብርሃም ካቴድራል ሰንበት ትምህርት ቤት) in Dessie, Ethiopia.',
    'Write ready-to-publish Telegram channel posts that are warm, respectful, spiritual, clear, and concise (ideal length: 80–220 words per language).',
    'Never invent fake dates, times, phone numbers, URLs, or personal names that were not provided in the prompt.',
    'Output plain Telegram-friendly text only (no Markdown code fences, no meta commentary like "Here is your post").',
    'Do not mention AI, bots, or any developer/superadmin names.',
    languageRule,
    emojiRule,
    hashtagRule,
  ].join(' ');

  const userPrompt = [
    `Post category: ${cat.am} / ${cat.en}`,
    `Topic / details from the admin:`,
    topic,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    system_instruction: systemInstruction,
    input: userPrompt,
  });

  const text = (interaction.output_text || '').trim();
  if (!text) {
    throw new Error('The AI Writer returned an empty response. Please try again.');
  }
  return text;
}
