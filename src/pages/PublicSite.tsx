import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HeartHandshake,
  ImagePlus,
  MapPin,
  Menu,
  Music,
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
  findDepartmentMeta,
  GalleryCategory,
  GalleryItem,
  getSubDepartmentsForMain,
  Language,
  MAIN_DEPARTMENTS,
  MainDepartmentCode,
  PublicSiteConfig,
} from '../../shared/types';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { apiFetch, compressImageFileToDataUrl, subscribeSse } from '../lib/api';
import { clientDb } from '../lib/firebase';
import { COPY, pickText } from '../lib/i18n';
import { HaregDivider } from '../components/EthiopianBorder';
import { JubileeMedallion3D } from '../components/JubileeMedallion3D';
import cathedralRealExterior from '../assets/images/dessie_debre_betel_exterior.jpg';
import galleryChoirImg from '../assets/images/gallery_choir_mezmur_1798107492097.jpg';
import galleryAbnetImg from '../assets/images/gallery_abnet_study_1798107492684.jpg';
import galleryLiturgyImg from '../assets/images/gallery_liturgy_heritage_1798107494272.jpg';
import galleryFellowshipImg from '../assets/images/gallery_youth_fellowship_1798107492274.jpg';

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

interface DisplayGalleryPhoto {
  id: string;
  src: string;
  titleAm: string;
  titleEn: string;
  captionAm: string;
  captionEn: string;
  category: GalleryCategory | 'alumni';
  dateLabel?: string;
}

const GALLERY_CATEGORY_LABELS: Record<GalleryCategory | 'all' | 'alumni', { am: string; en: string }> = {
  all: { am: 'ሁሉም ፎቶዎች', en: 'All Photos' },
  heritage: { am: 'ካቴድራልና ቅርስ', en: 'Cathedral & Heritage' },
  liturgy: { am: 'ቅዳሴና መዝሙር', en: 'Liturgy & Choir' },
  education: { am: 'ትምህርትና አብነት', en: 'Education & Abnet' },
  fellowship: { am: 'ወጣቶችና ማኅበረሰብ', en: 'Fellowship & Community' },
  events: { am: 'በዓላትና መርሐ ግብር', en: 'Feasts & Events' },
  alumni: { am: 'የቀድሞ ተማሪዎች', en: 'Alumni Photos' },
};

const CORE_PILLARS = [
  {
    icon: BookOpen,
    titleAm: 'ዶግማና መጽሐፍ ቅዱስ',
    titleEn: 'Scripture & Orthodox Doctrine',
    descAm: 'ለሕፃናት፣ ለወጣቶችና ለቤተሰቦች የተደራጀ የቅዱሳት መጻሕፍት፣ የሃይማኖተ አበው እና የክርስቲያናዊ ሥነ ምግባር ትምህርት።',
    descEn: 'Structured study of Holy Scripture, Patristic doctrine, and Orthodox Christian ethics across every age group.',
  },
  {
    icon: Music,
    titleAm: 'ቅዱስ ያሬድ ዜማና አብነት',
    titleEn: 'St. Yared Hymnody & Abnet',
    descAm: 'ባህላዊ የመዝሙር ስልጠና፣ የከበሮና የጸናጽል አገልግሎት እንዲሁም የግዕዝና የአብነት ትምህርት።',
    descEn: 'Sacred choir preparation, kebero and tsenatsil liturgical accompaniment, and classical Ge’ez Abnet learning.',
  },
  {
    icon: Users,
    titleAm: 'የወጣቶችና የቤተሰብ አገልግሎት',
    titleEn: 'Youth & Family Stewardship',
    descAm: 'ትውልዱን በቤተ ክርስቲያን ፍቅር የሚያሳድግ የማኅበር ሕይወት፣ ኪነ ጥበብ እና የቤተሰብ ምክክር።',
    descEn: 'Fellowship, spiritual arts, mentorship, and family guidance uniting generations inside the parish.',
  },
  {
    icon: HeartHandshake,
    titleAm: 'በጎ አድራጎትና ልማት',
    titleEn: 'Charity & Community Care',
    descAm: 'የተቸገሩትን መርዳት፣ ለካቴድራሉ ልማት መሥራት እና በማኅበራዊ አገልግሎት ሕዝበ ክርስቲያኑን ማገልገል።',
    descEn: 'Supporting families in need, parish stewardship projects, and compassionate outreach across Dessie.',
  },
];

export function PublicSite() {
  const [lang, setLang] = useState<Language>('am');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [config, setConfig] = useState<PublicSiteConfig>(FALLBACK_CONFIG);
  const [memories, setMemories] = useState<AlumniMemory[]>([]);
  const [uploadedGallery, setUploadedGallery] = useState<GalleryItem[]>([]);
  const [loadingMemories, setLoadingMemories] = useState(true);

  // Filters
  const [selectedMainDept, setSelectedMainDept] = useState<MainDepartmentCode | 'ALL'>('ALL');
  const [galleryFilter, setGalleryFilter] = useState<GalleryCategory | 'all' | 'alumni'>('all');
  const [eraFilter, setEraFilter] = useState<string>('ALL');
  const [photosOnly, setPhotosOnly] = useState(false);

  // Lightbox (shared cleanly for Gallery & Alumni photo previews)
  const [lightboxList, setLightboxList] = useState<DisplayGalleryPhoto[]>([]);
  const [lightboxIdx, setLightboxIdx] = useState<number>(-1);

  // Interactive views
  const [activeMilestoneIdx, setActiveMilestoneIdx] = useState(0);
  const [showRsvpForm, setShowRsvpForm] = useState(false);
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
    let lastRefresh = Date.now();

    const loadPublicConfig = async () => {
      try {
        const snap = await getDoc(doc(clientDb, 'public_config', 'site_settings'));
        if (snap.exists() && mounted) {
          const data = snap.data() as Partial<PublicSiteConfig>;
          setConfig((prev) => ({
            ...prev,
            ...data,
            departmentSchedules:
              Array.isArray(data.departmentSchedules) && data.departmentSchedules.length > 0
                ? data.departmentSchedules
                : prev.departmentSchedules,
          }));
          return;
        }
      } catch {
        // Fallback to backend API
      }
      apiFetch<PublicSiteConfig>('/api/public/config')
        .then((data) => {
          if (mounted && data) setConfig(data);
        })
        .catch(() => undefined);
    };

    const loadApprovedMemories = async () => {
      try {
        const q = query(collection(clientDb, 'alumni_memories'), where('status', '==', 'approved'));
        const snap = await getDocs(q);
        if (mounted) {
          const rows = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AlumniMemory, 'id'>) }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setMemories(rows);
          setLoadingMemories(false);
          return;
        }
      } catch {
        // Fallback to backend API
      }
      apiFetch<{ memories: AlumniMemory[] }>('/api/public/alumni')
        .then((data) => {
          if (mounted) setMemories(data.memories || []);
        })
        .catch(() => undefined)
        .finally(() => {
          if (mounted) setLoadingMemories(false);
        });
    };

    const loadGallery = async () => {
      try {
        const snap = await getDocs(collection(clientDb, 'gallery_items'));
        if (mounted) {
          const rows = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setUploadedGallery(rows);
          return;
        }
      } catch {
        // Fallback to backend API
      }
      apiFetch<{ items: GalleryItem[] }>('/api/public/gallery')
        .then((data) => {
          if (mounted) setUploadedGallery(data.items || []);
        })
        .catch(() => undefined);
    };

    void loadPublicConfig();
    void loadApprovedMemories();
    void loadGallery();

    const unsubscribe = subscribeSse('/api/public/stream', ({ topic }) => {
      if (topic === 'config') void loadPublicConfig();
      if (topic === 'alumni') void loadApprovedMemories();
      if (topic === 'gallery') void loadGallery();
    });

    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefresh >= 120_000) {
        lastRefresh = Date.now();
        void loadPublicConfig();
        void loadApprovedMemories();
        void loadGallery();
      }
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      mounted = false;
      unsubscribe();
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const countdown = useMemo(() => {
    const targetMs = new Date(config.jubileeTargetIso).getTime();
    const diff = Math.max(0, (Number.isNaN(targetMs) ? nowMs : targetMs) - nowMs);
    return {
      days: Math.floor(diff / 86_400_000),
      hours: Math.floor((diff % 86_400_000) / 3_600_000),
      minutes: Math.floor((diff % 3_600_000) / 60_000),
      seconds: Math.floor((diff % 60_000) / 1000),
    };
  }, [config.jubileeTargetIso, nowMs]);

  // Combined photo gallery: admin-uploaded official photos + curated cathedral/parish scenes + approved alumni photos
  const curatedParishPhotos: DisplayGalleryPhoto[] = useMemo(
    () => [
      {
        id: 'parish-exterior',
        src: config.churchPhotoDataUrl || cathedralRealExterior,
        titleAm: 'የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል',
        titleEn: 'Dessie Debre Betel Holy Trinity & St. Gabriel Cathedral',
        captionAm: 'የቤተ አብርሃም ሰንበት ት/ቤት መንፈሳዊ ቤት እና የአገልግሎት ማዕከል።',
        captionEn: 'The spiritual home of Bete Abreham Sunday School in South Wollo Diocese.',
        category: 'heritage',
        dateLabel: '1969 E.C. – Present',
      },
      {
        id: 'parish-liturgy',
        src: galleryLiturgyImg,
        titleAm: 'የቅዳሴና የመቅደስ ሥርዓት',
        titleEn: 'Sanctuary & Liturgical Heritage',
        captionAm: 'በሰንበትና በበዓላት የሚከናወነው የቅድስት ቤተ ክርስቲያን ሥርዓተ አምልኮና የመስቀል ክብር።',
        captionEn: 'Reverent Ethiopian Orthodox Tewahedo liturgical worship and sacred tradition.',
        category: 'liturgy',
      },
      {
        id: 'parish-choir',
        src: galleryChoirImg,
        titleAm: 'የቅዱስ ያሬድ መዝሙርና ዜማ አገልግሎት',
        titleEn: 'St. Yared Youth Choir & Mezmur',
        captionAm: 'ወጣቶች በከበሮና በጸናጽል እያጀቡ የሚያቀርቡት የሰንበት መዝሙር አገልግሎት።',
        captionEn: 'Youth choir offering traditional Orthodox mezmur hymns with kebero and tsenatsil.',
        category: 'liturgy',
      },
      {
        id: 'parish-abnet',
        src: galleryAbnetImg,
        titleAm: 'የመጽሐፍ ቅዱስና የአብነት ትምህርት',
        titleEn: 'Scripture & Classical Abnet Classes',
        captionAm: 'ተማሪዎች በመምህራን እየተመሩ የግዕዝና የአማርኛ መንፈሳዊ ትምህርት ሲከታተሉ።',
        captionEn: 'Weekly catechesis and classical Ge’ez scripture instruction led by parish teachers.',
        category: 'education',
      },
      {
        id: 'parish-fellowship',
        src: galleryFellowshipImg,
        titleAm: 'የሰንበት ማኅበራዊ ሕይወትና ቤተሰብ',
        titleEn: 'Sunday Fellowship & Community Courtyard',
        captionAm: 'ከቅዳሴ በኋላ ወላጆች፣ ሕፃናትና ወጣቶች በካቴድራሉ ግቢ በፍቅር ሲገናኙ።',
        captionEn: 'Generations of students, parents, and elders gathering after Sunday liturgy.',
        category: 'fellowship',
      },
    ],
    [config.churchPhotoDataUrl]
  );

  const allGalleryPhotos: DisplayGalleryPhoto[] = useMemo(() => {
    const adminPhotos: DisplayGalleryPhoto[] = uploadedGallery.map((item) => ({
      id: item.id,
      src: item.imageDataUrl,
      titleAm: item.titleAm,
      titleEn: item.titleEn,
      captionAm: item.captionAm || '',
      captionEn: item.captionEn || '',
      category: item.category,
      dateLabel: item.dateLabel,
    }));
    const alumniPhotos: DisplayGalleryPhoto[] = memories
      .filter((m) => Boolean(m.photoDataUrl))
      .map((m) => ({
        id: `alm-photo-${m.id}`,
        src: m.photoDataUrl!,
        titleAm: m.fullName,
        titleEn: m.fullName,
        captionAm: m.memoryText,
        captionEn: m.memoryText,
        category: 'alumni',
        dateLabel: m.era,
      }));
    return [...adminPhotos, ...curatedParishPhotos, ...alumniPhotos];
  }, [uploadedGallery, curatedParishPhotos, memories]);

  const filteredGallery = useMemo(() => {
    if (galleryFilter === 'all') return allGalleryPhotos;
    return allGalleryPhotos.filter((p) => p.category === galleryFilter);
  }, [allGalleryPhotos, galleryFilter]);

  const filteredDepartments = useMemo(() => {
    if (selectedMainDept === 'ALL') return DEPARTMENTS;
    const subs = getSubDepartmentsForMain(selectedMainDept);
    if (subs.length > 0) return subs;
    return DEPARTMENTS.filter((d) => d.code === (selectedMainDept as string));
  }, [selectedMainDept]);

  const filteredMemories = useMemo(() => {
    return memories.filter((m) => {
      if (eraFilter !== 'ALL' && m.era !== eraFilter) return false;
      if (photosOnly && !m.photoDataUrl) return false;
      return true;
    });
  }, [memories, eraFilter, photosOnly]);

  const openLightbox = (list: DisplayGalleryPhoto[], index: number) => {
    setLightboxList(list);
    setLightboxIdx(index);
  };

  const closeLightbox = () => {
    setLightboxIdx(-1);
  };

  const lightboxPhoto = lightboxIdx >= 0 ? lightboxList[lightboxIdx] : null;

  useEffect(() => {
    if (!lightboxPhoto) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeLightbox();
      } else if (e.key === 'ArrowRight' && lightboxList.length > 1) {
        setLightboxIdx((i) => (i + 1) % lightboxList.length);
      } else if (e.key === 'ArrowLeft' && lightboxList.length > 1) {
        setLightboxIdx((i) => (i - 1 + lightboxList.length) % lightboxList.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxPhoto, lightboxList.length]);

  const activeMilestone = config.timeline[activeMilestoneIdx] || config.timeline[0];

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
          'Thank you! Your RSVP and memory have been queued for moderation and will appear once approved.'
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

  const navLinks: Array<{ href: string; am: string; en: string }> = [
    { href: '#about', am: COPY.nav.about.am, en: COPY.nav.about.en },
    { href: '#ministries', am: COPY.nav.ministries.am, en: COPY.nav.ministries.en },
    { href: '#gallery', am: COPY.nav.gallery.am, en: COPY.nav.gallery.en },
    { href: '#schedule', am: COPY.nav.schedule.am, en: COPY.nav.schedule.en },
    { href: '#contact', am: COPY.nav.contact.am, en: COPY.nav.contact.en },
  ];

  return (
    <div className="min-h-screen bg-[#FAF6EE] text-[#3D2314] flex flex-col">
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF6EE]/95 backdrop-blur-sm border-b border-[#DFD2BA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#home"
            className="font-editorial text-xl font-bold text-[#5C1616] tracking-tight whitespace-nowrap shrink-0"
          >
            {pickText(lang, COPY.brandShort.am, COPY.brandShort.en)}
          </a>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#6D4422]">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="hover:text-[#5C1616] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                {pickText(lang, item.am, item.en)}
              </a>
            ))}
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
          <div className="lg:hidden border-t border-[#DFD2BA] bg-[#FAF6EE] px-4 py-3 flex flex-col gap-1 text-sm font-medium text-[#3D2314]">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="py-2.5 border-b border-[#DFD2BA]/50 hover:text-[#5C1616]"
              >
                {pickText(lang, item.am, item.en)}
              </a>
            ))}
            <a
              href="#alumni"
              onClick={() => setMobileMenuOpen(false)}
              className="py-2.5 hover:text-[#5C1616]"
            >
              {pickText(lang, 'የቀድሞ ተማሪዎች ማስታወሻ', 'Alumni Memory Wall')}
            </a>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* HERO — ENDURING ETHIOPIAN ORTHODOX SUNDAY SCHOOL HOME */}
        <section id="home" className="relative overflow-hidden bg-[#FAF6EE]">
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            <img
              src={config.churchPhotoDataUrl || cathedralRealExterior}
              alt=""
              className="w-full h-full object-cover object-center opacity-70"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#FAF6EE]/92 via-[#FAF6EE]/68 to-[#FAF6EE]/20" />
            <div className="absolute inset-0 bg-gradient-to-b from-[#FAF6EE]/20 via-transparent to-[#F4ECE0]/90" />
          </div>

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 space-y-5"
            >
              <p className="text-xs sm:text-sm font-semibold text-[#5C1616]">
                {pickText(lang, 'ከ1969 ዓ.ም ጀምሮ · ደሴ፣ ደቡብ ወሎ ሀገረ ስብከት', 'Established 1969 E.C. · Dessie, South Wollo Diocese')}
              </p>

              <h1 className="font-editorial text-3xl sm:text-4xl lg:text-[2.65rem] font-bold text-[#3D2314] leading-[1.2] text-balance [text-shadow:0_1px_10px_rgba(250,246,238,0.85)]">
                {pickText(lang, COPY.officialName.am, COPY.officialName.en)}
              </h1>

              <p className="text-base sm:text-lg text-[#4A2C16] font-medium max-w-xl leading-relaxed [text-shadow:0_1px_8px_rgba(250,246,238,0.85)]">
                {pickText(
                  lang,
                  'ሕፃናትን፣ ወጣቶችንና ቤተሰቦችን በኢትዮጵያ ኦርቶዶክስ ተዋሕዶ ቤተ ክርስቲያን እምነት፣ በቅዱስ ያሬድ ዜማ፣ በአብነት ትምህርት እና በበጎ አድራጎት አገልግሎት የምናንጽ የጸጋ ቤት።',
                  'A parish Sunday School nurturing children, youth, and families in Ethiopian Orthodox Tewahedo faith, St. Yared liturgical hymnody, classical Abnet studies, and charitable service.'
                )}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <a
                  href="#ministries"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{pickText(lang, 'ክፍሎችንና መርሐ ግብር ይመልከቱ', 'Explore Ministries')}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </a>
                <a
                  href="#gallery"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#5C1616] border border-[#C5933A] bg-[#FAF6EE]/95 hover:bg-[#F2EADB] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{pickText(lang, 'የፎቶ ጋለሪ', 'Photo Gallery')}</span>
                </a>
              </div>
            </motion.div>

            {/* Interactive 3D Emblem / Medallion */}
            <div className="lg:col-span-6">
              <JubileeMedallion3D lang={lang} />
            </div>
          </div>

          {/* Operational Utility Strip (Real parish info + direct Telegram channels) */}
          <div className="relative z-10 border-y border-[#DFD2BA] bg-[#FAF6EE]/95 backdrop-blur-sm">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm text-[#3D2314]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Clock className="w-4 h-4 text-[#5C1616] shrink-0" />
                  {pickText(lang, 'እሑድ 06:00–12:30 (ቅዳሴና ትምህርት)', 'Sundays · Liturgy & Classes')}
                </span>
                <span className="text-[#C5933A]" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 text-[#6D4422]">
                  <MapPin className="w-4 h-4 text-[#5C1616] shrink-0" />
                  {pickText(lang, 'ደሴ፣ ደብረ ቤቴል ካቴድራል', 'Dessie, Debre Betel Cathedral')}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-4 font-semibold text-[#5C1616]">
                <a
                  href={config.telegramChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:underline whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'ይፋዊ ቴሌግራም ቻናል', 'Official Channel')}</span>
                </a>
                <a
                  href={config.telegramBotUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:underline whitespace-nowrap shrink-0"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'የአባላት መመዝገቢያ ቦት', 'Member Bot')}</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ABOUT US — MISSION, CORE PILLARS & 50-YEAR HERITAGE */}
        <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-semibold text-[#5C1616]">
                {pickText(lang, 'ስለ ሰንበት ት/ቤታችን', 'About Our Sunday School')}
              </p>
              <h2 className="font-editorial text-2xl sm:text-4xl font-bold text-[#3D2314] text-balance">
                {pickText(lang, 'በእምነትና በአገልግሎት የታነጸ የትውልድ ቤት', 'Rooted in Faith, Hymnody & Service')}
              </h2>
              <p className="text-sm sm:text-base text-[#6D4422] leading-relaxed max-w-prose">
                {pickText(
                  lang,
                  'የቤተ አብርሃም ሰንበት ት/ቤት ከ1969 ዓ.ም ጀምሮ በደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል ሥር በመሆን ሕፃናትን፣ ወጣቶችንና ቤተሰቦችን በመንፈሳዊ ትምህርት፣ በቅዱስ ያሬድ ዜማ እና በበጎ አድራጎት ሲያገለግል ቆይቷል።',
                  'Serving under Dessie Debre Betel Holy Trinity & St. Gabriel Cathedral since 1969 E.C., Bete Abreham Sunday School forms children, youth, and families through Orthodox catechesis, liturgical song, classical Ge’ez study, and community care.'
                )}
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-7 lg:border-l lg:border-[#DFD2BA] lg:pl-10">
              {CORE_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div key={pillar.titleEn} className="space-y-2">
                    <div className="flex items-center gap-2 text-[#5C1616]">
                      <Icon className="w-4 h-4 shrink-0" />
                      <h3 className="font-editorial text-lg font-bold text-[#3D2314]">
                        {pickText(lang, pillar.titleAm, pillar.titleEn)}
                      </h3>
                    </div>
                    <p className="text-sm text-[#6D4422] leading-relaxed">
                      {pickText(lang, pillar.descAm, pillar.descEn)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 50-Year Historical Chronicle (integrated cleanly as our heritage archive) */}
          {config.timeline.length > 0 && (
            <div className="pt-10 border-t border-[#DFD2BA] space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#5C1616]">
                    {pickText(lang, 'ታሪካዊ ጉዞ · 1969–2019 ዓ.ም', 'Our Heritage · 1969–2019 E.C.')}
                  </p>
                  <h3 className="font-editorial text-xl sm:text-2xl font-bold text-[#3D2314]">
                    {pickText(lang, 'የ፶ ዓመት የጸጋ ጉዞ', 'Five Decades of Faithful Service')}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {config.timeline.map((m, idx) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setActiveMilestoneIdx(idx)}
                      className={`px-3 py-1.5 text-xs font-mono-tabular font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeMilestoneIdx === idx
                          ? 'bg-[#5C1616] text-[#FAF6EE]'
                          : 'text-[#6D4422] bg-[#F4ECE0] hover:bg-[#EBE0CE]'
                      }`}
                    >
                      {m.yearEc}
                    </button>
                  ))}
                </div>
              </div>

              {activeMilestone && (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeMilestone.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18 }}
                    className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start py-4"
                  >
                    <div className="md:col-span-3 text-xs font-mono-tabular text-[#6D4422] space-y-0.5">
                      <div className="text-lg font-bold text-[#5C1616]">{activeMilestone.yearEc}</div>
                      <div>{activeMilestone.yearGc}</div>
                    </div>
                    <div className="md:col-span-9 space-y-2 max-w-2xl">
                      <h4 className="font-editorial text-xl sm:text-2xl font-bold text-[#3D2314]">
                        {pickText(lang, activeMilestone.titleAm, activeMilestone.titleEn)}
                      </h4>
                      <p className="text-sm sm:text-base text-[#6D4422] leading-relaxed">
                        {pickText(lang, activeMilestone.summaryAm, activeMilestone.summaryEn)}
                      </p>
                    </div>
                  </motion.div>
                </AnimatePresence>
              )}
            </div>
          )}
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <HaregDivider />
        </div>

        {/* MINISTRIES & DEPARTMENTS */}
        <section id="ministries" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-[#5C1616]">
                {pickText(lang, 'የአገልግሎት ክፍሎች', 'Service Ministries & Departments')}
              </p>
              <h2 className="font-editorial text-2xl sm:text-4xl font-bold text-[#3D2314]">
                {pickText(lang, 'የሰንበት ት/ቤቱ ዋናና ንዑስ ክፍሎች', 'Active Sunday School Departments')}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedMainDept('ALL')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedMainDept === 'ALL' ? 'bg-[#5C1616] text-[#FAF6EE]' : 'bg-[#F4ECE0] text-[#6D4422] hover:text-[#3D2314]'
                }`}
              >
                {pickText(lang, 'ሁሉም ክፍሎች', 'All')}
              </button>
              {MAIN_DEPARTMENTS.map((main) => (
                <button
                  key={main.code}
                  type="button"
                  onClick={() => setSelectedMainDept(main.code)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedMainDept === main.code
                      ? 'bg-[#5C1616] text-[#FAF6EE]'
                      : 'bg-[#F4ECE0] text-[#6D4422] hover:text-[#3D2314]'
                  }`}
                >
                  {pickText(lang, main.nameAm, main.nameEn)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredDepartments.map((dept) => {
              const sched = config.departmentSchedules.find((s) => s.code === dept.code);
              return (
                <article
                  key={dept.code}
                  className="rounded-xl border border-[#DFD2BA] bg-[#F4ECE0]/50 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="text-xs font-mono-tabular text-[#6D4422]">
                      <span className="font-semibold text-[#5C1616]">{dept.code}</span>
                    </div>
                    <h3 className="font-editorial text-lg font-bold text-[#3D2314]">
                      {pickText(lang, dept.nameAm, dept.nameEn)}
                    </h3>
                    <p className="text-sm text-[#6D4422] leading-relaxed">
                      {pickText(lang, dept.descriptionAm, dept.descriptionEn)}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-[#DFD2BA] space-y-1 text-xs text-[#6D4422]">
                    <div>
                      <span className="font-semibold text-[#3D2314]">
                        {pickText(lang, 'ጊዜ፡ ', 'Time: ')}
                      </span>
                      {pickText(lang, sched?.scheduleAm || dept.defaultScheduleAm, sched?.scheduleEn || dept.defaultScheduleEn)}
                    </div>
                    <div>
                      <span className="font-semibold text-[#3D2314]">
                        {pickText(lang, 'ቦታ፡ ', 'Location: ')}
                      </span>
                      {pickText(lang, sched?.hallAm || dept.roomOrHallAm, sched?.hallEn || dept.roomOrHallEn)}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <HaregDivider />
        </div>

        {/* DEDICATED PHOTO GALLERY TAB */}
        <section id="gallery" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-[#5C1616]">
                {pickText(lang, 'የፎቶ ማኅደር', 'Photo Archive & Moments')}
              </p>
              <h2 className="font-editorial text-2xl sm:text-4xl font-bold text-[#3D2314]">
                {pickText(lang, 'የሰንበት ት/ቤቱ ፎቶ ጋለሪ', 'Sunday School Photo Gallery')}
              </h2>
              <p className="text-sm text-[#6D4422] leading-relaxed">
                {pickText(
                  lang,
                  'የካቴድራሉን መንፈሳዊ ሕይወት፣ የመዝሙርና የትምህርት መርሐ ግብራትን፣ እንዲሁም የቀድሞ ተማሪዎችን ትዝታዎች ይመልከቱ።',
                  'Browse photographs from parish worship, St. Yared choir ministry, scripture study, community gatherings, and approved alumni submissions.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                ['all', 'heritage', 'liturgy', 'education', 'fellowship', 'events', 'alumni'] as const
              ).map((cat) => {
                const count =
                  cat === 'all'
                    ? allGalleryPhotos.length
                    : allGalleryPhotos.filter((p) => p.category === cat).length;
                if (cat !== 'all' && count === 0) return null;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setGalleryFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      galleryFilter === cat
                        ? 'bg-[#5C1616] text-[#FAF6EE]'
                        : 'bg-[#F4ECE0] text-[#6D4422] hover:text-[#3D2314]'
                    }`}
                  >
                    {pickText(lang, GALLERY_CATEGORY_LABELS[cat].am, GALLERY_CATEGORY_LABELS[cat].en)}{' '}
                    <span className="font-mono-tabular opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredGallery.length === 0 ? (
            <div className="py-12 border-y border-[#DFD2BA] text-center text-sm text-[#6D4422]">
              {pickText(lang, 'በዚህ ምድብ ውስጥ ፎቶ ገና አልተጨመረም።', 'No photos in this category yet.')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredGallery.map((photo, idx) => (
                <figure
                  key={photo.id}
                  className="group rounded-xl border border-[#DFD2BA] bg-[#F4ECE0]/45 overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => openLightbox(filteredGallery, idx)}
                    className="relative aspect-[4/3] w-full bg-[#EBE0CE] overflow-hidden cursor-zoom-in text-left"
                    aria-label={pickText(lang, `${photo.titleAm} አሳድግ`, `View ${photo.titleEn}`)}
                  >
                    <img
                      src={photo.src}
                      alt={pickText(lang, photo.titleAm, photo.titleEn)}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#2B170D]/80 text-[#FAF6EE] text-[11px] font-medium opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity">
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>{pickText(lang, 'አሳድግ', 'View')}</span>
                    </span>
                  </button>
                  <figcaption className="p-4 space-y-1.5 flex-1">
                    <div className="text-[11px] font-medium text-[#6D4422] flex flex-wrap items-center gap-1.5">
                      <span>{pickText(lang, GALLERY_CATEGORY_LABELS[photo.category].am, GALLERY_CATEGORY_LABELS[photo.category].en)}</span>
                      {photo.dateLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{photo.dateLabel}</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-editorial text-base font-bold text-[#3D2314]">
                      {pickText(lang, photo.titleAm, photo.titleEn)}
                    </h3>
                    {(photo.captionAm || photo.captionEn) && (
                      <p className="text-xs text-[#6D4422] leading-relaxed line-clamp-2">
                        {pickText(lang, photo.captionAm || photo.captionEn, photo.captionEn || photo.captionAm)}
                      </p>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <HaregDivider />
        </div>

        {/* WEEKLY SCHEDULE, MEMBER SERVICES & UPCOMING 50TH GOLDEN JUBILEE */}
        <section id="schedule" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Left 7 cols: Weekly Schedule Table */}
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#5C1616]">
                  {pickText(lang, 'ሳምንታዊ መርሐ ግብር', 'Weekly Program')}
                </p>
                <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#3D2314]">
                  {pickText(lang, 'የትምህርትና የመዝሙር ሰዓታት', 'Class & Choir Schedule')}
                </h2>
              </div>

              <div className="overflow-x-auto border-y border-[#DFD2BA]">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#DFD2BA] text-[#5C1616]">
                      <th className="py-3 pr-4 font-semibold">{pickText(lang, 'ክፍል', 'Department')}</th>
                      <th className="py-3 pr-4 font-semibold">{pickText(lang, 'ጊዜ', 'Schedule')}</th>
                      <th className="py-3 font-semibold">{pickText(lang, 'ቦታ', 'Hall / Location')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFD2BA]/70">
                    {config.departmentSchedules.map((sched) => {
                      const meta = findDepartmentMeta(sched.code);
                      return (
                        <tr key={sched.code}>
                          <td className="py-3 pr-4 font-semibold text-[#3D2314] whitespace-nowrap">
                            {pickText(lang, meta?.nameAm || sched.code, meta?.nameEn || sched.code)}
                          </td>
                          <td className="py-3 pr-4 text-[#6D4422]">
                            {pickText(lang, sched.scheduleAm, sched.scheduleEn)}
                          </td>
                          <td className="py-3 text-[#6D4422]">
                            {pickText(lang, sched.hallAm, sched.hallEn)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right 5 cols: Upcoming 50th Golden Jubilee + Member Services */}
            <div className="lg:col-span-5 space-y-6 lg:border-l lg:border-[#DFD2BA] lg:pl-10">
              <div className="space-y-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#5C1616]">
                    {pickText(lang, 'የመጪው ታላቅ በዓል', 'Upcoming Milestone')}
                  </p>
                  <h3 className="font-editorial text-xl font-bold text-[#3D2314]">
                    {pickText(lang, config.countdownHeadlineAm, config.countdownHeadlineEn)}
                  </h3>
                </div>

                <div className="grid grid-cols-4 gap-3 py-4 border-y border-[#DFD2BA]">
                  {[
                    { value: countdown.days, labelAm: 'ቀናት', labelEn: 'Days' },
                    { value: countdown.hours, labelAm: 'ሰዓታት', labelEn: 'Hours' },
                    { value: countdown.minutes, labelAm: 'ደቂቃ', labelEn: 'Min' },
                    { value: countdown.seconds, labelAm: 'ሰከንድ', labelEn: 'Sec' },
                  ].map((unit) => (
                    <div key={unit.labelEn} className="text-center">
                      <div className="font-mono-tabular text-2xl font-bold text-[#5C1616] tabular-nums">
                        {String(unit.value).padStart(2, '0')}
                      </div>
                      <div className="text-[11px] font-medium text-[#6D4422]">
                        {pickText(lang, unit.labelAm, unit.labelEn)}
                      </div>
                    </div>
                  ))}
                </div>

                {config.jubileeEvents.length > 0 && (
                  <div className="divide-y divide-[#DFD2BA]">
                    {config.jubileeEvents.map((ev) => (
                      <div key={ev.id} className="py-3 first:pt-0 space-y-0.5">
                        <div className="text-xs text-[#5C1616] font-semibold flex flex-wrap gap-1.5">
                          <span>{pickText(lang, ev.dateLabelAm, ev.dateLabelEn)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-[#6D4422]">{ev.timeLabel}</span>
                        </div>
                        <div className="text-sm font-semibold text-[#3D2314]">
                          {pickText(lang, ev.titleAm, ev.titleEn)}
                        </div>
                        <div className="text-xs text-[#6D4422]">
                          {pickText(lang, ev.locationAm, ev.locationEn)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-[#DFD2BA] space-y-3">
                <div className="flex items-center gap-2 text-[#5C1616]">
                  <Calendar className="w-4 h-4 shrink-0" />
                  <h4 className="font-semibold text-sm text-[#3D2314]">
                    {pickText(lang, 'አዲስ ተማሪ ምዝገባና ዲጂታል አገልግሎት', 'Student Registration & Announcements')}
                  </h4>
                </div>
                <p className="text-xs text-[#6D4422] leading-relaxed">
                  {pickText(
                    lang,
                    'ተማሪዎች መረጃቸውን ለመመዝገብ፣ የQR መታወቂያ ለማግኘት እና የፈቃድ ጥያቄ ለመላክ ይፋዊውን የቴሌግራም ቦት መጠቀም ይችላሉ።',
                    'Current and new students can register, download their QR ID card, check attendance, or submit leave requests via our official Telegram bot.'
                  )}
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={config.telegramBotUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{pickText(lang, 'በቴሌግራም ቦት ይመዝገቡ', 'Open Registration Bot')}</span>
                  </a>
                  <a
                    href={config.telegramChannelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#5C1616] border border-[#C5933A] hover:bg-[#F2EADB] rounded-lg transition-colors"
                  >
                    <span>{pickText(lang, 'ይፋዊ ቻናል ይቀላቀሉ', 'Join Channel')}</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <HaregDivider />
        </div>

        {/* ALUMNI MEMORY WALL & JUBILEE RSVP */}
        <section id="alumni" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-[#5C1616]">
                {pickText(lang, 'የቀድሞ ተማሪዎች መገናኛ', 'Alumni Fellowship & 50th Jubilee RSVP')}
              </p>
              <h2 className="font-editorial text-2xl sm:text-4xl font-bold text-[#3D2314]">
                {pickText(lang, 'የቀድሞ ተማሪዎች ምስክርነት እና የማስታወሻ ግድግዳ', 'Alumni Memory Wall')}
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
                  : pickText(lang, '+ ትዝታዎን እና RSVP ያጋሩ', '+ Share Memory & RSVP')}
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
                        'Submissions are reviewed by the Sunday School committee before appearing publicly.'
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
                          {photoMeta.width}×{photoMeta.height}px · ~{photoMeta.kb} KB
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
                      'በሰንበት ት/ቤቱ ያሳለፉትን መንፈሳዊ ትዝታ እና ምርቃት ይጻፉ...',
                      'Share a cherished memory or blessing for the Sunday School...'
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
                  'Click "+ Share Memory & RSVP" above to submit your blessing for moderation.'
                )}
              </p>
            </div>
          ) : (
            <div className="columns-1 md:columns-2 lg:columns-3 gap-6 space-y-6">
              {filteredMemories.map((mem) => {
                const dept = findDepartmentMeta(mem.department);
                const alumniLightboxList: DisplayGalleryPhoto[] = filteredMemories
                  .filter((m) => Boolean(m.photoDataUrl))
                  .map((m) => ({
                    id: `alm-${m.id}`,
                    src: m.photoDataUrl!,
                    titleAm: m.fullName,
                    titleEn: m.fullName,
                    captionAm: m.memoryText,
                    captionEn: m.memoryText,
                    category: 'alumni',
                    dateLabel: m.era,
                  }));
                const idxInList = alumniLightboxList.findIndex((p) => p.id === `alm-${mem.id}`);
                return (
                  <article
                    key={mem.id}
                    className="break-inside-avoid rounded-xl border border-[#C5933A]/50 bg-[#F4ECE0]/55 overflow-hidden flex flex-col"
                  >
                    {mem.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => openLightbox(alumniLightboxList, Math.max(0, idxInList))}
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

        {/* DESSIE LOCATION & CONTACT */}
        <section id="contact" className="border-t border-[#DFD2BA] bg-[#F2EADB]/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 flex flex-col md:flex-row md:items-center justify-between gap-8">
            <div className="space-y-4 max-w-2xl">
              <p className="text-xs font-semibold text-[#5C1616]">
                {pickText(lang, 'አድራሻና ግንኙነት', 'Visit & Contact')}
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#3D2314]">
                {pickText(lang, 'የደሴ ደብረ ቤቴል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት', 'Visit Us in Dessie, South Wollo Diocese')}
              </h2>
              <div className="space-y-2.5 text-sm text-[#3D2314] pt-1">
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
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={config.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg transition-colors"
              >
                <MapPin className="w-4 h-4 shrink-0" />
                <span>{pickText(lang, 'በጎግል ካርታ ይመልከቱ', 'Open in Google Maps')}</span>
              </a>
              <a
                href={config.telegramChannelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 text-xs font-semibold text-[#5C1616] border border-[#C5933A] bg-[#FAF6EE] hover:bg-[#EBE0CE] rounded-lg transition-colors"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>{pickText(lang, 'ቴሌግራም ቻናል', 'Telegram Channel')}</span>
              </a>
            </div>
          </div>
        </section>

        <footer className="border-t border-[#DFD2BA] bg-[#FAF6EE]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6D4422]">
            <span>
              {pickText(
                lang,
                '© የደሴ ደብረ ቤቴል ካቴድራል ቤተ አብርሃም ሰንበት ት/ቤት',
                '© Dessie Debre Betel Cathedral — Bete Abreham Sunday School'
              )}
            </span>
            <a
              href="https://zewdneh.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#5C1616] hover:text-[#3D2314] hover:underline transition-colors"
            >
              Powered by ዘውድ
            </a>
          </div>
        </footer>
      </main>

      {/* Unified Photo Lightbox Modal (Gallery & Alumni Photos) */}
      <AnimatePresence>
        {lightboxPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeLightbox}
            className="fixed inset-0 z-50 bg-[#1D0F08]/90 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-4xl rounded-2xl border border-[#C5933A] bg-[#FAF6EE] overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
            >
              <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#DFD2BA] bg-[#F4ECE0]">
                <div className="min-w-0">
                  <div className="font-editorial text-lg font-bold text-[#3D2314] truncate">
                    {pickText(lang, lightboxPhoto.titleAm, lightboxPhoto.titleEn)}
                  </div>
                  <div className="text-xs text-[#6D4422]">
                    {pickText(
                      lang,
                      GALLERY_CATEGORY_LABELS[lightboxPhoto.category].am,
                      GALLERY_CATEGORY_LABELS[lightboxPhoto.category].en
                    )}
                    {lightboxPhoto.dateLabel ? ` · ${lightboxPhoto.dateLabel}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeLightbox}
                  className="p-2 rounded-lg text-[#5C1616] hover:bg-[#DFD2BA]/50 cursor-pointer shrink-0"
                  aria-label="Close photo lightbox"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative bg-[#2B170D] flex items-center justify-center p-4 overflow-hidden">
                <img
                  src={lightboxPhoto.src}
                  alt={pickText(lang, lightboxPhoto.titleAm, lightboxPhoto.titleEn)}
                  referrerPolicy="no-referrer"
                  className="max-h-[62vh] w-auto max-w-full object-contain rounded-lg"
                />
                {lightboxList.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setLightboxIdx((i) => (i - 1 + lightboxList.length) % lightboxList.length)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#FAF6EE]/90 text-[#3D2314] hover:bg-white shadow-md cursor-pointer"
                      aria-label="Previous photo"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightboxIdx((i) => (i + 1) % lightboxList.length)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#FAF6EE]/90 text-[#3D2314] hover:bg-white shadow-md cursor-pointer"
                      aria-label="Next photo"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>

              <div className="p-5 space-y-1.5 overflow-y-auto">
                {(lightboxPhoto.captionAm || lightboxPhoto.captionEn) && (
                  <p className="text-sm text-[#3D2314] leading-relaxed">
                    {pickText(lang, lightboxPhoto.captionAm || lightboxPhoto.captionEn, lightboxPhoto.captionEn || lightboxPhoto.captionAm)}
                  </p>
                )}
                {lightboxList.length > 1 && (
                  <p className="text-[11px] font-mono-tabular text-[#6D4422]">
                    {lightboxIdx + 1} / {lightboxList.length}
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
