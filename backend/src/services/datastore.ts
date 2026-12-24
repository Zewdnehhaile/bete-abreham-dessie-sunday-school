import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { Firestore, getFirestore } from 'firebase-admin/firestore';
import {
  AdminUser,
  AlumniMemory,
  AttendanceRecord,
  BroadcastLog,
  ChannelPostRecord,
  DepartmentCode,
  GalleryItem,
  LessonItem,
  PublicSiteConfig,
  StudentRecord,
  SupportTicket,
} from '../types.js';
import { DEFAULT_PUBLIC_SITE_CONFIG } from '../config/defaults.js';
import { realtimeBus } from './realtimeBus.js';

let cachedPublicConfig: { value: PublicSiteConfig; expiresAt: number } | null = null;
let cachedApprovedAlumni: { value: AlumniMemory[]; expiresAt: number } | null = null;

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export interface StoredAdminUser extends AdminUser {
  passwordHash?: string;
}

export interface BotWizardSession {
  chatId: string;
  lang: 'am' | 'en';
  flow: 'idle' | 'register' | 'edit' | 'support' | 'status_verify' | 'card_verify';
  step: number;
  data: Record<string, unknown>;
  editStudentId?: string;
  editField?: string;
  updatedAt: string;
}

export interface PortalVerificationCode {
  code: string;
  telegramId: string;
  telegramUsername?: string;
  expiresAt: number;
}

let firestoreDb: Firestore | null = null;
let firestoreAttempted = false;
let firestoreMode: 'firestore' | 'memory' = 'memory';

// In-memory store used strictly when FIREBASE_SERVICE_ACCOUNT is not configured in preview.
// Zero mock student arrays are ever seeded; deleted records stay permanently deleted.
const memoryStore = {
  publicConfig: new Map<string, Record<string, unknown>>(),
  alumniMemories: new Map<string, AlumniMemory>(),
  students: new Map<string, StudentRecord>(),
  attendance: new Map<string, AttendanceRecord>(),
  lessons: new Map<string, LessonItem>(),
  supportTickets: new Map<string, SupportTicket>(),
  adminUsers: new Map<string, StoredAdminUser>(),
  broadcasts: new Map<string, BroadcastLog>(),
  channelPosts: new Map<string, ChannelPostRecord>(),
  gallery: new Map<string, GalleryItem>(),
  channelConfig: null as ChannelIntegrationStored | null,
  botSessions: new Map<string, BotWizardSession>(),
  portalCodes: new Map<string, PortalVerificationCode>(),
};

export interface ChannelIntegrationStored {
  channelHandle: string;
  botToken?: string;
  updatedAt: string;
  updatedBy?: string;
}

function initFirestoreIfConfigured(): Firestore | null {
  if (firestoreAttempted) return firestoreDb;
  firestoreAttempted = true;

  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!rawSa) {
    firestoreMode = 'memory';
    console.warn(
      '[datastore] FIREBASE_SERVICE_ACCOUNT is not set. Running with isolated runtime store (no mock students). Set FIREBASE_SERVICE_ACCOUNT in backend/.env or AI Studio Secrets for Firestore persistence.'
    );
    return null;
  }

  try {
    let parsed: Record<string, unknown>;
    if (rawSa.startsWith('{')) {
      parsed = JSON.parse(rawSa);
    } else {
      const decoded = Buffer.from(rawSa, 'base64').toString('utf8');
      parsed = JSON.parse(decoded);
    }

    if (getApps().length === 0) {
      initializeApp({
        credential: cert(parsed as Parameters<typeof cert>[0]),
        projectId: (parsed.project_id as string) || 'bete-abreham-dessie',
      });
    }
    firestoreDb = getFirestore();
    try {
      firestoreDb.settings({ ignoreUndefinedProperties: true });
    } catch {
      // Ignore if settings() was already locked on an existing Firestore instance
    }
    firestoreMode = 'firestore';
    console.log('[datastore] Connected to Firebase Firestore project:', parsed.project_id || 'bete-abreham-dessie');
    return firestoreDb;
  } catch (err) {
    console.error('[datastore] Failed to initialize Firebase Admin SDK:', (err as Error).message);
    firestoreMode = 'memory';
    return null;
  }
}

export function getDatastoreMode(): 'firestore' | 'memory' {
  initFirestoreIfConfigured();
  return firestoreMode;
}

export async function getPublicSiteConfig(): Promise<PublicSiteConfig> {
  if (cachedPublicConfig && cachedPublicConfig.expiresAt > Date.now()) {
    return cachedPublicConfig.value;
  }
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('public_config').doc('site_settings').get();
    if (!snap.exists) {
      await db.collection('public_config').doc('site_settings').set({
        ...DEFAULT_PUBLIC_SITE_CONFIG,
        updatedAt: new Date().toISOString(),
      });
      cachedPublicConfig = { value: DEFAULT_PUBLIC_SITE_CONFIG, expiresAt: Date.now() + 8000 };
      return DEFAULT_PUBLIC_SITE_CONFIG;
    }
    const rawData = snap.data() as Partial<PublicSiteConfig>;
    const existingSchedules = Array.isArray(rawData.departmentSchedules)
      ? rawData.departmentSchedules
      : DEFAULT_PUBLIC_SITE_CONFIG.departmentSchedules;
    const missingSchedules = DEFAULT_PUBLIC_SITE_CONFIG.departmentSchedules.filter(
      (def) => !existingSchedules.some((item) => item.code === def.code)
    );
    const merged: PublicSiteConfig = {
      ...DEFAULT_PUBLIC_SITE_CONFIG,
      ...rawData,
      departmentSchedules: [...existingSchedules, ...missingSchedules],
    };
    cachedPublicConfig = { value: merged, expiresAt: Date.now() + 8000 };
    return merged;
  }

  const existing = memoryStore.publicConfig.get('site_settings') as PublicSiteConfig | undefined;
  if (!existing) {
    memoryStore.publicConfig.set('site_settings', DEFAULT_PUBLIC_SITE_CONFIG as unknown as Record<string, unknown>);
    return DEFAULT_PUBLIC_SITE_CONFIG;
  }
  const missingSchedules = DEFAULT_PUBLIC_SITE_CONFIG.departmentSchedules.filter(
    (def) => !existing.departmentSchedules.some((item) => item.code === def.code)
  );
  if (missingSchedules.length > 0) {
    return {
      ...existing,
      departmentSchedules: [...existing.departmentSchedules, ...missingSchedules],
    };
  }
  return existing;
}

export async function savePublicSiteConfig(config: PublicSiteConfig): Promise<PublicSiteConfig> {
  const payload: PublicSiteConfig = stripUndefinedDeep({
    ...config,
    updatedAt: new Date().toISOString(),
  });
  cachedPublicConfig = { value: payload, expiresAt: Date.now() + 8000 };
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('public_config').doc('site_settings').set(payload, { merge: false });
    realtimeBus.publish('config');
    return payload;
  }
  memoryStore.publicConfig.set('site_settings', payload as unknown as Record<string, unknown>);
  realtimeBus.publish('config');
  return payload;
}

// ---------- Alumni Memory Wall ----------
export async function listAlumniMemories(onlyApproved: boolean): Promise<AlumniMemory[]> {
  if (onlyApproved && cachedApprovedAlumni && cachedApprovedAlumni.expiresAt > Date.now()) {
    return cachedApprovedAlumni.value;
  }
  const db = initFirestoreIfConfigured();
  if (db) {
    let queryRef: FirebaseFirestore.Query = db.collection('alumni_memories');
    if (onlyApproved) {
      queryRef = queryRef.where('status', '==', 'approved');
    }
    const snap = await queryRef.get();
    const items = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AlumniMemory, 'id'>) }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    if (onlyApproved) {
      cachedApprovedAlumni = { value: items, expiresAt: Date.now() + 8000 };
    }
    return items;
  }

  const all = Array.from(memoryStore.alumniMemories.values());
  const filtered = onlyApproved ? all.filter((m) => m.status === 'approved') : all;
  return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createAlumniMemory(input: Omit<AlumniMemory, 'id' | 'status' | 'createdAt'>): Promise<AlumniMemory> {
  const id = `alm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: AlumniMemory = stripUndefinedDeep({
    ...input,
    id,
    status: 'pending',
    createdAt: new Date().toISOString(),
  });
  cachedApprovedAlumni = null;
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('alumni_memories').doc(id).set(record);
    realtimeBus.publish('alumni');
    return record;
  }
  memoryStore.alumniMemories.set(id, record);
  realtimeBus.publish('alumni');
  return record;
}

export async function updateAlumniMemoryStatus(
  id: string,
  status: 'approved' | 'rejected' | 'pending',
  reviewedBy: string
): Promise<AlumniMemory | null> {
  cachedApprovedAlumni = null;
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('alumni_memories').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const patch = { status, reviewedBy, reviewedAt: new Date().toISOString() };
    await ref.update(patch);
    realtimeBus.publish('alumni');
    return { ...(snap.data() as AlumniMemory), ...patch, id };
  }
  const existing = memoryStore.alumniMemories.get(id);
  if (!existing) return null;
  const updated: AlumniMemory = {
    ...existing,
    status,
    reviewedBy,
    reviewedAt: new Date().toISOString(),
  };
  memoryStore.alumniMemories.set(id, updated);
  realtimeBus.publish('alumni');
  return updated;
}

export async function deleteAlumniMemory(id: string): Promise<boolean> {
  cachedApprovedAlumni = null;
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('alumni_memories').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    realtimeBus.publish('alumni');
    return true;
  }
  const ok = memoryStore.alumniMemories.delete(id);
  if (ok) realtimeBus.publish('alumni');
  return ok;
}

// ---------- Students ----------
export async function listStudents(): Promise<StudentRecord[]> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('students').get();
    const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) }));
    return list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  return Array.from(memoryStore.students.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getStudentById(id: string): Promise<StudentRecord | null> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('students').doc(id).get();
    if (!snap.exists) return null;
    return { id: snap.id, ...(snap.data() as Omit<StudentRecord, 'id'>) };
  }
  return memoryStore.students.get(id) || null;
}

export async function findStudentByIdNumber(idNumber: string): Promise<StudentRecord | null> {
  const normalized = idNumber.trim().toUpperCase();
  const all = await listStudents();
  return all.find((s) => s.idNumber.toUpperCase() === normalized) || null;
}

export async function findStudentsByTelegramId(telegramId: string): Promise<StudentRecord[]> {
  const tid = String(telegramId).trim();
  const db = initFirestoreIfConfigured();
  if (db) {
    const [directSnap, parentSnap] = await Promise.all([
      db.collection('students').where('telegramId', '==', tid).get(),
      db.collection('students').where('parentTelegramId', '==', tid).get(),
    ]);
    const map = new Map<string, StudentRecord>();
    for (const d of [...directSnap.docs, ...parentSnap.docs]) {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) });
    }
    return Array.from(map.values());
  }
  return Array.from(memoryStore.students.values()).filter(
    (s) => s.telegramId === tid || s.parentTelegramId === tid
  );
}

export async function findStudentByVerifiedPhone(phone: string): Promise<StudentRecord[]> {
  const digits = phone.replace(/\D/g, '').slice(-9);
  if (digits.length < 9) return [];
  const all = await listStudents();
  return all.filter((s) => s.phone.replace(/\D/g, '').slice(-9) === digits);
}

export async function generateNextIdNumber(department: DepartmentCode): Promise<string> {
  const students = await listStudents();
  const prefix = `BAB-${department}-`;
  let maxNum = 0;
  for (const s of students) {
    if (s.idNumber?.startsWith(prefix)) {
      const n = Number.parseInt(s.idNumber.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

export class DuplicateStudentError extends Error {
  existingStudent: StudentRecord;
  constructor(existingStudent: StudentRecord, message: string) {
    super(message);
    this.name = 'DuplicateStudentError';
    this.existingStudent = existingStudent;
  }
}

function normalizePhoneTail(phone: string | undefined): string {
  return String(phone || '').replace(/\D/g, '').slice(-9);
}

function normalizeNameText(value: string | undefined): string {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export async function findDuplicateStudent(input: {
  telegramId?: string;
  phone?: string;
  fullName?: string;
  baptismalName?: string;
  age?: number;
  department?: DepartmentCode;
}): Promise<StudentRecord | null> {
  const all = await listStudents();
  const tid = String(input.telegramId || '').trim();
  if (tid) {
    const byTid = all.find((s) => s.telegramId && s.telegramId.trim() === tid);
    if (byTid) return byTid;
  }

  const phoneTail = normalizePhoneTail(input.phone);
  if (phoneTail.length >= 9) {
    const byPhone = all.find((s) => normalizePhoneTail(s.phone) === phoneTail);
    if (byPhone) return byPhone;
  }

  const nameNorm = normalizeNameText(input.fullName);
  const baptNorm = normalizeNameText(input.baptismalName);
  if (nameNorm && baptNorm && input.department) {
    const byIdentity = all.find(
      (s) =>
        normalizeNameText(s.fullName) === nameNorm &&
        normalizeNameText(s.baptismalName) === baptNorm &&
        s.department === input.department &&
        (input.age === undefined || s.age === input.age)
    );
    if (byIdentity) return byIdentity;
  }

  return null;
}

let studentCreateQueue: Promise<void> = Promise.resolve();

export async function createStudent(
  input: Omit<StudentRecord, 'id' | 'idNumber' | 'createdAt' | 'updatedAt'> & { idNumber?: string }
): Promise<StudentRecord> {
  const run = async (): Promise<StudentRecord> => {
    const duplicate = await findDuplicateStudent({
      telegramId: input.telegramId,
      phone: input.phone,
      fullName: input.fullName,
      baptismalName: input.baptismalName,
      age: input.age,
      department: input.department,
    });
    if (duplicate) {
      throw new DuplicateStudentError(
        duplicate,
        `Member already registered (${duplicate.fullName} · ${duplicate.idNumber}).`
      );
    }

    const id = `stu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const idNumber = input.idNumber || (await generateNextIdNumber(input.department));
    const now = new Date().toISOString();
    const record: StudentRecord = stripUndefinedDeep({
      ...input,
      id,
      idNumber,
      editStatus: input.editStatus || 'none',
      createdAt: now,
      updatedAt: now,
    });
    const db = initFirestoreIfConfigured();
    if (db) {
      await db.collection('students').doc(id).set(record);
      realtimeBus.publish('students');
      return record;
    }
    memoryStore.students.set(id, record);
    realtimeBus.publish('students');
    return record;
  };

  const resultPromise = studentCreateQueue.then(run, run);
  studentCreateQueue = resultPromise.then(
    () => undefined,
    () => undefined
  );
  return resultPromise;
}

export async function updateStudent(id: string, patch: Partial<StudentRecord>): Promise<StudentRecord | null> {
  const db = initFirestoreIfConfigured();
  const nextPatch = stripUndefinedDeep({ ...patch, updatedAt: new Date().toISOString() });
  if (db) {
    const ref = db.collection('students').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(nextPatch);
    const updatedSnap = await ref.get();
    realtimeBus.publish('students');
    return { id: updatedSnap.id, ...(updatedSnap.data() as Omit<StudentRecord, 'id'>) };
  }
  const existing = memoryStore.students.get(id);
  if (!existing) return null;
  const updated: StudentRecord = { ...existing, ...nextPatch, id };
  memoryStore.students.set(id, updated);
  realtimeBus.publish('students');
  return updated;
}

export async function deleteStudent(id: string): Promise<boolean> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('students').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    realtimeBus.publish('students');
    return true;
  }
  const ok = memoryStore.students.delete(id);
  if (ok) realtimeBus.publish('students');
  return ok;
}

// ---------- Attendance ----------
export async function listAttendance(filters?: { date?: string; studentId?: string }): Promise<AttendanceRecord[]> {
  const db = initFirestoreIfConfigured();
  if (db) {
    let q: FirebaseFirestore.Query = db.collection('attendance');
    if (filters?.date) q = q.where('date', '==', filters.date);
    if (filters?.studentId) q = q.where('studentId', '==', filters.studentId);
    const snap = await q.get();
    const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }));
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  let rows = Array.from(memoryStore.attendance.values());
  if (filters?.date) rows = rows.filter((r) => r.date === filters.date);
  if (filters?.studentId) rows = rows.filter((r) => r.studentId === filters.studentId);
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function recordAttendance(
  input: Omit<AttendanceRecord, 'id' | 'createdAt'>
): Promise<{ record: AttendanceRecord; alreadyPresent: boolean }> {
  const existing = await listAttendance({ date: input.date, studentId: input.studentId });
  if (existing.length > 0) {
    return { record: existing[0], alreadyPresent: true };
  }

  const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: AttendanceRecord = {
    ...input,
    id,
    createdAt: new Date().toISOString(),
  };
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('attendance').doc(id).set(record);
    realtimeBus.publish('attendance');
    return { record, alreadyPresent: false };
  }
  memoryStore.attendance.set(id, record);
  realtimeBus.publish('attendance');
  return { record, alreadyPresent: false };
}

export async function getAttendanceById(id: string): Promise<AttendanceRecord | null> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('attendance').doc(id).get();
    if (!snap.exists) return null;
    return { id: snap.id, ...(snap.data() as Omit<AttendanceRecord, 'id'>) };
  }
  return memoryStore.attendance.get(id) || null;
}

export async function deleteAttendance(id: string): Promise<boolean> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('attendance').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    realtimeBus.publish('attendance');
    return true;
  }
  const ok = memoryStore.attendance.delete(id);
  if (ok) realtimeBus.publish('attendance');
  return ok;
}

// ---------- Lessons ----------
export async function listLessons(department?: DepartmentCode): Promise<LessonItem[]> {
  const db = initFirestoreIfConfigured();
  if (db) {
    let q: FirebaseFirestore.Query = db.collection('lessons');
    if (department) q = q.where('department', '==', department);
    const snap = await q.get();
    const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LessonItem, 'id'>) }));
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  let rows = Array.from(memoryStore.lessons.values());
  if (department) rows = rows.filter((l) => l.department === department);
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createLesson(input: Omit<LessonItem, 'id' | 'createdAt'>): Promise<LessonItem> {
  const id = `les_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: LessonItem = { ...input, id, createdAt: new Date().toISOString() };
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('lessons').doc(id).set(record);
    realtimeBus.publish('lessons');
    return record;
  }
  memoryStore.lessons.set(id, record);
  realtimeBus.publish('lessons');
  return record;
}

export async function deleteLesson(id: string): Promise<boolean> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('lessons').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    realtimeBus.publish('lessons');
    return true;
  }
  const ok = memoryStore.lessons.delete(id);
  if (ok) realtimeBus.publish('lessons');
  return ok;
}

// ---------- Support Tickets ----------
export async function listSupportTickets(): Promise<SupportTicket[]> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('support_tickets').get();
    const rows = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const message =
        typeof data.message === 'string' && data.message.trim()
          ? data.message
          : typeof data.text === 'string' && data.text.trim()
          ? data.text
          : typeof data.reason === 'string' && data.reason.trim()
          ? data.reason
          : typeof data.body === 'string' && data.body.trim()
          ? data.body
          : '';
      return {
        ...(data as Omit<SupportTicket, 'id'>),
        id: d.id,
        studentName: String(data.studentName || 'Member'),
        department: (data.department as SupportTicket['department']) || 'GEN',
        type: data.type === 'leave' ? 'leave' : 'inquiry',
        message,
        status:
          data.status === 'replied' || data.status === 'closed' ? data.status : 'open',
        createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
      } as SupportTicket;
    });
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  return Array.from(memoryStore.supportTickets.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createSupportTicket(
  input: Omit<SupportTicket, 'id' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<SupportTicket> {
  const id = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const record: SupportTicket = stripUndefinedDeep({
    ...input,
    id,
    status: 'open',
    createdAt: now,
    updatedAt: now,
  });
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('support_tickets').doc(id).set(record);
    realtimeBus.publish('tickets');
    return record;
  }
  memoryStore.supportTickets.set(id, record);
  realtimeBus.publish('tickets');
  return record;
}

export async function findRecentDuplicateTicket(
  telegramId: string,
  message: string
): Promise<{ duplicate?: SupportTicket; cooldownActive: boolean }> {
  const normalized = message.trim().toLowerCase();
  const tickets = await listSupportTickets();
  const mine = tickets.filter((t) => t.telegramId === telegramId);
  const now = Date.now();
  const duplicate = mine.find(
    (t) =>
      t.message.trim().toLowerCase() === normalized &&
      (t.status === 'open' || now - Date.parse(t.createdAt) < 10 * 60_000)
  );
  const recent = mine.find((t) => now - Date.parse(t.createdAt) < 20_000);
  return { duplicate, cooldownActive: Boolean(recent) };
}

export async function updateSupportTicket(id: string, patch: Partial<SupportTicket>): Promise<SupportTicket | null> {
  const db = initFirestoreIfConfigured();
  const nextPatch = stripUndefinedDeep({ ...patch, updatedAt: new Date().toISOString() });
  if (db) {
    const ref = db.collection('support_tickets').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(nextPatch);
    const updated = await ref.get();
    realtimeBus.publish('tickets');
    return { id: updated.id, ...(updated.data() as Omit<SupportTicket, 'id'>) };
  }
  const existing = memoryStore.supportTickets.get(id);
  if (!existing) return null;
  const updated = { ...existing, ...nextPatch, id };
  memoryStore.supportTickets.set(id, updated);
  realtimeBus.publish('tickets');
  return updated;
}

export async function deleteSupportTicket(id: string): Promise<boolean> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('support_tickets').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    realtimeBus.publish('tickets');
    return true;
  }
  const ok = memoryStore.supportTickets.delete(id);
  if (ok) realtimeBus.publish('tickets');
  return ok;
}

// ---------- Admin Users (Zewdneh sole super_admin) ----------
export async function listAdminUsers(): Promise<StoredAdminUser[]> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('admin_users').get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StoredAdminUser, 'id'>) }));
  }
  return Array.from(memoryStore.adminUsers.values());
}

export async function findAdminByUsername(username: string): Promise<StoredAdminUser | null> {
  const target = username.trim().toLowerCase();
  const all = await listAdminUsers();
  return all.find((u) => u.username.trim().toLowerCase() === target) || null;
}

export async function findAdminByEmail(email: string): Promise<StoredAdminUser | null> {
  const target = email.trim().toLowerCase();
  if (!target) return null;
  const all = await listAdminUsers();
  return all.find((u) => (u.email || '').trim().toLowerCase() === target) || null;
}

export async function findAdminByTelegramId(telegramId: string): Promise<StoredAdminUser | null> {
  const tid = String(telegramId).trim();
  const all = await listAdminUsers();
  return all.find((u) => u.active && u.telegramId && u.telegramId.trim() === tid) || null;
}

export async function getAdminById(id: string): Promise<StoredAdminUser | null> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('admin_users').doc(id).get();
    if (!snap.exists) return null;
    return { id: snap.id, ...(snap.data() as Omit<StoredAdminUser, 'id'>) };
  }
  return memoryStore.adminUsers.get(id) || null;
}

export async function saveAdminUser(user: StoredAdminUser): Promise<StoredAdminUser> {
  const cleanUser = stripUndefinedDeep(user);
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('admin_users').doc(cleanUser.id).set(cleanUser, { merge: false });
    realtimeBus.publish('users');
    return cleanUser;
  }
  memoryStore.adminUsers.set(cleanUser.id, cleanUser);
  realtimeBus.publish('users');
  return cleanUser;
}

export async function deleteAdminUser(id: string): Promise<boolean> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('admin_users').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    realtimeBus.publish('users');
    return true;
  }
  const ok = memoryStore.adminUsers.delete(id);
  if (ok) realtimeBus.publish('users');
  return ok;
}

// ---------- Broadcast Logs ----------
export async function listBroadcasts(): Promise<BroadcastLog[]> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('broadcasts').get();
    const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BroadcastLog, 'id'>) }));
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  return Array.from(memoryStore.broadcasts.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createBroadcastLog(input: Omit<BroadcastLog, 'id' | 'createdAt'>): Promise<BroadcastLog> {
  const id = `brd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: BroadcastLog = stripUndefinedDeep({ ...input, id, createdAt: new Date().toISOString() });
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('broadcasts').doc(id).set(record);
    realtimeBus.publish('broadcasts');
    return record;
  }
  memoryStore.broadcasts.set(id, record);
  realtimeBus.publish('broadcasts');
  return record;
}

export async function deleteBroadcastLog(id: string): Promise<boolean> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('broadcasts').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    realtimeBus.publish('broadcasts');
    return true;
  }
  const ok = memoryStore.broadcasts.delete(id);
  if (ok) realtimeBus.publish('broadcasts');
  return ok;
}

// ---------- Telegram Bot Wizard Sessions ----------
export async function getBotSession(chatId: string): Promise<BotWizardSession | null> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('bot_sessions').doc(chatId).get();
    if (!snap.exists) return null;
    return snap.data() as BotWizardSession;
  }
  return memoryStore.botSessions.get(chatId) || null;
}

export async function saveBotSession(session: BotWizardSession): Promise<void> {
  const cleanSession: BotWizardSession = {
    chatId: session.chatId,
    lang: session.lang,
    flow: session.flow,
    step: session.step,
    data: session.data || {},
    updatedAt: session.updatedAt,
    ...(session.editStudentId !== undefined ? { editStudentId: session.editStudentId } : {}),
    ...(session.editField !== undefined ? { editField: session.editField } : {}),
  };
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('bot_sessions').doc(cleanSession.chatId).set(cleanSession);
    return;
  }
  memoryStore.botSessions.set(cleanSession.chatId, cleanSession);
}

export async function deleteBotSession(chatId: string): Promise<void> {
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('bot_sessions').doc(chatId).delete();
    return;
  }
  memoryStore.botSessions.delete(chatId);
}

// ---------- Parent Portal One-Time Verification Codes ----------
export async function savePortalCode(entry: PortalVerificationCode): Promise<void> {
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('portal_codes').doc(entry.code).set(entry);
    return;
  }
  memoryStore.portalCodes.set(entry.code, entry);
}

export async function consumePortalCode(code: string): Promise<PortalVerificationCode | null> {
  const normalized = code.trim();
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('portal_codes').doc(normalized);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const entry = snap.data() as PortalVerificationCode;
    await ref.delete();
    if (entry.expiresAt < Date.now()) return null;
    return entry;
  }
  const entry = memoryStore.portalCodes.get(normalized);
  memoryStore.portalCodes.delete(normalized);
  if (!entry || entry.expiresAt < Date.now()) return null;
  return entry;
}

// ---------- Official Telegram Channel Integration (Server-Only Secret Storage) ----------
export async function getChannelIntegrationConfig(): Promise<ChannelIntegrationStored | null> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('private_config').doc('telegram_channel').get();
    if (!snap.exists) return null;
    return snap.data() as ChannelIntegrationStored;
  }
  return memoryStore.channelConfig;
}

export async function saveChannelIntegrationConfig(
  cfg: ChannelIntegrationStored
): Promise<ChannelIntegrationStored> {
  const clean = stripUndefinedDeep(cfg);
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('private_config').doc('telegram_channel').set(clean, { merge: false });
    realtimeBus.publish('channel_posts');
    return clean;
  }
  memoryStore.channelConfig = clean;
  realtimeBus.publish('channel_posts');
  return clean;
}

// ---------- Official Telegram Channel Posts History ----------
export async function listChannelPosts(): Promise<ChannelPostRecord[]> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('channel_posts').get();
    const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChannelPostRecord, 'id'>) }));
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  return Array.from(memoryStore.channelPosts.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export async function createChannelPost(
  input: Omit<ChannelPostRecord, 'id' | 'createdAt'>
): Promise<ChannelPostRecord> {
  const id = `chp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: ChannelPostRecord = stripUndefinedDeep({
    ...input,
    id,
    createdAt: new Date().toISOString(),
  });
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('channel_posts').doc(id).set(record);
    realtimeBus.publish('channel_posts');
    return record;
  }
  memoryStore.channelPosts.set(id, record);
  realtimeBus.publish('channel_posts');
  return record;
}

export async function deleteChannelPost(id: string): Promise<boolean> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('channel_posts').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    realtimeBus.publish('channel_posts');
    return true;
  }
  const ok = memoryStore.channelPosts.delete(id);
  if (ok) realtimeBus.publish('channel_posts');
  return ok;
}

// ---------- Official Parish Photo Gallery ----------
export async function listGalleryItems(): Promise<GalleryItem[]> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const snap = await db.collection('gallery_items').get();
    const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) }));
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  return Array.from(memoryStore.gallery.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export async function createGalleryItem(
  input: Omit<GalleryItem, 'id' | 'createdAt'>
): Promise<GalleryItem> {
  const id = `gal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: GalleryItem = stripUndefinedDeep({
    ...input,
    id,
    createdAt: new Date().toISOString(),
  });
  const db = initFirestoreIfConfigured();
  if (db) {
    await db.collection('gallery_items').doc(id).set(record);
    realtimeBus.publish('gallery');
    return record;
  }
  memoryStore.gallery.set(id, record);
  realtimeBus.publish('gallery');
  return record;
}

export async function deleteGalleryItem(id: string): Promise<boolean> {
  const db = initFirestoreIfConfigured();
  if (db) {
    const ref = db.collection('gallery_items').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    realtimeBus.publish('gallery');
    return true;
  }
  const ok = memoryStore.gallery.delete(id);
  if (ok) realtimeBus.publish('gallery');
  return ok;
}
