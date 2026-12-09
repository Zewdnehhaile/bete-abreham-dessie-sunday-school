import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Check,
  CreditCard,
  Eye,
  EyeOff,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Plus,
  Printer,
  QrCode,
  Radio,
  RefreshCw,
  Settings,
  Trash2,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { signInWithPopup, signOut } from 'firebase/auth';
import {
  AdminUser,
  AlumniMemory,
  AttendanceRecord,
  BroadcastLog,
  DepartmentCode,
  DEPARTMENTS,
  Language,
  LessonItem,
  PublicSiteConfig,
  StudentRecord,
  SupportTicket,
} from '../../shared/types';
import { AdminSettingsTabs } from '../components/AdminSettingsTabs';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { QrScannerBox } from '../components/QrScannerBox';
import {
  apiFetch,
  compressImageFileToDataUrl,
  fetchAuthenticatedBlobUrl,
  setAuthToken,
  subscribeSse,
} from '../lib/api';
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
  const [username, setUsername] = useState('Zewdneh');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [bootstrapTelegramId, setBootstrapTelegramId] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Workspace data
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastLog[]>([]);
  const [alumni, setAlumni] = useState<AlumniMemory[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [siteConfig, setSiteConfig] = useState<PublicSiteConfig | null>(null);

  // Member filters & modal
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [inspectedStudent, setInspectedStudent] = useState<StudentRecord | null>(null);
  const [showEnrollModal, setShowEnrollModal] = useState(false);

  // Enroll / Edit form state
  const [formFullName, setFormFullName] = useState('');
  const [formBaptismalName, setFormBaptismalName] = useState('');
  const [formGender, setFormGender] = useState<'Male' | 'Female'>('Male');
  const [formAge, setFormAge] = useState(18);
  const [formEducation, setFormEducation] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formDept, setFormDept] = useState<DepartmentCode>('EDU');
  const [formOccupation, setFormOccupation] = useState('');
  const [formEmergency, setFormEmergency] = useState('');
  const [formTelegramId, setFormTelegramId] = useState('');
  const [formPhotoDataUrl, setFormPhotoDataUrl] = useState('');

  // ID Card Studio & 2-Up PDF Print Studio state
  const [selectedCardStudentId, setSelectedCardStudentId] = useState<string>('');
  const [idCardSearch, setIdCardSearch] = useState('');
  const [idCardStatusFilter, setIdCardStatusFilter] = useState<'ALL' | 'approved' | 'pending'>('ALL');
  const [selectedPrintIds, setSelectedPrintIds] = useState<string[]>([]);
  const [printScope, setPrintScope] = useState<'selected-one' | 'batch'>('batch');
  const [printSideMode, setPrintSideMode] = useState<'front-only' | 'back-only' | 'front-then-back'>('front-only');
  const [pngPreviewUrl, setPngPreviewUrl] = useState<string | null>(null);
  const [pngLoading, setPngLoading] = useState(false);

  // Attendance state
  const [manualIdInput, setManualIdInput] = useState('');
  const [sessionLabel, setSessionLabel] = useState('Sunday Assembly');
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Lesson form state
  const [lessonDept, setLessonDept] = useState<DepartmentCode>('EDU');
  const [lessonTitleAm, setLessonTitleAm] = useState('');
  const [lessonTitleEn, setLessonTitleEn] = useState('');
  const [lessonSummaryEn, setLessonSummaryEn] = useState('');
  const [lessonContent, setLessonContent] = useState('');

  // Ticket reply state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Broadcast form state
  const [broadcastTarget, setBroadcastTarget] = useState<DepartmentCode | 'ALL'>('ALL');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastSending, setBroadcastSending] = useState(false);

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
        if (list.length > 0) {
          setSelectedCardStudentId((prev) =>
            prev && list.some((s) => s.id === prev) ? prev : list[0].id
          );
        }
      }),
      apiFetch<{ records: AttendanceRecord[] }>('/api/admin/attendance').then((r) => setAttendance(r.records || [])),
      apiFetch<{ lessons: LessonItem[] }>('/api/admin/lessons').then((r) => setLessons(r.lessons || [])),
      apiFetch<{ tickets: SupportTicket[] }>('/api/admin/tickets').then((r) => setTickets(r.tickets || [])),
    ];

    if (currentUser.role === 'admin' || currentUser.role === 'super_admin') {
      promises.push(
        apiFetch<{ broadcasts: BroadcastLog[] }>('/api/admin/broadcasts').then((r) =>
          setBroadcasts(r.broadcasts || [])
        )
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
        const [statusRes, meRes] = await Promise.all([
          apiFetch<{ needsBootstrap: boolean }>('/api/auth/admin/status'),
          apiFetch<{ user: SessionUser }>('/api/auth/me').catch(() => null),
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

  // Real-time instant sync (SSE stream + focus/visibility + gentle fallback refresh)
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeSse('/api/admin/stream', ({ topic }) => {
      if (topic !== 'connected') {
        void loadWorkspaceData(user);
      }
    });

    const onVisible = () => {
      if (document.visibilityState === 'visible' && !showEnrollModal) {
        void loadWorkspaceData(user);
      }
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !showEnrollModal) {
        void loadWorkspaceData(user);
      }
    }, 10_000);

    return () => {
      unsubscribe();
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  }, [user, showEnrollModal, loadWorkspaceData]);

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
      const msg = (err as Error).message || 'Google sign-in failed.';
      if (msg.includes('popup-closed-by-user')) {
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

  const selectedCardStudent = students.find((s) => s.id === selectedCardStudentId) || students[0] || null;

  const filteredCardStudents = useMemo(() => {
    return students.filter((s) => {
      if (idCardStatusFilter !== 'ALL' && s.status !== idCardStatusFilter) return false;
      if (idCardSearch.trim()) {
        const q = idCardSearch.toLowerCase();
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.idNumber.toLowerCase().includes(q) ||
          s.department.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, idCardSearch, idCardStatusFilter]);

  const printTargetStudents = useMemo(() => {
    if (printScope === 'selected-one') {
      return selectedCardStudent ? [selectedCardStudent] : [];
    }
    if (selectedPrintIds.length > 0) {
      return students.filter((s) => selectedPrintIds.includes(s.id));
    }
    return filteredCardStudents;
  }, [printScope, selectedCardStudent, selectedPrintIds, students, filteredCardStudents]);

  // Build print pages strictly matching: 1 side per page, max 2 students per PDF page
  const printSheets = useMemo(() => {
    const pages: Array<{ pageNumber: number; side: 'front' | 'back'; students: StudentRecord[] }> = [];
    if (printScope === 'selected-one' && printTargetStudents.length === 1) {
      const target = printTargetStudents[0];
      if (printSideMode === 'front-only' || printSideMode === 'front-then-back') {
        pages.push({ pageNumber: pages.length + 1, side: 'front', students: [target] });
      }
      if (printSideMode === 'back-only' || printSideMode === 'front-then-back') {
        pages.push({ pageNumber: pages.length + 1, side: 'back', students: [target] });
      }
      return pages;
    }

    for (let i = 0; i < printTargetStudents.length; i += 2) {
      const pair = printTargetStudents.slice(i, i + 2);
      if (printSideMode === 'front-only') {
        pages.push({ pageNumber: pages.length + 1, side: 'front', students: pair });
      } else if (printSideMode === 'back-only') {
        pages.push({ pageNumber: pages.length + 1, side: 'back', students: pair });
      } else {
        pages.push({ pageNumber: pages.length + 1, side: 'front', students: pair });
        pages.push({ pageNumber: pages.length + 1, side: 'back', students: pair });
      }
    }
    return pages;
  }, [printTargetStudents, printScope, printSideMode]);

  const openEnrollModal = () => {
    setEditingStudent(null);
    setFormFullName('');
    setFormBaptismalName('');
    setFormGender('Male');
    setFormAge(18);
    setFormEducation('');
    setFormPhone('');
    setFormDept(user?.departments[0] || 'EDU');
    setFormOccupation('');
    setFormEmergency('');
    setFormTelegramId('');
    setFormPhotoDataUrl('');
    setShowEnrollModal(true);
  };

  const openEditModal = (s: StudentRecord) => {
    setEditingStudent(s);
    setFormFullName(s.fullName);
    setFormBaptismalName(s.baptismalName);
    setFormGender(s.gender);
    setFormAge(s.age);
    setFormEducation(s.educationLevel);
    setFormPhone(s.phone);
    setFormDept(s.department);
    setFormOccupation(s.occupation);
    setFormEmergency(s.emergencyContact);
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
    try {
      const payload = {
        fullName: formFullName,
        baptismalName: formBaptismalName,
        gender: formGender,
        age: formAge,
        educationLevel: formEducation,
        phone: formPhone,
        department: formDept,
        occupation: formOccupation,
        emergencyContact: formEmergency,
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

  const handleGeneratePngPreview = async (side: 'front' | 'back' | 'combined') => {
    if (!selectedCardStudentId) return;
    setPngLoading(true);
    try {
      if (pngPreviewUrl) URL.revokeObjectURL(pngPreviewUrl);
      const url = await fetchAuthenticatedBlobUrl(`/api/admin/id-card/${selectedCardStudentId}?side=${side}`);
      setPngPreviewUrl(url);
    } catch (err) {
      setStatusBanner((err as Error).message);
    } finally {
      setPngLoading(false);
    }
  };

  const handleCheckIn = async (payload: { qrPayload?: string; idNumber?: string; method: 'qr' | 'manual' }) => {
    try {
      const res = await apiFetch<{ record: AttendanceRecord; student: StudentRecord }>(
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
      setStatusBanner(`Checked in ${res.student.fullName} (${res.student.idNumber}) · ${res.record.sessionLabel}`);
      setManualIdInput('');
      if (user) await loadWorkspaceData(user);
    } catch (err) {
      setStatusBanner((err as Error).message);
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
    if (!replyText.trim()) return;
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
                  'በSuper Admin አስቀድሞ የተመዘገበ የሰራተኛ Google ኢሜይል ብቻ መግባት ይችላል።',
                  'Only pre-created staff accounts with a linked Google email can sign in.'
                )}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; labelAm: string; labelEn: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'overview', labelAm: 'ማጠቃለያ', labelEn: 'Overview', icon: <LayoutDashboard className="w-4 h-4" />, visible: true },
    { id: 'members', labelAm: 'አባላት እና ማጽደቂያ', labelEn: 'Members & Approvals', icon: <Users className="w-4 h-4" />, visible: true },
    { id: 'idcards', labelAm: 'የመታወቂያ ስቱዲዮ', labelEn: 'ID Card Studio', icon: <CreditCard className="w-4 h-4" />, visible: true },
    { id: 'attendance', labelAm: 'የመገኘት መቃኛ', labelEn: 'Attendance Scanner', icon: <QrCode className="w-4 h-4" />, visible: true },
    { id: 'lessons', labelAm: 'ትምህርቶች እና መርሐ ግብር', labelEn: 'Lessons & Schedules', icon: <BookOpen className="w-4 h-4" />, visible: true },
    { id: 'tickets', labelAm: 'ፈቃድ እና ጥያቄዎች', labelEn: 'Support & Leave Desk', icon: <MessageSquare className="w-4 h-4" />, visible: true },
    {
      id: 'broadcasts',
      labelAm: 'ማስታወቂያ መላኪያ',
      labelEn: 'Broadcast Center',
      icon: <Radio className="w-4 h-4" />,
      visible: user.role === 'admin' || user.role === 'super_admin',
    },
    {
      id: 'settings',
      labelAm: 'ኢዮቤልዩ እና አስተዳዳሪዎች',
      labelEn: 'Website & Super Admin',
      icon: <Settings className="w-4 h-4" />,
      visible: user.role === 'super_admin',
    },
  ];

  return (
    <>
    <div className="min-h-screen bg-[#FAF6EE] text-[#3D2314] flex flex-col lg:flex-row print:hidden">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[#DFD2BA] bg-[#F4ECE0] flex flex-col">
        <div className="p-5 border-b border-[#DFD2BA] flex items-center gap-3">
          <img
            src="/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg"
            alt="Crest"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-full border border-[#C5933A] object-cover shrink-0"
          />
          <div className="min-w-0">
            <div className="font-editorial font-bold text-sm text-[#5C1616] truncate">ቤተ አብርሃም አስተዳደር</div>
            <div className="text-[11px] text-[#6D4422] truncate">
              {user.fullName} · {user.role}
            </div>
          </div>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto flex-1">
          {navItems
            .filter((i) => i.visible)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-[#5C1616] text-[#FAF6EE]'
                    : 'text-[#6D4422] hover:bg-[#FAF6EE] hover:text-[#3D2314]'
                }`}
              >
                {item.icon}
                <span>{pickText(lang, item.labelAm, item.labelEn)}</span>
              </button>
            ))}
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

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-6 border-b border-[#DFD2BA] bg-[#FAF6EE] flex items-center justify-between gap-4">
          <div className="text-xs text-[#6D4422] font-medium truncate">
            Management Suite / {navItems.find((i) => i.id === activeTab)?.labelEn}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadWorkspaceData(user)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#5C1616] border border-[#C5933A] hover:bg-[#F2EADB] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              title={pickText(lang, 'አሁን አዘምን', 'Refresh Now')}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{pickText(lang, 'አዘምን', 'Sync')}</span>
            </button>
            {(user.role === 'admin' || user.role === 'super_admin') && (
              <button
                type="button"
                onClick={openEnrollModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#FAF6EE] bg-[#5C1616] hover:bg-[#430E0E] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{pickText(lang, 'አዲስ ተማሪ መዝግብ', 'Enroll Student')}</span>
              </button>
            )}
          </div>
        </header>

        {statusBanner && (
          <div className="mx-6 mt-4 px-4 py-2.5 rounded-lg border border-[#C5933A] bg-[#F4ECE0] text-xs text-[#3D2314] flex items-center justify-between gap-4">
            <span>{statusBanner}</span>
            <button type="button" onClick={() => setStatusBanner(null)} className="text-[#5C1616] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="p-6 flex-1 space-y-6">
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
                        <tr key={s.id} className="hover:bg-[#F4ECE0]/50">
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2.5">
                              {s.photoDataUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setInspectedStudent(s)}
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
                            <div className="font-semibold text-[#3D2314]">{s.fullName}</div>
                            <div className="text-[11px] text-[#6D4422]">{s.baptismalName || '—'}</div>
                            {s.editStatus === 'pending' && s.pendingEdits && (
                              <div className="mt-1 p-2 rounded bg-[#C5933A]/15 border border-[#C5933A]/50 text-[11px] space-y-1">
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
                          <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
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

          {/* ID CARD STUDIO */}
          {activeTab === 'idcards' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 4 cols: Searchable Registered Student List + Checkboxes */}
              <div className="lg:col-span-4 rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-sm text-[#3D2314]">
                    {pickText(lang, 'የተመዘገቡ ተማሪዎች ዝርዝር', 'Registered Students')} ({filteredCardStudents.length})
                  </h3>
                </div>

                <input
                  type="text"
                  value={idCardSearch}
                  onChange={(e) => setIdCardSearch(e.target.value)}
                  placeholder={pickText(lang, 'በስም ወይም መለያ ፈልግ...', 'Search name or ID...')}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                />

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {(['ALL', 'approved', 'pending'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setIdCardStatusFilter(st)}
                      className={`px-2.5 py-1 rounded border cursor-pointer capitalize ${
                        idCardStatusFilter === st
                          ? 'bg-[#5C1616] text-white border-[#5C1616]'
                          : 'bg-white text-[#6D4422] border-[#DFD2BA]'
                      }`}
                    >
                      {st === 'ALL' ? pickText(lang, 'ሁሉም', 'All') : st}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSelectedPrintIds(filteredCardStudents.map((s) => s.id))}
                    className="ml-auto text-[#5C1616] hover:underline cursor-pointer"
                  >
                    {pickText(lang, 'ሁሉንም ምረጥ', 'Select All')}
                  </button>
                  {selectedPrintIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedPrintIds([])}
                      className="text-[#6D4422] hover:underline cursor-pointer"
                    >
                      {pickText(lang, 'አጽዳ', 'Clear')}
                    </button>
                  )}
                </div>

                {filteredCardStudents.length === 0 ? (
                  <p className="text-xs text-[#6D4422] py-4 text-center">No matching students available.</p>
                ) : (
                  <div className="space-y-1.5 max-h-[32rem] overflow-y-auto pr-1">
                    {filteredCardStudents.map((s) => {
                      const isChecked = selectedPrintIds.includes(s.id);
                      const isActive = selectedCardStudent?.id === s.id;
                      return (
                        <div
                          key={s.id}
                          className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs border transition-colors ${
                            isActive
                              ? 'bg-[#5C1616] text-white border-[#5C1616]'
                              : 'bg-white text-[#3D2314] border-[#DFD2BA] hover:bg-[#F4ECE0]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              setSelectedPrintIds((prev) =>
                                prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                              )
                            }
                            aria-label={`Select ${s.fullName} for PDF batch`}
                            className="w-3.5 h-3.5 accent-[#C5933A] cursor-pointer shrink-0"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCardStudentId(s.id);
                              setPngPreviewUrl(null);
                            }}
                            className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                          >
                            {s.photoDataUrl ? (
                              <img
                                src={s.photoDataUrl}
                                alt={s.fullName}
                                className="w-8 h-8 rounded object-cover object-top border border-[#C5933A]/60 shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded bg-[#EFE6D5] shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold truncate">{s.fullName}</div>
                              <div className="font-mono-tabular text-[11px] opacity-85 truncate">
                                {s.idNumber} · {s.status}
                                {s.approvedBy ? ` · ${s.approvedBy}` : ''}
                              </div>
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right 8 cols: Both-Sides View + 1-by-1 & 2-Students-Per-Page PDF Print Studio */}
              <div className="lg:col-span-8 space-y-5">
                {selectedCardStudent && (
                  <>
                    <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-4">
                      <DigitalIdCard student={selectedCardStudent} lang={lang} mode="both" />
                    </div>

                    {/* PDF & Print Controls: 1-by-1 OR All Registered (2 students per PDF page, 1 side per sheet) */}
                    <div className="rounded-xl border border-[#C5933A] bg-[#F4ECE0] p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DFD2BA] pb-3">
                        <div>
                          <div className="text-sm font-bold text-[#3D2314]">
                            {pickText(
                              lang,
                              'የመታወቂያ ህትመት እና PDF (በአንድ ገጽ 2 ተማሪዎች · 1 ገጽ ብቻ)',
                              'ID Card Print & PDF Studio (2 Students / Page · 1 Side / Sheet)'
                            )}
                          </div>
                          <div className="text-[11px] text-[#6D4422]">
                            {pickText(
                              lang,
                              `${printTargetStudents.length} ተማሪ(ዎች) → ${printSheets.length} A4 ገጽ(ዎች)`,
                              `${printTargetStudents.length} student(s) ready → ${printSheets.length} A4 PDF page(s)`
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={printSheets.length === 0}
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#5C1616] hover:bg-[#430E0E] disabled:opacity-50 text-[#FAF6EE] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Printer className="w-4 h-4" />
                          <span>{pickText(lang, 'አትም / PDF አውርድ', 'Print / Save PDF')}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="space-y-1.5">
                          <span className="font-semibold text-[#3D2314] block">
                            {pickText(lang, 'የህትመት ምርጫ (Scope)', 'Who to Print')}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPrintScope('selected-one')}
                              className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                                printScope === 'selected-one'
                                  ? 'bg-[#5C1616] text-white border-[#5C1616]'
                                  : 'bg-white text-[#3D2314] border-[#DFD2BA]'
                              }`}
                            >
                              {pickText(lang, '1 በ1 (የተመረጠው ተማሪ)', 'One by One (Selected)')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPrintScope('batch')}
                              className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                                printScope === 'batch'
                                  ? 'bg-[#5C1616] text-white border-[#5C1616]'
                                  : 'bg-white text-[#3D2314] border-[#DFD2BA]'
                              }`}
                            >
                              {selectedPrintIds.length > 0
                                ? pickText(
                                    lang,
                                    `የተመረጡት (${selectedPrintIds.length})`,
                                    `Checked Students (${selectedPrintIds.length})`
                                  )
                                : pickText(
                                    lang,
                                    `ሁሉም የተመዘገቡ (${filteredCardStudents.length})`,
                                    `All Listed (${filteredCardStudents.length})`
                                  )}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <span className="font-semibold text-[#3D2314] block">
                            {pickText(lang, 'በአንድ ገጽ ላይ (One Side per Sheet)', 'Sheet Side Layout')}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                ['front-only', pickText(lang, 'ፊት ብቻ (2/ገጽ)', 'Front Only (2/page)')],
                                ['back-only', pickText(lang, 'ኋላ ብቻ (2/ገጽ)', 'Back Only (2/page)')],
                                ['front-then-back', pickText(lang, 'ፊት እና ኋላ ገጾች', 'Front + Back Sheets')],
                              ] as const
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setPrintSideMode(val)}
                                className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                                  printSideMode === val
                                    ? 'bg-[#5C1616] text-white border-[#5C1616]'
                                    : 'bg-white text-[#3D2314] border-[#DFD2BA]'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Sheet layout summary preview */}
                      {printSheets.length > 0 && (
                        <div className="pt-2 border-t border-[#DFD2BA] space-y-2">
                          <div className="text-[11px] font-medium text-[#6D4422]">
                            {pickText(
                              lang,
                              'የPDF ገጽ ቅድመ-እይታ (እያንዳንዱ ገጽ 1 ጎን እና እስከ 2 ተማሪዎች)',
                              'PDF Page Layout Preview (1 side per page, up to 2 students per page)'
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
                            {printSheets.map((sheet) => (
                              <div
                                key={`${sheet.pageNumber}-${sheet.side}`}
                                className="rounded-lg border border-[#C5933A]/60 bg-white p-3 space-y-1.5 text-xs"
                              >
                                <div className="flex items-center justify-between font-mono-tabular text-[11px] text-[#5C1616] font-semibold">
                                  <span>Page {sheet.pageNumber}</span>
                                  <span className="uppercase">{sheet.side} side</span>
                                </div>
                                {sheet.students.map((st) => (
                                  <div
                                    key={st.id}
                                    className="px-2 py-1 rounded bg-[#FAF6EE] border border-[#DFD2BA] flex items-center justify-between gap-2 text-[11px]"
                                  >
                                    <span className="font-semibold truncate">{st.fullName}</span>
                                    <span className="font-mono-tabular text-[#6D4422] shrink-0">
                                      {st.idNumber}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Server-Rendered PNG Export */}
                    <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-3">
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
                              onClick={() => handleGeneratePngPreview(side)}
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
                            download={`${selectedCardStudent.idNumber}.png`}
                            className="inline-block px-3 py-1.5 text-xs font-semibold text-[#5C1616] border border-[#C5933A] rounded-lg hover:bg-[#F4ECE0]"
                          >
                            Download PNG File
                          </a>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ATTENDANCE SCANNER */}
          {activeTab === 'attendance' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Date</label>
                      <input
                        type="date"
                        value={attendanceDate}
                        onChange={(e) => setAttendanceDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-tabular rounded border border-[#DFD2BA] bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Session</label>
                      <input
                        type="text"
                        value={sessionLabel}
                        onChange={(e) => setSessionLabel(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-[#DFD2BA] bg-white"
                      />
                    </div>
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
                />
              </div>

              <div className="lg:col-span-7 rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DFD2BA] bg-[#F4ECE0] text-[#6D4422]">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">ID Number</th>
                      <th className="py-2.5 px-3">Student</th>
                      <th className="py-2.5 px-3">Dept</th>
                      <th className="py-2.5 px-3">Session / Method</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFD2BA]">
                    {attendance.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[#6D4422]">
                          No attendance check-ins recorded yet.
                        </td>
                      </tr>
                    ) : (
                      attendance.map((a) => (
                        <tr key={a.id}>
                          <td className="py-2 px-3 font-mono-tabular">{a.date}</td>
                          <td className="py-2 px-3 font-mono-tabular font-semibold text-[#5C1616]">{a.idNumber}</td>
                          <td className="py-2 px-3">{a.studentName}</td>
                          <td className="py-2 px-3 font-mono-tabular">{a.department}</td>
                          <td className="py-2 px-3">
                            {a.sessionLabel} · {a.method.toUpperCase()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* LESSONS */}
          {activeTab === 'lessons' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleCreateLesson}
                className="lg:col-span-5 rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5 space-y-3"
              >
                <h3 className="font-semibold text-sm text-[#3D2314]">Publish Department Lesson</h3>
                <select
                  value={lessonDept}
                  onChange={(e) => setLessonDept(e.target.value as DepartmentCode)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                >
                  {DEPARTMENTS.filter((d) => user.role !== 'teacher' || user.departments.includes(d.code)).map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.code} · {d.nameEn}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={lessonTitleAm}
                  onChange={(e) => setLessonTitleAm(e.target.value)}
                  placeholder="Lesson Title (Amharic)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                />
                <input
                  type="text"
                  required
                  value={lessonTitleEn}
                  onChange={(e) => setLessonTitleEn(e.target.value)}
                  placeholder="Lesson Title (English) *"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                />
                <input
                  type="text"
                  value={lessonSummaryEn}
                  onChange={(e) => setLessonSummaryEn(e.target.value)}
                  placeholder="Summary / Key Scripture"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                />
                <textarea
                  rows={4}
                  value={lessonContent}
                  onChange={(e) => setLessonContent(e.target.value)}
                  placeholder="Lesson notes or resource URL..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                />
                <button
                  type="submit"
                  className="w-full py-2 text-xs font-semibold bg-[#5C1616] text-white rounded-lg cursor-pointer"
                >
                  Publish Lesson
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {lessons.length === 0 ? (
                  <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-8 text-center text-xs text-[#6D4422]">
                    No department lessons published yet.
                  </div>
                ) : (
                  lessons.map((l) => (
                    <div
                      key={l.id}
                      className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-mono-tabular font-semibold text-[#5C1616]">
                          {l.department} · {l.createdBy}
                        </div>
                        <h4 className="font-semibold text-sm text-[#3D2314]">
                          {l.titleAm} / {l.titleEn}
                        </h4>
                        <p className="text-xs text-[#6D4422]">{l.summaryEn}</p>
                        <p className="text-xs text-[#3D2314] whitespace-pre-wrap">{l.contentUrlOrBody}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/lessons/${l.id}`, { method: 'DELETE' });
                          if (user) await loadWorkspaceData(user);
                        }}
                        className="p-1.5 text-[#5C1616] hover:bg-[#5C1616]/10 rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* SUPPORT & LEAVE DESK */}
          {activeTab === 'tickets' && (
            <div className="space-y-3">
              {tickets.length === 0 ? (
                <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-8 text-center text-xs text-[#6D4422]">
                  No support inquiries or leave requests yet.
                </div>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-semibold text-[#3D2314]">
                        {t.studentName} · <span className="font-mono-tabular text-[#5C1616]">{t.department}</span> ·{' '}
                        {t.type.toUpperCase()}
                      </div>
                      <span className="uppercase font-semibold text-[#5C1616]">{t.status}</span>
                    </div>
                    <p className="text-sm text-[#3D2314]">{t.message}</p>
                    {t.adminReply && (
                      <div className="p-3 rounded-lg bg-[#F4ECE0] text-xs text-[#6D4422]">
                        Reply ({t.repliedBy}): {t.adminReply}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={replyDrafts[t.id] || ''}
                        onChange={(e) => setReplyDrafts((p) => ({ ...p, [t.id]: e.target.value }))}
                        placeholder="Write reply (delivered via Telegram if linked)..."
                        className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#DFD2BA] bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleReplyTicket(t.id)}
                        className="px-4 py-2 text-xs font-semibold bg-[#5C1616] text-white rounded-lg cursor-pointer"
                      >
                        Send Reply
                      </button>
                    </div>
                  </div>
                ))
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
                  Send Telegram Announcement (Backend Proxy)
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
                  className="w-full py-2.5 text-xs font-semibold bg-[#5C1616] text-white rounded-lg cursor-pointer"
                >
                  {broadcastSending ? 'Sending...' : 'Send Broadcast'}
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {broadcasts.length === 0 ? (
                  <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-8 text-center text-xs text-[#6D4422]">
                    No broadcasts sent yet.
                  </div>
                ) : (
                  broadcasts.map((b) => (
                    <div key={b.id} className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-1.5 text-xs">
                      <div className="flex justify-between font-mono-tabular text-[#6D4422]">
                        <span>
                          Target: {b.targetDepartment} · Sent {b.sentCount}/{b.recipientCount}
                        </span>
                        <span>{b.sentBy}</span>
                      </div>
                      <p className="text-sm text-[#3D2314]">{b.message}</p>
                    </div>
                  ))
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

      {/* Enroll / Edit Student Modal */}
      {showEnrollModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveStudent}
            className="w-full max-w-xl rounded-2xl border border-[#C5933A] bg-[#FAF6EE] p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-[#DFD2BA] pb-3">
              <h3 className="font-editorial text-xl font-bold text-[#5C1616]">
                {editingStudent ? `Edit Student (${editingStudent.idNumber})` : 'Enroll New Student'}
              </h3>
              <button type="button" onClick={() => setShowEnrollModal(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#6D4422]" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                required
                value={formFullName}
                onChange={(e) => setFormFullName(e.target.value)}
                placeholder="Full Name *"
                className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
              />
              <input
                type="text"
                value={formBaptismalName}
                onChange={(e) => setFormBaptismalName(e.target.value)}
                placeholder="Baptismal Name"
                className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
              />
              <select
                value={formGender}
                onChange={(e) => setFormGender(e.target.value as 'Male' | 'Female')}
                className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
              >
                <option value="Male">Male / ወንድ</option>
                <option value="Female">Female / ሴት</option>
              </select>
              <input
                type="number"
                min={4}
                max={99}
                value={formAge}
                onChange={(e) => setFormAge(Number(e.target.value))}
                placeholder="Age"
                className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
              />
              <input
                type="text"
                value={formEducation}
                onChange={(e) => setFormEducation(e.target.value)}
                placeholder="Education Level"
                className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
              />
              <input
                type="text"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="Phone"
                className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
              />
              <select
                value={formDept}
                onChange={(e) => setFormDept(e.target.value as DepartmentCode)}
                className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.code} · {d.nameEn}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={formOccupation}
                onChange={(e) => setFormOccupation(e.target.value)}
                placeholder="Occupation"
                className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white"
              />
              <input
                type="text"
                value={formEmergency}
                onChange={(e) => setFormEmergency(e.target.value)}
                placeholder="Emergency Contact"
                className="px-3 py-2 rounded-lg border border-[#DFD2BA] bg-white sm:col-span-2"
              />
              <input
                type="text"
                value={formTelegramId}
                onChange={(e) => setFormTelegramId(e.target.value)}
                placeholder="Linked Telegram User ID (optional)"
                className="px-3 py-2 font-mono-tabular rounded-lg border border-[#DFD2BA] bg-white sm:col-span-2"
              />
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
                className="px-4 py-2 text-xs font-semibold bg-[#5C1616] text-white rounded-lg cursor-pointer"
              >
                {editingStudent ? 'Save Changes' : 'Enroll Student'}
              </button>
            </div>
          </form>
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
    </div>

    {/* Dedicated Print-to-PDF A4 Sheet Layer (Strictly 2 Students / Page, 1 Side / Sheet) */}
    <div className="hidden print:block bg-white text-[#3D2314]">
      {printSheets.map((sheet) => (
        <div
          key={`print-${sheet.pageNumber}-${sheet.side}`}
          className="print-sheet-page w-full max-w-[185mm] mx-auto py-2 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#DFD2BA] pb-1.5 text-[10px] text-[#6D4422]">
            <span className="font-semibold text-[#5C1616]">
              Bete Abreham Sunday School · Dessie Cathedral (50th Jubilee ID Print)
            </span>
            <span className="font-mono-tabular uppercase">
              Page {sheet.pageNumber} · {sheet.side} Side ({sheet.students.length} student
              {sheet.students.length > 1 ? 's' : ''})
            </span>
          </div>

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
        </div>
      ))}
    </div>
    </>
  );
}
