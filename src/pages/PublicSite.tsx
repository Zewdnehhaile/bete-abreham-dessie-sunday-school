import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  ImagePlus,
  MapPin,
  Menu,
  Phone,
  Send,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  ALUMNI_ERAS,
  AlumniMemory,
  DepartmentCode,
  DEPARTMENTS,
  Language,
  PublicSiteConfig,
} from '../../shared/types';
import { apiFetch, compressImageFileToDataUrl } from '../lib/api';
import { COPY, pickText } from '../lib/i18n';
import { HaregDivider } from '../components/EthiopianBorder';
import { JubileeMedallion3D } from '../components/JubileeMedallion3D';

const FALLBACK_CONFIG: PublicSiteConfig = {
  jubileeTargetIso: '2027-09-12T08:00:00+03:00',
  countdownHeadlineAm: '፶ ኛ / 50 ዓመት ወርቃማ ኢዮቤልዩ — ከ1969 - 2019 ዓ.ም',
  countdownHeadlineEn: '50th Golden Jubilee Celebration — 1969 to 2019 E.C.',
  contactPhone: '',
  streetLandmarkAm: 'ደሴ፣ ደቡብ ወሎ ሀገረ ስብከት፣ አማራ ክልል፣ ኢትዮጵያ',
  streetLandmarkEn: 'Dessie, South Wollo Diocese, Amhara Region, Ethiopia',
  googleMapsUrl: 'https://maps.google.com/?q=Dessie,Ethiopia',
  telegramChannelUrl: 'https://t.me/beteabrhamss',
  telegramBotUrl: 'https://t.me/BeteAbrehamRegistrationBot',
  timeline: [],
  jubileeEvents: [],
  departmentSchedules: DEPARTMENTS.map((d) => ({
    code: d.code,
    scheduleAm: d.defaultScheduleAm,
    scheduleEn: d.defaultScheduleEn,
    hallAm: d.roomOrHallAm,
    hallEn: d.roomOrHallEn,
  })),
};

export function PublicSite() {
  const [lang, setLang] = useState<Language>('am');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [config, setConfig] = useState<PublicSiteConfig>(FALLBACK_CONFIG);
  const [memories, setMemories] = useState<AlumniMemory[]>([]);
  const [loadingMemories, setLoadingMemories] = useState(true);
  const [eraFilter, setEraFilter] = useState<string>('ALL');
  const [photosOnly, setPhotosOnly] = useState(false);
  const [lightboxMemoryId, setLightboxMemoryId] = useState<string | null>(null);

  // Interactive fluid views (replaces rigid stacked grids)
  const [activeMilestoneIdx, setActiveMilestoneIdx] = useState(0);
  const [activeDeptCode, setActiveDeptCode] = useState<DepartmentCode>('EDU');
  const [showRsvpForm, setShowRsvpForm] = useState(false);

  // Countdown state
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Alumni submission form state
  const [fullName, setFullName] = useState('');
  const [era, setEra] = useState<string>(ALUMNI_ERAS[0]);
  const [department, setDepartment] = useState<DepartmentCode>('EDU');
  const [contactHandle, setContactHandle] = useState('');
  const [attendingJubilee, setAttendingJubilee] = useState(true);
  const [memoryText, setMemoryText] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [photoName, setPhotoName] = useState<string>('');
  const [photoMeta, setPhotoMeta] = useState<{ width: number; height: number; kb: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    apiFetch<PublicSiteConfig>('/api/public/config')
      .then((data) => {
        if (mounted && data) setConfig(data);
      })
      .catch(() => undefined);

    apiFetch<{ memories: AlumniMemory[] }>('/api/public/alumni')
      .then((data) => {
        if (mounted) setMemories(data.memories || []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (mounted) setLoadingMemories(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const countdown = useMemo(() => {
    const targetMs = new Date(config.jubileeTargetIso).getTime();
    const diff = Math.max(0, (Number.isNaN(targetMs) ? nowMs : targetMs) - nowMs);
    const days = Math.floor(diff / 86_400_000);
    const hours = Math.floor((diff % 86_400_000) / 3_600_000);
    const minutes = Math.floor((diff % 3_600_000) / 60_000);
    const seconds = Math.floor((diff % 60_000) / 1000);
    return { days, hours, minutes, seconds };
  }, [config.jubileeTargetIso, nowMs]);

  const filteredMemories = useMemo(() => {
    return memories.filter((m) => {
      if (eraFilter !== 'ALL' && m.era !== eraFilter) return false;
      if (photosOnly && !m.photoDataUrl) return false;
      return true;
    });
  }, [memories, eraFilter, photosOnly]);

  const photoMemories = useMemo(
    () => filteredMemories.filter((m) => Boolean(m.photoDataUrl)),
    [filteredMemories]
  );

  const lightboxIndex = useMemo(
    () => (lightboxMemoryId ? photoMemories.findIndex((m) => m.id === lightboxMemoryId) : -1),
    [photoMemories, lightboxMemoryId]
  );

  const lightboxMemory = lightboxIndex >= 0 ? photoMemories[lightboxIndex] : null;

  useEffect(() => {
    if (!lightboxMemory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxMemoryId(null);
      } else if (e.key === 'ArrowRight' && photoMemories.length > 1) {
        const next = photoMemories[(lightboxIndex + 1) % photoMemories.length];
        if (next) setLightboxMemoryId(next.id);
      } else if (e.key === 'ArrowLeft' && photoMemories.length > 1) {
        const prev = photoMemories[(lightboxIndex - 1 + photoMemories.length) % photoMemories.length];
        if (prev) setLightboxMemoryId(prev.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxMemory, lightboxIndex, photoMemories]);

  const activeMilestone = config.timeline[activeMilestoneIdx] || config.timeline[0];
  const activeDept = DEPARTMENTS.find((d) => d.code === activeDeptCode) || DEPARTMENTS[0];
  const activeDeptSchedule = config.departmentSchedules.find((s) => s.code === activeDeptCode);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setSubmitError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, 720);
      const dims = await new Promise<{ width: number; height: number }>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
        img.onerror = () => resolve({ width: 0, height: 0 });
        img.src = compressed;
      });
      setPhotoDataUrl(compressed);
      setPhotoName(file.name);
      setPhotoMeta({
        width: dims.width,
        height: dims.height,
        kb: Math.max(1, Math.round((compressed.length * 3) / 4 / 1024)),
      });
    } catch (err) {
      setPhotoDataUrl(undefined);
      setPhotoName('');
      setPhotoMeta(null);
      setSubmitError((err as Error).message);
    }
  };

  const handleClearPhoto = () => {
    setPhotoDataUrl(undefined);
    setPhotoName('');
    setPhotoMeta(null);
  };

  const handleAlumniSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/public/alumni', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          era,
          department,
          contactHandle,
          attendingJubilee,
          memoryText,
          photoDataUrl,
        }),
      });
      setSubmitSuccess(
        pickText(
          lang,
          'ምዝገባዎ እና ማስታወሻዎ ተልኳል። አስተዳዳሪዎች ከገመገሙት በኋላ በይፋዊው የማስታወሻ ግድግዳ ላይ ይታያል።',
          'Thank you! Your RSVP and memory have been queued for Jubilee committee moderation and will appear once approved.'
        )
      );
      setFullName('');
      setContactHandle('');
      setMemoryText('');
      setPhotoDataUrl(undefined);
      setPhotoName('');
      setPhotoMeta(null);
    } catch (err) {
      setSubmitError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6EE] text-[#3D2314] flex flex-col">
      {/* Zone 1–3 Public Top Navigation (Zero Admin/Parent links) */}
      <header className="sticky top-0 z-30 bg-[#FAF6EE]/95 border-b border-[#DFD2BA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#home"
            className="font-editorial text-xl font-bold text-[#5C1616] tracking-tight whitespace-nowrap shrink-0"
          >
            {pickText(lang, COPY.brandShort.am, COPY.brandShort.en)}
          </a>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#6D4422]">
            <a href="#home" className="hover:text-[#5C1616] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              {pickText(lang, COPY.nav.home.am, COPY.nav.home.en)}
            </a>
            <a href="#jubilee" className="hover:text-[#5C1616] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              {pickText(lang, COPY.nav.jubilee.am, COPY.nav.jubilee.en)}
            </a>
            <a href="#history" className="hover:text-[#5C1616] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              {pickText(lang, COPY.nav.history.am, COPY.nav.history.en)}
            </a>
            <a href="#alumni" className="hover:text-[#5C1616] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              {pickText(lang, COPY.nav.alumni.am, COPY.nav.alumni.en)}
            </a>
            <a href="#departments" className="hover:text-[#5C1616] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              {pickText(lang, COPY.nav.departments.am, COPY.nav.departments.en)}
            </a>
            <a href="#contact" className="hover:text-[#5C1616] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              {pickText(lang, COPY.nav.contact.am, COPY.nav.contact.en)}
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'am' ? 'en' : 'am'))}
              className="px-3 py-1.5 text-xs font-semibold text-[#5C1616] border border-[#C5933A] rounded-lg hover:bg-[#F2EADB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Toggle language between Amharic and English"
            >
              {lang === 'am' ? 'EN' : 'አማርኛ'}
            </button>
            <a
              href={config.telegramBotUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {pickText(lang, 'በቴሌግራም ይመዝገቡ', 'Join via Bot')}
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="lg:hidden p-2 text-[#5C1616] rounded-lg hover:bg-[#F2EADB] cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#DFD2BA] bg-[#FAF6EE] px-4 py-3 flex flex-col gap-2 text-sm font-medium text-[#3D2314]">
            {[
              ['#home', COPY.nav.home],
              ['#jubilee', COPY.nav.jubilee],
              ['#history', COPY.nav.history],
              ['#alumni', COPY.nav.alumni],
              ['#departments', COPY.nav.departments],
              ['#contact', COPY.nav.contact],
            ].map(([href, labelObj]) => (
              <a
                key={href as string}
                href={href as string}
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 border-b border-[#DFD2BA]/50 hover:text-[#5C1616]"
              >
                {pickText(lang, (labelObj as { am: string; en: string }).am, (labelObj as { am: string; en: string }).en)}
              </a>
            ))}
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* HERO SECTION WITH INTERACTIVE 3D JUBILEE MEDALLION */}
        <section id="home" className="bg-gradient-to-b from-[#FAF6EE] via-[#F7F0E4] to-[#F4ECE0]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 space-y-6"
            >
              <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#5C1616]">
                {pickText(lang, COPY.jubileeBadge.am, COPY.jubileeBadge.en)}
              </p>

              <h1 className="font-editorial text-3xl sm:text-4xl lg:text-[2.65rem] font-bold text-[#3D2314] leading-[1.22] text-balance">
                {pickText(lang, COPY.officialName.am, COPY.officialName.en)}
              </h1>

              <p className="text-base sm:text-lg text-[#6D4422] max-w-xl leading-relaxed">
                {pickText(
                  lang,
                  'ከ1969 እስከ 2019 ዓ.ም — ለ፶ ዓመታት የኦርቶዶክስ ተዋሕዶ እምነትን፣ ቅዱስ ዜማን፣ አብነት ትምህርትን እና መንፈሳዊ ሥነ-ምግባርን በደሴ ካቴድራል ያስተማረ የትውልድ ቤት።',
                  'From 1969 to 2019 E.C. — Half a century of Orthodox Christian catechesis, St. Yared liturgical hymnody, classical Abnet learning, and youth stewardship in Dessie.'
                )}
              </p>

              <div className="text-xs sm:text-sm text-[#6D4422] flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>{pickText(lang, COPY.diocese.am, COPY.diocese.en)}</span>
                <span aria-hidden="true">·</span>
                <span>{pickText(lang, '7 የአገልግሎት ክፍሎች', '7 Ministry Departments')}</span>
              </div>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <a
                  href={config.telegramBotUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg transition-colors"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span>{pickText(lang, COPY.ctaRegister.am, COPY.ctaRegister.en)}</span>
                </a>
                <a
                  href={config.telegramChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#5C1616] border border-[#C5933A] bg-[#FAF6EE] hover:bg-[#F2EADB] rounded-lg transition-colors"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>{pickText(lang, COPY.ctaChannel.am, COPY.ctaChannel.en)}</span>
                </a>
              </div>
            </motion.div>

            {/* Interactive 3D Jubilee Sanctuary Medallion */}
            <div className="lg:col-span-6">
              <JubileeMedallion3D lang={lang} />
            </div>
          </div>

          {/* Full-width Operational Jubilee Countdown Ribbon (below Hero split) */}
          <div id="jubilee" className="border-y border-[#DFD2BA] bg-[#FAF6EE]/80">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#5C1616]">
                  {pickText(lang, 'የ፶ኛ ዓመት ኢዮቤልዩ የጊዜ ቆጠራ', '50th Golden Jubilee Countdown')}
                </div>
                <div className="font-editorial text-lg sm:text-xl font-bold text-[#3D2314]">
                  {pickText(lang, config.countdownHeadlineAm, config.countdownHeadlineEn)}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-6 sm:gap-10 shrink-0">
                {[
                  { value: countdown.days, labelAm: 'ቀናት', labelEn: 'Days' },
                  { value: countdown.hours, labelAm: 'ሰዓታት', labelEn: 'Hours' },
                  { value: countdown.minutes, labelAm: 'ደቂቃ', labelEn: 'Minutes' },
                  { value: countdown.seconds, labelAm: 'ሰከንድ', labelEn: 'Seconds' },
                ].map((unit) => (
                  <div key={unit.labelEn} className="text-center">
                    <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#5C1616] tabular-nums">
                      {String(unit.value).padStart(2, '0')}
                    </div>
                    <div className="text-[11px] font-medium text-[#6D4422] mt-0.5">
                      {pickText(lang, unit.labelAm, unit.labelEn)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* INTERACTIVE 50-YEAR HISTORICAL CHRONICLE & JUBILEE PROGRAM (Fluid Open Layout) */}
        <section id="history" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold text-[#5C1616]">
              {pickText(lang, 'ታሪካዊ ጉዞ · 1969–2019 ዓ.ም', 'Archival Chronicle · 1969–2019 E.C.')}
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl font-bold text-[#3D2314]">
              {pickText(lang, 'የ፶ ዓመት የጸጋ ጉዞ እና የኢዮቤልዩ መርሐ ግብር', '50-Year Chronicle & Jubilee Program')}
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            {/* Left 7 cols: Interactive Era Stepper + Animated Chronicle */}
            <div className="lg:col-span-7 space-y-8">
              <div className="flex flex-wrap items-center gap-2 border-b border-[#DFD2BA] pb-4">
                {config.timeline.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setActiveMilestoneIdx(idx)}
                    className={`px-3.5 py-2 text-xs font-mono-tabular font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeMilestoneIdx === idx
                        ? 'bg-[#5C1616] text-[#FAF6EE]'
                        : 'text-[#6D4422] hover:bg-[#F2EADB] hover:text-[#3D2314]'
                    }`}
                  >
                    {m.yearEc}
                  </button>
                ))}
              </div>

              {activeMilestone && (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeMilestone.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4 min-h-[180px]"
                  >
                    <div className="flex items-center gap-2 text-xs font-mono-tabular text-[#6D4422]">
                      <span className="font-semibold text-[#5C1616]">{activeMilestone.yearEc}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeMilestone.yearGc}</span>
                    </div>
                    <h3 className="font-editorial text-2xl sm:text-3xl font-bold text-[#3D2314]">
                      {pickText(lang, activeMilestone.titleAm, activeMilestone.titleEn)}
                    </h3>
                    <p className="text-base text-[#6D4422] leading-relaxed max-w-prose">
                      {pickText(lang, activeMilestone.summaryAm, activeMilestone.summaryEn)}
                    </p>
                  </motion.div>
                </AnimatePresence>
              )}
            </div>

            {/* Right 5 cols: Open Jubilee Event Schedule (Hairline list, no heavy box) */}
            <div className="lg:col-span-5 space-y-5 lg:border-l lg:border-[#DFD2BA] lg:pl-10">
              <div className="flex items-center gap-2.5">
                <Calendar className="w-5 h-5 text-[#5C1616] shrink-0" />
                <h3 className="font-editorial text-xl font-bold text-[#3D2314]">
                  {pickText(lang, 'የኢዮቤልዩ በዓል መርሐ ግብር', 'Golden Jubilee Event Schedule')}
                </h3>
              </div>

              <div className="divide-y divide-[#DFD2BA]">
                {config.jubileeEvents.map((ev) => (
                  <div key={ev.id} className="py-4 first:pt-1 last:pb-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C1616] font-semibold">
                      <span>{pickText(lang, ev.dateLabelAm, ev.dateLabelEn)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-[#6D4422]">{ev.timeLabel}</span>
                    </div>
                    <h4 className="font-semibold text-sm text-[#3D2314]">
                      {pickText(lang, ev.titleAm, ev.titleEn)}
                    </h4>
                    <p className="text-xs text-[#6D4422]">
                      {pickText(lang, ev.locationAm, ev.locationEn)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <HaregDivider />
        </div>

        {/* ALUMNI HOMECOMING & MEMORY WALL WITH COLLAPSIBLE RSVP FORM */}
        <section id="alumni" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-[#5C1616]">
                {pickText(lang, 'የቀድሞ ተማሪዎች መገናኛ', '50th Anniversary Alumni Homecoming')}
              </p>
              <h2 className="font-editorial text-2xl sm:text-4xl font-bold text-[#3D2314]">
                {pickText(lang, 'የቀድሞ ተማሪዎች ምስክርነት እና የማስታወሻ ግድግዳ', 'Alumni Memory Wall & Jubilee RSVP')}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setShowRsvpForm((v) => !v)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
            >
              <span>
                {showRsvpForm
                  ? pickText(lang, 'ቅጹን ዝጋ', 'Close Submission Form')
                  : pickText(lang, '+ ትዝታዎን እና RSVP ያጋሩ', '+ Share Memory & Jubilee RSVP')}
              </span>
            </button>
          </div>

          <AnimatePresence>
            {showRsvpForm && (
              <motion.form
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                onSubmit={handleAlumniSubmit}
                className="rounded-2xl border border-[#C5933A] bg-[#F4ECE0] p-6 sm:p-8 space-y-5"
              >
                <div className="flex items-start justify-between gap-4 border-b border-[#DFD2BA] pb-3">
                  <div>
                    <h3 className="font-editorial text-xl font-bold text-[#3D2314]">
                      {pickText(lang, 'የቀድሞ ተማሪ ምዝገባ እና ማስታወሻ', 'Submit Alumni RSVP & Memory')}
                    </h3>
                    <p className="text-xs text-[#6D4422] mt-1">
                      {pickText(
                        lang,
                        'ማንኛውም ማስታወሻ የአስተዳዳሪ ማረጋገጫ ካገኘ በኋላ በግድግዳው ላይ ይታያል።',
                        'Submissions enter moderation (pending) until approved by an Admin.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRsvpForm(false)}
                    className="p-1.5 text-[#6D4422] hover:text-[#5C1616] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#3D2314] mb-1">
                      {pickText(lang, 'ሙሉ ስም *', 'Full Name *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={pickText(lang, 'ለምሳሌ ዲ/ን ዳዊት ተስፋዬ', 'e.g. Dn. Dawit Tesfaye')}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#3D2314] mb-1">
                      {pickText(lang, 'የተቀላቀሉበት ዘመን *', 'Era Joined *')}
                    </label>
                    <select
                      value={era}
                      onChange={(e) => setEra(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
                    >
                      {ALUMNI_ERAS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#3D2314] mb-1">
                      {pickText(lang, 'ያገለገሉበት ክፍል *', 'Department Served *')}
                    </label>
                    <select
                      value={department}
                      onChange={(e) => setDepartment(e.target.value as DepartmentCode)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.code} · {pickText(lang, d.nameAm, d.nameEn)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                  <div>
                    <label className="block text-xs font-semibold text-[#3D2314] mb-1">
                      {pickText(lang, 'ስልክ ወይም የቴሌግራም አድራሻ (በይፋ አይታይም)', 'Phone or Telegram Handle (kept private)')}
                    </label>
                    <input
                      type="text"
                      value={contactHandle}
                      onChange={(e) => setContactHandle(e.target.value)}
                      placeholder="@username / +251..."
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#3D2314] mb-1">
                      {pickText(lang, 'ፎቶ (አማራጭ፣ እስከ 5 MB JPG/PNG/WebP)', 'Optional Photo (max 5 MB)')}
                    </label>
                    <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[#C5933A] bg-[#FAF6EE] text-xs text-[#6D4422] cursor-pointer hover:bg-[#EFE6D5]">
                      <ImagePlus className="w-4 h-4 text-[#5C1616] shrink-0" />
                      <span className="truncate">
                        {photoName || pickText(lang, 'ፎቶ ይምረጡ (≤ 5 MB)', 'Choose photo (JPG/PNG/WebP ≤ 5 MB)')}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {photoDataUrl && (
                  <div className="rounded-xl border border-[#C5933A]/70 bg-[#FAF6EE] p-3 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    <div className="w-28 h-24 rounded-lg overflow-hidden border border-[#DFD2BA] bg-[#EFE6D5] shrink-0">
                      <img
                        src={photoDataUrl}
                        alt={photoName || 'Uploaded preview'}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-[#3D2314] truncate">
                        {photoName || pickText(lang, 'የተዘጋጀ ፎቶ', 'Ready for Memory Wall')}
                      </p>
                      {photoMeta && (
                        <p className="text-[11px] font-mono-tabular text-[#6D4422]">
                          {photoMeta.width}×{photoMeta.height}px · ~{photoMeta.kb} KB{' '}
                          {pickText(lang, '(በራስ-ሰር ተስተካክሏል)', '(auto-optimized)')}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={handleClearPhoto}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5C1616] hover:underline cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{pickText(lang, 'ፎቶውን አስወግድ', 'Remove Photo')}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#3D2314] mb-1">
                    {pickText(lang, 'የምስጋና መልዕክት / ትዝታ *', 'Written Memory or Blessing *')}
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={memoryText}
                    onChange={(e) => setMemoryText(e.target.value)}
                    placeholder={pickText(
                      lang,
                      'በሰንበት ት/ቤቱ ያሳለፉትን መንፈሳዊ ትዝታ እና የኢዮቤልዩ ምርቃት ይጻፉ...',
                      'Share a cherished memory or blessing for the 50th Jubilee...'
                    )}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <label className="flex items-center gap-2.5 text-sm text-[#3D2314] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={attendingJubilee}
                      onChange={(e) => setAttendingJubilee(e.target.checked)}
                      className="w-4 h-4 accent-[#5C1616]"
                    />
                    <span>
                      {pickText(
                        lang,
                        'በ፶ኛው ዓመት ወርቃማ ኢዮቤልዩ በዓል ላይ እገኛለሁ (RSVP)',
                        'Attending 50th Golden Jubilee Celebration (RSVP)'
                      )}
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 rounded-lg text-sm font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting
                      ? pickText(lang, 'በመላክ ላይ...', 'Submitting...')
                      : pickText(lang, 'ምዝገባ እና ማስታወሻ ላክ', 'Submit for Moderation')}
                  </button>
                </div>

                {submitError && (
                  <div className="p-3 rounded-lg bg-[#5C1616]/10 border border-[#5C1616]/40 text-xs text-[#5C1616]">
                    {submitError}
                  </div>
                )}
                {submitSuccess && (
                  <div className="p-3 rounded-lg bg-emerald-900/10 border border-emerald-800/30 text-xs text-emerald-900 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{submitSuccess}</span>
                  </div>
                )}
              </motion.form>
            )}
          </AnimatePresence>

          {/* Era & Photo Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEraFilter('ALL')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  eraFilter === 'ALL' ? 'bg-[#5C1616] text-[#FAF6EE]' : 'text-[#6D4422] hover:bg-[#F2EADB]'
                }`}
              >
                {pickText(lang, 'ሁሉም ትውልድ', 'All Eras')}
              </button>
              {ALUMNI_ERAS.map((itemEra) => (
                <button
                  key={itemEra}
                  type="button"
                  onClick={() => setEraFilter(itemEra)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    eraFilter === itemEra ? 'bg-[#5C1616] text-[#FAF6EE]' : 'text-[#6D4422] hover:bg-[#F2EADB]'
                  }`}
                >
                  {itemEra}
                </button>
              ))}
            </div>

            {memories.some((m) => Boolean(m.photoDataUrl)) && (
              <button
                type="button"
                onClick={() => setPhotosOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  photosOnly
                    ? 'bg-[#5C1616] text-[#FAF6EE] border-[#5C1616]'
                    : 'bg-[#FAF6EE] text-[#5C1616] border-[#C5933A] hover:bg-[#F2EADB]'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{pickText(lang, 'ፎቶ ያላቸው ብቻ', 'Photo Memories')}</span>
              </button>
            )}
          </div>

          {loadingMemories ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-44 rounded-xl bg-[#F2EADB]/70 animate-pulse" />
              ))}
            </div>
          ) : filteredMemories.length === 0 ? (
            <div className="py-12 border-y border-[#DFD2BA] text-center space-y-2">
              <Users className="w-7 h-7 text-[#C5933A] mx-auto" />
              <h3 className="font-editorial text-xl font-bold text-[#3D2314]">
                {pickText(
                  lang,
                  'በዚህ ክፍለ ዘመን የጸደቀ ማስታወሻ ገና አልታከለም',
                  'No Approved Alumni Memories Yet for This Era'
                )}
              </h3>
              <p className="text-xs text-[#6D4422] max-w-md mx-auto">
                {pickText(
                  lang,
                  'ከላይ ያለውን "+ ትዝታዎን እና RSVP ያጋሩ" ቁልፍ በመጫን የመጀመሪያውን ምስክርነት ያስገቡ።',
                  'Click "+ Share Memory & Jubilee RSVP" above to submit your blessing for moderation.'
                )}
              </p>
            </div>
          ) : (
            <div className="columns-1 md:columns-2 lg:columns-3 gap-6 space-y-6">
              {filteredMemories.map((mem) => {
                const dept = DEPARTMENTS.find((d) => d.code === mem.department);
                return (
                  <article
                    key={mem.id}
                    className="break-inside-avoid rounded-xl border border-[#C5933A]/50 bg-[#F4ECE0]/55 overflow-hidden flex flex-col"
                  >
                    {mem.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setLightboxMemoryId(mem.id)}
                        className="group relative block w-full bg-[#EFE6D5] border-b border-[#DFD2BA] overflow-hidden cursor-zoom-in text-left"
                        aria-label={pickText(lang, `${mem.fullName} ፎቶ አሳድግ`, `Expand photo from ${mem.fullName}`)}
                      >
                        <img
                          src={mem.photoDataUrl}
                          alt={mem.fullName}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-auto max-h-80 object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#3D2314]/80 text-[#FAF6EE] text-[11px] font-medium opacity-90 group-hover:opacity-100 transition-opacity">
                          <ZoomIn className="w-3.5 h-3.5" />
                          <span>{pickText(lang, 'አሳድግ', 'View')}</span>
                        </span>
                      </button>
                    )}
                    <div className="p-5 space-y-2.5 flex-1 flex flex-col">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6D4422]">
                        <span className="font-mono-tabular font-semibold text-[#5C1616]">{mem.era}</span>
                        <span aria-hidden="true">·</span>
                        <span>{pickText(lang, dept?.nameAm || mem.department, dept?.nameEn || mem.department)}</span>
                      </div>
                      <h3 className="font-editorial text-lg font-bold text-[#3D2314]">{mem.fullName}</h3>
                      <p className="text-sm text-[#6D4422] leading-relaxed flex-1">“{mem.memoryText}”</p>
                      {mem.attendingJubilee && (
                        <p className="text-xs font-medium text-[#5C1616] pt-2 border-t border-[#DFD2BA]">
                          {pickText(lang, 'በ፶ኛው ኢዮቤልዩ በዓል ይገኛሉ', 'Attending 50th Golden Jubilee')}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <HaregDivider />
        </div>

        {/* 7 DEPARTMENTS INTERACTIVE EXHIBITION CATALOG (Non-boxy 2-Column Index) */}
        <section id="departments" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold text-[#5C1616]">
              {pickText(lang, 'መንፈሳዊ ክፍሎች', 'Ministry Structure')}
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl font-bold text-[#3D2314]">
              {pickText(lang, 'ሰባቱ የአገልግሎት ክፍሎች እና ሳምንታዊ መርሐ ግብር', '7 Departments & Weekly Class Schedules')}
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Interactive Catalog List */}
            <div className="lg:col-span-5 divide-y divide-[#DFD2BA] border-y border-[#DFD2BA]">
              {DEPARTMENTS.map((dept, i) => {
                const isSelected = dept.code === activeDeptCode;
                return (
                  <button
                    key={dept.code}
                    type="button"
                    onClick={() => setActiveDeptCode(dept.code)}
                    className={`w-full py-3.5 px-3 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#5C1616] text-[#FAF6EE]' : 'hover:bg-[#F2EADB] text-[#3D2314]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-mono-tabular text-xs font-semibold ${
                          isSelected ? 'text-[#E8C784]' : 'text-[#5C1616]'
                        }`}
                      >
                        0{i + 1}. {dept.code}
                      </span>
                      <span className="font-semibold text-sm truncate">
                        {pickText(lang, dept.nameAm, dept.nameEn)}
                      </span>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${isSelected ? 'text-[#E8C784]' : 'text-[#6D4422]'}`} />
                  </button>
                );
              })}
            </div>

            {/* Detail Reading Canvas */}
            <div className="lg:col-span-7 lg:pl-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeDept.code}
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  transition={{ duration: 0.2 }}
                  className="rounded-2xl bg-[#F4ECE0] p-8 space-y-6"
                >
                  <div className="space-y-2">
                    <div className="text-xs font-mono-tabular font-semibold text-[#5C1616]">
                      {activeDept.code} · {pickText(lang, activeDept.nameEn, activeDept.nameAm)}
                    </div>
                    <h3 className="font-editorial text-2xl sm:text-3xl font-bold text-[#3D2314]">
                      {pickText(lang, activeDept.nameAm, activeDept.nameEn)}
                    </h3>
                  </div>

                  <p className="text-base text-[#6D4422] leading-relaxed max-w-prose">
                    {pickText(lang, activeDept.descriptionAm, activeDept.descriptionEn)}
                  </p>

                  <div className="pt-4 border-t border-[#DFD2BA] grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div className="flex items-start gap-2.5">
                      <Clock className="w-4 h-4 text-[#5C1616] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-[#6D4422]">
                          {pickText(lang, 'ሳምንታዊ መርሐ ግብር', 'Weekly Schedule')}
                        </div>
                        <div className="font-semibold text-[#3D2314]">
                          {pickText(
                            lang,
                            activeDeptSchedule?.scheduleAm || activeDept.defaultScheduleAm,
                            activeDeptSchedule?.scheduleEn || activeDept.defaultScheduleEn
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <MapPin className="w-4 h-4 text-[#5C1616] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-[#6D4422]">
                          {pickText(lang, 'የመማሪያ አዳራሽ', 'Cathedral Hall')}
                        </div>
                        <div className="font-semibold text-[#3D2314]">
                          {pickText(
                            lang,
                            activeDeptSchedule?.hallAm || activeDept.roomOrHallAm,
                            activeDeptSchedule?.hallEn || activeDept.roomOrHallEn
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2">
                    <a
                      href={config.telegramBotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C1616] hover:underline underline-offset-4"
                    >
                      <span>
                        {pickText(
                          lang,
                          'በዚህ ክፍል ለመመዝገብ @BeteAbrehamRegistrationBot ይክፈቱ',
                          'Enroll in this department via @BeteAbrehamRegistrationBot'
                        )}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* DESSIE LOCATION & EDITABLE CONTACT SECTION */}
        <section id="contact" className="border-t border-[#DFD2BA] bg-[#F2EADB]/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-4">
              <p className="text-xs font-semibold text-[#5C1616]">
                {pickText(lang, 'አድራሻ እና የመገናኛ መስመሮች', 'Location & Official Channels')}
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#3D2314]">
                {pickText(lang, 'የደሴ ደብረ ቤቴል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት', 'Visit Us in Dessie, South Wollo Diocese')}
              </h2>
              <div className="space-y-2.5 text-sm text-[#3D2314] pt-2">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#5C1616] mt-0.5 shrink-0" />
                  <span>{pickText(lang, config.streetLandmarkAm, config.streetLandmarkEn)}</span>
                </div>
                {config.contactPhone && (
                  <div className="flex items-center gap-2.5">
                    <Phone className="w-4 h-4 text-[#5C1616] shrink-0" />
                    <span className="font-mono-tabular font-semibold">{config.contactPhone}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-3 pt-3">
                <a
                  href={config.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#5C1616] border border-[#C5933A] bg-[#FAF6EE] hover:bg-white rounded-lg transition-colors"
                >
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span>{pickText(lang, 'በጎግል ካርታ ይመልከቱ', 'Open in Google Maps')}</span>
                </a>
                <a
                  href={config.telegramChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg transition-colors"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span>t.me/beteabrhamss</span>
                </a>
                <a
                  href={config.telegramBotUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#5C1616] border border-[#5C1616]/40 bg-[#FAF6EE] hover:bg-white rounded-lg transition-colors"
                >
                  <span>@BeteAbrehamRegistrationBot</span>
                </a>
              </div>
            </div>

            <div className="lg:col-span-5 lg:border-l lg:border-[#DFD2BA] lg:pl-10 space-y-3">
              <h3 className="font-editorial text-xl font-bold text-[#5C1616]">
                {pickText(lang, 'በቴሌግራም ቦት አገልግሎቶች', 'Telegram Bot Services')}
              </h3>
              <ul className="text-sm text-[#6D4422] space-y-2.5 leading-relaxed">
                <li>
                  {pickText(
                    lang,
                    '• 10-ደረጃ የተማሪ ምዝገባ ከተረጋገጠ ስልክ እና ፎቶ ጋር',
                    '• 10-step Student Registration with verified phone & ID photo'
                  )}
                </li>
                <li>
                  {pickText(
                    lang,
                    '• የጸደቀ የPNG ባለሁለት ገጽ መታወቂያ ማውረድ (/idcard)',
                    '• Approved Dual-Sided PNG QR ID Card download (/idcard)'
                  )}
                </li>
                <li>
                  {pickText(
                    lang,
                    '• የ10 መስኮች መረጃ ማስተካከያ ጥያቄ እና የፈቃድ መልዕክት',
                    '• 10-field self-edit requests & Sunday School leave desk'
                  )}
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      {/* Public Footer (Zero hidden portal or admin login links) */}
      <footer className="border-t border-[#DFD2BA] bg-[#FAF6EE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6D4422]">
          <div>
            {pickText(
              lang,
              '© 2019 ዓ.ም · የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት',
              '© Dessie Debre Betel Holy Trinity & St. Gabriel Cathedral — Bete Abreham Sunday School'
            )}
          </div>
          <div className="flex items-center gap-4">
            <a href={config.telegramChannelUrl} target="_blank" rel="noopener noreferrer" className="hover:text-[#5C1616]">
              t.me/beteabrhamss
            </a>
            <span aria-hidden="true">·</span>
            <a href={config.telegramBotUrl} target="_blank" rel="noopener noreferrer" className="hover:text-[#5C1616]">
              @BeteAbrehamRegistrationBot
            </a>
          </div>
        </div>
      </footer>

      {/* Smart Photo Memory Lightbox Modal */}
      <AnimatePresence>
        {lightboxMemory && lightboxMemory.photoDataUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxMemoryId(null)}
            className="fixed inset-0 z-50 bg-[#1D0F08]/90 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-4xl rounded-2xl border border-[#C5933A] bg-[#FAF6EE] overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
            >
              <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#DFD2BA] bg-[#F4ECE0]">
                <div className="min-w-0">
                  <div className="font-editorial text-lg font-bold text-[#3D2314] truncate">
                    {lightboxMemory.fullName}
                  </div>
                  <div className="text-xs font-mono-tabular text-[#6D4422]">
                    {lightboxMemory.era} · {lightboxMemory.department}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLightboxMemoryId(null)}
                  className="p-2 rounded-lg text-[#5C1616] hover:bg-[#DFD2BA]/50 cursor-pointer shrink-0"
                  aria-label="Close photo lightbox"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative bg-[#2B170D] flex items-center justify-center p-4 overflow-hidden">
                <img
                  src={lightboxMemory.photoDataUrl}
                  alt={lightboxMemory.fullName}
                  referrerPolicy="no-referrer"
                  className="max-h-[60vh] w-auto max-w-full object-contain rounded-lg"
                />
                {photoMemories.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const prev =
                          photoMemories[(lightboxIndex - 1 + photoMemories.length) % photoMemories.length];
                        if (prev) setLightboxMemoryId(prev.id);
                      }}
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#FAF6EE]/90 text-[#3D2314] hover:bg-white shadow-md cursor-pointer"
                      aria-label="Previous photo"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = photoMemories[(lightboxIndex + 1) % photoMemories.length];
                        if (next) setLightboxMemoryId(next.id);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#FAF6EE]/90 text-[#3D2314] hover:bg-white shadow-md cursor-pointer"
                      aria-label="Next photo"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>

              <div className="p-5 space-y-2 overflow-y-auto">
                <p className="text-sm text-[#3D2314] leading-relaxed">“{lightboxMemory.memoryText}”</p>
                {photoMemories.length > 1 && (
                  <p className="text-[11px] font-mono-tabular text-[#6D4422]">
                    {lightboxIndex + 1} / {photoMemories.length}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
