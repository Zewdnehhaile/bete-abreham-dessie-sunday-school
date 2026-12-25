import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  Settings,
  Trash2,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { getRedirectResult, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import {
  AdminUser,
  AlumniMemory,
  AttendanceRecord,
  BroadcastLog,
  ChannelIntegrationStatus,
  ChannelPostRecord,
  DepartmentCode,
  DEPARTMENTS,
  findDepartmentMeta,
  findMainDepartmentForDeptCode,
  formatDepartmentHierarchyLabel,
  getSubDepartmentsForMain,
  Language,
  LessonItem,
  MAIN_DEPARTMENTS,
  MainDepartmentCode,
  PublicSiteConfig,
  StudentRecord,
  SupportTicket,
} from '../../shared/types';
import { AdminSettingsTabs } from '../components/AdminSettingsTabs';
import { ChannelPublisherTab } from '../components/ChannelPublisherTab';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { QrScanFeedback, QrScannerBox } from '../components/QrScannerBox';
import {
  apiFetch,
  compressImageFileToDataUrl,
  fetchAuthenticatedBlobUrl,
  setAuthToken,
  subscribeSse,
} from '../lib/api';
import {
  ETHIOPIAN_MONTHS,
  ethiopianToIsoDate,
  formatEthiopianDate,
  getEthiopianMonthDays,
  isoToEthiopianDate,
} from '../lib/ethiopianCalendar';
import { auth, googleProvider } from '../lib/firebase';
import { pickText } from '../lib/i18n';

type AdminTab =
  | 'overview'
  | 'members'
  | 'idcards'
  | 'attendance'
  | 'lessons'
  | 'tickets'
  | 'broadcasts'
  | 'settings';

interface SessionUser {
  sub: string;
  username: string;
  fullName: string;
  role: 'super_admin' | 'admin' | 'teacher' | 'parent';
  departments: DepartmentCode[];
}

interface OverviewStats {
  totalStudents: number;
  approvedStudents: number;
  pendingRegistrations: number;
  pendingEdits: number;
  todayAttendanceCount: number;
  openTickets: number;
  alumniTotal: number;
  alumniPending: number;
  alumniApproved: number;
  alumniRsvpYes: number;
  byDepartment: Array<{ code: DepartmentCode; nameAm: string; nameEn: string; count: number }>;
  attendanceTrend: Array<{ date: string; count: number }>;
}

export function AdminPortal() {
  const [lang, setLang] = useState<Language>('am');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);

  // Login & Bootstrap form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [bootstrapTelegramId, setBootstrapTelegramId] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Workspace data
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [channelStatus, setChannelStatus] = useState<ChannelIntegrationStatus | null>(null);
  const [channelPosts, setChannelPosts] = useState<ChannelPostRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastLog[]>([]);
  const [alumni, setAlumni] = useState<AlumniMemory[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [siteConfig, setSiteConfig] = useState<PublicSiteConfig | null>(null);

  // Member filters & modals
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [detailStudent, setDetailStudent] = useState<StudentRecord | null>(null);
  const [inspectedStudent, setInspectedStudent] = useState<StudentRecord | null>(null);
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [showBellMenu, setShowBellMenu] = useState(false);

  // Enroll / Edit form state (All 7 PDF Sections + 7-Main / 7-Sub Org Chart)
  const [formFullName, setFormFullName] = useState('');
  const [formServiceTitle, setFormServiceTitle] = useState('');
  const [formBaptismalName, setFormBaptismalName] = useState('');
  const [formGender, setFormGender] = useState<'Male' | 'Female'>('Male');
  const [formBirthDate, setFormBirthDate] = useState('');
  const [formAge, setFormAge] = useState(18);
  const [formBirthPlace, setFormBirthPlace] = useState('');
  const [formMaritalStatus, setFormMaritalStatus] = useState('');
  const [formMotherName, setFormMotherName] = useState('');
  const [formConfessorName, setFormConfessorName] = useState('');
  const [formConfessorPhone, setFormConfessorPhone] = useState('');
  const [formCity, setFormCity] = useState('ደሴ');
  const [formSubCity, setFormSubCity] = useState('');
  const [formKebele, setFormKebele] = useState('');
  const [formNeighborhood, setFormNeighborhood] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formHouseNumber, setFormHouseNumber] = useState('');
  const [formEmergencyName, setFormEmergencyName] = useState('');
  const [formEmergencyRelation, setFormEmergencyRelation] = useState('');
  const [formEmergencyPhone, setFormEmergencyPhone] = useState('');
  const [formEmergency, setFormEmergency] = useState('');
  const [formEducation, setFormEducation] = useState('');
  const [formFieldOfStudy, setFormFieldOfStudy] = useState('');
  const [formOccupation, setFormOccupation] = useState('');
  const [formWorkSector, setFormWorkSector] = useState('');
  const [formSpiritualEducation, setFormSpiritualEducation] = useState('');
  const [formYearJoinedEc, setFormYearJoinedEc] = useState('');
  const [formServedOther, setFormServedOther] = useState<'yes' | 'no' | ''>('');
  const [formPrevSundaySchool, setFormPrevSundaySchool] = useState('');
  const [formMainDept, setFormMainDept] = useState<MainDepartmentCode>('EDU_MAIN');
  const [formDept, setFormDept] = useState<DepartmentCode>('EDU');
  const [formPreferredSkills, setFormPreferredSkills] = useState('');
  const [formPledgeAccepted, setFormPledgeAccepted] = useState(false);
  const [formMemberSignature, setFormMemberSignature] = useState('');
  const [formTelegramId, setFormTelegramId] = useState('');
  const [formPhotoDataUrl, setFormPhotoDataUrl] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  // ID Card Studio & PDF Print Studio state (Approved-only clean table + Front & Back modal + 1-student/page both-sides PDF)
  const [selectedCardStudentId, setSelectedCardStudentId] = useState<string>('');
  const [cardPreviewStudent, setCardPreviewStudent] = useState<StudentRecord | null>(null);
  const [idCardDeptFilter, setIdCardDeptFilter] = useState<string>('ALL');
  const [idCardSearch, setIdCardSearch] = useState('');
  const [idCardPage, setIdCardPage] = useState(1);
  const [selectedPrintIds, setSelectedPrintIds] = useState<string[]>([]);
  const [printScope, setPrintScope] = useState<'selected-one' | 'batch'>('batch');
  const [printSideMode, setPrintSideMode] = useState<'both-on-one-page' | 'front-only' | 'back-only'>('both-on-one-page');
  const [pngPreviewUrl, setPngPreviewUrl] = useState<string | null>(null);
  const [pngLoading, setPngLoading] = useState(false);

  // Attendance state (Ethiopian Calendar + sorting, filtering, checklist & popup feedback)
  const [manualIdInput, setManualIdInput] = useState('');
  const [sessionLabel, setSessionLabel] = useState('Sunday Assembly');
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [calendarMode, setCalendarMode] = useState<'et' | 'greg'>('et');
  const [attendancePage, setAttendancePage] = useState(1);
  const [attendanceDeptFilter, setAttendanceDeptFilter] = useState<string>('ALL');
  const [attendanceDateScope, setAttendanceDateScope] = useState<'all' | 'selected'>('all');
  const [attendanceSortBy, setAttendanceSortBy] = useState<'date_desc' | 'date_asc' | 'dept_asc' | 'name_asc'>('date_desc');
  const [selectedAttendanceIds, setSelectedAttendanceIds] = useState<string[]>([]);
  const [showDeptChecklist, setShowDeptChecklist] = useState(true);
  const [checklistDept, setChecklistDept] = useState<string>('ALL');
  const [checklistStudentIds, setChecklistStudentIds] = useState<string[]>([]);
  const [bulkMarkingAttendance, setBulkMarkingAttendance] = useState(false);
  const [bulkDeletingAttendance, setBulkDeletingAttendance] = useState(false);
  const [attendancePopup, setAttendancePopup] = useState<(QrScanFeedback & { photoDataUrl?: string }) | null>(null);
  const attendancePopupTimerRef = useRef<number | null>(null);

  // Lesson form state
  const [lessonDept, setLessonDept] = useState<DepartmentCode>('EDU');
  const [lessonTitleAm, setLessonTitleAm] = useState('');
  const [lessonTitleEn, setLessonTitleEn] = useState('');
  const [lessonSummaryEn, setLessonSummaryEn] = useState('');
  const [lessonContent, setLessonContent] = useState('');

  // Ticket reply & filter state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingTicketId, setReplyingTicketId] = useState<string | null>(null);
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'leave' | 'inquiry' | 'replied' | 'closed'>('all');
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState<string | null>(null);

  // Broadcast form & delete state
  const [broadcastTarget, setBroadcastTarget] = useState<DepartmentCode | 'ALL'>('ALL');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [confirmDeleteBroadcastId, setConfirmDeleteBroadcastId] = useState<string | null>(null);
  const [deletingBroadcastId, setDeletingBroadcastId] = useState<string | null>(null);

  // Enforce noindex meta tag on hidden Admin route
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow, noarchive';
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  const loadWorkspaceData = useCallback(async (currentUser: SessionUser) => {
    const promises: Promise<void>[] = [
      apiFetch<OverviewStats>('/api/admin/overview').then(setOverview),
      apiFetch<{ students: StudentRecord[] }>('/api/admin/students').then((r) => {
        const list = r.students || [];
        setStudents(list);
        const approvedOnly = list.filter((s) => s.status === 'approved');
        setSelectedCardStudentId((prev) => {
          if (prev && approvedOnly.some((s) => s.id === prev)) return prev;
          return approvedOnly[0]?.id || '';
        });
      }),
      apiFetch<{ records: AttendanceRecord[] }>('/api/admin/attendance').then((r) => setAttendance(r.records || [])),
      apiFetch<{ lessons: LessonItem[] }>('/api/admin/lessons').then((r) => setLessons(r.lessons || [])),
      apiFetch<{ tickets: SupportTicket[] }>('/api/admin/tickets').then((r) => setTickets(r.tickets || [])),
    ];

    if (currentUser.role === 'admin' || currentUser.role === 'super_admin') {
      promises.push(
        apiFetch<{ broadcasts: BroadcastLog[] }>('/api/admin/broadcasts').then((r) =>
          setBroadcasts(r.broadcasts || [])
        ),
        apiFetch<ChannelIntegrationStatus>('/api/admin/channel/status')
          .then(setChannelStatus)
          .catch(() => setChannelStatus(null)),
        apiFetch<{ posts: ChannelPostRecord[] }>('/api/admin/channel/posts')
          .then((r) => setChannelPosts(r.posts || []))
          .catch(() => setChannelPosts([]))
      );
    }

    if (currentUser.role === 'super_admin') {
      promises.push(
        apiFetch<PublicSiteConfig>('/api/public/config').then(setSiteConfig),
        apiFetch<{ memories: AlumniMemory[] }>('/api/admin/alumni').then((r) => setAlumni(r.memories || [])),
        apiFetch<{ users: AdminUser[] }>('/api/admin/users').then((r) => setAdminUsers(r.users || []))
      );
    }

    await Promise.all(promises);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // Complete Google redirect flow if popup-blocked fallback was triggered
        const redirectCred = await getRedirectResult(auth).catch(() => null);
        if (redirectCred?.user) {
          const idToken = await redirectCred.user.getIdToken();
          await signOut(auth).catch(() => undefined);
          const googleRes = await apiFetch<{ token: string; user: SessionUser }>('/api/auth/admin/google', {
            method: 'POST',
            body: JSON.stringify({ idToken }),
          }).catch((err) => {
            if (active) setAuthError((err as Error).message);
            return null;
          });
          if (active && googleRes?.user) {
            setAuthToken(googleRes.token);
            setUser(googleRes.user);
            await loadWorkspaceData(googleRes.user);
            return;
          }
        }

        const [statusRes, meRes] = await Promise.all([
          apiFetch<{ needsBootstrap: boolean }>('/api/auth/admin/status'),
          apiFetch<{ user: SessionUser | null }>('/api/auth/me').catch(() => null),
        ]);
        if (!active) return;
        setNeedsBootstrap(statusRes.needsBootstrap);
        if (meRes?.user && meRes.user.role !== 'parent') {
          setUser(meRes.user);
          await loadWorkspaceData(meRes.user);
        }
      } catch {
        // Ignore initial auth check failures
      } finally {
        if (active) setCheckingAuth(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadWorkspaceData]);

  // Real-time instant sync via topic-scoped SSE (no 3s photo polling loop — saves Render bandwidth & Firestore reads)
  const lastFocusSyncRef = useRef<number>(0);
  useEffect(() => {
    if (!user) return;
    lastFocusSyncRef.current = Date.now();

    const refreshTopic = (topic: string) => {
      if (topic === 'students') {
        void apiFetch<OverviewStats>('/api/admin/overview').then(setOverview).catch(() => undefined);
        void apiFetch<{ students: StudentRecord[] }>('/api/admin/students')
          .then((r) => {
            const list = r.students || [];
            setStudents(list);
            const approvedOnly = list.filter((s) => s.status === 'approved');
            setSelectedCardStudentId((prev) =>
              prev && approvedOnly.some((s) => s.id === prev) ? prev : approvedOnly[0]?.id || ''
            );
          })
          .catch(() => undefined);
      } else if (topic === 'attendance') {
        void apiFetch<OverviewStats>('/api/admin/overview').then(setOverview).catch(() => undefined);
        void apiFetch<{ records: AttendanceRecord[] }>('/api/admin/attendance')
          .then((r) => setAttendance(r.records || []))
          .catch(() => undefined);
      } else if (topic === 'tickets') {
        void apiFetch<OverviewStats>('/api/admin/overview').then(setOverview).catch(() => undefined);
        void apiFetch<{ tickets: SupportTicket[] }>('/api/admin/tickets')
          .then((r) => setTickets(r.tickets || []))
          .catch(() => undefined);
      } else if (topic === 'lessons') {
        void apiFetch<{ lessons: LessonItem[] }>('/api/admin/lessons')
          .then((r) => setLessons(r.lessons || []))
          .catch(() => undefined);
      } else if (topic === 'broadcasts' && (user.role === 'admin' || user.role === 'super_admin')) {
        void apiFetch<{ broadcasts: BroadcastLog[] }>('/api/admin/broadcasts')
          .then((r) => setBroadcasts(r.broadcasts || []))
          .catch(() => undefined);
      } else if (topic === 'channel_posts' && (user.role === 'admin' || user.role === 'super_admin')) {
        void apiFetch<ChannelIntegrationStatus>('/api/admin/channel/status')
          .then(setChannelStatus)
          .catch(() => undefined);
        void apiFetch<{ posts: ChannelPostRecord[] }>('/api/admin/channel/posts')
          .then((r) => setChannelPosts(r.posts || []))
          .catch(() => undefined);
      } else if (topic === 'alumni' && user.role === 'super_admin') {
        void apiFetch<OverviewStats>('/api/admin/overview').then(setOverview).catch(() => undefined);
        void apiFetch<{ memories: AlumniMemory[] }>('/api/admin/alumni')
          .then((r) => setAlumni(r.memories || []))
          .catch(() => undefined);
      } else if (topic === 'config' && user.role === 'super_admin') {
        void apiFetch<PublicSiteConfig>('/api/public/config')
          .then(setSiteConfig)
          .catch(() => undefined);
      } else if (topic === 'users' && user.role === 'super_admin') {
        void apiFetch<{ users: AdminUser[] }>('/api/admin/users')
          .then((r) => setAdminUsers(r.users || []))
          .catch(() => undefined);
      }
    };

    const unsubscribe = subscribeSse('/api/admin/stream', ({ topic }) => {
      if (topic !== 'connected') {
        refreshTopic(topic);
      }
    });

    const onVisible = () => {
      if (document.visibilityState === 'visible' && !showEnrollModal) {
        const now = Date.now();
        if (now - lastFocusSyncRef.current >= 60_000) {
          lastFocusSyncRef.current = now;
          void loadWorkspaceData(user);
        }
      }
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      unsubscribe();
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user, showEnrollModal, loadWorkspaceData]);

  // Always refresh Support/Leave tickets and Broadcasts when opening those tabs so newly arrived messages show immediately
  const refreshTickets = useCallback(async () => {
    if (!user) return;
    setTicketsLoading(true);
    setTicketsError(null);
    try {
      const r = await apiFetch<{ tickets: SupportTicket[] }>('/api/admin/tickets');
      setTickets(r.tickets || []);
    } catch (err) {
      setTicketsError((err as Error).message || 'Failed to load support & leave messages.');
    } finally {
      setTicketsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (activeTab === 'tickets') {
      void refreshTickets();
    } else if (activeTab === 'broadcasts' && (user.role === 'admin' || user.role === 'super_admin')) {
      void apiFetch<{ broadcasts: BroadcastLog[] }>('/api/admin/broadcasts')
        .then((r) => setBroadcasts(r.broadcasts || []))
        .catch(() => undefined);
    }
  }, [activeTab, user, refreshTickets]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: SessionUser }>('/api/auth/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ password, telegramId: bootstrapTelegramId }),
      });
      setAuthToken(res.token);
      setUser(res.user);
      setNeedsBootstrap(false);
      await loadWorkspaceData(res.user);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: SessionUser }>('/api/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setAuthToken(res.token);
      setUser(res.user);
      await loadWorkspaceData(res.user);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      await signOut(auth).catch(() => undefined);

      const res = await apiFetch<{ token: string; user: SessionUser }>('/api/auth/admin/google', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setAuthToken(res.token);
      setUser(res.user);
      await loadWorkspaceData(res.user);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = (err as Error).message || 'Google sign-in failed.';
      if (code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, googleProvider).catch(() => undefined);
        return;
      }
      if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
        const host = window.location.hostname;
        setAuthError(
          pickText(
            lang,
            `ይህ ድረ-ገጽ (${host}) በFirebase Authorized Domains ውስጥ አልተጨመረም። Firebase Console -> Authentication -> Settings -> Authorized domains ውስጥ "${host}" ይጨምሩ፣ ወይም ከላይ ባለው የይለፍ ቃል ይግቡ።`,
            `Domain "${host}" is not authorized in Firebase Console yet. Add "${host}" under Firebase Console -> Authentication -> Settings -> Authorized domains, or sign in with Username & Password above.`
          )
        );
      } else if (msg.includes('popup-closed-by-user')) {
        setAuthError('Google sign-in popup was closed before completing.');
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setAuthToken(null);
    setUser(null);
    setPassword('');
    setShowPassword(false);
  };

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (deptFilter !== 'ALL' && s.department !== deptFilter) return false;
      if (statusFilter === 'edit_pending' && s.editStatus !== 'pending') return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'edit_pending' && s.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.idNumber.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q) ||
          (s.baptismalName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, deptFilter, statusFilter, searchQuery]);

  const approvedStudents = useMemo(
    () => students.filter((s) => s.status === 'approved'),
    [students]
  );

  const selectedCardStudent =
    approvedStudents.find((s) => s.id === selectedCardStudentId) || approvedStudents[0] || null;

  const filteredCardStudents = useMemo(() => {
    return approvedStudents.filter((s) => {
      if (idCardDeptFilter !== 'ALL' && s.department !== idCardDeptFilter) return false;
      if (idCardSearch.trim()) {
        const q = idCardSearch.toLowerCase();
        return (
          s.fullName.toLowerCase().includes(q) ||
          (s.baptismalName || '').toLowerCase().includes(q) ||
          s.idNumber.toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          (s.emergencyContact || '').toLowerCase().includes(q) ||
          s.department.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [approvedStudents, idCardDeptFilter, idCardSearch]);

  const cardTotalPages = Math.max(1, Math.ceil(filteredCardStudents.length / 10));
  const safeCardPage = Math.min(idCardPage, cardTotalPages);
  const pagedCardStudents = useMemo(() => {
    const start = (safeCardPage - 1) * 10;
    return filteredCardStudents.slice(start, start + 10);
  }, [filteredCardStudents, safeCardPage]);

  const printTargetStudents = useMemo(() => {
    if (printScope === 'selected-one') {
      return selectedCardStudent ? [selectedCardStudent] : [];
    }
    if (selectedPrintIds.length > 0) {
      return approvedStudents.filter((s) => selectedPrintIds.includes(s.id));
    }
    return filteredCardStudents;
  }, [printScope, selectedCardStudent, selectedPrintIds, approvedStudents, filteredCardStudents]);

  // Build print pages strictly matching:
  // - both-on-one-page (Single or Batch All/Checked): 1 student per page with BOTH Front & Back on the same page
  // - front-only / back-only: 1 side per page, max 2 students per PDF page
  const printSheets = useMemo(() => {
    const pages: Array<{ pageNumber: number; side: 'both' | 'front' | 'back'; students: StudentRecord[] }> = [];
    if (printSideMode === 'both-on-one-page') {
      for (const st of printTargetStudents) {
        pages.push({ pageNumber: pages.length + 1, side: 'both', students: [st] });
      }
      return pages;
    }

    if (printScope === 'selected-one' && printTargetStudents.length === 1) {
      const target = printTargetStudents[0];
      pages.push({
        pageNumber: 1,
        side: printSideMode === 'back-only' ? 'back' : 'front',
        students: [target],
      });
      return pages;
    }

    for (let i = 0; i < printTargetStudents.length; i += 2) {
      const pair = printTargetStudents.slice(i, i + 2);
      pages.push({
        pageNumber: pages.length + 1,
        side: printSideMode === 'back-only' ? 'back' : 'front',
        students: pair,
      });
    }
    return pages;
  }, [printTargetStudents, printScope, printSideMode]);

  const filteredSortedAttendance = useMemo(() => {
    const filtered = attendance.filter((a) => {
      if (attendanceDeptFilter !== 'ALL' && a.department !== attendanceDeptFilter) return false;
      if (attendanceDateScope === 'selected' && a.date !== attendanceDate) return false;
      return true;
    });
    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (attendanceSortBy === 'date_asc') {
        return a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || '');
      }
      if (attendanceSortBy === 'dept_asc') {
        return (
          a.department.localeCompare(b.department) ||
          b.date.localeCompare(a.date) ||
          a.studentName.localeCompare(b.studentName)
        );
      }
      if (attendanceSortBy === 'name_asc') {
        return a.studentName.localeCompare(b.studentName) || b.date.localeCompare(a.date);
      }
      return b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || '');
    });
    return sorted;
  }, [attendance, attendanceDeptFilter, attendanceDateScope, attendanceDate, attendanceSortBy]);

  useEffect(() => {
    setAttendancePage(1);
  }, [attendanceDeptFilter, attendanceDateScope, attendanceSortBy]);

  const attendanceTotalPages = Math.max(1, Math.ceil(filteredSortedAttendance.length / 10));
  const safeAttendancePage = Math.min(attendancePage, attendanceTotalPages);
  const pagedAttendance = useMemo(() => {
    const start = (safeAttendancePage - 1) * 10;
    return filteredSortedAttendance.slice(start, start + 10);
  }, [filteredSortedAttendance, safeAttendancePage]);

  const markedOnSelectedDateIds = useMemo(
    () => new Set(attendance.filter((a) => a.date === attendanceDate).map((a) => a.studentId)),
    [attendance, attendanceDate]
  );

  const checklistApprovedStudents = useMemo(() => {
    return students
      .filter((s) => s.status === 'approved' && (checklistDept === 'ALL' || s.department === checklistDept))
      .sort((a, b) => a.department.localeCompare(b.department) || a.fullName.localeCompare(b.fullName));
  }, [students, checklistDept]);

  const etAttendanceParts = useMemo(() => isoToEthiopianDate(attendanceDate), [attendanceDate]);

  const pendingRegistrationsCount = useMemo(
    () => students.filter((s) => s.status === 'pending').length,
    [students]
  );
  const pendingEditsCount = useMemo(
    () => students.filter((s) => s.editStatus === 'pending').length,
    [students]
  );
  const openTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'open').length,
    [tickets]
  );
  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (ticketFilter === 'all') return true;
      if (ticketFilter === 'leave') return t.type === 'leave';
      if (ticketFilter === 'inquiry') return t.type !== 'leave';
      return t.status === ticketFilter;
    });
  }, [tickets, ticketFilter]);
  const pendingAlumniCount = useMemo(
    () => (user?.role === 'super_admin' ? alumni.filter((a) => a.status === 'pending').length : 0),
    [alumni, user?.role]
  );
  const totalBellAlerts = pendingRegistrationsCount + pendingEditsCount + openTicketsCount + pendingAlumniCount;

  const handleMainDeptChange = (nextMain: MainDepartmentCode) => {
    setFormMainDept(nextMain);
    const mainMeta = MAIN_DEPARTMENTS.find((m) => m.code === nextMain);
    if (!mainMeta) return;
    if (!mainMeta.hasSubGroups && mainMeta.directDepartmentCode) {
      setFormDept(mainMeta.directDepartmentCode);
    } else if (mainMeta.subDepartmentCodes.length > 0) {
      setFormDept(mainMeta.subDepartmentCodes[0]);
    }
  };

  const openEnrollModal = () => {
    const initialDept: DepartmentCode = user?.departments[0] || 'EDU';
    const initialMain = findMainDepartmentForDeptCode(initialDept)?.code || 'EDU_MAIN';
    setEditingStudent(null);
    setFormFullName('');
    setFormServiceTitle('');
    setFormBaptismalName('');
    setFormGender('Male');
    setFormBirthDate('');
    setFormAge(18);
    setFormBirthPlace('');
    setFormMaritalStatus('');
    setFormMotherName('');
    setFormConfessorName('');
    setFormConfessorPhone('');
    setFormCity('ደሴ');
    setFormSubCity('');
    setFormKebele('');
    setFormNeighborhood('');
    setFormPhone('');
    setFormEmail('');
    setFormHouseNumber('');
    setFormEmergencyName('');
    setFormEmergencyRelation('');
    setFormEmergencyPhone('');
    setFormEmergency('');
    setFormEducation('');
    setFormFieldOfStudy('');
    setFormOccupation('');
    setFormWorkSector('');
    setFormSpiritualEducation('');
    setFormYearJoinedEc('');
    setFormServedOther('');
    setFormPrevSundaySchool('');
    setFormMainDept(initialMain);
    setFormDept(initialDept);
    setFormPreferredSkills('');
    setFormPledgeAccepted(false);
    setFormMemberSignature('');
    setFormTelegramId('');
    setFormPhotoDataUrl('');
    setShowEnrollModal(true);
  };

  const openEditModal = (s: StudentRecord) => {
    const resolvedMain = s.mainDepartment || findMainDepartmentForDeptCode(s.department)?.code || 'EDU_MAIN';
    setEditingStudent(s);
    setFormFullName(s.fullName);
    setFormServiceTitle(s.serviceTitle || '');
    setFormBaptismalName(s.baptismalName);
    setFormGender(s.gender);
    setFormBirthDate(s.birthDate || '');
    setFormAge(s.age);
    setFormBirthPlace(s.birthPlace || '');
    setFormMaritalStatus(s.maritalStatus || '');
    setFormMotherName(s.motherName || '');
    setFormConfessorName(s.confessorName || '');
    setFormConfessorPhone(s.confessorPhone || '');
    setFormCity(s.city || '');
    setFormSubCity(s.subCity || '');
    setFormKebele(s.kebele || '');
    setFormNeighborhood(s.neighborhood || '');
    setFormPhone(s.phone);
    setFormEmail(s.email || '');
    setFormHouseNumber(s.houseNumber || '');
    setFormEmergencyName(s.emergencyContactName || '');
    setFormEmergencyRelation(s.emergencyContactRelation || '');
    setFormEmergencyPhone(s.emergencyContactPhone || '');
    setFormEmergency(s.emergencyContact);
    setFormEducation(s.educationLevel);
    setFormFieldOfStudy(s.fieldOfStudy || '');
    setFormOccupation(s.occupation);
    setFormWorkSector(s.workSector || '');
    setFormSpiritualEducation(s.spiritualEducationLevel || '');
    setFormYearJoinedEc(s.yearJoinedEc || '');
    setFormServedOther(s.servedOtherSundaySchool || '');
    setFormPrevSundaySchool(s.previousSundaySchoolInfo || '');
    setFormMainDept(resolvedMain);
    setFormDept(s.department);
    setFormPreferredSkills(s.preferredSkills || '');
    setFormPledgeAccepted(Boolean(s.pledgeAccepted));
    setFormMemberSignature(s.memberSignature || '');
    setFormTelegramId(s.telegramId || '');
    setFormPhotoDataUrl(s.photoDataUrl);
    setShowEnrollModal(true);
  };

  const handleStudentPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 480);
      setFormPhotoDataUrl(dataUrl);
    } catch (err) {
      setStatusBanner((err as Error).message);
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingStudent) return;
    setSavingStudent(true);
    try {
      const selectedMainMeta = MAIN_DEPARTMENTS.find((m) => m.code === formMainDept);
      const effectiveDept: DepartmentCode =
        selectedMainMeta && !selectedMainMeta.hasSubGroups && selectedMainMeta.directDepartmentCode
          ? selectedMainMeta.directDepartmentCode
          : formDept;

      const payload = {
        fullName: formFullName,
        serviceTitle: formServiceTitle,
        baptismalName: formBaptismalName,
        gender: formGender,
        birthDate: formBirthDate,
        age: formAge,
        birthPlace: formBirthPlace,
        maritalStatus: formMaritalStatus,
        motherName: formMotherName,
        confessorName: formConfessorName,
        confessorPhone: formConfessorPhone,
        city: formCity,
        subCity: formSubCity,
        kebele: formKebele,
        neighborhood: formNeighborhood,
        phone: formPhone,
        email: formEmail,
        houseNumber: formHouseNumber,
        emergencyContactName: formEmergencyName,
        emergencyContactRelation: formEmergencyRelation,
        emergencyContactPhone: formEmergencyPhone,
        emergencyContact: formEmergency,
        educationLevel: formEducation,
        fieldOfStudy: formFieldOfStudy,
        occupation: formOccupation,
        workSector: formWorkSector,
        spiritualEducationLevel: formSpiritualEducation,
        yearJoinedEc: formYearJoinedEc,
        servedOtherSundaySchool: formServedOther || undefined,
        previousSundaySchoolInfo: formServedOther === 'yes' ? formPrevSundaySchool : '',
        mainDepartment: formMainDept,
        subDepartment: selectedMainMeta?.hasSubGroups ? effectiveDept : '',
        department: effectiveDept,
        preferredSkills: formPreferredSkills,
        pledgeAccepted: formPledgeAccepted,
        memberSignature: formMemberSignature,
        telegramId: formTelegramId,
        photoDataUrl: formPhotoDataUrl,
      };
      if (editingStudent) {
        await apiFetch(`/api/admin/students/${editingStudent.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setStatusBanner(pickText(lang, 'የተማሪ መረጃ ተዘምኗል።', 'Student record updated.'));
      } else {
        await apiFetch('/api/admin/students', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setStatusBanner(pickText(lang, 'አዲስ ተማሪ በተሳካ ሁኔታ ተመዝግቧል።', 'Student enrolled in Firestore.'));
      }
      setShowEnrollModal(false);
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      setStatusBanner((err as Error).message);
    } finally {
      setSavingStudent(false);
    }
  };

  const handleStudentDecision = async (id: string, status: 'approved' | 'rejected') => {
    await apiFetch(`/api/admin/students/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (user) await loadWorkspaceData(user);
  };

  const handleReviewSelfEdit = async (id: string, decision: 'approve' | 'reject') => {
    await apiFetch(`/api/admin/students/${id}/review-edit`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    if (user) await loadWorkspaceData(user);
  };

  const handleDeleteStudent = async (id: string) => {
    await apiFetch(`/api/admin/students/${id}`, { method: 'DELETE' });
    setStatusBanner(pickText(lang, 'ተማሪው ከመረጃ ቋት በቋሚነት ተሰርዟል።', 'Student permanently deleted from Firestore.'));
    if (user) await loadWorkspaceData(user);
  };

  const handleGeneratePngPreview = async (side: 'front' | 'back' | 'combined', explicitStudentId?: string) => {
    const targetId = explicitStudentId || cardPreviewStudent?.id || selectedCardStudentId;
    if (!targetId) return;
    setPngLoading(true);
    try {
      if (pngPreviewUrl) URL.revokeObjectURL(pngPreviewUrl);
      const url = await fetchAuthenticatedBlobUrl(`/api/admin/id-card/${targetId}?side=${side}`);
      setPngPreviewUrl(url);
    } catch (err) {
      setStatusBanner((err as Error).message);
    } finally {
      setPngLoading(false);
    }
  };

  const showAttendanceFeedback = useCallback(
    (popup: (QrScanFeedback & { photoDataUrl?: string }) | null) => {
      if (attendancePopupTimerRef.current !== null) {
        window.clearTimeout(attendancePopupTimerRef.current);
      }
      setAttendancePopup(popup);
      if (popup) {
        attendancePopupTimerRef.current = window.setTimeout(() => {
          setAttendancePopup(null);
          attendancePopupTimerRef.current = null;
        }, 3600);
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      if (attendancePopupTimerRef.current !== null) {
        window.clearTimeout(attendancePopupTimerRef.current);
      }
    };
  }, []);

  const handleCheckIn = async (payload: { qrPayload?: string; idNumber?: string; method: 'qr' | 'manual' }) => {
    try {
      const res = await apiFetch<{ record: AttendanceRecord; student: StudentRecord; alreadyPresent?: boolean }>(
        '/api/admin/attendance/check-in',
        {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            date: attendanceDate,
            sessionLabel,
          }),
        }
      );
      if (res.alreadyPresent) {
        const msg = pickText(
          lang,
          'አስቀድሞ ተመዝግቧል! (ዛሬ ሁለተኛ ጊዜ ተቃኝቷል)',
          'Already Presented on this Date!'
        );
        showAttendanceFeedback({
          status: 'already',
          studentName: res.student.fullName,
          idNumber: res.student.idNumber,
          department: res.student.department,
          date: res.record.date,
          photoDataUrl: res.student.photoDataUrl,
          message: msg,
        });
        setStatusBanner(`${msg} — ${res.student.fullName} (${res.student.idNumber})`);
      } else {
        const msg = pickText(lang, 'ተገኝቷል · መገኘት ተመዝግቧል!', 'Student Presented!');
        showAttendanceFeedback({
          status: 'present',
          studentName: res.student.fullName,
          idNumber: res.student.idNumber,
          department: res.student.department,
          date: res.record.date,
          photoDataUrl: res.student.photoDataUrl,
          message: msg,
        });
        setStatusBanner(`Checked in ${res.student.fullName} (${res.student.idNumber}) · ${res.record.sessionLabel}`);
      }
      setManualIdInput('');
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      const msg = (err as Error).message;
      showAttendanceFeedback({
        status: 'error',
        message: msg,
      });
      setStatusBanner(msg);
    }
  };

  const handleBulkCheckIn = async () => {
    if (checklistStudentIds.length === 0 || bulkMarkingAttendance) return;
    setBulkMarkingAttendance(true);
    try {
      const res = await apiFetch<{ addedCount: number; alreadyPresentCount: number }>(
        '/api/admin/attendance/bulk-check-in',
        {
          method: 'POST',
          body: JSON.stringify({
            studentIds: checklistStudentIds,
            date: attendanceDate,
            sessionLabel,
          }),
        }
      );
      setChecklistStudentIds([]);
      const summary = pickText(
        lang,
        `${res.addedCount} ተማሪ(ዎች) ተገኝተዋል ተብሎ ተመዝግቧል${res.alreadyPresentCount > 0 ? ` · ${res.alreadyPresentCount} አስቀድሞ ተመዝግበዋል` : ''}`,
        `${res.addedCount} student(s) marked present${res.alreadyPresentCount > 0 ? ` · ${res.alreadyPresentCount} already present` : ''}`
      );
      showAttendanceFeedback({
        status: res.addedCount > 0 ? 'present' : 'already',
        date: attendanceDate,
        message: summary,
      });
      setStatusBanner(summary);
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      const msg = (err as Error).message;
      showAttendanceFeedback({ status: 'error', message: msg });
      setStatusBanner(msg);
    } finally {
      setBulkMarkingAttendance(false);
    }
  };

  const handleDeleteAttendance = async (id: string) => {
    try {
      await apiFetch(`/api/admin/attendance/${id}`, { method: 'DELETE' });
      setAttendance((prev) => prev.filter((item) => item.id !== id));
      setSelectedAttendanceIds((prev) => prev.filter((itemId) => itemId !== id));
      setStatusBanner(pickText(lang, 'የመገኘት መዝገብ ተሰርዟል።', 'Attendance record deleted.'));
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      setStatusBanner((err as Error).message);
    }
  };

  const handleBulkDeleteAttendance = async () => {
    if (selectedAttendanceIds.length === 0 || bulkDeletingAttendance) return;
    setBulkDeletingAttendance(true);
    try {
      const res = await apiFetch<{ deletedIds: string[] }>('/api/admin/attendance/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedAttendanceIds }),
      });
      const deletedSet = new Set(res.deletedIds || []);
      setAttendance((prev) => prev.filter((item) => !deletedSet.has(item.id)));
      setSelectedAttendanceIds([]);
      setStatusBanner(
        pickText(
          lang,
          `${deletedSet.size} የመገኘት መዝገብ(ዎች) ተሰርዘዋል።`,
          `Deleted ${deletedSet.size} attendance record(s).`
        )
      );
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      setStatusBanner((err as Error).message);
    } finally {
      setBulkDeletingAttendance(false);
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/lessons', {
        method: 'POST',
        body: JSON.stringify({
          department: lessonDept,
          titleAm: lessonTitleAm || lessonTitleEn,
          titleEn: lessonTitleEn,
          summaryEn: lessonSummaryEn,
          contentUrlOrBody: lessonContent,
        }),
      });
      setLessonTitleAm('');
      setLessonTitleEn('');
      setLessonSummaryEn('');
      setLessonContent('');
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      setStatusBanner((err as Error).message);
    }
  };

  const handleReplyTicket = async (id: string) => {
    const replyText = replyDrafts[id] || '';
    if (!replyText.trim() || replyingTicketId === id) return;
    setReplyingTicketId(id);
    try {
      const res = await apiFetch<{ telegramDelivered: boolean }>(`/api/admin/tickets/${id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ replyText }),
      });
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      setStatusBanner(
        res.telegramDelivered
          ? pickText(lang, 'መልሱ ተቀምጧል እና በቴሌግራም ተልኳል።', 'Reply saved and delivered via Telegram.')
          : pickText(lang, 'መልሱ ተቀምጧል።', 'Reply saved to support desk.')
      );
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      setStatusBanner((err as Error).message);
    } finally {
      setReplyingTicketId(null);
    }
  };

  const handleCloseTicket = async (id: string) => {
    try {
      await apiFetch(`/api/admin/tickets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'closed' }),
      });
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg.includes('404')) {
        try {
          const target = tickets.find((t) => t.id === id);
          const fallbackReply =
            target?.adminReply?.trim() ||
            pickText(lang, 'በአስተዳዳሪ ተዘግቷል።', 'Closed by administrator.');
          await apiFetch(`/api/admin/tickets/${id}/reply`, {
            method: 'POST',
            body: JSON.stringify({ replyText: fallbackReply, status: 'closed' }),
          });
          setStatusBanner(pickText(lang, 'ጥያቄው ተዘግቷል።', 'Ticket marked closed.'));
          if (user) await loadWorkspaceData(user);
          return;
        } catch (fallbackErr) {
          setStatusBanner((fallbackErr as Error).message);
          return;
        }
      }
      setStatusBanner(msg);
    }
  };

  const handleDeleteTicket = async (id: string) => {
    try {
      await apiFetch(`/api/admin/tickets/${id}`, { method: 'DELETE' });
      setStatusBanner(pickText(lang, 'ጥያቄው ተሰርዟል።', 'Ticket deleted.'));
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg.includes('404')) {
        setStatusBanner(
          pickText(
            lang,
            'የሰርቨር ማዘመን (Render Deploy) ገና አልተጠናቀቀም። እባክዎ Render ላይ Deploy ያድርጉ ወይም "ዝጋ" የሚለውን ይጠቀሙ።',
            'Backend deploy is still updating for Delete. Please deploy latest main on Render or use Mark Closed.'
          )
        );
        return;
      }
      setStatusBanner(msg);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastMessage.trim()) return;
    setBroadcastSending(true);
    try {
      const res = await apiFetch<{ sentCount: number; recipientCount: number }>('/api/telegram/send', {
        method: 'POST',
        body: JSON.stringify({
          targetDepartment: broadcastTarget,
          message: broadcastMessage,
        }),
      });
      setBroadcastMessage('');
      setStatusBanner(`Broadcast queued: ${res.sentCount}/${res.recipientCount} Telegram recipients reached.`);
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      setStatusBanner((err as Error).message);
    } finally {
      setBroadcastSending(false);
    }
  };

  const handleDeleteBroadcast = async (id: string) => {
    setDeletingBroadcastId(id);
    try {
      await apiFetch(`/api/admin/broadcasts/${id}`, { method: 'DELETE' });
      setBroadcasts((prev) => prev.filter((b) => b.id !== id));
      setConfirmDeleteBroadcastId(null);
      setStatusBanner(pickText(lang, 'ማስታወቂያው ተሰርዟል።', 'Broadcast deleted.'));
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg.includes('404')) {
        setStatusBanner(
          pickText(
            lang,
            'ይህን ማስታወቂያ ለመሰረዝ ሰርቨሩ ላይ የቅርብ ጊዜውን ኮድ ያዘምኑ።',
            'Broadcast delete route is not deployed on the server yet. Please deploy the latest update.'
          )
        );
      } else {
        setStatusBanner(msg);
      }
      setConfirmDeleteBroadcastId(null);
    } finally {
      setDeletingBroadcastId(null);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] flex items-center justify-center p-6 text-sm text-[#6D4422]">
        Verifying session...
      </div>
    );
  }

  // Unauthenticated Staff / Super Admin Gate
  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#C5933A] bg-[#F4ECE0] p-8 space-y-6">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg"
              alt="50th Crest"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full border border-[#C5933A] object-cover"
            />
            <div>
              <h1 className="font-editorial text-xl font-bold text-[#5C1616]">
                {needsBootstrap
                  ? 'First-Run Super Admin Claim (Zewdneh)'
                  : pickText(lang, 'የአስተዳደር መግቢያ', 'Staff & Admin Gate')}
              </h1>
              <p className="text-xs text-[#6D4422]">Bete Abreham Sunday School — Dessie</p>
            </div>
          </div>

          {needsBootstrap ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <p className="text-xs text-[#3D2314] leading-relaxed">
                Set the initial master password for <strong>Zewdneh</strong> (sole{' '}
                <code className="font-mono-tabular">super_admin</code>). Once claimed, this setup form locks
                permanently.
              </p>
              <div>
                <label className="block text-xs font-semibold text-[#3D2314] mb-1">Master Password (min 8 chars)</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-3 pr-10 py-2 text-sm rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6D4422] hover:text-[#5C1616] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3D2314] mb-1">
                  Zewdneh Telegram User ID (optional, for bot admin recognition)
                </label>
                <input
                  type="text"
                  value={bootstrapTelegramId}
                  onChange={(e) => setBootstrapTelegramId(e.target.value)}
                  placeholder="e.g. 123456789"
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
                />
              </div>
              {authError && (
                <div className="p-2.5 rounded-lg bg-[#5C1616]/10 text-xs text-[#5C1616]">{authError}</div>
              )}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-lg bg-[#5C1616] hover:bg-[#430E0E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
              >
                {authLoading ? 'Claiming...' : 'Claim Zewdneh Super Admin'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#3D2314] mb-1">Username</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3D2314] mb-1">Password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-3 pr-10 py-2 text-sm rounded-lg border border-[#C5933A]/60 bg-[#FAF6EE]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6D4422] hover:text-[#5C1616] cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {authError && (
                  <div className="p-2.5 rounded-lg bg-[#5C1616]/10 text-xs text-[#5C1616]">{authError}</div>
                )}
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-2.5 rounded-lg bg-[#5C1616] hover:bg-[#430E0E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
                >
                  {authLoading ? 'Signing in...' : 'Sign In to Management Suite'}
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#DFD2BA]" />
                <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-[#6D4422]">
                  {pickText(lang, 'ወይም', 'or')}
                </span>
                <div className="flex-grow border-t border-[#DFD2BA]" />
              </div>

              <button
                type="button"
                disabled={authLoading}
                onClick={handleGoogleLogin}
                className="w-full py-2.5 px-4 rounded-lg border border-[#C5933A] bg-[#FAF6EE] hover:bg-white text-[#3D2314] text-sm font-semibold flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
                <span>{pickText(lang, 'በGoogle ኢሜይል ይግቡ', 'Sign in with Google Email')}</span>
              </button>
              <p className="text-[11px] text-center text-[#6D4422]">
                {pickText(
                  lang,
                  'በአስተዳዳሪ አስቀድሞ የተመዘገበ የሰራተኛ Google ኢሜይል ብቻ መግባት ይችላል።',
                  'Only pre-created staff accounts with a linked Google email can sign in.'
                )}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: AdminTab;
    group: 'core' | 'comms' | 'system';
    labelAm: string;
    labelEn: string;
    shortAm: string;
    shortEn: string;
    icon: React.ReactNode;
    visible: boolean;
  }> = [
    { id: 'overview', group: 'core', labelAm: 'ማጠቃለያ', labelEn: 'Overview', shortAm: 'ማጠቃለያ', shortEn: 'Overview', icon: <LayoutDashboard className="w-4 h-4" />, visible: true },
    { id: 'members', group: 'core', labelAm: 'አባላት እና ማጽደቂያ', labelEn: 'Members & Approvals', shortAm: 'አባላት', shortEn: 'Members', icon: <Users className="w-4 h-4" />, visible: true },
    { id: 'idcards', group: 'core', labelAm: 'የመታወቂያ ስቱዲዮ', labelEn: 'ID Card Studio', shortAm: 'መታወቂያ', shortEn: 'ID Cards', icon: <CreditCard className="w-4 h-4" />, visible: true },
    { id: 'attendance', group: 'core', labelAm: 'የመገኘት መቃኛ', labelEn: 'Attendance Scanner', shortAm: 'መገኘት', shortEn: 'Attendance', icon: <QrCode className="w-4 h-4" />, visible: true },
    {
      id: 'lessons',
      group: 'comms',
      labelAm: 'የቻናል ፖስት እና AI',
      labelEn: 'Channel Posts & AI',
      shortAm: 'ቻናል እና AI',
      shortEn: 'Channel & AI',
      icon: <Send className="w-4 h-4" />,
      visible: user.role === 'admin' || user.role === 'super_admin',
    },
    { id: 'tickets', group: 'comms', labelAm: 'ፈቃድ እና ጥያቄዎች', labelEn: 'Support & Leave Desk', shortAm: 'ፈቃድና ጥያቄ', shortEn: 'Permissions', icon: <MessageSquare className="w-4 h-4" />, visible: true },
    {
      id: 'broadcasts',
      group: 'comms',
      labelAm: 'ማስታወቂያ መላኪያ',
      labelEn: 'Broadcast Center',
      shortAm: 'ማስታወቂያ',
      shortEn: 'Broadcasts',
      icon: <Radio className="w-4 h-4" />,
      visible: user.role === 'admin' || user.role === 'super_admin',
    },
    {
      id: 'settings',
      group: 'system',
      labelAm: 'ኢዮቤልዩ እና አስተዳዳሪዎች',
      labelEn: 'Website & Super Admin',
      shortAm: 'ቅንብሮች',
      shortEn: 'Settings',
      icon: <Settings className="w-4 h-4" />,
      visible: user.role === 'super_admin',
    },
  ];

  const getTabBadgeCount = (id: AdminTab) =>
    id === 'members'
      ? pendingRegistrationsCount + pendingEditsCount
      : id === 'tickets'
      ? openTicketsCount
      : id === 'settings'
      ? pendingAlumniCount
      : 0;

  const visibleNavItems = navItems.filter((i) => i.visible);
  const navGroups: Array<{ key: 'core' | 'comms' | 'system'; labelAm: string; labelEn: string }> = [
    { key: 'core', labelAm: 'ዋና አስተዳደር', labelEn: 'Management' },
    { key: 'comms', labelAm: 'ግንኙነትና መልዕክት', labelEn: 'Communication' },
    { key: 'system', labelAm: 'ሥርዓት', labelEn: 'System' },
  ];

  return (
    <>
    <div className="min-h-screen bg-[#FAF6EE] text-[#3D2314] flex flex-col lg:flex-row print:hidden">
      {/* Sticky Collapsible Sidebar (Desktop) */}
      <aside
        className={`${
          sidebarOpen ? 'lg:flex' : 'lg:hidden'
        } hidden w-60 shrink-0 border-r border-[#DFD2BA] bg-[#F4ECE0] flex-col lg:sticky lg:top-0 lg:h-screen`}
      >
        <div className="p-4 border-b border-[#DFD2BA] flex items-center gap-3">
          <img
            src="/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg"
            alt="Crest"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full border border-[#C5933A] object-cover shrink-0"
          />
          <div className="min-w-0">
            <div className="font-editorial font-bold text-sm text-[#5C1616] truncate">ቤተ አብርሃም አስተዳደር</div>
            <div className="text-[11px] text-[#6D4422] truncate">
              {user.fullName} · {user.role}
            </div>
          </div>
        </div>

        <nav className="p-3 flex flex-col gap-4 overflow-y-auto flex-1">
          {navGroups.map((grp) => {
            const items = visibleNavItems.filter((i) => i.group === grp.key);
            if (items.length === 0) return null;
            return (
              <div key={grp.key} className="space-y-1">
                <div className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#6D4422]/80">
                  {pickText(lang, grp.labelAm, grp.labelEn)}
                </div>
                {items.map((item) => {
                  const badgeCount = getTabBadgeCount(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setShowBellMenu(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        activeTab === item.id
                          ? 'bg-[#5C1616] text-[#FAF6EE]'
                          : 'text-[#6D4422] hover:bg-[#FAF6EE] hover:text-[#3D2314]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {item.icon}
                        <span className="truncate">{pickText(lang, item.labelAm, item.labelEn)}</span>
                      </span>
                      {badgeCount > 0 && (
                        <span className="ml-1 px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold rounded-full bg-red-600 text-white shrink-0">
                          {badgeCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#DFD2BA] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setLang((l) => (l === 'am' ? 'en' : 'am'))}
            className="px-3 py-1.5 text-xs font-semibold border border-[#C5933A] rounded-lg text-[#5C1616] cursor-pointer"
          >
            {lang === 'am' ? 'EN' : 'አማ'}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#5C1616] hover:bg-[#FAF6EE] rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{pickText(lang, 'ውጣ', 'Logout')}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label={pickText(lang, 'የአስተዳደር ምናሌ', 'Admin navigation menu')}
        >
          <div
            className="fixed inset-0 bg-[#1D0F08]/55 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[84vw] h-full bg-[#F4ECE0] border-r border-[#C5933A]/50 shadow-2xl flex flex-col">
            <div className="p-4 border-b border-[#DFD2BA] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg"
                  alt="Crest"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full border border-[#C5933A] object-cover shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-editorial font-bold text-sm text-[#5C1616] truncate">ቤተ አብርሃም አስተዳደር</div>
                  <div className="text-[11px] text-[#6D4422] truncate">
                    {user.fullName} · {user.role}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-lg text-[#5C1616] hover:bg-[#FAF6EE] cursor-pointer shrink-0"
                aria-label={pickText(lang, 'ምናሌ ዝጋ', 'Close menu')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="p-3 flex flex-col gap-4 overflow-y-auto flex-1">
              {navGroups.map((grp) => {
                const items = visibleNavItems.filter((i) => i.group === grp.key);
                if (items.length === 0) return null;
                return (
                  <div key={grp.key} className="space-y-1">
                    <div className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#6D4422]/80">
                      {pickText(lang, grp.labelAm, grp.labelEn)}
                    </div>
                    {items.map((item) => {
                      const badgeCount = getTabBadgeCount(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(item.id);
                            setShowBellMenu(false);
                            setMobileNavOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                            activeTab === item.id
                              ? 'bg-[#5C1616] text-[#FAF6EE]'
                              : 'text-[#6D4422] hover:bg-[#FAF6EE] hover:text-[#3D2314]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            {item.icon}
                            <span className="truncate">{pickText(lang, item.labelAm, item.labelEn)}</span>
                          </span>
                          {badgeCount > 0 && (
                            <span className="ml-1 px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold rounded-full bg-red-600 text-white shrink-0">
                              {badgeCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[#DFD2BA] flex items-center justify-between gap-2 bg-[#FAF6EE]/60">
              <button
                type="button"
                onClick={() => setLang((l) => (l === 'am' ? 'en' : 'am'))}
                className="px-3 py-2 text-xs font-semibold border border-[#C5933A] rounded-lg text-[#5C1616] bg-[#FAF6EE] cursor-pointer"
              >
                {lang === 'am' ? 'English (EN)' : 'አማርኛ'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  void handleLogout();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#5C1616] hover:bg-[#FAF6EE] rounded-lg cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{pickText(lang, 'ውጣ', 'Logout')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-3 sm:px-4 lg:px-6 border-b border-[#DFD2BA] bg-[#FAF6EE]/95 backdrop-blur-sm flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#C5933A]/70 bg-[#F4ECE0] text-[#5C1616] hover:bg-[#EBE0CE] cursor-pointer shrink-0"
              aria-label={pickText(lang, 'ምናሌ ክፈት', 'Open menu')}
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#DFD2BA] bg-[#F4ECE0] text-[#5C1616] hover:bg-[#EBE0CE] cursor-pointer shrink-0"
              title={sidebarOpen ? pickText(lang, 'ጎን ምናሌ ደብቅ', 'Hide sidebar') : pickText(lang, 'ጎን ምናሌ አሳይ', 'Show sidebar')}
              aria-label="Toggle sidebar"
            >
              {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </button>
            <img
              src="/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg"
              alt="Crest"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full border border-[#C5933A] object-cover shrink-0 hidden sm:block lg:hidden"
            />
            <div className="text-sm sm:text-xs text-[#6D4422] font-medium truncate min-w-0">
              <span className="hidden sm:inline">Management Suite / </span>
              <span className="font-semibold text-[#5C1616]">
                {pickText(
                  lang,
                  navItems.find((i) => i.id === activeTab)?.labelAm || '',
                  navItems.find((i) => i.id === activeTab)?.labelEn || ''
                )}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowBellMenu((v) => !v)}
                className={`relative inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors cursor-pointer ${
                  totalBellAlerts > 0
                    ? 'border-red-500 bg-red-50 text-red-700 hover:bg-red-100'
                    : 'border-[#C5933A] bg-[#FAF6EE] text-[#5C1616] hover:bg-[#F2EADB]'
                }`}
                aria-label={pickText(lang, 'ማሳወቂያዎች', 'Notifications')}
                title={pickText(lang, 'አዲስ ምዝገባና ጥያቄዎች', 'New registrations & support alerts')}
              >
                <Bell className="w-4 h-4" />
                {totalBellAlerts > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-mono-tabular font-bold flex items-center justify-center shadow-sm">
                    {totalBellAlerts > 99 ? '99+' : totalBellAlerts}
                  </span>
                )}
              </button>

              {showBellMenu && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-[#C5933A] bg-[#FAF6EE] shadow-xl z-40 overflow-hidden text-xs">
                  <div className="px-3.5 py-2.5 bg-[#F4ECE0] border-b border-[#DFD2BA] flex items-center justify-between">
                    <span className="font-bold text-[#5C1616]">
                      {pickText(lang, 'ማሳወቂያዎች', 'Activity Alerts')} ({totalBellAlerts})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowBellMenu(false)}
                      className="text-[#6D4422] hover:text-[#5C1616] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="divide-y divide-[#DFD2BA]">
                    {totalBellAlerts === 0 ? (
                      <div className="p-4 text-center text-[#6D4422]">
                        {pickText(lang, 'አዲስ የሚጠብቅ ማሳወቂያ የለም።', 'All caught up — no pending alerts.')}
                      </div>
                    ) : (
                      <>
                        {pendingRegistrationsCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('members');
                              setStatusFilter('pending');
                              setShowBellMenu(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[#F4ECE0] flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-medium text-[#3D2314]">
                              {pickText(lang, 'አዲስ የተማሪ ምዝገባዎች', 'Pending Student Registrations')}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-mono-tabular text-[11px] font-bold">
                              {pendingRegistrationsCount}
                            </span>
                          </button>
                        )}
                        {pendingEditsCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('members');
                              setStatusFilter('edit_pending');
                              setShowBellMenu(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[#F4ECE0] flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-medium text-[#3D2314]">
                              {pickText(lang, 'የመረጃ ማስተካከያ ጥያቄዎች', 'Pending Profile Edits')}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-mono-tabular text-[11px] font-bold">
                              {pendingEditsCount}
                            </span>
                          </button>
                        )}
                        {openTicketsCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('tickets');
                              setShowBellMenu(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[#F4ECE0] flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-medium text-[#3D2314]">
                              {pickText(lang, 'ክፍት የድጋፍና የፈቃድ ጥያቄዎች', 'Open Support & Leave Desk')}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-mono-tabular text-[11px] font-bold">
                              {openTicketsCount}
                            </span>
                          </button>
                        )}
                        {pendingAlumniCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('settings');
                              setShowBellMenu(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[#F4ECE0] flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-medium text-[#3D2314]">
                              {pickText(lang, 'የቀድሞ ተማሪዎች ትዝታ', 'Pending Alumni Memories')}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-mono-tabular text-[11px] font-bold">
                              {pendingAlumniCount}
                            </span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void loadWorkspaceData(user)}
              className="inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:px-3 sm:py-1.5 text-xs font-semibold text-[#5C1616] border border-[#C5933A] hover:bg-[#F2EADB] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              title={pickText(lang, 'አሁን አዘምን', 'Refresh Now')}
              aria-label={pickText(lang, 'አሁን አዘምን', 'Refresh Now')}
            >
              <RefreshCw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">{pickText(lang, 'አዘምን', 'Sync')}</span>
            </button>
            {(user.role === 'admin' || user.role === 'super_admin') && (
              <button
                type="button"
                onClick={openEnrollModal}
                className="inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:px-3.5 sm:py-1.5 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                title={pickText(lang, 'አዲስ ተማሪ መዝግብ', 'Enroll Student')}
                aria-label={pickText(lang, 'አዲስ ተማሪ መዝግብ', 'Enroll Student')}
              >
                <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">{pickText(lang, 'አዲስ ተማሪ መዝግብ', 'Enroll Student')}</span>
              </button>
            )}
          </div>
        </header>

        {statusBanner && (
          <div className="mx-4 lg:mx-6 mt-4 px-4 py-2.5 rounded-lg border border-[#C5933A] bg-[#F4ECE0] text-xs text-[#3D2314] flex items-center justify-between gap-4">
            <span>{statusBanner}</span>
            <button type="button" onClick={() => setStatusBanner(null)} className="text-[#5C1616] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="p-4 lg:p-6 flex-1 space-y-6">
          {/* OVERVIEW */}
          {activeTab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: pickText(lang, 'የጸደቁ ተማሪዎች', 'Approved Students'), value: overview.approvedStudents },
                  { label: pickText(lang, 'በመጠባበቅ ላይ ያሉ', 'Pending Approvals'), value: overview.pendingRegistrations + overview.pendingEdits },
                  { label: pickText(lang, 'የዛሬ መገኘት', "Today's Attendance"), value: overview.todayAttendanceCount },
                  { label: pickText(lang, 'የኢዮቤልዩ RSVP (ቀድሞ ተማሪ)', 'Jubilee Alumni RSVP Yes'), value: overview.alumniRsvpYes },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5">
                    <div className="text-xs text-[#6D4422]">{kpi.label}</div>
                    <div className="font-mono-tabular text-3xl font-bold text-[#5C1616] mt-2 tabular-nums">
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#3D2314]">
                    <BarChart3 className="w-4 h-4 text-[#5C1616]" />
                    <span>{pickText(lang, 'በ7ቱ ክፍሎች የተማሪዎች ስርጭት', 'Approved Members by Department')}</span>
                  </div>
                  <div className="space-y-3">
                    {overview.byDepartment.map((d) => {
                      const maxVal = Math.max(1, ...overview.byDepartment.map((x) => x.count));
                      const pct = Math.round((d.count / maxVal) * 100);
                      return (
                        <div key={d.code} className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="font-medium">
                              {d.code} · {pickText(lang, d.nameAm, d.nameEn)}
                            </span>
                            <span className="font-mono-tabular font-semibold">{d.count}</span>
                          </div>
                          <div className="h-2 rounded-full bg-[#F2EADB] overflow-hidden">
                            <div className="h-full bg-[#5C1616]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5 space-y-4">
                  <div className="text-sm font-semibold text-[#3D2314]">
                    {pickText(lang, 'የ7 ቀናት የመገኘት ዝንባሌ', '7-Day Attendance Trend')}
                  </div>
                  <div className="space-y-2 text-xs">
                    {overview.attendanceTrend.map((pt) => (
                      <div key={pt.date} className="flex items-center justify-between py-1.5 border-b border-[#DFD2BA]/60 last:border-0">
                        <span className="font-mono-tabular text-[#6D4422]">{pt.date}</span>
                        <span className="font-mono-tabular font-semibold text-[#5C1616]">{pt.count} check-ins</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MEMBERS & APPROVALS */}
          {activeTab === 'members' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={pickText(lang, 'በስም፣ በመለያ ቁጥር ወይም ስልክ ፈልግ...', 'Search name, ID number, or phone...')}
                  className="flex-1 min-w-56 px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                />
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                >
                  <option value="ALL">All Departments</option>
                  {DEPARTMENTS.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.code} · {d.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="pending">Pending Registration</option>
                  <option value="approved">Approved</option>
                  <option value="edit_pending">Pending Self-Edit</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              {filteredStudents.length === 0 ? (
                <div className="rounded-xl border border-[#DFD2BA] bg-[#F4ECE0] p-10 text-center space-y-3">
                  <Users className="w-8 h-8 text-[#C5933A] mx-auto" />
                  <h3 className="font-editorial text-lg font-bold text-[#3D2314]">
                    {pickText(lang, 'ምንም የተመዘገበ ተማሪ አልተገኘም', 'No Students Found in Firestore')}
                  </h3>
                  <p className="text-xs text-[#6D4422] max-w-md mx-auto">
                    {pickText(
                      lang,
                      'ተማሪዎች በቴሌግራም ቦት (@BeteAbrehamRegistrationBot) ሲመዘገቡ ወይም በአስተዳዳሪ ሲታከሉ እዚህ ይታያሉ።',
                      'Students enrolled via @BeteAbrehamRegistrationBot or manually by an Admin appear directly here from Firestore.'
                    )}
                  </p>
                  {(user.role === 'admin' || user.role === 'super_admin') && (
                    <button
                      type="button"
                      onClick={openEnrollModal}
                      className="px-4 py-2 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] rounded-lg cursor-pointer"
                    >
                      + Enroll First Student
                    </button>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DFD2BA] bg-[#F4ECE0] text-[#6D4422]">
                        <th className="py-2.5 px-3">Photo & ID</th>
                        <th className="py-2.5 px-3">Name & Baptismal</th>
                        <th className="py-2.5 px-3">Department</th>
                        <th className="py-2.5 px-3">Phone</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DFD2BA]">
                      {filteredStudents.map((s) => (
                        <tr
                          key={s.id}
                          onClick={() => setDetailStudent(s)}
                          className="hover:bg-[#F4ECE0]/70 cursor-pointer transition-colors"
                          title={pickText(lang, 'ሙሉ የተመዘገበውን መረጃ ለማየት ይጫኑ', 'Click to view full registration details')}
                        >
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2.5">
                              {s.photoDataUrl ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInspectedStudent(s);
                                  }}
                                  className="group relative w-10 h-10 rounded-md overflow-hidden border border-[#C5933A]/60 bg-[#EFE6D5] shrink-0 cursor-zoom-in"
                                  aria-label={`Inspect photo for ${s.fullName}`}
                                >
                                  <img
                                    src={s.photoDataUrl}
                                    alt={s.fullName}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover object-top"
                                  />
                                  <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                    <ZoomIn className="w-3.5 h-3.5 text-white" />
                                  </span>
                                </button>
                              ) : (
                                <div className="w-10 h-10 rounded-md border border-[#DFD2BA] bg-[#EFE6D5] shrink-0" />
                              )}
                              <span className="font-mono-tabular font-semibold text-[#5C1616]">{s.idNumber}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[#3D2314] underline decoration-[#C5933A]/40 underline-offset-2">
                              {s.fullName}
                            </div>
                            <div className="text-[11px] text-[#6D4422]">{s.baptismalName || '—'}</div>
                            {s.editStatus === 'pending' && s.pendingEdits && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="mt-1 p-2 rounded bg-[#C5933A]/15 border border-[#C5933A]/50 text-[11px] space-y-1"
                              >
                                <div className="font-semibold text-[#5C1616]">
                                  Pending Self-Edit: {Object.keys(s.pendingEdits).join(', ')}
                                </div>
                                {(user.role === 'admin' || user.role === 'super_admin') && (
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleReviewSelfEdit(s.id, 'approve')}
                                      className="px-2 py-0.5 bg-emerald-700 text-white rounded cursor-pointer"
                                    >
                                      Apply Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleReviewSelfEdit(s.id, 'reject')}
                                      className="px-2 py-0.5 border border-[#5C1616] text-[#5C1616] rounded cursor-pointer"
                                    >
                                      Discard
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular">{s.department}</td>
                          <td className="py-2.5 px-3 font-mono-tabular">{s.phone || '—'}</td>
                          <td className="py-2.5 px-3 uppercase font-semibold text-[#5C1616]">{s.status}</td>
                          <td
                            onClick={(e) => e.stopPropagation()}
                            className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap"
                          >
                            <button
                              type="button"
                              onClick={() => setDetailStudent(s)}
                              className="px-2 py-1 border border-[#DFD2BA] text-[#3D2314] hover:bg-[#FAF6EE] rounded cursor-pointer"
                            >
                              {pickText(lang, 'ዝርዝር', 'Details')}
                            </button>
                            {(user.role === 'admin' || user.role === 'super_admin') && (
                              <>
                                {s.status !== 'approved' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStudentDecision(s.id, 'approved')}
                                    className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-700 text-white rounded cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" />
                                    Approve
                                  </button>
                                )}
                                {s.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStudentDecision(s.id, 'rejected')}
                                    className="px-2 py-1 border border-[#DFD2BA] rounded cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditModal(s)}
                                  className="px-2 py-1 border border-[#C5933A] text-[#5C1616] rounded cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStudent(s.id)}
                                  className="p-1 text-[#5C1616] hover:bg-[#5C1616]/10 rounded cursor-pointer"
                                  aria-label="Delete student"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ID CARD STUDIO (Approved Only Clean Table + Per-Row Front/Back Preview & Print + Batch Front-Only 2/Page) */}
          {activeTab === 'idcards' && (
            <div className="space-y-4">
              {approvedStudents.length === 0 ? (
                <div className="rounded-xl border border-[#DFD2BA] bg-[#F4ECE0] p-10 text-center space-y-3">
                  <CreditCard className="w-8 h-8 text-[#C5933A] mx-auto" />
                  <h3 className="font-editorial text-lg font-bold text-[#3D2314]">
                    {pickText(lang, 'የጸደቀ ተማሪ አልተገኘም', 'No Approved Students Ready for ID Cards')}
                  </h3>
                  <p className="text-xs text-[#6D4422] max-w-md mx-auto">
                    {pickText(
                      lang,
                      `መታወቂያ ካርድ የሚዘጋጀው ለጸደቁ ተማሪዎች ብቻ ነው። በአሁኑ ጊዜ ${pendingRegistrationsCount} በመጠባበቅ ላይ ያሉ ምዝገባዎች አሉ።`,
                      `ID cards are only generated for approved members. You currently have ${pendingRegistrationsCount} pending registration(s) waiting in Members & Approvals.`
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('members');
                      setStatusFilter('pending');
                    }}
                    className="px-4 py-2 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] rounded-lg cursor-pointer"
                  >
                    {pickText(lang, 'ወደ ማጽደቂያ ዝርዝር ሂድ', 'Review Pending Approvals')}
                  </button>
                </div>
              ) : (
                <>
                  {/* Top Search, Filter & Batch Front-Only (2/Page) Print Bar */}
                  <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-60">
                      <input
                        type="text"
                        value={idCardSearch}
                        onChange={(e) => {
                          setIdCardSearch(e.target.value);
                          setIdCardPage(1);
                        }}
                        placeholder={pickText(lang, 'በስም፣ መለያ ወይም ስልክ ፈልግ...', 'Search approved name, ID, or phone...')}
                        className="flex-1 min-w-48 px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                      />
                      <select
                        value={idCardDeptFilter}
                        onChange={(e) => {
                          setIdCardDeptFilter(e.target.value);
                          setIdCardPage(1);
                        }}
                        className="px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                      >
                        <option value="ALL">{pickText(lang, 'ሁሉም ክፍሎች', 'All Departments')}</option>
                        {DEPARTMENTS.map((d) => (
                          <option key={d.code} value={d.code}>
                            {d.code} · {pickText(lang, d.nameAm, d.nameEn)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedPrintIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedPrintIds([])}
                          className="px-3 py-2 text-xs font-semibold border border-[#DFD2BA] bg-white text-[#6D4422] hover:bg-[#F4ECE0] rounded-lg cursor-pointer"
                        >
                          {pickText(lang, `ምርጫ አጽዳ (${selectedPrintIds.length})`, `Clear (${selectedPrintIds.length})`)}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={filteredCardStudents.length === 0}
                        onClick={() => {
                          flushSync(() => {
                            setPrintScope('batch');
                            setPrintSideMode('both-on-one-page');
                          });
                          window.print();
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#5C1616] hover:bg-[#430E0E] disabled:opacity-50 text-[#FAF6EE] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>
                          {selectedPrintIds.length > 0
                            ? pickText(
                                lang,
                                `የተመረጡትን አውርድ / አትም · ፊትና ኋላ 1/ገጽ (${selectedPrintIds.length})`,
                                `Download / Print Checked · Both Sides 1/Page (${selectedPrintIds.length})`
                              )
                            : pickText(
                                lang,
                                `ሁሉንም አውርድ / አትም · ፊትና ኋላ 1/ገጽ (${filteredCardStudents.length})`,
                                `Download / Print All · Both Sides 1/Page (${filteredCardStudents.length})`
                              )}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={filteredCardStudents.length === 0}
                        onClick={() => {
                          flushSync(() => {
                            setPrintScope('batch');
                            setPrintSideMode('front-only');
                          });
                          window.print();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#C5933A] bg-white hover:bg-[#F4ECE0] disabled:opacity-50 text-[#5C1616] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{pickText(lang, 'ፊት ብቻ (2/ገጽ)', 'Front Only (2/Page)')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={filteredCardStudents.length === 0}
                        onClick={() => {
                          flushSync(() => {
                            setPrintScope('batch');
                            setPrintSideMode('back-only');
                          });
                          window.print();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#C5933A] bg-white hover:bg-[#F4ECE0] disabled:opacity-50 text-[#5C1616] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{pickText(lang, 'ኋላ ብቻ (2/ገጽ)', 'Back Only (2/Page)')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Clean Structured Approved Students Table */}
                  <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#DFD2BA] bg-[#F4ECE0] text-[#6D4422]">
                            <th className="py-3 pl-4 pr-2 w-8">
                              <input
                                type="checkbox"
                                checked={
                                  filteredCardStudents.length > 0 &&
                                  filteredCardStudents.every((s) => selectedPrintIds.includes(s.id))
                                }
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedPrintIds(filteredCardStudents.map((s) => s.id));
                                  } else {
                                    setSelectedPrintIds([]);
                                  }
                                }}
                                aria-label="Select all approved students for batch print"
                                className="w-3.5 h-3.5 accent-[#5C1616] cursor-pointer"
                              />
                            </th>
                            <th className="py-3 px-3">{pickText(lang, 'ተማሪ / አባል (Student)', 'Student / Member')}</th>
                            <th className="py-3 px-3">{pickText(lang, 'የአባልነት መለያ', 'Member ID')}</th>
                            <th className="py-3 px-3">{pickText(lang, 'የአገልግሎት ክፍል', 'Service Dept')}</th>
                            <th className="py-3 px-3">{pickText(lang, 'ስልክ ቁጥር', 'Phone')}</th>
                            <th className="py-3 px-3">{pickText(lang, 'የወላጅ / የአደጋ ጊዜ ተጠሪ', 'Emergency Contact')}</th>
                            <th className="py-3 px-3">{pickText(lang, 'የምዝገባ ሁኔታ', 'Status')}</th>
                            <th className="py-3 px-4 text-right">{pickText(lang, 'ተግባራት', 'Actions')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DFD2BA]">
                          {pagedCardStudents.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-10 text-center text-[#6D4422]">
                                {pickText(lang, 'ምንም የሚዛመድ የጸደቀ ተማሪ አልተገኘም።', 'No matching approved students found.')}
                              </td>
                            </tr>
                          ) : (
                            pagedCardStudents.map((s) => {
                              const deptMeta =
                                findDepartmentMeta(s.department) ||
                                DEPARTMENTS[0];
                              const isChecked = selectedPrintIds.includes(s.id);
                              const approvedDateIso = (s.approvedAt || s.createdAt).slice(0, 10);
                              return (
                                <tr
                                  key={s.id}
                                  onClick={() => {
                                    setSelectedCardStudentId(s.id);
                                    setPngPreviewUrl(null);
                                    setCardPreviewStudent(s);
                                  }}
                                  className="hover:bg-[#F4ECE0]/75 cursor-pointer transition-colors"
                                >
                                  <td
                                    onClick={(e) => e.stopPropagation()}
                                    className="py-3 pl-4 pr-2 align-middle"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() =>
                                        setSelectedPrintIds((prev) =>
                                          prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                                        )
                                      }
                                      aria-label={`Select ${s.fullName}`}
                                      className="w-3.5 h-3.5 accent-[#5C1616] cursor-pointer"
                                    />
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="flex items-center gap-3">
                                      {s.photoDataUrl ? (
                                        <img
                                          src={s.photoDataUrl}
                                          alt={s.fullName}
                                          referrerPolicy="no-referrer"
                                          className="w-10 h-10 rounded-full object-cover object-top border border-[#C5933A] bg-[#EFE6D5] shrink-0"
                                        />
                                      ) : (
                                        <div className="w-10 h-10 rounded-full border border-[#C5933A]/60 bg-[#EFE6D5] flex items-center justify-center font-bold text-[#5C1616] shrink-0">
                                          {s.fullName.slice(0, 1).toUpperCase()}
                                        </div>
                                      )}
                                      <div className="min-w-0">
                                        <div className="font-semibold text-[#3D2314] truncate">{s.fullName}</div>
                                        <div className="text-[11px] text-[#6D4422] truncate">
                                          {s.baptismalName || '—'}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 font-mono-tabular font-bold text-[#9A6B16] whitespace-nowrap">
                                    {s.idNumber}
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="font-medium text-[#3D2314]">
                                      {pickText(lang, deptMeta.nameAm, deptMeta.nameEn)}
                                    </div>
                                    <div className="text-[11px] text-[#6D4422]">
                                      {pickText(lang, 'ተማሪ / Student', s.occupation || 'Student')}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 font-mono-tabular text-[#3D2314] whitespace-nowrap">
                                    {s.phone || '—'}
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="text-[#3D2314] break-words max-w-[180px]">
                                      {s.emergencyContact || '—'}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <div className="space-y-0.5 text-[11px]">
                                      <div className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>{pickText(lang, 'ጸድቋል', 'Approved')}</span>
                                      </div>
                                      <div className="text-emerald-800/90 flex items-center gap-1">
                                        <Check className="w-3 h-3" />
                                        <span>
                                          {pickText(lang, 'ያጸደቀው:-', 'Approved By:')}{' '}
                                          <strong>{s.approvedBy || 'Admin'}</strong>
                                        </span>
                                      </div>
                                      <div className="text-[#6D4422] flex items-center gap-1 font-mono-tabular">
                                        <Calendar className="w-3 h-3" />
                                        <span>{approvedDateIso}</span>
                                      </div>
                                    </div>
                                  </td>
                                  <td
                                    onClick={(e) => e.stopPropagation()}
                                    className="py-3 px-4 text-right whitespace-nowrap"
                                  >
                                    <div className="inline-flex items-center justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedCardStudentId(s.id);
                                          setPngPreviewUrl(null);
                                          setCardPreviewStudent(s);
                                        }}
                                        className="p-1.5 rounded-lg border border-[#DFD2BA] bg-white hover:bg-[#F4ECE0] text-[#5C1616] cursor-pointer"
                                        title={pickText(lang, 'የፊትና ኋላ መታወቂያ እይ', 'View Front & Back ID Card')}
                                        aria-label={`View ID card for ${s.fullName}`}
                                      >
                                        <QrCode className="w-4 h-4" />
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          flushSync(() => {
                                            setSelectedCardStudentId(s.id);
                                            setPrintScope('selected-one');
                                            setPrintSideMode('both-on-one-page');
                                          });
                                          window.print();
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#C5933A] bg-[#FAF6EE] hover:bg-[#5C1616] hover:text-white text-[#9A6B16] cursor-pointer transition-colors"
                                        title={pickText(
                                          lang,
                                          'የዚህን ተማሪ ፊት እና ኋላ መታወቂያ አትም',
                                          'Print 1 student (Front & Back)'
                                        )}
                                      >
                                        <Printer className="w-3.5 h-3.5" />
                                        <span>{pickText(lang, 'መታወቂያ አትም', 'Print ID')}</span>
                                      </button>

                                      {(user.role === 'admin' || user.role === 'super_admin') && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => openEditModal(s)}
                                            className="p-1.5 rounded-lg text-[#6D4422] hover:bg-[#F4ECE0] hover:text-[#5C1616] cursor-pointer"
                                            title={pickText(lang, 'አስተካክል', 'Edit student')}
                                            aria-label={`Edit ${s.fullName}`}
                                          >
                                            <Pencil className="w-4 h-4" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteStudent(s.id)}
                                            className="p-1.5 rounded-lg text-[#6D4422] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                            title={pickText(lang, 'ሰርዝ', 'Delete student')}
                                            aria-label={`Delete ${s.fullName}`}
                                          >
                                            <Trash2 className="w-4 h-4" />
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="px-4 py-2.5 border-t border-[#DFD2BA] bg-[#F4ECE0]/60 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6D4422]">
                      <span>
                        {pickText(
                          lang,
                          `ገጽ ${safeCardPage} ከ ${cardTotalPages} (በገጽ 10 · ጠቅላላ ${filteredCardStudents.length} የጸደቁ)`,
                          `Page ${safeCardPage} of ${cardTotalPages} (10 per page · ${filteredCardStudents.length} approved)`
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeCardPage <= 1}
                          onClick={() => setIdCardPage((p) => Math.max(1, p - 1))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#DFD2BA] bg-white disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          {pickText(lang, 'ቀዳሚ', 'Prev')}
                        </button>
                        <button
                          type="button"
                          disabled={safeCardPage >= cardTotalPages}
                          onClick={() => setIdCardPage((p) => Math.min(cardTotalPages, p + 1))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#DFD2BA] bg-white disabled:opacity-40 cursor-pointer"
                        >
                          {pickText(lang, 'ቀጣይ', 'Next')}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ATTENDANCE SCANNER (Ethiopian Calendar + Sorting + Dept Checkboxes + Popup Feedback) */}
          {activeTab === 'attendance' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#3D2314]">
                      {pickText(lang, 'የቀን መቁጠሪያ (Calendar)', 'Attendance Date')}
                    </span>
                    <div className="inline-flex rounded-lg border border-[#DFD2BA] overflow-hidden text-[11px]">
                      <button
                        type="button"
                        onClick={() => setCalendarMode('et')}
                        className={`px-2.5 py-1 font-semibold cursor-pointer ${
                          calendarMode === 'et' ? 'bg-[#5C1616] text-white' : 'bg-white text-[#6D4422]'
                        }`}
                      >
                        የኢትዮጵያ (ዓ.ም)
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalendarMode('greg')}
                        className={`px-2.5 py-1 font-semibold cursor-pointer ${
                          calendarMode === 'greg' ? 'bg-[#5C1616] text-white' : 'bg-white text-[#6D4422]'
                        }`}
                      >
                        Gregorian
                      </button>
                    </div>
                  </div>

                  {calendarMode === 'et' ? (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-[#6D4422] mb-0.5">
                            {pickText(lang, 'ወር', 'Month')}
                          </label>
                          <select
                            value={etAttendanceParts.month}
                            onChange={(e) => {
                              const nextMonth = Number(e.target.value);
                              setAttendanceDate(
                                ethiopianToIsoDate(etAttendanceParts.year, nextMonth, etAttendanceParts.day)
                              );
                            }}
                            className="w-full px-2 py-1.5 text-xs rounded border border-[#DFD2BA] bg-white"
                          >
                            {ETHIOPIAN_MONTHS.map((m) => (
                              <option key={m.num} value={m.num}>
                                {lang === 'am' ? m.am : m.en}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#6D4422] mb-0.5">
                            {pickText(lang, 'ቀን', 'Day')}
                          </label>
                          <select
                            value={etAttendanceParts.day}
                            onChange={(e) => {
                              const nextDay = Number(e.target.value);
                              setAttendanceDate(
                                ethiopianToIsoDate(etAttendanceParts.year, etAttendanceParts.month, nextDay)
                              );
                            }}
                            className="w-full px-2 py-1.5 text-xs font-mono-tabular rounded border border-[#DFD2BA] bg-white"
                          >
                            {Array.from(
                              { length: getEthiopianMonthDays(etAttendanceParts.year, etAttendanceParts.month) },
                              (_, idx) => idx + 1
                            ).map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#6D4422] mb-0.5">
                            {pickText(lang, 'ዓ.ም', 'E.C. Year')}
                          </label>
                          <input
                            type="number"
                            min={1960}
                            max={2100}
                            value={etAttendanceParts.year}
                            onChange={(e) => {
                              const nextYear = Number(e.target.value) || etAttendanceParts.year;
                              setAttendanceDate(
                                ethiopianToIsoDate(nextYear, etAttendanceParts.month, etAttendanceParts.day)
                              );
                            }}
                            className="w-full px-2 py-1.5 text-xs font-mono-tabular rounded border border-[#DFD2BA] bg-white"
                          />
                        </div>
                      </div>
                      <div className="text-[11px] text-[#5C1616] font-medium">
                        {formatEthiopianDate(attendanceDate, lang)} ·{' '}
                        <span className="font-mono-tabular text-[#6D4422]">{attendanceDate}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <input
                        type="date"
                        value={attendanceDate}
                        onChange={(e) => setAttendanceDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-tabular rounded border border-[#DFD2BA] bg-white"
                      />
                      <div className="text-[11px] text-[#6D4422]">
                        {formatEthiopianDate(attendanceDate, lang)}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold mb-1">Session</label>
                    <input
                      type="text"
                      value={sessionLabel}
                      onChange={(e) => setSessionLabel(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#DFD2BA] bg-white"
                    />
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (manualIdInput.trim()) {
                        handleCheckIn({ idNumber: manualIdInput.trim(), method: 'manual' });
                      }
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={manualIdInput}
                      onChange={(e) => setManualIdInput(e.target.value)}
                      placeholder="Manual ID e.g. BAB-EDU-0001"
                      className="flex-1 px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#DFD2BA] bg-white"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 text-xs font-semibold bg-[#5C1616] text-white rounded-lg cursor-pointer"
                    >
                      Check In
                    </button>
                  </form>
                </div>

                <QrScannerBox
                  lang={lang}
                  onScan={(qrPayload) => handleCheckIn({ qrPayload, method: 'qr' })}
                  feedback={attendancePopup}
                />

                {/* Department Checklist Check-In (with Checkboxes + Select All) */}
                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-[#3D2314]">
                        {pickText(lang, 'በክፍል የመገኘት መዝገብ (Checklist)', 'Mark Attendance by Department')}
                      </h4>
                      <p className="text-[11px] text-[#6D4422]">
                        {pickText(
                          lang,
                          'ክፍል ይምረጡ እና ተማሪዎችን በቼክ ቦክስ (ወይም ሁሉም) ይምረጡ',
                          'Filter by department, tick students or select All, and mark present'
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowDeptChecklist((v) => !v)}
                      className="px-2.5 py-1 text-[11px] font-semibold border border-[#DFD2BA] bg-white rounded-lg cursor-pointer"
                    >
                      {showDeptChecklist ? pickText(lang, 'ደብቅ', 'Hide') : pickText(lang, 'ክፈት', 'Open')}
                    </button>
                  </div>

                  {showDeptChecklist && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={checklistDept}
                          onChange={(e) => {
                            setChecklistDept(e.target.value);
                            setChecklistStudentIds([]);
                          }}
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                        >
                          <option value="ALL">{pickText(lang, 'ሁሉም ክፍሎች (All)', 'All Departments')}</option>
                          {DEPARTMENTS.map((d) => (
                            <option key={d.code} value={d.code}>
                              {d.code} · {pickText(lang, d.nameAm, d.nameEn)}
                            </option>
                          ))}
                        </select>

                        {(() => {
                          const unmarkedIds = checklistApprovedStudents
                            .filter((s) => !markedOnSelectedDateIds.has(s.id))
                            .map((s) => s.id);
                          const allUnmarkedSelected =
                            unmarkedIds.length > 0 && unmarkedIds.every((id) => checklistStudentIds.includes(id));
                          return (
                            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DFD2BA] bg-white text-xs font-semibold text-[#3D2314] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={allUnmarkedSelected}
                                onChange={() =>
                                  setChecklistStudentIds(allUnmarkedSelected ? [] : unmarkedIds)
                                }
                                className="w-3.5 h-3.5 accent-[#5C1616] cursor-pointer"
                              />
                              <span>{pickText(lang, `ሁሉም (${unmarkedIds.length})`, `All (${unmarkedIds.length})`)}</span>
                            </label>
                          );
                        })()}
                      </div>

                      <div className="max-h-52 overflow-y-auto rounded-lg border border-[#DFD2BA] bg-white divide-y divide-[#DFD2BA]/60">
                        {checklistApprovedStudents.length === 0 ? (
                          <div className="py-4 text-center text-xs text-[#6D4422]">
                            {pickText(lang, 'የጸደቀ ተማሪ አልተገኘም።', 'No approved students in this department.')}
                          </div>
                        ) : (
                          checklistApprovedStudents.map((s) => {
                            const alreadyToday = markedOnSelectedDateIds.has(s.id);
                            const isChecked = checklistStudentIds.includes(s.id);
                            return (
                              <label
                                key={s.id}
                                className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                                  alreadyToday ? 'bg-emerald-50/50 text-[#6D4422]' : 'hover:bg-[#FAF6EE] cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    disabled={alreadyToday}
                                    checked={alreadyToday || isChecked}
                                    onChange={() =>
                                      setChecklistStudentIds((prev) =>
                                        prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                                      )
                                    }
                                    className="w-3.5 h-3.5 accent-[#5C1616] cursor-pointer disabled:opacity-50"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-medium text-[#3D2314] truncate">{s.fullName}</div>
                                    <div className="font-mono-tabular text-[10px] text-[#6D4422]">
                                      {s.idNumber} · {s.department}
                                    </div>
                                  </div>
                                </div>
                                {alreadyToday && (
                                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold shrink-0">
                                    {pickText(lang, 'ተገኝቷል', 'Present')}
                                  </span>
                                )}
                              </label>
                            );
                          })
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={checklistStudentIds.length === 0 || bulkMarkingAttendance}
                        onClick={handleBulkCheckIn}
                        className="w-full py-2 text-xs font-semibold bg-[#5C1616] hover:bg-[#430E0E] disabled:opacity-45 text-white rounded-lg cursor-pointer"
                      >
                        {bulkMarkingAttendance
                          ? pickText(lang, 'በመመዝገብ ላይ...', 'Marking present...')
                          : pickText(
                              lang,
                              `የተመረጡትን (${checklistStudentIds.length}) ተገኝተዋል ብለህ መዝግብ`,
                              `Mark Selected Present (${checklistStudentIds.length})`
                            )}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-7 space-y-3">
                {/* Attendance Sort & Filter Toolbar */}
                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={attendanceDeptFilter}
                      onChange={(e) => {
                        setAttendanceDeptFilter(e.target.value);
                        setSelectedAttendanceIds([]);
                      }}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                      aria-label="Filter attendance by department"
                    >
                      <option value="ALL">{pickText(lang, 'ሁሉም ክፍሎች (All)', 'All Departments')}</option>
                      {DEPARTMENTS.map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.code} · {pickText(lang, d.nameAm, d.nameEn)}
                        </option>
                      ))}
                    </select>

                    <div className="inline-flex rounded-lg border border-[#DFD2BA] overflow-hidden text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setAttendanceDateScope('all');
                          setSelectedAttendanceIds([]);
                        }}
                        className={`px-2.5 py-1.5 font-semibold cursor-pointer ${
                          attendanceDateScope === 'all' ? 'bg-[#5C1616] text-white' : 'bg-white text-[#6D4422]'
                        }`}
                      >
                        {pickText(lang, 'ሁሉም ቀናት (All)', 'All Dates')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAttendanceDateScope('selected');
                          setSelectedAttendanceIds([]);
                        }}
                        className={`px-2.5 py-1.5 font-semibold cursor-pointer ${
                          attendanceDateScope === 'selected' ? 'bg-[#5C1616] text-white' : 'bg-white text-[#6D4422]'
                        }`}
                      >
                        {pickText(lang, 'የተመረጠው ቀን', 'Selected Date')}
                      </button>
                    </div>

                    <select
                      value={attendanceSortBy}
                      onChange={(e) =>
                        setAttendanceSortBy(e.target.value as 'date_desc' | 'date_asc' | 'dept_asc' | 'name_asc')
                      }
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                      aria-label="Sort attendance records"
                    >
                      <option value="date_desc">{pickText(lang, 'ቀን (አዲሱ መጀመሪያ)', 'Sort: Date (Newest)')}</option>
                      <option value="date_asc">{pickText(lang, 'ቀን (የድሮው መጀመሪያ)', 'Sort: Date (Oldest)')}</option>
                      <option value="dept_asc">{pickText(lang, 'በክፍል ቅደም ተከተል', 'Sort: Department')}</option>
                      <option value="name_asc">{pickText(lang, 'በተማሪ ስም (A–Z)', 'Sort: Student Name')}</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {filteredSortedAttendance.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const allFilteredIds = filteredSortedAttendance.map((a) => a.id);
                          const allSelected =
                            allFilteredIds.length > 0 &&
                            allFilteredIds.every((id) => selectedAttendanceIds.includes(id));
                          setSelectedAttendanceIds(allSelected ? [] : allFilteredIds);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[#DFD2BA] bg-white hover:bg-[#F4ECE0] font-semibold text-[#3D2314] cursor-pointer"
                      >
                        {filteredSortedAttendance.every((a) => selectedAttendanceIds.includes(a.id))
                          ? pickText(lang, 'ሁሉንም አንሳ', 'Unselect All')
                          : pickText(
                              lang,
                              `ሁሉንም ምረጥ (${filteredSortedAttendance.length})`,
                              `Select All (${filteredSortedAttendance.length})`
                            )}
                      </button>
                    )}

                    {selectedAttendanceIds.length > 0 && (
                      <button
                        type="button"
                        disabled={bulkDeletingAttendance}
                        onClick={handleBulkDeleteAttendance}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>
                          {pickText(
                            lang,
                            `የተመረጡትን ሰርዝ (${selectedAttendanceIds.length})`,
                            `Delete Selected (${selectedAttendanceIds.length})`
                          )}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DFD2BA] bg-[#F4ECE0] text-[#6D4422]">
                          <th className="py-2.5 pl-3 pr-1 w-8">
                            <input
                              type="checkbox"
                              checked={
                                pagedAttendance.length > 0 &&
                                pagedAttendance.every((a) => selectedAttendanceIds.includes(a.id))
                              }
                              onChange={() => {
                                const pageIds = pagedAttendance.map((a) => a.id);
                                const allPageSelected =
                                  pageIds.length > 0 && pageIds.every((id) => selectedAttendanceIds.includes(id));
                                setSelectedAttendanceIds((prev) =>
                                  allPageSelected
                                    ? prev.filter((id) => !pageIds.includes(id))
                                    : Array.from(new Set([...prev, ...pageIds]))
                                );
                              }}
                              aria-label="Select all attendance rows on page"
                              className="w-3.5 h-3.5 accent-[#5C1616] cursor-pointer"
                            />
                          </th>
                          <th className="py-2.5 px-3">{pickText(lang, 'ቀን (ዓ.ም)', 'Date (E.C. / G.C.)')}</th>
                          <th className="py-2.5 px-3">ID Number</th>
                          <th className="py-2.5 px-3">Student</th>
                          <th className="py-2.5 px-3">Dept</th>
                          <th className="py-2.5 px-3">Session / Method</th>
                          <th className="py-2.5 px-3 text-right">{pickText(lang, 'ሰርዝ', 'Actions')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DFD2BA]">
                        {pagedAttendance.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-[#6D4422]">
                              {pickText(lang, 'ምንም የመገኘት መዝገብ አልተገኘም።', 'No attendance check-ins recorded yet.')}
                            </td>
                          </tr>
                        ) : (
                          pagedAttendance.map((a) => {
                            const isChecked = selectedAttendanceIds.includes(a.id);
                            const deptMeta = findDepartmentMeta(a.department);
                            return (
                              <tr key={a.id} className={isChecked ? 'bg-[#F4ECE0]/70' : undefined}>
                                <td className="py-2 pl-3 pr-1 align-middle">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() =>
                                      setSelectedAttendanceIds((prev) =>
                                        prev.includes(a.id) ? prev.filter((id) => id !== a.id) : [...prev, a.id]
                                      )
                                    }
                                    aria-label={`Select attendance for ${a.studentName}`}
                                    className="w-3.5 h-3.5 accent-[#5C1616] cursor-pointer"
                                  />
                                </td>
                                <td className="py-2 px-3">
                                  <div className="font-medium text-[#3D2314]">{formatEthiopianDate(a.date, lang)}</div>
                                  <div className="font-mono-tabular text-[10px] text-[#6D4422]">{a.date}</div>
                                </td>
                                <td className="py-2 px-3 font-mono-tabular font-semibold text-[#5C1616]">{a.idNumber}</td>
                                <td className="py-2 px-3">{a.studentName}</td>
                                <td className="py-2 px-3">
                                  <span className="font-mono-tabular font-semibold text-[#3D2314]">{a.department}</span>
                                  {deptMeta && (
                                    <span className="block text-[10px] text-[#6D4422]">
                                      {pickText(lang, deptMeta.nameAm, deptMeta.nameEn)}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3">
                                  {a.sessionLabel} · {a.method.toUpperCase()}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAttendance(a.id)}
                                    className="p-1.5 rounded text-[#5C1616] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                    title={pickText(lang, 'መዝገብ ሰርዝ', 'Delete attendance record')}
                                    aria-label={`Delete attendance for ${a.studentName}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="px-4 py-2.5 border-t border-[#DFD2BA] bg-[#F4ECE0]/60 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6D4422]">
                    <span>
                      {pickText(
                        lang,
                        `ገጽ ${safeAttendancePage} ከ ${attendanceTotalPages} (በገጽ 10 · ጠቅላላ ${filteredSortedAttendance.length})`,
                        `Page ${safeAttendancePage} of ${attendanceTotalPages} (10 per page · ${filteredSortedAttendance.length} total)`
                      )}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeAttendancePage <= 1}
                        onClick={() => setAttendancePage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#DFD2BA] bg-white disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        {pickText(lang, 'ቀዳሚ', 'Prev')}
                      </button>
                      <button
                        type="button"
                        disabled={safeAttendancePage >= attendanceTotalPages}
                        onClick={() => setAttendancePage((p) => Math.min(attendanceTotalPages, p + 1))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#DFD2BA] bg-white disabled:opacity-40 cursor-pointer"
                      >
                        {pickText(lang, 'ቀጣይ', 'Next')}
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* OFFICIAL CHANNEL PUBLISHER & AI WRITER */}
          {activeTab === 'lessons' && (user.role === 'admin' || user.role === 'super_admin') && (
            <ChannelPublisherTab
              lang={lang}
              channelStatus={channelStatus}
              channelPosts={channelPosts}
              onRefresh={() => loadWorkspaceData(user)}
              onStatusMessage={setStatusBanner}
            />
          )}

          {/* SUPPORT & LEAVE DESK (PERMISSIONS & INQUIRIES) */}
          {activeTab === 'tickets' && (
            <div className="space-y-4">
              {/* Inner filter bar + refresh */}
              <div className="rounded-xl border border-[#DFD2BA] bg-[#F4ECE0] p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'all', am: 'ሁሉም', en: 'All', count: tickets.length },
                      { key: 'open', am: 'ክፍት', en: 'Open', count: tickets.filter((t) => t.status === 'open').length },
                      { key: 'leave', am: 'ፈቃድ', en: 'Leave', count: tickets.filter((t) => t.type === 'leave').length },
                      { key: 'inquiry', am: 'ድጋፍ/ጥያቄ', en: 'Inquiries', count: tickets.filter((t) => t.type !== 'leave').length },
                      { key: 'replied', am: 'የተመለሱ', en: 'Replied', count: tickets.filter((t) => t.status === 'replied').length },
                      { key: 'closed', am: 'የተዘጉ', en: 'Closed', count: tickets.filter((t) => t.status === 'closed').length },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setTicketFilter(f.key)}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        ticketFilter === f.key
                          ? 'bg-[#5C1616] text-[#FAF6EE]'
                          : 'bg-[#FAF6EE] text-[#6D4422] border border-[#DFD2BA] hover:text-[#3D2314]'
                      }`}
                    >
                      {pickText(lang, f.am, f.en)}{' '}
                      <span className="font-mono-tabular opacity-80">({f.count})</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void refreshTickets()}
                  disabled={ticketsLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#C5933A] bg-[#FAF6EE] text-[#5C1616] rounded-lg hover:bg-[#EBE0CE] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${ticketsLoading ? 'animate-spin' : ''}`} />
                  <span>{pickText(lang, 'መልዕክቶችን አዘምን', 'Refresh Messages')}</span>
                </button>
              </div>

              {ticketsError && (
                <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-3">
                  <span>{ticketsError}</span>
                  <button
                    type="button"
                    onClick={() => void refreshTickets()}
                    className="underline font-semibold cursor-pointer"
                  >
                    {pickText(lang, 'እንደገና ሞክር', 'Retry')}
                  </button>
                </div>
              )}

              {ticketsLoading && tickets.length === 0 ? (
                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-8 text-center text-xs text-[#6D4422]">
                  {pickText(lang, 'የተላኩ መልዕክቶች እየተጫኑ ነው...', 'Loading received messages...')}
                </div>
              ) : filteredTickets.length === 0 ? (
                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-8 text-center text-xs text-[#6D4422]">
                  {ticketFilter === 'all'
                    ? pickText(lang, 'እስካሁን የደረሰ የፈቃድ ወይም የድጋፍ መልዕክት የለም።', 'No support inquiries or leave requests yet.')
                    : pickText(lang, 'በዚህ ማጣሪያ ውስጥ መልዕክት የለም።', 'No messages match the selected filter.')}
                </div>
              ) : (
                filteredTickets.map((t) => {
                  const safeCreatedAt = typeof t.createdAt === 'string' && t.createdAt ? t.createdAt : '';
                  const dateLabel = safeCreatedAt
                    ? formatEthiopianDate(safeCreatedAt.slice(0, 10), lang)
                    : pickText(lang, 'ያልታወቀ ቀን', 'Unknown date');
                  const timeLabel = safeCreatedAt ? new Date(safeCreatedAt).toLocaleTimeString() : '';
                  const isLeave = t.type === 'leave';
                  const receivedMessage = (t.message || '').trim();
                  return (
                    <div key={t.id} className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 font-semibold text-[#3D2314]">
                            <span>{t.studentName || 'Member'}</span>
                            <span className="font-mono-tabular text-[#5C1616]">· {t.department || 'GEN'}</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                isLeave ? 'bg-amber-100 text-amber-900' : 'bg-[#EFE6D5] text-[#5C1616]'
                              }`}
                            >
                              {isLeave
                                ? pickText(lang, 'የፈቃድ ጥያቄ', 'Leave Request')
                                : pickText(lang, 'ድጋፍ / ጥያቄ', 'Support Inquiry')}
                            </span>
                            {t.telegramId && (
                              <span className="text-[10px] font-mono-tabular text-[#6D4422]">
                                TG: {t.telegramId}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#6D4422]">
                            {dateLabel}
                            {timeLabel && (
                              <>
                                {' '}· <span className="font-mono-tabular">{timeLabel}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`uppercase font-semibold px-2 py-0.5 rounded text-[11px] ${
                              t.status === 'open'
                                ? 'bg-red-100 text-red-700'
                                : t.status === 'replied'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-[#DFD2BA] text-[#6D4422]'
                            }`}
                          >
                            {t.status}
                          </span>
                          {t.status !== 'closed' && (
                            <button
                              type="button"
                              onClick={() => handleCloseTicket(t.id)}
                              className="px-2 py-0.5 text-[11px] font-semibold border border-[#C5933A] text-[#5C1616] rounded hover:bg-[#F4ECE0] cursor-pointer"
                            >
                              {pickText(lang, 'ዝጋ', 'Mark Closed')}
                            </button>
                          )}
                          {(user.role === 'admin' || user.role === 'super_admin') && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTicket(t.id)}
                              className="p-1 text-[#5C1616] hover:bg-[#5C1616]/10 rounded cursor-pointer"
                              aria-label="Delete ticket"
                              title={pickText(lang, 'ጥያቄ ሰርዝ', 'Delete ticket')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="rounded-lg border border-[#DFD2BA] bg-white px-3.5 py-2.5 space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#6D4422]">
                          {pickText(lang, 'የደረሰ መልዕክት', 'Received Message')}
                        </div>
                        <p className="text-sm text-[#3D2314] whitespace-pre-wrap break-words leading-relaxed">
                          {receivedMessage || pickText(lang, '(ባዶ መልዕክት)', '(Empty message)')}
                        </p>
                      </div>

                      {t.adminReply && (
                        <div className="p-3 rounded-lg bg-[#F4ECE0] border border-[#DFD2BA]/70 text-xs text-[#3D2314] whitespace-pre-wrap break-words">
                          <span className="font-semibold text-[#5C1616]">
                            {pickText(lang, 'ምላሽ', 'Reply')} ({t.repliedBy || 'Staff'}):{' '}
                          </span>
                          {t.adminReply}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={replyDrafts[t.id] || ''}
                          onChange={(e) => setReplyDrafts((p) => ({ ...p, [t.id]: e.target.value }))}
                          placeholder={pickText(lang, 'ምላሽ ይጻፉ (በቴሌግራም ይላካል)...', 'Write reply (delivered via Telegram if linked)...')}
                          className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                        />
                        <button
                          type="button"
                          disabled={replyingTicketId === t.id || !(replyDrafts[t.id] || '').trim()}
                          onClick={() => handleReplyTicket(t.id)}
                          className="px-4 py-2 text-xs font-semibold bg-[#5C1616] disabled:opacity-50 text-white rounded-lg cursor-pointer"
                        >
                          {replyingTicketId === t.id
                            ? pickText(lang, 'እየተላከ...', 'Sending...')
                            : pickText(lang, 'ምላሽ ላክ', 'Send Reply')}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* BROADCAST CENTER */}
          {activeTab === 'broadcasts' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleSendBroadcast}
                className="lg:col-span-5 rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5 space-y-4"
              >
                <h3 className="font-semibold text-sm text-[#3D2314]">
                  {pickText(lang, 'የቴሌግራም ማስታወቂያ መላኪያ', 'Send Telegram Announcement (Backend Proxy)')}
                </h3>
                <select
                  value={broadcastTarget}
                  onChange={(e) => setBroadcastTarget(e.target.value as DepartmentCode | 'ALL')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                >
                  <option value="ALL">ALL Approved Students</option>
                  {DEPARTMENTS.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.code} · {d.nameEn}
                    </option>
                  ))}
                </select>
                <textarea
                  required
                  rows={5}
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  placeholder="Write bilingual announcement..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                />
                <button
                  type="submit"
                  disabled={broadcastSending}
                  className="w-full py-2.5 text-xs font-semibold bg-[#5C1616] disabled:opacity-60 text-white rounded-lg cursor-pointer"
                >
                  {broadcastSending ? pickText(lang, 'እየተላከ...', 'Sending...') : pickText(lang, 'ማስታወቂያ ላክ', 'Send Broadcast')}
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between text-xs text-[#6D4422] px-1">
                  <span className="font-semibold">
                    {pickText(lang, 'የተላኩ ማስታወቂያዎች', 'Sent Broadcast History')} ({broadcasts.length})
                  </span>
                </div>
                {broadcasts.length === 0 ? (
                  <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-8 text-center text-xs text-[#6D4422]">
                    {pickText(lang, 'እስካሁን የተላከ ማስታወቂያ የለም።', 'No broadcasts sent yet.')}
                  </div>
                ) : (
                  broadcasts.map((b) => {
                    const isConfirming = confirmDeleteBroadcastId === b.id;
                    const isDeleting = deletingBroadcastId === b.id;
                    return (
                      <div key={b.id} className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[#6D4422]">
                          <div className="space-y-0.5">
                            <div className="font-semibold text-[#5C1616]">
                              Target: {b.targetDepartment} · Sent {b.sentCount}/{b.recipientCount}
                            </div>
                            <div className="text-[11px] font-sans text-[#6D4422]">
                              {b.sentBy}
                              {b.createdAt ? ` · ${formatEthiopianDate(b.createdAt.slice(0, 10), lang)} · ${new Date(b.createdAt).toLocaleTimeString()}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 font-sans">
                            {isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteBroadcast(b.id)}
                                  className="px-2.5 py-1 text-[11px] font-semibold bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                                >
                                  {isDeleting
                                    ? pickText(lang, 'እየተሰረዘ...', 'Deleting...')
                                    : pickText(lang, 'አዎ፣ ሰርዝ', 'Confirm Delete')}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteBroadcastId(null)}
                                  className="px-2 py-1 text-[11px] font-semibold border border-[#DFD2BA] text-[#6D4422] bg-white rounded-md hover:bg-[#F4ECE0] cursor-pointer"
                                >
                                  {pickText(lang, 'ተው', 'Cancel')}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBroadcastId(b.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 border border-red-200 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                                aria-label="Delete broadcast"
                                title={pickText(lang, 'ማስታወቂያ ሰርዝ', 'Delete broadcast')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{pickText(lang, 'ሰርዝ', 'Delete')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-sm text-[#3D2314] whitespace-pre-wrap break-words">{b.message}</p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* SUPER ADMIN SETTINGS (ZEWDNEH ONLY) */}
          {activeTab === 'settings' && user.role === 'super_admin' && siteConfig && (
            <AdminSettingsTabs
              lang={lang}
              config={siteConfig}
              alumni={alumni}
              adminUsers={adminUsers}
              onRefreshAll={() => loadWorkspaceData(user)}
              onStatusMessage={(msg) => setStatusBanner(msg)}
            />
          )}
        </main>
      </div>

      {/* Enroll / Edit Student Modal (Full 7-Section PDF Registration Form + Org Chart) */}
      {showEnrollModal && (() => {
        const selectedMainMeta = MAIN_DEPARTMENTS.find((m) => m.code === formMainDept);
        const subOptions = getSubDepartmentsForMain(formMainDept);
        return (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveStudent}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#C5933A] bg-[#FAF6EE] p-6 space-y-5 my-4"
          >
            <div className="flex items-center justify-between border-b border-[#DFD2BA] pb-3 sticky top-0 bg-[#FAF6EE] z-10">
              <div>
                <h3 className="font-editorial text-xl font-bold text-[#5C1616]">
                  {editingStudent
                    ? pickText(lang, `አባል መረጃ አስተካክል (${editingStudent.idNumber})`, `Edit Member (${editingStudent.idNumber})`)
                    : pickText(lang, 'አዲስ አባል መዝግብ (የአባላት ቅጽ)', 'Enroll New Member (Official Form)')}
                </h3>
                <p className="text-[11px] text-[#6D4422]">
                  የቤተ አብርሃም ሰንበት ት/ቤት የአባላት መረጃ መመዝገቢያ ቅጽ
                </p>
              </div>
              <button type="button" onClick={() => setShowEnrollModal(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#6D4422]" />
              </button>
            </div>

            {/* Section 1: Personal Info */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#5C1616] border-b border-[#DFD2BA] pb-1">
                {pickText(lang, '1. የግል መረጃ', '1. Personal Information (የግል መረጃ)')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <input type="text" required value={formFullName} onChange={(e) => setFormFullName(e.target.value)} placeholder="ሙሉ ሥም / Full Name *" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formServiceTitle} onChange={(e) => setFormServiceTitle(e.target.value)} placeholder="የክህነት / አገልግሎት ማዕረግ (Service Title)" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <select value={formGender} onChange={(e) => setFormGender(e.target.value as 'Male' | 'Female')} className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white">
                  <option value="Male">ወንድ / Male</option>
                  <option value="Female">ሴት / Female</option>
                </select>
                <input type="text" value={formBirthDate} onChange={(e) => setFormBirthDate(e.target.value)} placeholder="የትውልድ ቀን / Birth Date (e.g. 1998-05-12)" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="number" min={4} max={99} value={formAge} onChange={(e) => setFormAge(Number(e.target.value))} placeholder="ዕድሜ / Age" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formBirthPlace} onChange={(e) => setFormBirthPlace(e.target.value)} placeholder="የትውልድ ቦታ / Birth Place" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formMaritalStatus} onChange={(e) => setFormMaritalStatus(e.target.value)} placeholder="የጋብቻ ሁኔታ / Marital Status" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formBaptismalName} onChange={(e) => setFormBaptismalName(e.target.value)} placeholder="የክርስትና ሥም / Baptismal Name" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formMotherName} onChange={(e) => setFormMotherName(e.target.value)} placeholder="የእናት ስም / Mother's Name" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formConfessorName} onChange={(e) => setFormConfessorName(e.target.value)} placeholder="የንስሐ አባት ሥም / Confessor Name" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white sm:col-span-2 lg:col-span-2" />
                <input type="text" value={formConfessorPhone} onChange={(e) => setFormConfessorPhone(e.target.value)} placeholder="የንስሐ አባት ስልክ / Confessor Phone" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
              </div>
            </div>

            {/* Section 2: Address & Contact */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#5C1616] border-b border-[#DFD2BA] pb-1">
                {pickText(lang, '2. አድራሻና የመገኛ መረጃ', '2. Address & Contact Information (አድራሻና የመገኛ መረጃ)')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <input type="text" value={formCity} onChange={(e) => setFormCity(e.target.value)} placeholder="ከተማ / City" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formSubCity} onChange={(e) => setFormSubCity(e.target.value)} placeholder="ክፍለ ከተማ / Sub-City" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formKebele} onChange={(e) => setFormKebele(e.target.value)} placeholder="ቀበሌ / Kebele" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formNeighborhood} onChange={(e) => setFormNeighborhood(e.target.value)} placeholder="ሰፈር / Neighborhood" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formPhone} onChange={(e) => setFormPhone(e.target.value)} placeholder="ስልክ ቁጥር / Phone" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="email" value={formEmail} onChange={(e) => setFormEmail(e.target.value)} placeholder="ኢሜል / Email" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formHouseNumber} onChange={(e) => setFormHouseNumber(e.target.value)} placeholder="የቤት ቁጥር / House No." className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formTelegramId} onChange={(e) => setFormTelegramId(e.target.value)} placeholder="Telegram ID (optional)" className="px-3 py-2 font-mono-tabular rounded-lg border border-[#DFD2BA] bg-white" />
              </div>
            </div>

            {/* Section 3: Emergency Contact */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#5C1616] border-b border-[#DFD2BA] pb-1">
                {pickText(lang, '3. የአደጋ ጊዜ ተጠሪ', '3. Emergency Contact (የአደጋ ጊዜ ተጠሪ)')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <input type="text" value={formEmergencyName} onChange={(e) => setFormEmergencyName(e.target.value)} placeholder="ሥም / Contact Name" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formEmergencyRelation} onChange={(e) => setFormEmergencyRelation(e.target.value)} placeholder="ዝምድናው / Relationship" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formEmergencyPhone} onChange={(e) => setFormEmergencyPhone(e.target.value)} placeholder="ስልክ ቁጥር / Phone" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
              </div>
            </div>

            {/* Section 4: Education & Occupation */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#5C1616] border-b border-[#DFD2BA] pb-1">
                {pickText(lang, '4. የትምህርት እና የሙያ መረጃ', '4. Education & Occupation (የትምህርት እና የሙያ መረጃ)')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <input type="text" value={formEducation} onChange={(e) => setFormEducation(e.target.value)} placeholder="የትምህርት ደረጃ / Education Level" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formFieldOfStudy} onChange={(e) => setFormFieldOfStudy(e.target.value)} placeholder="የትምህርት መስክ / Field of Study" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formOccupation} onChange={(e) => setFormOccupation(e.target.value)} placeholder="የሥራ ሁኔታ / Occupation" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formWorkSector} onChange={(e) => setFormWorkSector(e.target.value)} placeholder="የሥራ ዘርፍ / Work Sector" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
              </div>
            </div>

            {/* Section 5: Spiritual Life & Sunday School Experience */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#5C1616] border-b border-[#DFD2BA] pb-1">
                {pickText(lang, '5. መንፈሳዊ ሕይወትና የሰንበት ት/ቤት ልምድ', '5. Spiritual Life & Sunday School Experience')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <input type="text" value={formSpiritualEducation} onChange={(e) => setFormSpiritualEducation(e.target.value)} placeholder="መንፈሳዊ ትምህርት ደረጃ" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <input type="text" value={formYearJoinedEc} onChange={(e) => setFormYearJoinedEc(e.target.value)} placeholder="የገቡበት ዘመን (e.g. 2015 ዓ.ም)" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white" />
                <select value={formServedOther} onChange={(e) => setFormServedOther(e.target.value as 'yes' | 'no' | '')} className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white">
                  <option value="">በሌላ ሰ/ት/ቤት አገልግለዋል? (Select)</option>
                  <option value="yes">አዎ / Yes</option>
                  <option value="no">የለም / No</option>
                </select>
                {formServedOther === 'yes' && (
                  <input type="text" value={formPrevSundaySchool} onChange={(e) => setFormPrevSundaySchool(e.target.value)} placeholder="የቀድሞ ሰ/ት/ቤት ሥምና የቆዩበት ጊዜ" className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white sm:col-span-3" />
                )}
              </div>
            </div>

            {/* Section 6: Cascading Department Selection (7 Main -> 7 Sub) */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#5C1616] border-b border-[#DFD2BA] pb-1">
                {pickText(lang, '6. የክፍልና የአገልግሎት ምርጫ (7 ዋና / 7 ንዑስ)', '6. Department & Service Selection (7 Main / 7 Sub)')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#6D4422]">
                    {pickText(lang, 'ዋና ማስተባበሪያ *', 'Main Coordinator *')}
                  </span>
                  <select
                    value={formMainDept}
                    onChange={(e) => handleMainDeptChange(e.target.value as MainDepartmentCode)}
                    className="w-full px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
                  >
                    {MAIN_DEPARTMENTS.map((m) => (
                      <option key={m.code} value={m.code}>
                        {pickText(lang, m.nameAm, m.nameEn)}
                        {m.hasSubGroups ? '' : pickText(lang, ' (ንዑስ የለውም)', ' (Standalone)')}
                      </option>
                    ))}
                  </select>
                </label>

                {selectedMainMeta?.hasSubGroups ? (
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#6D4422]">
                      {pickText(lang, 'ንዑስ ክፍል *', 'Sub-Department *')}
                    </span>
                    <select
                      value={formDept}
                      onChange={(e) => setFormDept(e.target.value as DepartmentCode)}
                      className="w-full px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
                    >
                      {subOptions.map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.code} · {pickText(lang, d.nameAm, d.nameEn)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="flex items-end">
                    <div className="w-full px-3 py-2 rounded-lg border border-[#C5933A]/60 bg-[#F4ECE0] text-[#5C1616] text-[11px] font-medium">
                      {pickText(
                        lang,
                        `ቀጥተኛ ዋና ማስተባበሪያ (${selectedMainMeta?.directDepartmentCode}) — ንዑስ ክፍል የለውም።`,
                        `Standalone main coordinator (${selectedMainMeta?.directDepartmentCode}) — no sub-group.`
                      )}
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  value={formPreferredSkills}
                  onChange={(e) => setFormPreferredSkills(e.target.value)}
                  placeholder="መሳተፍ የሚፈልጉበት / ችሎታ (Desired skills / participation)"
                  className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white sm:col-span-2"
                />
              </div>
            </div>

            {/* Section 7: Covenant Pledge & Signature + Photo */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#5C1616] border-b border-[#DFD2BA] pb-1">
                {pickText(lang, '7. የቃል ኪዳንና የዲስፕሊን ማእቀፍ እና ፎቶ', '7. Covenant & Discipline Pledge + ID Photo')}
              </h4>
              <p className="text-[11px] text-[#6D4422] italic bg-[#F4ECE0] border border-[#DFD2BA] rounded-lg px-3 py-2">
                "ይህ ክፍል አባል መሆን የሚፈልግ ሰው የሰንበት ት/ቤቱን ደንብ ማክበሩን የሚያረጋግጥበት ነው።"
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs items-center">
                <label className="inline-flex items-center gap-2 text-[#3D2314] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formPledgeAccepted}
                    onChange={(e) => setFormPledgeAccepted(e.target.checked)}
                    className="w-4 h-4 accent-[#5C1616]"
                  />
                  <span>{pickText(lang, 'አባሉ የሰንበት ት/ቤቱን ደንብ ለማክበር ተስማምቷል', 'Member agrees to Sunday School rules')}</span>
                </label>
                <input
                  type="text"
                  value={formMemberSignature}
                  onChange={(e) => setFormMemberSignature(e.target.value)}
                  placeholder="የአባሉ ፊርማ / Member Signature (Full Name)"
                  className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-4">
              {formPhotoDataUrl && (
                <div className="relative shrink-0">
                  <img
                    src={formPhotoDataUrl}
                    alt="Preview"
                    className="w-16 h-16 rounded-lg object-cover object-top border border-[#C5933A]"
                  />
                  <button
                    type="button"
                    onClick={() => setFormPhotoDataUrl('')}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#5C1616] text-white flex items-center justify-center cursor-pointer"
                    aria-label="Remove student photo"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              <label className="flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[#C5933A] bg-white text-xs text-[#6D4422] cursor-pointer hover:bg-[#F4ECE0]">
                <ImagePlus className="w-4 h-4 text-[#5C1616] shrink-0" />
                <span>
                  {formPhotoDataUrl
                    ? `Photo ready (~${Math.max(1, Math.round((formPhotoDataUrl.length * 3) / 4 / 1024))} KB) — click to replace`
                    : 'Upload Mandatory Student Photo (≤ 5 MB) *'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleStudentPhotoUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowEnrollModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-[#DFD2BA] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStudent}
                className="px-4 py-2 text-xs font-semibold bg-[#5C1616] disabled:opacity-50 text-white rounded-lg cursor-pointer"
              >
                {savingStudent
                  ? pickText(lang, 'በማስቀመጥ ላይ...', 'Saving...')
                  : editingStudent
                    ? 'Save Changes'
                    : 'Enroll Student'}
              </button>
            </div>
          </form>
        </div>
        );
      })()}

      {/* Full Student Registration Details Modal (All 7 PDF Sections) */}
      {detailStudent && (
        <div
          onClick={() => setDetailStudent(null)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#C5933A] bg-[#FAF6EE] my-4"
          >
            <div className="px-5 py-3.5 bg-[#5C1616] text-[#FAF6EE] flex items-center justify-between gap-4 sticky top-0 z-10">
              <div>
                <h3 className="font-editorial text-lg font-bold">{detailStudent.fullName}</h3>
                <div className="font-mono-tabular text-xs text-[#E8C784]">
                  {detailStudent.idNumber} · {formatDepartmentHierarchyLabel(detailStudent, lang)} · {detailStudent.status.toUpperCase()}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailStudent(null)}
                className="text-[#FAF6EE] hover:text-[#E8C784] cursor-pointer"
                aria-label="Close registration details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              <div className="flex flex-col sm:flex-row gap-5 items-start">
                <div className="shrink-0">
                  {detailStudent.photoDataUrl ? (
                    <button
                      type="button"
                      onClick={() => setInspectedStudent(detailStudent)}
                      className="w-28 h-36 rounded-xl border-2 border-[#C5933A] overflow-hidden bg-[#EFE6D5] cursor-zoom-in block"
                    >
                      <img
                        src={detailStudent.photoDataUrl}
                        alt={detailStudent.fullName}
                        className="w-full h-full object-cover object-top"
                      />
                    </button>
                  ) : (
                    <div className="w-28 h-36 rounded-xl border border-[#DFD2BA] bg-[#EFE6D5] flex items-center justify-center text-[#6D4422]">
                      No Photo
                    </div>
                  )}
                </div>

                <div className="flex-1 w-full space-y-4">
                  {[
                    {
                      title: pickText(lang, '1. የግል መረጃ', '1. Personal Information'),
                      items: [
                        [pickText(lang, 'ሙሉ ሥም', 'Full Name'), detailStudent.fullName],
                        [pickText(lang, 'የአገልግሎት ማዕረግ', 'Service Title'), detailStudent.serviceTitle || '—'],
                        [pickText(lang, 'ጾታ', 'Gender'), detailStudent.gender],
                        [pickText(lang, 'የትውልድ ቀን / ዕድሜ', 'Birth Date / Age'), `${detailStudent.birthDate || '—'} (${detailStudent.age})`],
                        [pickText(lang, 'የትውልድ ቦታ', 'Birth Place'), detailStudent.birthPlace || '—'],
                        [pickText(lang, 'የጋብቻ ሁኔታ', 'Marital Status'), detailStudent.maritalStatus || '—'],
                        [pickText(lang, 'የክርስትና ሥም', 'Baptismal Name'), detailStudent.baptismalName || '—'],
                        [pickText(lang, 'የእናት ስም', "Mother's Name"), detailStudent.motherName || '—'],
                        [pickText(lang, 'የንስሐ አባት ሥም', 'Confessor Name'), detailStudent.confessorName || '—'],
                        [pickText(lang, 'የንስሐ አባት ስልክ', 'Confessor Phone'), detailStudent.confessorPhone || '—'],
                      ],
                    },
                    {
                      title: pickText(lang, '2. አድራሻና የመገኛ መረጃ', '2. Address & Contact'),
                      items: [
                        [pickText(lang, 'ከተማ / ክፍለ ከተማ', 'City / Sub-City'), `${detailStudent.city || '—'} / ${detailStudent.subCity || '—'}`],
                        [pickText(lang, 'ቀበሌ / ሰፈር', 'Kebele / Neighborhood'), `${detailStudent.kebele || '—'} / ${detailStudent.neighborhood || '—'}`],
                        [pickText(lang, 'ስልክ ቁጥር', 'Verified Phone'), detailStudent.phone || '—'],
                        [pickText(lang, 'ኢሜል / የቤት ቁጥር', 'Email / House No.'), `${detailStudent.email || '—'} / ${detailStudent.houseNumber || '—'}`],
                        [
                          pickText(lang, 'የቴሌግራም መለያ', 'Telegram Account'),
                          detailStudent.telegramUsername
                            ? `@${detailStudent.telegramUsername} (${detailStudent.telegramId || '—'})`
                            : detailStudent.telegramId || '—',
                        ],
                      ],
                    },
                    {
                      title: pickText(lang, '3. የአደጋ ጊዜ ተጠሪ', '3. Emergency Contact'),
                      items: [
                        [pickText(lang, 'ሥም', 'Name'), detailStudent.emergencyContactName || '—'],
                        [pickText(lang, 'ዝምድናው', 'Relationship'), detailStudent.emergencyContactRelation || '—'],
                        [pickText(lang, 'ስልክ ቁጥር', 'Phone'), detailStudent.emergencyContactPhone || detailStudent.emergencyContact || '—'],
                      ],
                    },
                    {
                      title: pickText(lang, '4. የትምህርት እና የሙያ መረጃ', '4. Education & Occupation'),
                      items: [
                        [pickText(lang, 'የትምህርት ደረጃ', 'Education Level'), detailStudent.educationLevel || '—'],
                        [pickText(lang, 'የትምህርት መስክ', 'Field of Study'), detailStudent.fieldOfStudy || '—'],
                        [pickText(lang, 'የሥራ ሁኔታ', 'Occupation'), detailStudent.occupation || '—'],
                        [pickText(lang, 'የሥራ ዘርፍ', 'Work Sector'), detailStudent.workSector || '—'],
                      ],
                    },
                    {
                      title: pickText(lang, '5. መንፈሳዊ ሕይወትና የሰ/ት/ቤት ልምድ', '5. Spiritual Life & Experience'),
                      items: [
                        [pickText(lang, 'መንፈሳዊ ትምህርት ደረጃ', 'Spiritual Education'), detailStudent.spiritualEducationLevel || '—'],
                        [pickText(lang, 'የገቡበት ዘመን', 'Year Joined'), detailStudent.yearJoinedEc || '—'],
                        [
                          pickText(lang, 'በሌላ ሰ/ት/ቤት አገልግለዋል?', 'Served Elsewhere?'),
                          detailStudent.servedOtherSundaySchool === 'yes'
                            ? `${pickText(lang, 'አዎ', 'Yes')} — ${detailStudent.previousSundaySchoolInfo || '—'}`
                            : detailStudent.servedOtherSundaySchool === 'no'
                              ? pickText(lang, 'የለም', 'No')
                              : '—',
                        ],
                      ],
                    },
                    {
                      title: pickText(lang, '6. የክፍልና የአገልግሎት ምርጫ', '6. Department & Service Selection'),
                      items: [
                        [pickText(lang, 'ዋና / ንዑስ ክፍል', 'Department Path'), formatDepartmentHierarchyLabel(detailStudent, lang)],
                        [pickText(lang, 'ችሎታ / ፍላጎት', 'Skills & Participation'), detailStudent.preferredSkills || '—'],
                      ],
                    },
                    {
                      title: pickText(lang, '7. የቃል ኪዳን ማእቀፍ እና ሁኔታ', '7. Covenant Pledge & Status'),
                      items: [
                        [
                          pickText(lang, 'ቃል ኪዳን / ፊርማ', 'Pledge / Signature'),
                          detailStudent.pledgeAccepted
                            ? `✅ ${detailStudent.memberSignature || pickText(lang, 'ተስማምቷል', 'Agreed')}`
                            : '—',
                        ],
                        [
                          pickText(lang, 'የተመዘገበበት ቀን', 'Registered Date'),
                          `${formatEthiopianDate(detailStudent.createdAt.slice(0, 10), lang)} (${detailStudent.createdAt.slice(0, 10)})`,
                        ],
                        [
                          pickText(lang, 'ሁኔታ / ያጸደቀው', 'Status / Approved By'),
                          detailStudent.approvedBy
                            ? `${detailStudent.status.toUpperCase()} · ${detailStudent.approvedBy}`
                            : detailStudent.status.toUpperCase(),
                        ],
                      ],
                    },
                  ].map((section) => (
                    <div key={section.title} className="space-y-1.5">
                      <div className="text-[11px] font-bold text-[#5C1616] border-b border-[#DFD2BA] pb-0.5">
                        {section.title}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {section.items.map(([label, val]) => (
                          <div key={label} className="p-2 rounded-lg border border-[#DFD2BA] bg-white">
                            <div className="text-[10px] text-[#6D4422] font-semibold">{label}</div>
                            <div className="text-xs font-semibold text-[#3D2314] mt-0.5 break-words">{val}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {detailStudent.editStatus === 'pending' && detailStudent.pendingEdits && (
                <div className="p-3 rounded-lg border border-[#C5933A] bg-[#F4ECE0] space-y-1.5">
                  <div className="font-bold text-[#5C1616]">
                    {pickText(lang, 'በመጠባበቅ ላይ ያሉ የማስተካከያ ጥያቄዎች', 'Pending Self-Edit Values')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Object.entries(detailStudent.pendingEdits).map(([k, v]) => (
                      <div key={k} className="text-[11px]">
                        <span className="font-semibold text-[#6D4422]">{k}:</span>{' '}
                        <span className="text-[#3D2314]">{k === 'photoDataUrl' ? '(New Photo Uploaded)' : String(v)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#DFD2BA]">
                {(user.role === 'admin' || user.role === 'super_admin') && (
                  <>
                    {detailStudent.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await handleStudentDecision(detailStudent.id, 'approved');
                          setDetailStudent(null);
                        }}
                        className="inline-flex items-center gap-1 px-3.5 py-2 bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {pickText(lang, 'አጽድቅ', 'Approve')}
                      </button>
                    )}
                    {detailStudent.status === 'pending' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await handleStudentDecision(detailStudent.id, 'rejected');
                          setDetailStudent(null);
                        }}
                        className="px-3.5 py-2 border border-[#DFD2BA] bg-white font-semibold rounded-lg cursor-pointer"
                      >
                        {pickText(lang, 'ውድቅ አድርግ', 'Reject')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailStudent;
                        setDetailStudent(null);
                        openEditModal(target);
                      }}
                      className="px-3.5 py-2 border border-[#C5933A] text-[#5C1616] font-semibold rounded-lg cursor-pointer"
                    >
                      {pickText(lang, 'አስተካክል', 'Edit')}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setDetailStudent(null)}
                  className="px-4 py-2 bg-[#5C1616] text-white font-semibold rounded-lg cursor-pointer"
                >
                  {pickText(lang, 'ዝጋ', 'Close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ID Card Front & Back Modal (Opens when clicking any approved student row or QR button) */}
      {cardPreviewStudent && (
        <div
          onClick={() => setCardPreviewStudent(null)}
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-2xl border border-[#C5933A] bg-[#FAF6EE] overflow-hidden my-8"
          >
            <div className="px-5 py-3.5 bg-[#5C1616] text-[#FAF6EE] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-lg font-bold">{cardPreviewStudent.fullName}</h3>
                <div className="font-mono-tabular text-xs text-[#E8C784]">
                  {cardPreviewStudent.idNumber} · {pickText(lang, 'ያጸደቀው', 'Approved By')}:{' '}
                  {cardPreviewStudent.approvedBy || 'Admin'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    flushSync(() => {
                      setSelectedCardStudentId(cardPreviewStudent.id);
                      setPrintScope('selected-one');
                      setPrintSideMode('both-on-one-page');
                    });
                    window.print();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#C5933A] hover:bg-[#b2812e] text-[#3D2314] rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'አትም / PDF (ፊት እና ኋላ)', 'Print / PDF (Both Sides)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCardPreviewStudent(null)}
                  className="text-[#FAF6EE] hover:text-[#E8C784] cursor-pointer"
                  aria-label="Close ID card preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5">
              <DigitalIdCard student={cardPreviewStudent} lang={lang} mode="both" />

              <div className="rounded-xl border border-[#DFD2BA] bg-[#F4ECE0] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#3D2314]">
                      Server-Rendered PNG ID Card (Ethiopic + DejaVuSans Fonts)
                    </div>
                    <div className="text-[11px] text-[#6D4422]">
                      Crisp 1012px PNG output ready for Telegram delivery or single-card download
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['front', 'back', 'combined'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        disabled={pngLoading}
                        onClick={() => handleGeneratePngPreview(side, cardPreviewStudent.id)}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#5C1616] hover:bg-[#430E0E] text-[#FAF6EE] rounded-lg cursor-pointer capitalize"
                      >
                        Render {side} PNG
                      </button>
                    ))}
                  </div>
                </div>
                {pngPreviewUrl && (
                  <div className="space-y-2 pt-2">
                    <img
                      src={pngPreviewUrl}
                      alt="Rendered PNG ID Card"
                      className="w-full max-w-xl rounded-lg border border-[#C5933A]"
                    />
                    <a
                      href={pngPreviewUrl}
                      download={`${cardPreviewStudent.idNumber}.png`}
                      className="inline-block px-3 py-1.5 text-xs font-semibold text-[#5C1616] border border-[#C5933A] rounded-lg hover:bg-[#FAF6EE]"
                    >
                      Download PNG File
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Student Photo Lightbox */}
      {inspectedStudent && inspectedStudent.photoDataUrl && (
        <div
          onClick={() => setInspectedStudent(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#C5933A] bg-[#FAF6EE] overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#DFD2BA] bg-[#F4ECE0]">
              <div>
                <div className="font-bold text-sm text-[#3D2314]">{inspectedStudent.fullName}</div>
                <div className="font-mono-tabular text-xs text-[#5C1616]">
                  {inspectedStudent.idNumber} · {inspectedStudent.department}
                </div>
              </div>
              <button type="button" onClick={() => setInspectedStudent(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-[#5C1616]" />
              </button>
            </div>
            <div className="p-4 bg-[#2B170D] flex justify-center">
              <img
                src={inspectedStudent.photoDataUrl}
                alt={inspectedStudent.fullName}
                className="max-h-[65vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
      {attendancePopup && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] print:hidden">
          <div
            className={`rounded-2xl border-2 p-4 shadow-2xl flex items-start gap-3 ${
              attendancePopup.status === 'present'
                ? 'bg-emerald-950 border-emerald-400 text-white'
                : attendancePopup.status === 'already'
                  ? 'bg-amber-950 border-amber-400 text-white'
                  : 'bg-[#430E0E] border-red-400 text-white'
            }`}
          >
            {attendancePopup.photoDataUrl ? (
              <img
                src={attendancePopup.photoDataUrl}
                alt={attendancePopup.studentName || 'Student'}
                className="w-12 h-12 rounded-xl object-cover object-top border border-white/40 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                {attendancePopup.status === 'present' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-300" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-300" />
                )}
              </div>
            )}

            <div className="flex-1 min-w-0 space-y-0.5 text-xs">
              <div className="font-bold text-sm">{attendancePopup.message}</div>
              {attendancePopup.studentName && (
                <div className="font-semibold text-white/95 truncate">{attendancePopup.studentName}</div>
              )}
              {(attendancePopup.idNumber || attendancePopup.department) && (
                <div className="font-mono-tabular text-[11px] text-white/80">
                  {attendancePopup.idNumber} {attendancePopup.department ? `· ${attendancePopup.department}` : ''}
                </div>
              )}
              {attendancePopup.date && (
                <div className="text-[11px] text-white/75">
                  {formatEthiopianDate(attendancePopup.date, lang)} ({attendancePopup.date})
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => showAttendanceFeedback(null)}
              className="p-1 text-white/70 hover:text-white cursor-pointer"
              aria-label="Close attendance popup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>

    {/* Dedicated Print-to-PDF A4 Sheet Layer (1 Student Front+Back on 1 Page, or 2-Up Single-Side) */}
    <div className="hidden print:block bg-white text-[#3D2314]">
      {printSheets.map((sheet) => (
        <div
          key={`print-${sheet.pageNumber}-${sheet.side}`}
          className="print-sheet-page w-full max-w-[185mm] mx-auto py-2 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#DFD2BA] pb-1.5 text-[10px] text-[#6D4422]">
            <span className="font-semibold text-[#5C1616]">
              Bete Abreham Sunday School · Dessie Cathedral (Official Member ID Print)
            </span>
            <span className="font-mono-tabular uppercase">
              Page {sheet.pageNumber} ·{' '}
              {sheet.side === 'both'
                ? `${sheet.students[0]?.idNumber || ''} · Front & Back`
                : `${sheet.side} Side (${sheet.students.length} student${sheet.students.length > 1 ? 's' : ''})`}
            </span>
          </div>

          {sheet.side === 'both' && sheet.students[0] ? (
            <div className="max-w-[138mm] mx-auto space-y-4">
              <div>
                <div className="text-[10px] font-semibold text-[#6D4422] mb-1 uppercase">
                  Front Side / የፊት ገጽ
                </div>
                <DigitalIdCard student={sheet.students[0]} lang={lang} mode="front-only" compact />
              </div>
              <div className="border-t border-dashed border-[#C5933A]/70 pt-3">
                <div className="text-[10px] font-semibold text-[#6D4422] mb-1 uppercase">
                  Back Side (QR) / የኋላ ገጽ
                </div>
                <DigitalIdCard student={sheet.students[0]} lang={lang} mode="back-only" compact />
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {sheet.students.map((st) => (
                <div key={st.id} className="max-w-[140mm] mx-auto">
                  <DigitalIdCard
                    student={st}
                    lang={lang}
                    mode={sheet.side === 'front' ? 'front-only' : 'back-only'}
                    compact
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
    </>
  );
}
