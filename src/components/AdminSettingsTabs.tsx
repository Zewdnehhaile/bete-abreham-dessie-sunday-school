import React, { useEffect, useState } from 'react';
import { Camera, Check, CheckCircle2, Download, Eye, EyeOff, Globe, ImagePlus, Loader2, MessageSquareHeart, Plus, Send, Trash2, Users, X, ZoomIn } from 'lucide-react';
import {
  AdminRole,
  AdminUser,
  AlumniMemory,
  ChannelIntegrationAdminView,
  DepartmentCode,
  DEPARTMENTS,
  GalleryCategory,
  GalleryItem,
  Language,
  PublicSiteConfig,
} from '../../shared/types';
import { apiFetch, buildApiUrl, compressImageFileToDataUrl, getAuthToken } from '../lib/api';
import { pickText } from '../lib/i18n';
import cathedralRealExterior from '../assets/images/dessie_debre_betel_exterior.jpg';

interface AdminSettingsTabsProps {
  lang: Language;
  config: PublicSiteConfig;
  alumni: AlumniMemory[];
  adminUsers: AdminUser[];
  onRefreshAll: () => Promise<void>;
  onStatusMessage: (msg: string) => void;
}

export function AdminSettingsTabs({
  lang,
  config,
  alumni,
  adminUsers,
  onRefreshAll,
  onStatusMessage,
}: AdminSettingsTabsProps) {
  const [activeSection, setActiveSection] = useState<'website' | 'alumni' | 'staff' | 'channel' | 'gallery'>('website');
  const [draft, setDraft] = useState<PublicSiteConfig>(config);
  const [savingConfig, setSavingConfig] = useState(false);
  const [inspectedAlumni, setInspectedAlumni] = useState<AlumniMemory | null>(null);
  const pendingAlumniCount = alumni.filter((m) => m.status === 'pending').length;

  // New Admin/Teacher form
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('teacher');
  const [newDepts, setNewDepts] = useState<DepartmentCode[]>(['EDU']);
  const [newEmail, setNewEmail] = useState('');
  const [newTelegramId, setNewTelegramId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [editingEmailId, setEditingEmailId] = useState<string | null>(null);
  const [editingEmailValue, setEditingEmailValue] = useState('');
  const [savingEmailId, setSavingEmailId] = useState<string | null>(null);

  // Exact-location inline success/error feedback states
  const [configNotice, setConfigNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [alumniNotice, setAlumniNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [staffCreateNotice, setStaffCreateNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [staffRowNotice, setStaffRowNotice] = useState<{ userId: string; ok: boolean; text: string } | null>(null);

  // Official Telegram Channel & Bot Integration (Super Admin Only)
  const [channelView, setChannelView] = useState<ChannelIntegrationAdminView | null>(null);
  const [channelHandleInput, setChannelHandleInput] = useState('');
  const [channelBotTokenInput, setChannelBotTokenInput] = useState('');
  const [showChannelBotToken, setShowChannelBotToken] = useState(false);
  const [savingChannel, setSavingChannel] = useState(false);
  const [testingChannel, setTestingChannel] = useState(false);
  const [channelNotice, setChannelNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Official Parish Photo Gallery Manager
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [galleryTitleAm, setGalleryTitleAm] = useState('');
  const [galleryTitleEn, setGalleryTitleEn] = useState('');
  const [galleryCaptionEn, setGalleryCaptionEn] = useState('');
  const [galleryDateLabel, setGalleryDateLabel] = useState('');
  const [galleryCategory, setGalleryCategory] = useState<GalleryCategory>('events');
  const [galleryImageDataUrl, setGalleryImageDataUrl] = useState('');
  const [gallerySaving, setGallerySaving] = useState(false);
  const [galleryDeletingId, setGalleryDeletingId] = useState<string | null>(null);
  const [galleryNotice, setGalleryNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<ChannelIntegrationAdminView>('/api/admin/channel/config')
      .then((res) => {
        if (!active) return;
        setChannelView(res);
        setChannelHandleInput(res.channelHandle || '');
      })
      .catch(() => {
        // Ignore initial load error; notice displays on save/test
      });
    apiFetch<{ items: GalleryItem[] }>('/api/admin/gallery')
      .then((res) => {
        if (active) setGalleryItems(res.items || []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleUploadGalleryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!galleryImageDataUrl) {
      setGalleryNotice({ ok: false, text: pickText(lang, 'እባክዎ መጀመሪያ ፎቶ ይምረጡ።', 'Please choose a photo first.') });
      return;
    }
    setGallerySaving(true);
    setGalleryNotice(null);
    try {
      const res = await apiFetch<{ item: GalleryItem }>('/api/admin/gallery', {
        method: 'POST',
        body: JSON.stringify({
          titleAm: galleryTitleAm.trim(),
          titleEn: galleryTitleEn.trim(),
          captionEn: galleryCaptionEn.trim(),
          dateLabel: galleryDateLabel.trim(),
          category: galleryCategory,
          imageDataUrl: galleryImageDataUrl,
        }),
      });
      setGalleryItems((prev) => [res.item, ...prev]);
      setGalleryTitleAm('');
      setGalleryTitleEn('');
      setGalleryCaptionEn('');
      setGalleryDateLabel('');
      setGalleryImageDataUrl('');
      setGalleryNotice({ ok: true, text: pickText(lang, 'ፎቶው ወደ ጋለሪ ተጨምሯል።', 'Photo added to public Gallery.') });
    } catch (err) {
      setGalleryNotice({ ok: false, text: (err as Error).message });
    } finally {
      setGallerySaving(false);
    }
  };

  const handleDeleteGalleryItem = async (id: string) => {
    setGalleryDeletingId(id);
    setGalleryNotice(null);
    try {
      await apiFetch(`/api/admin/gallery/${id}`, { method: 'DELETE' });
      setGalleryItems((prev) => prev.filter((item) => item.id !== id));
      setGalleryNotice({ ok: true, text: pickText(lang, 'ፎቶው ከጋለሪ ተሰርዟል።', 'Photo removed from Gallery.') });
    } catch (err) {
      setGalleryNotice({ ok: false, text: (err as Error).message });
    } finally {
      setGalleryDeletingId(null);
    }
  };

  const handleSaveChannelConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingChannel(true);
    setChannelNotice(null);
    try {
      const res = await apiFetch<ChannelIntegrationAdminView & { channelTitle?: string; verified?: boolean }>(
        '/api/admin/channel/config',
        {
          method: 'PUT',
          body: JSON.stringify({
            channelHandle: channelHandleInput.trim(),
            botToken: channelBotTokenInput.trim() || undefined,
          }),
        }
      );
      setChannelView(res);
      setChannelHandleInput(res.channelHandle || '');
      setChannelBotTokenInput('');
      await onRefreshAll();
      const msg = `Connected & verified ${res.channelTitle || res.channelHandle}${
        res.botUsername ? ` via @${res.botUsername}` : ''
      }.`;
      setChannelNotice({ ok: true, text: msg });
      onStatusMessage(msg);
    } catch (err) {
      const msg = (err as Error).message;
      setChannelNotice({ ok: false, text: msg });
    } finally {
      setSavingChannel(false);
    }
  };

  const handleClearDedicatedToken = async () => {
    setSavingChannel(true);
    setChannelNotice(null);
    try {
      const res = await apiFetch<ChannelIntegrationAdminView>('/api/admin/channel/config', {
        method: 'PUT',
        body: JSON.stringify({
          channelHandle: channelHandleInput.trim() || channelView?.channelHandle || '',
          clearDedicatedToken: true,
        }),
      });
      setChannelView(res);
      setChannelBotTokenInput('');
      await onRefreshAll();
      setChannelNotice({
        ok: true,
        text: 'Dedicated token cleared. Using the default server bot token.',
      });
    } catch (err) {
      setChannelNotice({ ok: false, text: (err as Error).message });
    } finally {
      setSavingChannel(false);
    }
  };

  const handleTestChannelConnection = async () => {
    setTestingChannel(true);
    setChannelNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; botUsername?: string; channelTitle?: string }>(
        '/api/admin/channel/test',
        { method: 'POST' }
      );
      setChannelNotice({
        ok: true,
        text: `Verified access to "${res.channelTitle || channelView?.channelHandle}"${
          res.botUsername ? ` as @${res.botUsername}` : ''
        }.`,
      });
    } catch (err) {
      setChannelNotice({ ok: false, text: (err as Error).message });
    } finally {
      setTestingChannel(false);
    }
  };

  const toggleDeptSelection = (code: DepartmentCode) => {
    setNewDepts((prev) =>
      prev.includes(code) ? prev.filter((d) => d !== code) : [...prev, code]
    );
  };

  const handleSaveSiteConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigNotice(null);
    try {
      await apiFetch('/api/admin/site-config', {
        method: 'PUT',
        body: JSON.stringify(draft),
      });
      await onRefreshAll();
      const msg = pickText(lang, 'የድረ-ገጽ እና የኢዮቤልዩ ቅንብሮች ተቀምጠዋል።', 'Website & 50th Jubilee settings saved.');
      setConfigNotice({ ok: true, text: msg });
      onStatusMessage(msg);
    } catch (err) {
      const msg = (err as Error).message;
      setConfigNotice({ ok: false, text: msg });
      onStatusMessage(msg);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleModerateAlumni = async (id: string, status: 'approved' | 'rejected') => {
    setAlumniNotice(null);
    try {
      await apiFetch(`/api/admin/alumni/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefreshAll();
      setAlumniNotice({
        ok: true,
        text: pickText(
          lang,
          status === 'approved' ? 'የቀድሞ ተማሪ ማስታወሻ ጸድቋል።' : 'የቀድሞ ተማሪ ማስታወሻ ታግዷል።',
          status === 'approved' ? 'Alumni memory approved.' : 'Alumni memory rejected.'
        ),
      });
    } catch (err) {
      setAlumniNotice({ ok: false, text: (err as Error).message });
    }
  };

  const handleDeleteAlumni = async (id: string) => {
    setAlumniNotice(null);
    try {
      await apiFetch(`/api/admin/alumni/${id}`, { method: 'DELETE' });
      await onRefreshAll();
      setAlumniNotice({ ok: true, text: pickText(lang, 'ማስታወሻው ተሰርዟል።', 'Alumni memory deleted.') });
    } catch (err) {
      setAlumniNotice({ ok: false, text: (err as Error).message });
    }
  };

  const handleExportAlumniCsv = async () => {
    setAlumniNotice(null);
    try {
      const token = getAuthToken();
      const res = await fetch(buildApiUrl('/api/admin/alumni/export.csv'), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bete-abreham-50th-alumni.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setAlumniNotice({ ok: false, text: (err as Error).message });
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    setStaffCreateNotice(null);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername,
          fullName: newFullName,
          role: newRole,
          departments: newRole === 'admin' ? DEPARTMENTS.map((d) => d.code) : newDepts,
          email: newEmail,
          telegramId: newTelegramId,
          password: newPassword,
        }),
      });
      setNewUsername('');
      setNewFullName('');
      setNewEmail('');
      setNewTelegramId('');
      setNewPassword('');
      setShowNewPassword(false);
      await onRefreshAll();
      const msg = pickText(lang, 'አዲስ የአስተዳዳሪ/መምህር መለያ ተፈጥሯል።', 'Staff account created.');
      setStaffCreateNotice({ ok: true, text: msg });
      onStatusMessage(msg);
    } catch (err) {
      const msg = (err as Error).message;
      setStaffCreateNotice({ ok: false, text: msg });
      onStatusMessage(msg);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleSaveStaffEmail = async (u: AdminUser) => {
    setSavingEmailId(u.id);
    setStaffRowNotice(null);
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ email: editingEmailValue.trim() }),
      });
      setEditingEmailId(null);
      setEditingEmailValue('');
      await onRefreshAll();
      const msg = pickText(lang, 'የGoogle ኢሜይል ተዘምኗል።', 'Staff Google email saved.');
      setStaffRowNotice({ userId: u.id, ok: true, text: msg });
      onStatusMessage(msg);
    } catch (err) {
      const msg = (err as Error).message;
      setStaffRowNotice({ userId: u.id, ok: false, text: msg });
      onStatusMessage(msg);
    } finally {
      setSavingEmailId(null);
    }
  };

  const handleToggleUserActive = async (u: AdminUser) => {
    setStaffRowNotice(null);
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !u.active }),
      });
      await onRefreshAll();
      setStaffRowNotice({
        userId: u.id,
        ok: true,
        text: u.active
          ? pickText(lang, 'መለያው ታግዷል።', 'Account disabled.')
          : pickText(lang, 'መለያው ነቅቷል።', 'Account enabled.'),
      });
    } catch (err) {
      setStaffRowNotice({ userId: u.id, ok: false, text: (err as Error).message });
    }
  };

  const handleDeleteUser = async (id: string) => {
    setStaffRowNotice(null);
    try {
      await apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
      await onRefreshAll();
      setStaffRowNotice({
        userId: id,
        ok: true,
        text: pickText(lang, 'መለያው ተሰርዟል።', 'Account deleted.'),
      });
    } catch (err) {
      setStaffRowNotice({ userId: id, ok: false, text: (err as Error).message });
    }
  };

  const sectionTabs: Array<{
    id: 'website' | 'alumni' | 'staff' | 'channel' | 'gallery';
    labelAm: string;
    labelEn: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'website', labelAm: 'ድረ-ገጽ እና ኢዮቤልዩ', labelEn: 'Website & Jubilee', icon: <Globe className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'gallery', labelAm: 'ፎቶ ጋለሪ', labelEn: 'Photo Gallery', icon: <Camera className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'alumni', labelAm: 'የቀድሞ ተማሪዎች', labelEn: 'Alumni Wall', icon: <MessageSquareHeart className="w-3.5 h-3.5 shrink-0" />, badge: pendingAlumniCount > 0 ? pendingAlumniCount : undefined },
    { id: 'staff', labelAm: 'አስተዳዳሪዎች እና መምህራን', labelEn: 'Admins & Teachers', icon: <Users className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'channel', labelAm: 'ቴሌግራም ቻናል', labelEn: 'Telegram Channel', icon: <Send className="w-3.5 h-3.5 shrink-0" /> },
  ];

  return (
    <div className="space-y-6">
      {/* Dedicated Inner Navigation Bar for Jubilee & Admins ONLY */}
      <nav
        aria-label="Jubilee and Admins sections"
        className="sticky top-14 z-20 -mx-1 px-1 border-b border-[#DFD2BA] bg-[#FAF6EE]/95 backdrop-blur-sm flex items-center gap-1 overflow-x-auto"
      >
        {sectionTabs.map((tab) => {
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`relative inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? 'border-[#5C1616] text-[#5C1616]'
                  : 'border-transparent text-[#6D4422] hover:text-[#3D2314] hover:border-[#C5933A]/60'
              }`}
            >
              {tab.icon}
              <span>{pickText(lang, tab.labelAm, tab.labelEn)}</span>
              {tab.badge && tab.badge > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold rounded-full bg-red-600 text-white leading-none">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 1. Website, Jubilee & Contact Settings */}
      {activeSection === 'website' && (
      <form
        onSubmit={handleSaveSiteConfig}
        className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DFD2BA] pb-4">
          <div>
            <h3 className="font-editorial text-xl font-bold text-[#3D2314]">
              {pickText(lang, 'የ50ኛ ዓመት ኢዮቤልዩ እና የድረ-ገጽ ቅንብሮች', '50th Jubilee, Contact & Website Settings')}
            </h3>
            <p className="text-xs text-[#6D4422]">
              {pickText(lang, 'ለዘውድነህ (Super Admin) ብቻ የተፈቀደ', 'Super Admin (Zewdneh) Master Configuration')}
            </p>
          </div>
          <button
            type="submit"
            disabled={savingConfig}
            className="px-4 py-2 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            {savingConfig
              ? pickText(lang, 'በማስቀመጥ ላይ...', 'Saving...')
              : pickText(lang, 'ለውጦችን አስቀምጥ', 'Save Website Settings')}
          </button>
        </div>

        {configNotice && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              configNotice.ok
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-800'
            }`}
          >
            <span>{configNotice.text}</span>
            <button type="button" onClick={() => setConfigNotice(null)} className="cursor-pointer shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-[#3D2314] mb-1">
              {pickText(lang, 'የኢዮቤልዩ ቆጠራ ቀን (ISO)', 'Jubilee Countdown Target Date (ISO)')}
            </label>
            <input
              type="text"
              value={draft.jubileeTargetIso}
              onChange={(e) => setDraft({ ...draft, jubileeTargetIso: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#DFD2BA] bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3D2314] mb-1">
              {pickText(lang, 'የጽ/ቤት ስልክ ቁጥር (አማራጭ)', 'Editable Cathedral Contact Phone')}
            </label>
            <input
              type="text"
              value={draft.contactPhone}
              onChange={(e) => setDraft({ ...draft, contactPhone: e.target.value })}
              placeholder="+251..."
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#DFD2BA] bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3D2314] mb-1">
              {pickText(lang, 'የቆጠራ ርዕስ (አማርኛ)', 'Countdown Headline (Amharic)')}
            </label>
            <input
              type="text"
              value={draft.countdownHeadlineAm}
              onChange={(e) => setDraft({ ...draft, countdownHeadlineAm: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3D2314] mb-1">
              {pickText(lang, 'የቆጠራ ርዕስ (English)', 'Countdown Headline (English)')}
            </label>
            <input
              type="text"
              value={draft.countdownHeadlineEn}
              onChange={(e) => setDraft({ ...draft, countdownHeadlineEn: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3D2314] mb-1">
              {pickText(lang, 'አድራሻ / ምልክት (አማርኛ)', 'Street Landmark (Amharic)')}
            </label>
            <input
              type="text"
              value={draft.streetLandmarkAm}
              onChange={(e) => setDraft({ ...draft, streetLandmarkAm: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3D2314] mb-1">
              {pickText(lang, 'ጎግል ካርታ ሊንክ (Google Maps URL)', 'Google Maps Link')}
            </label>
            <input
              type="url"
              value={draft.googleMapsUrl}
              onChange={(e) => setDraft({ ...draft, googleMapsUrl: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
            />
          </div>
          <div className="md:col-span-2 p-4 rounded-xl border border-[#DFD2BA] bg-[#F4ECE0] flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <img
              src={draft.churchPhotoDataUrl || cathedralRealExterior}
              alt="Cathedral View"
              className="w-36 h-24 rounded-lg object-cover border border-[#C5933A] bg-white shrink-0"
            />
            <div className="flex-1 space-y-2">
              <div className="text-xs font-semibold text-[#3D2314]">
                {pickText(lang, 'የካቴድራሉ ኦሪጅናል ፎቶ (አማራጭ)', 'Original Cathedral Photograph (Optional)')}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-[#C5933A] bg-white text-xs text-[#5C1616] font-semibold cursor-pointer hover:bg-[#FAF6EE]">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'ኦሪጅናል ፎቶ ይጫኑ (≤ 5 MB)', 'Upload Original Photo (≤ 5 MB)')}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={async (ev) => {
                      const f = ev.target.files?.[0];
                      if (!f) return;
                      try {
                        const dataUrl = await compressImageFileToDataUrl(f, 960);
                        setDraft({ ...draft, churchPhotoDataUrl: dataUrl });
                      } catch (err) {
                        onStatusMessage((err as Error).message);
                      }
                    }}
                    className="hidden"
                  />
                </label>
                {draft.churchPhotoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, churchPhotoDataUrl: '' })}
                    className="px-2.5 py-1.5 text-xs text-[#5C1616] border border-[#DFD2BA] bg-white rounded-lg cursor-pointer"
                  >
                    {pickText(lang, 'ወደ ዋናው ንድፍ መልስ', 'Reset to Architectural View')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Editable 7 Department Schedules */}
        <div className="space-y-3 pt-2 border-t border-[#DFD2BA]">
          <h4 className="text-xs font-semibold text-[#5C1616]">
            {pickText(lang, 'የ7ቱ ክፍሎች ሳምንታዊ መርሐ ግብር', '7 Department Weekly Schedules')}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {draft.departmentSchedules.map((sched, i) => (
              <div key={sched.code} className="p-3 rounded-lg border border-[#DFD2BA] bg-[#F4ECE0] space-y-2">
                <div className="text-xs font-mono-tabular font-semibold text-[#5C1616]">{sched.code}</div>
                <input
                  type="text"
                  value={sched.scheduleAm}
                  onChange={(e) => {
                    const next = [...draft.departmentSchedules];
                    next[i] = { ...next[i], scheduleAm: e.target.value };
                    setDraft({ ...draft, departmentSchedules: next });
                  }}
                  placeholder="Schedule (Amharic)"
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-[#DFD2BA] bg-white"
                />
                <input
                  type="text"
                  value={sched.scheduleEn}
                  onChange={(e) => {
                    const next = [...draft.departmentSchedules];
                    next[i] = { ...next[i], scheduleEn: e.target.value };
                    setDraft({ ...draft, departmentSchedules: next });
                  }}
                  placeholder="Schedule (English)"
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-[#DFD2BA] bg-white"
                />
              </div>
            ))}
          </div>
        </div>
      </form>
      )}

      {/* 2. Alumni Memory Wall Moderation & CSV Export */}
      {activeSection === 'alumni' && (
      <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DFD2BA] pb-4">
          <div>
            <h3 className="font-editorial text-xl font-bold text-[#3D2314]">
              {pickText(lang, 'የቀድሞ ተማሪዎች ማስታወሻ ግድግዳ ቁጥጥር', 'Alumni Memory Wall Moderation')}
            </h3>
            <p className="text-xs text-[#6D4422]">
              {pickText(
                lang,
                'ያልጸደቁ ማስታወሻዎች በይፋዊው ድረ-ገጽ ላይ አይታዩም',
                'Only approved memories appear on the public Memory Wall'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportAlumniCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#5C1616] border border-[#C5933A] rounded-lg hover:bg-[#F2EADB] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{pickText(lang, 'CSV አውርድ', 'Export Alumni CSV')}</span>
          </button>
        </div>

        {alumniNotice && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              alumniNotice.ok
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-800'
            }`}
          >
            <span>{alumniNotice.text}</span>
            <button type="button" onClick={() => setAlumniNotice(null)} className="cursor-pointer shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {alumni.length === 0 ? (
          <p className="text-xs text-[#6D4422] py-6 text-center">
            {pickText(lang, 'እስካሁን የቀድሞ ተማሪዎች ማስታወሻ አልገባም።', 'No alumni submissions yet.')}
          </p>
        ) : (
          <div className="divide-y divide-[#DFD2BA]">
            {alumni.map((m) => (
              <div key={m.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  {m.photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setInspectedAlumni(m)}
                      className="group relative w-16 h-16 rounded-lg overflow-hidden border border-[#C5933A] bg-[#EFE6D5] shrink-0 cursor-zoom-in"
                      aria-label={`Inspect photo from ${m.fullName}`}
                    >
                      <img
                        src={m.photoDataUrl}
                        alt={m.fullName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                      <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <ZoomIn className="w-4 h-4 text-white" />
                      </span>
                    </button>
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6D4422]">
                      <span className="font-semibold text-[#3D2314]">{m.fullName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{m.era}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{m.department}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#5C1616] uppercase">{m.status}</span>
                      {m.attendingJubilee && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>RSVP Yes</span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-[#6D4422]">{m.memoryText}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {m.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => handleModerateAlumni(m.id, 'approved')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{pickText(lang, 'አጽድቅ', 'Approve')}</span>
                    </button>
                  )}
                  {m.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => handleModerateAlumni(m.id, 'rejected')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#5C1616] border border-[#DFD2BA] hover:bg-[#F2EADB] rounded-md cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>{pickText(lang, 'አግድ', 'Reject')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteAlumni(m.id)}
                    className="p-1.5 text-[#6D4422] hover:text-[#5C1616] rounded-md cursor-pointer"
                    aria-label="Delete alumni memory"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      {/* 3. Admin & Teacher Account Management (Zewdneh Only) */}
      {activeSection === 'staff' && (
      <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-6 space-y-6">
        <div className="border-b border-[#DFD2BA] pb-3">
          <h3 className="font-editorial text-xl font-bold text-[#3D2314]">
            {pickText(lang, 'የአስተዳዳሪዎች እና መምህራን አስተዳደር', 'Admin & Teacher Account Management')}
          </h3>
          <p className="text-xs text-[#6D4422]">
            {pickText(
              lang,
              'ዘውድነህ ብቸኛው Master Super Admin ነው፤ ሌሎች Admin እና Teacher መለያዎችን እዚህ ይፍጠሩ።',
              'Zewdneh is the sole super_admin. Create, scope, and manage admin & teacher accounts here.'
            )}
          </p>
        </div>

        <form onSubmit={handleCreateStaff} className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-xl bg-[#F4ECE0] border border-[#DFD2BA]">
          <input
            type="text"
            required
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            placeholder={pickText(lang, 'መግቢያ ስም (username)', 'Username')}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
          />
          <input
            type="text"
            required
            value={newFullName}
            onChange={(e) => setNewFullName(e.target.value)}
            placeholder={pickText(lang, 'ሙሉ ስም', 'Full Name')}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
          />
          <select
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as AdminRole)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
          >
            <option value="teacher">Teacher (Department-Scoped)</option>
            <option value="admin">Admin (Full Sunday School)</option>
          </select>
          <input
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder={pickText(lang, 'Google ኢሜይል (ለGoogle መግቢያ አማራጭ)', 'Google Email (optional, for Google Sign-In)')}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
          />
          <input
            type="text"
            value={newTelegramId}
            onChange={(e) => setNewTelegramId(e.target.value)}
            placeholder="Telegram User ID (optional, for bot admin recognition)"
            className="px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#DFD2BA] bg-white"
          />
          <div className="relative">
            <input
              type={showNewPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={pickText(lang, 'የይለፍ ቃል (ቢያንስ 8 ፊደል)', 'Password (min 8 chars)')}
              className="w-full pl-3 pr-9 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
            />
            <button
              type="button"
              onClick={() => setShowNewPassword((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6D4422] hover:text-[#5C1616] cursor-pointer"
              aria-label={showNewPassword ? 'Hide password' : 'Show password'}
            >
              {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={creatingUser}
            className="md:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{pickText(lang, 'መለያ ፍጠር', 'Create Staff Account')}</span>
          </button>

          {newRole === 'teacher' && (
            <div className="md:col-span-3 flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-medium text-[#3D2314]">
                {pickText(lang, 'የመምህር ክፍሎች፦', 'Teacher Department Scope:')}
              </span>
              {DEPARTMENTS.map((d) => (
                <button
                  key={d.code}
                  type="button"
                  onClick={() => toggleDeptSelection(d.code)}
                  className={`px-2.5 py-1 text-xs rounded-md border cursor-pointer ${
                    newDepts.includes(d.code)
                      ? 'bg-[#5C1616] text-white border-[#5C1616]'
                      : 'bg-white text-[#6D4422] border-[#DFD2BA]'
                  }`}
                >
                  {d.code}
                </button>
              ))}
            </div>
          )}

          {staffCreateNotice && (
            <div
              className={`md:col-span-3 px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                staffCreateNotice.ok
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-red-50 border-red-300 text-red-800'
              }`}
            >
              <span>{staffCreateNotice.text}</span>
              <button type="button" onClick={() => setStaffCreateNotice(null)} className="cursor-pointer shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </form>

        {staffRowNotice && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              staffRowNotice.ok
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-800'
            }`}
          >
            <span>{staffRowNotice.text}</span>
            <button type="button" onClick={() => setStaffRowNotice(null)} className="cursor-pointer shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#DFD2BA] text-[#6D4422]">
                <th className="py-2 pr-3">Username</th>
                <th className="py-2 pr-3">Full Name</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Google Email</th>
                <th className="py-2 pr-3">Departments</th>
                <th className="py-2 pr-3">Telegram ID</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFD2BA]">
              {adminUsers.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3 font-mono-tabular font-semibold">{u.username}</td>
                  <td className="py-2.5 pr-3">{u.fullName}</td>
                  <td className="py-2.5 pr-3 font-semibold text-[#5C1616]">{u.role}</td>
                  <td className="py-2.5 pr-3">
                    {editingEmailId === u.id ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1">
                          <input
                            type="email"
                            value={editingEmailValue}
                            onChange={(e) => setEditingEmailValue(e.target.value)}
                            placeholder="staff@gmail.com"
                            className="px-2 py-1 text-xs rounded border border-[#C5933A] bg-white w-44"
                          />
                          <button
                            type="button"
                            disabled={savingEmailId === u.id}
                            onClick={() => handleSaveStaffEmail(u)}
                            className="px-2 py-1 text-[11px] bg-[#5C1616] disabled:opacity-50 text-white rounded cursor-pointer"
                          >
                            {savingEmailId === u.id ? 'Saving...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEmailId(null);
                              setStaffRowNotice(null);
                            }}
                            className="px-1.5 py-1 text-[11px] border border-[#DFD2BA] rounded cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                        {staffRowNotice?.userId === u.id && (
                          <div
                            className={`text-[11px] font-medium ${
                              staffRowNotice.ok ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {staffRowNotice.text}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular">{u.email || '—'}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEmailId(u.id);
                              setEditingEmailValue(u.email || '');
                              setStaffRowNotice(null);
                            }}
                            className="text-[11px] text-[#5C1616] hover:underline cursor-pointer"
                          >
                            {u.email ? 'Edit' : 'Set Email'}
                          </button>
                        </div>
                        {staffRowNotice?.userId === u.id && (
                          <div
                            className={`text-[11px] font-medium ${
                              staffRowNotice.ok ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {staffRowNotice.text}
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 font-mono-tabular">{u.departments.join(', ')}</td>
                  <td className="py-2.5 pr-3 font-mono-tabular">{u.telegramId || '—'}</td>
                  <td className="py-2.5 text-right space-x-2">
                    {u.role !== 'super_admin' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleUserActive(u)}
                          className="px-2 py-1 text-xs border border-[#DFD2BA] rounded hover:bg-[#F2EADB] cursor-pointer"
                        >
                          {u.active ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u.id)}
                          className="px-2 py-1 text-xs text-[#5C1616] border border-[#5C1616]/30 rounded hover:bg-[#5C1616]/10 cursor-pointer"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* 4. Official Telegram Channel & Bot Integration (Super Admin Only) */}
      {activeSection === 'channel' && (
      <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-6 space-y-4">
        <div className="border-b border-[#DFD2BA] pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-editorial text-xl font-bold text-[#3D2314] flex items-center gap-2">
              <Send className="w-5 h-5 text-[#5C1616]" />
              <span>{pickText(lang, 'የኦፊሴላዊ ቴሌግራም ቻናል እና ቦት ግንኙነት', 'Official Telegram Channel & Bot Integration')}</span>
            </h3>
            <p className="text-xs text-[#6D4422]">
              {pickText(
                lang,
                'ይህ ክፍል ለSuper Admin ብቻ የሚታይ ነው። ቦቱን በቻናሉ ውስጥ Admin አድርገው ከጨመሩ በኋላ እዚህ ያገናኙት።',
                'Visible to Super Admin only. Add your bot as an Admin in the official channel, then connect & verify it here. Regular admins will only see the posting screen.'
              )}
            </p>
          </div>
          {channelView?.configured ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>
                {channelView.channelHandle}
                {channelView.botUsername ? ` · @${channelView.botUsername}` : ''}
              </span>
            </span>
          ) : (
            <span className="px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
              Not connected yet
            </span>
          )}
        </div>

        <form onSubmit={handleSaveChannelConfig} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#3D2314] mb-1">
              Official Channel @username or Chat ID *
            </label>
            <input
              type="text"
              required
              value={channelHandleInput}
              onChange={(e) => setChannelHandleInput(e.target.value)}
              placeholder="@BeteAbrehamDessie or -1001234567890"
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#DFD2BA] bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3D2314] mb-1">
              Dedicated Channel Bot Token (optional)
            </label>
            <div className="relative">
              <input
                type={showChannelBotToken ? 'text' : 'password'}
                value={channelBotTokenInput}
                onChange={(e) => setChannelBotTokenInput(e.target.value)}
                placeholder={
                  channelView?.hasDedicatedToken
                    ? '•••••••• (saved — leave blank to keep)'
                    : channelView?.hasSharedEnvToken
                    ? 'Leave blank to use default server bot'
                    : 'Paste @BotFather token'
                }
                autoComplete="new-password"
                className="w-full pl-3 pr-9 py-2 text-xs font-mono-tabular rounded-lg border border-[#DFD2BA] bg-white"
              />
              <button
                type="button"
                onClick={() => setShowChannelBotToken((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6D4422] hover:text-[#5C1616] cursor-pointer"
                aria-label={showChannelBotToken ? 'Hide token' : 'Show token'}
              >
                {showChannelBotToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-[11px] text-[#6D4422] mt-1">
              Stored server-side only and never sent to regular admins.
              {channelView?.botMode === 'dedicated' && ' Currently using a dedicated bot token.'}
              {channelView?.botMode === 'shared' && ' Currently using the main server bot (TELEGRAM_BOT_TOKEN).'}
            </p>
          </div>

          {channelNotice && (
            <div
              className={`md:col-span-2 p-3 rounded-lg text-xs border ${
                channelNotice.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {channelNotice.text}
            </div>
          )}

          <div className="md:col-span-2 flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={savingChannel}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {savingChannel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{savingChannel ? 'Verifying...' : 'Save & Verify Channel'}</span>
            </button>

            <button
              type="button"
              onClick={handleTestChannelConnection}
              disabled={testingChannel || !channelView?.configured}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#C5933A] bg-white hover:bg-[#F4ECE0] text-[#3D2314] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {testingChannel && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Test Access</span>
            </button>

            {channelView?.hasDedicatedToken && channelView?.hasSharedEnvToken && (
              <button
                type="button"
                onClick={handleClearDedicatedToken}
                disabled={savingChannel}
                className="px-3 py-2 text-xs border border-[#DFD2BA] text-[#6D4422] hover:bg-[#F2EADB] rounded-lg cursor-pointer"
              >
                Use Default Bot Instead
              </button>
            )}
          </div>
        </form>
      </div>
      )}

      {/* Official Parish Photo Gallery Manager */}
      {activeSection === 'gallery' && (
      <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-6 space-y-5">
        <div className="border-b border-[#DFD2BA] pb-3">
          <h3 className="font-editorial text-xl font-bold text-[#3D2314]">
            {pickText(lang, 'የድረ-ገጽ ፎቶ ጋለሪ አስተዳደር', 'Public Website Photo Gallery')}
          </h3>
          <p className="text-xs text-[#6D4422]">
            {pickText(
              lang,
              'እዚህ የሚጫኑ ፎቶዎች በዋናው ድረ-ገጽ «ጋለሪ» ክፍል ላይ ወዲያውኑ ይታያሉ።',
              'Photos uploaded here appear immediately inside the public Gallery tab.'
            )}
          </p>
        </div>

        <form onSubmit={handleUploadGalleryItem} className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <input
            type="text"
            value={galleryTitleAm}
            onChange={(e) => setGalleryTitleAm(e.target.value)}
            placeholder={pickText(lang, 'ርዕስ (አማርኛ) *', 'Title (Amharic)')}
            className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
          />
          <input
            type="text"
            value={galleryTitleEn}
            onChange={(e) => setGalleryTitleEn(e.target.value)}
            placeholder={pickText(lang, 'ርዕስ (English)', 'Title (English)')}
            className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
          />
          <select
            value={galleryCategory}
            onChange={(e) => setGalleryCategory(e.target.value as GalleryCategory)}
            className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
          >
            <option value="heritage">{pickText(lang, 'ካቴድራልና ቅርስ', 'Cathedral & Heritage')}</option>
            <option value="liturgy">{pickText(lang, 'ቅዳሴና መዝሙር', 'Liturgy & Choir')}</option>
            <option value="education">{pickText(lang, 'ትምህርትና ወጣቶች', 'Youth & Education')}</option>
            <option value="fellowship">{pickText(lang, 'ማኅበረሰብና ጉባኤ', 'Fellowship & Community')}</option>
            <option value="events">{pickText(lang, 'በዓላትና መርሐ ግብር', 'Feasts & Events')}</option>
          </select>
          <input
            type="text"
            value={galleryDateLabel}
            onChange={(e) => setGalleryDateLabel(e.target.value)}
            placeholder={pickText(lang, 'ቀን / ዓመተ ምሕረት (ለምሳሌ፡ 2019 ዓ.ም)', 'Date or Year (e.g. 2019 E.C.)')}
            className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
          />
          <input
            type="text"
            value={galleryCaptionEn}
            onChange={(e) => setGalleryCaptionEn(e.target.value)}
            placeholder={pickText(lang, 'አጭር መግለጫ (አማራጭ)', 'Short caption (optional)')}
            className="md:col-span-2 px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
          />
          <div className="md:col-span-2 flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-[#C5933A] bg-white text-[#5C1616] font-semibold cursor-pointer hover:bg-[#F4ECE0]">
              <ImagePlus className="w-4 h-4" />
              <span>{galleryImageDataUrl ? pickText(lang, 'ፎቶ ተመርጧል — ቀይር', 'Photo selected — change') : pickText(lang, 'ፎቶ ይምረጡ (≤ 5 MB)', 'Choose Photo (≤ 5 MB)')}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async (ev) => {
                  const f = ev.target.files?.[0];
                  if (!f) return;
                  try {
                    const dataUrl = await compressImageFileToDataUrl(f, 1280);
                    setGalleryImageDataUrl(dataUrl);
                    setGalleryNotice(null);
                  } catch (err) {
                    setGalleryNotice({ ok: false, text: (err as Error).message });
                  }
                }}
                className="hidden"
              />
            </label>
            <button
              type="submit"
              disabled={gallerySaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {gallerySaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{pickText(lang, 'ወደ ጋለሪ ጨምር', 'Add to Gallery')}</span>
            </button>
          </div>
          {galleryImageDataUrl && (
            <div className="md:col-span-2">
              <img
                src={galleryImageDataUrl}
                alt="New gallery preview"
                className="h-32 w-48 object-cover rounded-lg border border-[#C5933A]"
              />
            </div>
          )}
        </form>

        {galleryNotice && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs ${
              galleryNotice.ok
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-800'
            }`}
          >
            {galleryNotice.text}
          </div>
        )}

        {galleryItems.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            {galleryItems.map((item) => (
              <div key={item.id} className="rounded-lg border border-[#DFD2BA] bg-white overflow-hidden flex flex-col">
                <img
                  src={item.imageDataUrl}
                  alt={item.titleEn || item.titleAm}
                  className="w-full h-36 object-cover"
                />
                <div className="p-3 flex-1 flex flex-col justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-[#3D2314] truncate">{pickText(lang, item.titleAm, item.titleEn)}</div>
                    <div className="text-[11px] text-[#6D4422]">
                      {item.category}
                      {item.dateLabel ? ` · ${item.dateLabel}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={galleryDeletingId === item.id}
                    onClick={() => void handleDeleteGalleryItem(item.id)}
                    className="self-start inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 border border-red-200 bg-red-50 rounded hover:bg-red-100 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{galleryDeletingId === item.id ? '...' : pickText(lang, 'ሰርዝ', 'Delete')}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      {inspectedAlumni && inspectedAlumni.photoDataUrl && (
        <div
          onClick={() => setInspectedAlumni(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-[#C5933A] bg-[#FAF6EE] overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#DFD2BA] bg-[#F4ECE0]">
              <div className="text-sm font-bold text-[#3D2314]">
                {inspectedAlumni.fullName} · {inspectedAlumni.era}
              </div>
              <button type="button" onClick={() => setInspectedAlumni(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-[#5C1616]" />
              </button>
            </div>
            <div className="p-4 bg-[#2B170D] flex justify-center">
              <img
                src={inspectedAlumni.photoDataUrl}
                alt={inspectedAlumni.fullName}
                className="max-h-[65vh] w-auto object-contain rounded-lg"
              />
            </div>
            <div className="p-4 text-xs text-[#6D4422]">{inspectedAlumni.memoryText}</div>
          </div>
        </div>
      )}
    </div>
  );
}
