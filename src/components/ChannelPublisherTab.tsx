import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  ChannelIntegrationStatus,
  ChannelPostCategory,
  ChannelPostLanguage,
  ChannelPostRecord,
  Language,
} from '../../shared/types';
import { apiFetch, compressImageFileToDataUrl } from '../lib/api';
import { pickText } from '../lib/i18n';

interface ChannelPublisherTabProps {
  lang: Language;
  channelStatus: ChannelIntegrationStatus | null;
  channelPosts: ChannelPostRecord[];
  onRefresh: () => Promise<void>;
  onStatusMessage: (msg: string) => void;
}

const CATEGORY_OPTIONS: Array<{ value: ChannelPostCategory; labelAm: string; labelEn: string }> = [
  { value: 'sunday_lesson', labelAm: 'የሰንበት ትምህርት', labelEn: 'Sunday Lesson' },
  { value: 'feast_event', labelAm: 'በዓልና መርሐ ግብር', labelEn: 'Feast & Event' },
  { value: 'choir_mezmur', labelAm: 'መዝሙርና ሥነ ጥበብ', labelEn: 'Choir & Hymns' },
  { value: 'jubilee_update', labelAm: 'የ50ኛ ዓመት ኢዮቤልዩ', labelEn: '50th Jubilee Update' },
  { value: 'general_notice', labelAm: 'አጠቃላይ ማስታወቂያ', labelEn: 'General Announcement' },
];

export function ChannelPublisherTab({
  lang,
  channelStatus,
  channelPosts,
  onRefresh,
  onStatusMessage,
}: ChannelPublisherTabProps) {
  const [language, setLanguage] = useState<ChannelPostLanguage>('both');
  const [category, setCategory] = useState<ChannelPostCategory>('general_notice');
  const [aiTopic, setAiTopic] = useState('');
  const [includeEmojis, setIncludeEmojis] = useState(true);
  const [includeHashtags, setIncludeHashtags] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [messageText, setMessageText] = useState('');
  const [aiGeneratedFlag, setAiGeneratedFlag] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [publishing, setPublishing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isConfigured = Boolean(channelStatus?.configured && channelStatus?.channelHandle);

  const handleGenerateAi = async () => {
    if (!aiTopic.trim()) {
      setNotice({
        ok: false,
        text: pickText(
          lang,
          'እባክዎ AI እንዲጽፍልዎት ርዕስ ወይም አጭር መረጃ ያስገቡ።',
          'Please enter a topic or brief details for the AI Writer.'
        ),
      });
      return;
    }
    setGenerating(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ text: string }>('/api/admin/channel/ai-write', {
        method: 'POST',
        body: JSON.stringify({
          topic: aiTopic.trim(),
          language,
          category,
          includeEmojis,
          includeHashtags,
        }),
      });
      setMessageText(res.text || '');
      setAiGeneratedFlag(true);
      setNotice({
        ok: true,
        text: pickText(
          lang,
          'ጽሑፉ በAI ተዘጋጅቷል። ከማተምዎ በፊት ማረም ይችላሉ።',
          'Draft generated. Review or edit it below before publishing.'
        ),
      });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setGenerating(false);
    }
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, 1280);
      setImageDataUrl(compressed);
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfigured) {
      setNotice({
        ok: false,
        text: pickText(
          lang,
          'የቴሌግራም ቻናል ግንኙነት ገና አልተዋቀረም። እባክዎ የሲስተም አስተዳዳሪውን ያነጋግሩ።',
          'Channel integration is not configured yet. Please contact the system administrator.'
        ),
      });
      return;
    }
    if (!messageText.trim() && !imageDataUrl) {
      setNotice({
        ok: false,
        text: pickText(
          lang,
          'እባክዎ የሚለቀቅ ጽሑፍ ወይም ፎቶ ያክሉ።',
          'Please write a message or attach an image before publishing.'
        ),
      });
      return;
    }

    setPublishing(true);
    setNotice(null);
    try {
      await apiFetch('/api/admin/channel/publish', {
        method: 'POST',
        body: JSON.stringify({
          messageText: messageText.trim(),
          imageDataUrl: imageDataUrl || undefined,
          category,
          language,
          aiGenerated: aiGeneratedFlag,
        }),
      });
      setMessageText('');
      setAiTopic('');
      setImageDataUrl('');
      setAiGeneratedFlag(false);
      await onRefresh();
      const okMsg = pickText(
        lang,
        `መልዕክቱ በተሳካ ሁኔታ ወደ ${channelStatus?.channelHandle} ተለቋል።`,
        `Published successfully to ${channelStatus?.channelHandle}.`
      );
      setNotice({ ok: true, text: okMsg });
      onStatusMessage(okMsg);
    } catch (err) {
      const errMsg = (err as Error).message;
      setNotice({ ok: false, text: errMsg });
      onStatusMessage(errMsg);
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteHistory = async (id: string) => {
    setDeletingId(id);
    try {
      await apiFetch(`/api/admin/channel/posts/${id}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setDeletingId(null);
    }
  };

  const categoryLabel = (code?: ChannelPostCategory) => {
    const found = CATEGORY_OPTIONS.find((o) => o.value === code);
    if (!found) return pickText(lang, 'ማስታወቂያ', 'Notice');
    return pickText(lang, found.labelAm, found.labelEn);
  };

  return (
    <div className="space-y-6">
      {/* Header / Channel Status Bar (Neutral, zero owner/superadmin names) */}
      <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-lg font-bold text-[#3D2314]">
            {pickText(lang, 'የኦፊሴላዊ ቻናል ማተሚያ እና AI ጸሐፊ', 'Official Channel Publisher & AI Writer')}
          </h2>
          <p className="text-xs text-[#6D4422]">
            {pickText(
              lang,
              'ጽሑፍ እና ፎቶ በቀጥታ ወደ ሰንበት ት/ቤቱ ኦፊሴላዊ የቴሌግራም ቻናል ይልኩ።',
              'Draft with AI, attach an optional photo, and publish directly to the official Telegram channel.'
            )}
          </p>
        </div>
        {isConfigured ? (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-mono-tabular">{channelStatus?.channelHandle}</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {pickText(
                lang,
                'ቻናሉ ገና አልተገናኘም — የሲስተም አስተዳዳሪውን ያነጋግሩ',
                'Channel not connected — contact system administrator'
              )}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: AI Writer + Compose Form */}
        <div className="lg:col-span-7 space-y-5">
          {/* AI Writer Panel */}
          <div className="rounded-xl border border-[#C5933A]/50 bg-[#F6EFE2] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#5C1616]">
              <Sparkles className="w-4 h-4" />
              <h3 className="font-semibold text-sm">
                {pickText(lang, 'AI የፖስት ጸሐፊ (አማርኛ / English)', 'AI Post Writer (Amharic / English)')}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#6D4422] mb-1">
                  {pickText(lang, 'ቋንቋ', 'Language')}
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as ChannelPostLanguage)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                >
                  <option value="both">{pickText(lang, 'አማርኛ + English (ሁለቱም)', 'Amharic + English (Both)')}</option>
                  <option value="am">{pickText(lang, 'አማርኛ ብቻ', 'Amharic Only')}</option>
                  <option value="en">{pickText(lang, 'English ብቻ', 'English Only')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#6D4422] mb-1">
                  {pickText(lang, 'የፖስት ምድብ', 'Post Category')}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ChannelPostCategory)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {pickText(lang, opt.labelAm, opt.labelEn)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              rows={3}
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder={pickText(
                lang,
                'ምሳሌ፡ የእሑድ መርሐ ግብር ማስታወቂያ፣ ሰዓት 2:00 ጠዋት፣ የትምህርት ርዕስ ስለ ቅድስት ሥላሴ...',
                'e.g., Sunday assembly reminder at 8:00 AM, choir practice Saturday 3:00 PM, topic on humility...'
              )}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 text-[11px] text-[#3D2314]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeEmojis}
                    onChange={(e) => setIncludeEmojis(e.target.checked)}
                    className="accent-[#5C1616]"
                  />
                  <span>{pickText(lang, 'ኢሞጂዎች', 'Emojis')}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeHashtags}
                    onChange={(e) => setIncludeHashtags(e.target.checked)}
                    className="accent-[#5C1616]"
                  />
                  <span>{pickText(lang, 'ሃሽታጎች', 'Hashtags')}</span>
                </label>
              </div>
              <button
                type="button"
                onClick={handleGenerateAi}
                disabled={generating}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#3D2314] hover:bg-[#2B170D] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>
                  {generating
                    ? pickText(lang, 'በመጻፍ ላይ...', 'Writing...')
                    : pickText(lang, 'በAI ጽሑፍ አዘጋጅ', 'Generate with AI')}
                </span>
              </button>
            </div>
          </div>

          {/* Compose & Upload Form */}
          <form
            onSubmit={handlePublish}
            className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#3D2314]">
                {pickText(lang, 'የቻናል ፖስት ጽሑፍ', 'Channel Post Message')}
              </label>
              <span
                className={`text-[11px] font-mono-tabular ${
                  imageDataUrl && messageText.length > 1024 ? 'text-amber-700' : 'text-[#6D4422]'
                }`}
              >
                {messageText.length} / 4000
                {imageDataUrl && messageText.length > 1024
                  ? pickText(lang, ' (ፎቶ + ጽሑፍ ተለይቶ ይላካል)', ' (photo + follow-up text)')
                  : ''}
              </span>
            </div>

            <textarea
              rows={8}
              value={messageText}
              onChange={(e) => {
                setMessageText(e.target.value);
                if (!e.target.value.trim()) setAiGeneratedFlag(false);
              }}
              placeholder={pickText(
                lang,
                'መልዕክትዎን እዚህ ይጻፉ ወይም ከላይ በAI ያዘጋጁ...',
                'Write your official channel post here, or draft it with the AI Writer above...'
              )}
              className="w-full px-3 py-2.5 text-xs leading-relaxed rounded-lg border border-[#DFD2BA] bg-white"
            />

            {/* Optional Image Attachment */}
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePickImage}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#C5933A] bg-white hover:bg-[#F4ECE0] text-xs font-semibold text-[#3D2314] cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 text-[#5C1616]" />
                  <span>
                    {imageDataUrl
                      ? pickText(lang, 'ፎቶ ቀይር', 'Change Image')
                      : pickText(lang, 'ፎቶ ያያይዙ (አማራጭ)', 'Attach Image (Optional)')}
                  </span>
                </button>
                {imageDataUrl && (
                  <button
                    type="button"
                    onClick={() => setImageDataUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-[11px] font-semibold text-red-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{pickText(lang, 'ፎቶ አስወግድ', 'Remove')}</span>
                  </button>
                )}
              </div>

              {imageDataUrl && (
                <div className="rounded-lg overflow-hidden border border-[#DFD2BA] bg-[#2B170D]/5 max-h-56 flex justify-center">
                  <img
                    src={imageDataUrl}
                    alt="Channel upload preview"
                    className="max-h-56 w-auto object-contain"
                  />
                </div>
              )}
            </div>

            {notice && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  notice.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {notice.text}
              </div>
            )}

            <button
              type="submit"
              disabled={publishing || !isConfigured}
              className="w-full py-2.5 rounded-lg bg-[#5C1616] hover:bg-[#430E0E] text-[#FAF6EE] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>
                {publishing
                  ? pickText(lang, 'ወደ ቻናል በመላክ ላይ...', 'Publishing to Channel...')
                  : pickText(lang, 'ወደ ኦፊሴላዊ ቻናል ልቀቅ', 'Publish to Official Channel')}
              </span>
            </button>
          </form>
        </div>

        {/* Right: Telegram Preview + Published History */}
        <div className="lg:col-span-5 space-y-5">
          {/* Live Preview */}
          <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6D4422]">
              {pickText(lang, 'የቴሌግራም ቅድመ-ዕይታ', 'Telegram Channel Preview')}
            </div>
            <div className="rounded-xl border border-[#DFD2BA] bg-white overflow-hidden">
              <div className="px-3.5 py-2 bg-[#F4ECE0] border-b border-[#DFD2BA] flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#5C1616]">
                  {isConfigured ? channelStatus?.channelHandle : pickText(lang, 'ኦፊሴላዊ ቻናል', 'Official Channel')}
                </span>
                <span className="text-[#6D4422]">{categoryLabel(category)}</span>
              </div>
              {imageDataUrl && (
                <img
                  src={imageDataUrl}
                  alt="Preview"
                  className="w-full max-h-56 object-cover bg-[#2B170D]/5"
                />
              )}
              <div className="p-3.5 text-xs text-[#3D2314] whitespace-pre-wrap leading-relaxed min-h-[72px]">
                {messageText.trim() ||
                  pickText(
                    lang,
                    'የመልዕክትዎ ቅድመ-ዕይታ እዚህ ይታያል።',
                    'Your post preview will appear here as you type or generate with AI.'
                  )}
              </div>
            </div>
          </div>

          {/* Published Posts History */}
          <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-3">
            <h3 className="font-semibold text-sm text-[#3D2314]">
              {pickText(lang, `የተለቀቁ ፖስቶች (${channelPosts.length})`, `Published Posts (${channelPosts.length})`)}
            </h3>

            {channelPosts.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6D4422]">
                {pickText(lang, 'እስካሁን የተለቀቀ ፖስት የለም።', 'No channel posts published yet.')}
              </div>
            ) : (
              <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {channelPosts.map((post) => (
                  <div
                    key={post.id}
                    className="rounded-lg border border-[#DFD2BA] bg-white p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                          <span className="font-mono-tabular text-[#5C1616]">{post.channelHandle}</span>
                          {post.category && (
                            <span className="px-1.5 py-0.5 rounded bg-[#F4ECE0] text-[#6D4422]">
                              {categoryLabel(post.category)}
                            </span>
                          )}
                          {post.aiGenerated && (
                            <span className="px-1.5 py-0.5 rounded bg-[#5C1616]/10 text-[#5C1616]">AI</span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#6D4422]">
                          {post.postedBy} · {new Date(post.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={deletingId === post.id}
                        onClick={() => handleDeleteHistory(post.id)}
                        className="p-1 text-[#5C1616] hover:bg-red-50 rounded cursor-pointer disabled:opacity-40"
                        title={pickText(lang, 'ከታሪክ ሰርዝ', 'Remove from dashboard history')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {post.imageDataUrl && (
                      <img
                        src={post.imageDataUrl}
                        alt="Published post"
                        className="w-full max-h-40 object-cover rounded border border-[#DFD2BA]"
                      />
                    )}
                    {post.messageText && (
                      <p className="text-xs text-[#3D2314] whitespace-pre-wrap line-clamp-6 leading-relaxed">
                        {post.messageText}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
