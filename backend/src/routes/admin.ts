import { Router } from 'express';
import {
  AdminRole,
  ALL_DEPARTMENT_CODES,
  ChannelPostCategory,
  ChannelPostLanguage,
  composeEmergencyContact,
  DepartmentCode,
  DEPARTMENTS,
  deriveAgeFromBirthDate,
  findMainDepartmentForDeptCode,
  findMainDepartmentMeta,
  GalleryCategory,
  LEGACY_DEPARTMENTS,
  MainDepartmentCode,
  PublicSiteConfig,
  StudentEditableFields,
} from '../types.js';
import {
  canAccessDepartment,
  requireAdminOrSuper,
  requireStaff,
  requireSuperAdmin,
} from '../middleware/auth.js';
import {
  createBroadcastLog,
  createChannelPost,
  createGalleryItem,
  createLesson,
  createStudent,
  deleteAdminUser,
  deleteAlumniMemory,
  deleteAttendance,
  deleteBroadcastLog,
  deleteChannelPost,
  deleteGalleryItem,
  deleteLesson,
  deleteStudent,
  deleteSupportTicket,
  DuplicateStudentError,
  findAdminByEmail,
  findAdminByUsername,
  findStudentByIdNumber,
  getAdminById,
  getAttendanceById,
  getChannelIntegrationConfig,
  getPublicSiteConfig,
  getStudentById,
  listAdminUsers,
  listAlumniMemories,
  listAttendance,
  listBroadcasts,
  listChannelPosts,
  listGalleryItems,
  listLessons,
  listStudents,
  listSupportTickets,
  recordAttendance,
  saveAdminUser,
  saveChannelIntegrationConfig,
  savePublicSiteConfig,
  StoredAdminUser,
  updateAlumniMemoryStatus,
  updateStudent,
  updateSupportTicket,
} from '../services/datastore.js';
import { generateChannelPost } from '../services/aiWriter.js';
import {
  getPublicChannelStatus,
  getSuperAdminChannelView,
  normalizeChannelHandle,
  publishToOfficialChannel,
  resolveChannelCredentials,
  verifyChannelAccess,
} from '../services/channelPublisher.js';
import { generateStudentIdCardPng } from '../services/idCardGenerator.js';
import { realtimeBus, RealtimeTopic } from '../services/realtimeBus.js';
import { sendTelegramMessage } from '../services/telegramBot.js';
import { hashPassword, validatePhotoDataUrl } from '../utils/crypto.js';

const router = Router();
const VALID_DEPTS: DepartmentCode[] = ALL_DEPARTMENT_CODES;

// ---------- Live SSE Stream (Instant Staff Updates) ----------
router.get('/stream', requireStaff, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ topic: 'connected', timestamp: Date.now() })}\n\n`);

  const onUpdate = (payload: { topic: RealtimeTopic; timestamp: number }) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  realtimeBus.on('update', onUpdate);
  const keepalive = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 25_000);

  req.on('close', () => {
    clearInterval(keepalive);
    realtimeBus.off('update', onUpdate);
  });
});

// ---------- Overview & Analytics ----------
router.get('/overview', requireStaff, async (req, res) => {
  try {
    const user = req.authUser!;
    const [allStudents, attendance, alumni, tickets] = await Promise.all([
      listStudents(),
      listAttendance(),
      listAlumniMemories(false),
      listSupportTickets(),
    ]);

    const scopedStudents =
      user.role === 'teacher'
        ? allStudents.filter((s) => canAccessDepartment(user, s.department))
        : allStudents;

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayAttendance = attendance.filter(
      (a) => a.date === todayStr && (user.role !== 'teacher' || canAccessDepartment(user, a.department))
    );

    const activeCounts = DEPARTMENTS.map((d) => ({
      code: d.code,
      nameAm: d.nameAm,
      nameEn: d.nameEn,
      count: scopedStudents.filter((s) => s.department === d.code && s.status === 'approved').length,
    }));
    const legacyCounts = LEGACY_DEPARTMENTS.map((d) => ({
      code: d.code,
      nameAm: d.nameAm,
      nameEn: d.nameEn,
      count: scopedStudents.filter((s) => s.department === d.code && s.status === 'approved').length,
    })).filter((item) => item.count > 0);
    const byDepartment = [...activeCounts, ...legacyCounts];

    // Last 7 days attendance trend
    const trend: Array<{ date: string; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
      const count = attendance.filter(
        (a) => a.date === dt && (user.role !== 'teacher' || canAccessDepartment(user, a.department))
      ).length;
      trend.push({ date: dt, count });
    }

    res.json({
      totalStudents: scopedStudents.length,
      approvedStudents: scopedStudents.filter((s) => s.status === 'approved').length,
      pendingRegistrations: scopedStudents.filter((s) => s.status === 'pending').length,
      pendingEdits: scopedStudents.filter((s) => s.editStatus === 'pending').length,
      todayAttendanceCount: todayAttendance.length,
      openTickets: tickets.filter(
        (t) =>
          t.status === 'open' &&
          (user.role !== 'teacher' || canAccessDepartment(user, t.department) || t.department === 'GEN')
      ).length,
      alumniTotal: alumni.length,
      alumniPending: alumni.filter((a) => a.status === 'pending').length,
      alumniApproved: alumni.filter((a) => a.status === 'approved').length,
      alumniRsvpYes: alumni.filter((a) => a.attendingJubilee).length,
      byDepartment,
      attendanceTrend: trend,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------- Member Directory & Approvals ----------
router.get('/students', requireStaff, async (req, res) => {
  try {
    const user = req.authUser!;
    const students = await listStudents();
    const scoped =
      user.role === 'teacher' ? students.filter((s) => canAccessDepartment(user, s.department)) : students;
    res.json({ students: scoped });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const PDF_STRING_FIELDS: Array<keyof StudentEditableFields> = [
  'fullName',
  'serviceTitle',
  'birthDate',
  'birthPlace',
  'maritalStatus',
  'baptismalName',
  'motherName',
  'confessorName',
  'confessorPhone',
  'city',
  'subCity',
  'kebele',
  'neighborhood',
  'phone',
  'email',
  'houseNumber',
  'emergencyContactName',
  'emergencyContactRelation',
  'emergencyContactPhone',
  'emergencyContact',
  'educationLevel',
  'fieldOfStudy',
  'occupation',
  'workSector',
  'spiritualEducationLevel',
  'yearJoinedEc',
  'previousSundaySchoolInfo',
  'preferredSkills',
  'memberSignature',
];

function resolveDeptHierarchy(
  deptInput: DepartmentCode,
  mainDeptInput?: unknown
): { department: DepartmentCode; mainDepartment?: MainDepartmentCode; subDepartment?: DepartmentCode } {
  const explicitMain = typeof mainDeptInput === 'string' ? findMainDepartmentMeta(mainDeptInput) : undefined;
  const mainMeta = explicitMain || findMainDepartmentForDeptCode(deptInput);
  if (mainMeta && !mainMeta.hasSubGroups) {
    const code = (mainMeta.directDepartmentCode || deptInput) as DepartmentCode;
    return { department: code, mainDepartment: mainMeta.code, subDepartment: undefined };
  }
  return {
    department: deptInput,
    mainDepartment: mainMeta?.code,
    subDepartment: deptInput,
  };
}

router.post('/students', requireAdminOrSuper, async (req, res) => {
  try {
    const body = req.body || {};
    const dept = body.department as DepartmentCode;
    if (!VALID_DEPTS.includes(dept)) {
      res.status(400).json({ error: 'Invalid department code.' });
      return;
    }
    if (typeof body.fullName !== 'string' || body.fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    const photoCheck = validatePhotoDataUrl(body.photoDataUrl);
    if (!photoCheck.valid || !photoCheck.value) {
      res.status(400).json({ error: photoCheck.reason || 'Valid student photo <= 5 MB is required.' });
      return;
    }

    const hierarchy = resolveDeptHierarchy(dept, body.mainDepartment);
    const derivedAge = deriveAgeFromBirthDate(typeof body.birthDate === 'string' ? body.birthDate : undefined);
    const resolvedAge =
      body.age !== undefined && body.age !== '' && Number(body.age) > 0
        ? Math.max(4, Math.min(99, Number(body.age)))
        : derivedAge || 18;
    const emergencyContact = composeEmergencyContact(
      body.emergencyContactName,
      body.emergencyContactRelation,
      body.emergencyContactPhone,
      body.emergencyContact
    );
    const pledgeAccepted = Boolean(body.pledgeAccepted);

    const isApproved = body.status !== 'pending';
    const approverName = req.authUser!.fullName || req.authUser!.username;
    const created = await createStudent({
      fullName: body.fullName.trim(),
      serviceTitle: String(body.serviceTitle || '').trim() || undefined,
      baptismalName: String(body.baptismalName || '').trim(),
      gender: body.gender === 'Female' ? 'Female' : 'Male',
      birthDate: String(body.birthDate || '').trim() || undefined,
      age: resolvedAge,
      birthPlace: String(body.birthPlace || '').trim() || undefined,
      maritalStatus: String(body.maritalStatus || '').trim() || undefined,
      motherName: String(body.motherName || '').trim() || undefined,
      confessorName: String(body.confessorName || '').trim() || undefined,
      confessorPhone: String(body.confessorPhone || '').trim() || undefined,
      city: String(body.city || '').trim() || undefined,
      subCity: String(body.subCity || '').trim() || undefined,
      kebele: String(body.kebele || '').trim() || undefined,
      neighborhood: String(body.neighborhood || '').trim() || undefined,
      phone: String(body.phone || '').trim(),
      email: String(body.email || '').trim() || undefined,
      houseNumber: String(body.houseNumber || '').trim() || undefined,
      emergencyContactName: String(body.emergencyContactName || '').trim() || undefined,
      emergencyContactRelation: String(body.emergencyContactRelation || '').trim() || undefined,
      emergencyContactPhone: String(body.emergencyContactPhone || '').trim() || undefined,
      emergencyContact,
      educationLevel: String(body.educationLevel || '').trim(),
      fieldOfStudy: String(body.fieldOfStudy || '').trim() || undefined,
      occupation: String(body.occupation || '').trim(),
      workSector: String(body.workSector || '').trim() || undefined,
      spiritualEducationLevel: String(body.spiritualEducationLevel || '').trim() || undefined,
      yearJoinedEc: String(body.yearJoinedEc || '').trim() || undefined,
      servedOtherSundaySchool:
        body.servedOtherSundaySchool === 'yes' || body.servedOtherSundaySchool === 'no'
          ? body.servedOtherSundaySchool
          : undefined,
      previousSundaySchoolInfo:
        body.servedOtherSundaySchool === 'yes'
          ? String(body.previousSundaySchoolInfo || '').trim() || undefined
          : undefined,
      mainDepartment: hierarchy.mainDepartment,
      subDepartment: hierarchy.subDepartment,
      department: hierarchy.department,
      preferredSkills: String(body.preferredSkills || '').trim() || undefined,
      pledgeAccepted,
      memberSignature: String(body.memberSignature || '').trim() || undefined,
      pledgeSignedAt: pledgeAccepted ? new Date().toISOString() : undefined,
      photoDataUrl: photoCheck.value,
      telegramId: body.telegramId ? String(body.telegramId).trim() : undefined,
      parentTelegramId: body.parentTelegramId ? String(body.parentTelegramId).trim() : undefined,
      status: isApproved ? 'approved' : 'pending',
      approvedBy: isApproved ? approverName : undefined,
      approvedAt: isApproved ? new Date().toISOString() : undefined,
    });
    res.status(201).json({ student: created });
  } catch (err) {
    if (err instanceof DuplicateStudentError) {
      res.status(409).json({ error: err.message, existingStudentId: err.existingStudent.idNumber });
      return;
    }
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/students/:id', requireAdminOrSuper, async (req, res) => {
  try {
    const existing = await getStudentById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const body = req.body || {};
    const patch: Record<string, unknown> = {};

    for (const k of PDF_STRING_FIELDS) {
      if (typeof body[k] === 'string') patch[k] = body[k].trim();
    }
    if (body.gender === 'Male' || body.gender === 'Female') patch.gender = body.gender;
    if (body.servedOtherSundaySchool === 'yes' || body.servedOtherSundaySchool === 'no') {
      patch.servedOtherSundaySchool = body.servedOtherSundaySchool;
      if (body.servedOtherSundaySchool === 'no') patch.previousSundaySchoolInfo = '';
    }
    if (body.age !== undefined) {
      patch.age = Math.max(4, Math.min(99, Number(body.age) || existing.age));
    } else if (typeof body.birthDate === 'string') {
      const derived = deriveAgeFromBirthDate(body.birthDate);
      if (derived) patch.age = derived;
    }

    if (
      body.emergencyContactName !== undefined ||
      body.emergencyContactRelation !== undefined ||
      body.emergencyContactPhone !== undefined
    ) {
      patch.emergencyContact = composeEmergencyContact(
        body.emergencyContactName ?? existing.emergencyContactName,
        body.emergencyContactRelation ?? existing.emergencyContactRelation,
        body.emergencyContactPhone ?? existing.emergencyContactPhone,
        body.emergencyContact ?? existing.emergencyContact
      );
    }

    if (body.department && VALID_DEPTS.includes(body.department)) {
      const hierarchy = resolveDeptHierarchy(body.department, body.mainDepartment);
      patch.department = hierarchy.department;
      patch.mainDepartment = hierarchy.mainDepartment;
      patch.subDepartment = hierarchy.subDepartment ?? '';
    } else if (body.mainDepartment !== undefined) {
      const mainMeta = findMainDepartmentMeta(body.mainDepartment);
      if (mainMeta) {
        patch.mainDepartment = mainMeta.code;
        if (!mainMeta.hasSubGroups && mainMeta.directDepartmentCode) {
          patch.department = mainMeta.directDepartmentCode;
          patch.subDepartment = '';
        }
      }
    }

    if (typeof body.pledgeAccepted === 'boolean') {
      patch.pledgeAccepted = body.pledgeAccepted;
      if (body.pledgeAccepted && !existing.pledgeSignedAt) {
        patch.pledgeSignedAt = new Date().toISOString();
      }
    }

    if (body.telegramId !== undefined) patch.telegramId = String(body.telegramId).trim();
    if (body.parentTelegramId !== undefined) patch.parentTelegramId = String(body.parentTelegramId).trim();

    if (body.photoDataUrl && body.photoDataUrl !== existing.photoDataUrl) {
      const check = validatePhotoDataUrl(body.photoDataUrl);
      if (!check.valid) {
        res.status(400).json({ error: check.reason });
        return;
      }
      patch.photoDataUrl = check.value;
    }

    if (body.status === 'approved' || body.status === 'pending' || body.status === 'rejected') {
      patch.status = body.status;
      if (body.status === 'approved') {
        patch.approvedBy = req.authUser!.fullName || req.authUser!.username;
        patch.approvedAt = new Date().toISOString();
      }
    }

    const updated = await updateStudent(existing.id, patch);

    if (updated && body.status && body.status !== existing.status && updated.telegramId) {
      const msg =
        body.status === 'approved'
          ? `✅ Congratulations ${updated.fullName}! Your registration (${updated.idNumber}) at Bete Abreham Sunday School has been APPROVED. Send /idcard to receive your PNG ID Card.`
          : `ℹ️ Update on your Bete Abreham Sunday School registration (${updated.idNumber}): Status is now "${body.status}".`;
      await sendTelegramMessage(updated.telegramId, msg);
    }

    res.json({ student: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/students/:id/review-edit', requireAdminOrSuper, async (req, res) => {
  try {
    const existing = await getStudentById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const { decision } = req.body || {};
    if (decision !== 'approve' && decision !== 'reject') {
      res.status(400).json({ error: 'Decision must be approve or reject.' });
      return;
    }

    if (decision === 'approve' && existing.pendingEdits) {
      const merged = {
        ...existing.pendingEdits,
        editStatus: 'none' as const,
        pendingEdits: {},
      };
      const updated = await updateStudent(existing.id, merged);
      if (updated?.telegramId) {
        await sendTelegramMessage(
          updated.telegramId,
          `✅ Your requested profile updates for ${updated.idNumber} have been APPROVED and applied to your official ID Card.`
        );
      }
      res.json({ student: updated });
      return;
    }

    const updated = await updateStudent(existing.id, { editStatus: 'none', pendingEdits: {} });
    if (updated?.telegramId) {
      await sendTelegramMessage(
        updated.telegramId,
        `ℹ️ Your requested profile edit for ${updated.idNumber} was not approved. Please contact the Sunday School office for assistance.`
      );
    }
    res.json({ student: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/students/:id', requireAdminOrSuper, async (req, res) => {
  try {
    const deleted = await deleteStudent(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------- PNG ID Card Studio ----------
router.get('/id-card/:studentId', requireStaff, async (req, res) => {
  try {
    const student = await getStudentById(req.params.studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!canAccessDepartment(req.authUser!, student.department)) {
      res.status(403).json({ error: 'Department access denied.' });
      return;
    }
    const sideParam = req.query.side;
    const side = sideParam === 'front' || sideParam === 'back' ? sideParam : 'combined';
    const png = await generateStudentIdCardPng(student, side);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `inline; filename="${student.idNumber}-${side}.png"`);
    res.send(png);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------- Attendance Scanner ----------
router.get('/attendance', requireStaff, async (req, res) => {
  try {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const rows = await listAttendance({ date });
    const scoped =
      req.authUser!.role === 'teacher'
        ? rows.filter((r) => canAccessDepartment(req.authUser!, r.department))
        : rows;
    res.json({ records: scoped });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/attendance/check-in', requireStaff, async (req, res) => {
  try {
    const { qrPayload, studentId, idNumber, sessionLabel, date, method } = req.body || {};
    let student = null;

    if (typeof qrPayload === 'string' && qrPayload.startsWith('BAB:')) {
      const parts = qrPayload.split(':');
      if (parts[2]) student = await getStudentById(parts[2]);
      if (!student && parts[1]) student = await findStudentByIdNumber(parts[1]);
    } else if (typeof studentId === 'string' && studentId) {
      student = await getStudentById(studentId);
    } else if (typeof idNumber === 'string' && idNumber) {
      student = await findStudentByIdNumber(idNumber);
    }

    if (!student) {
      res.status(404).json({ error: 'No student found matching QR code or ID number.' });
      return;
    }
    if (student.status !== 'approved') {
      res.status(400).json({ error: `Student ${student.fullName} is currently "${student.status}" and not approved.` });
      return;
    }
    if (!canAccessDepartment(req.authUser!, student.department)) {
      res.status(403).json({ error: `Your account is not scoped to department ${student.department}.` });
      return;
    }

    const targetDate = typeof date === 'string' && date ? date : new Date().toISOString().slice(0, 10);
    const { record, alreadyPresent } = await recordAttendance({
      studentId: student.id,
      studentName: student.fullName,
      idNumber: student.idNumber,
      department: student.department,
      date: targetDate,
      sessionLabel: typeof sessionLabel === 'string' && sessionLabel.trim() ? sessionLabel.trim() : 'Sunday Assembly',
      method: method === 'qr' ? 'qr' : 'manual',
      markedBy: req.authUser!.username,
    });
    res.status(alreadyPresent ? 200 : 201).json({ record, student, alreadyPresent });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/attendance/bulk-check-in', requireStaff, async (req, res) => {
  try {
    const { studentIds, date, sessionLabel } = req.body || {};
    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      res.status(400).json({ error: 'Select at least one student to mark present.' });
      return;
    }

    const targetDate = typeof date === 'string' && date ? date : new Date().toISOString().slice(0, 10);
    const label = typeof sessionLabel === 'string' && sessionLabel.trim() ? sessionLabel.trim() : 'Sunday Assembly';
    const allStudents = await listStudents();
    const studentMap = new Map(allStudents.map((s) => [s.id, s]));

    const added: unknown[] = [];
    const alreadyPresent: unknown[] = [];

    for (const rawId of studentIds) {
      const student = studentMap.get(String(rawId));
      if (!student || student.status !== 'approved') continue;
      if (!canAccessDepartment(req.authUser!, student.department)) continue;

      const result = await recordAttendance({
        studentId: student.id,
        studentName: student.fullName,
        idNumber: student.idNumber,
        department: student.department,
        date: targetDate,
        sessionLabel: label,
        method: 'manual',
        markedBy: req.authUser!.username,
      });

      if (result.alreadyPresent) {
        alreadyPresent.push(result.record);
      } else {
        added.push(result.record);
      }
    }

    res.status(201).json({
      added,
      alreadyPresent,
      addedCount: added.length,
      alreadyPresentCount: alreadyPresent.length,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/attendance/bulk-delete', requireStaff, async (req, res) => {
  try {
    const { ids } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ error: 'Select at least one attendance record.' });
      return;
    }

    const deletedIds: string[] = [];
    for (const rawId of ids) {
      const id = String(rawId || '').trim();
      if (!id) continue;
      const existing = await getAttendanceById(id);
      if (!existing) continue;
      if (!canAccessDepartment(req.authUser!, existing.department)) continue;
      const ok = await deleteAttendance(existing.id);
      if (ok) deletedIds.push(existing.id);
    }

    res.json({ ok: true, deletedIds });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/attendance/:id', requireStaff, async (req, res) => {
  try {
    const existing = await getAttendanceById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    if (!canAccessDepartment(req.authUser!, existing.department)) {
      res.status(403).json({ error: 'Department access denied.' });
      return;
    }
    await deleteAttendance(existing.id);
    res.json({ ok: true, id: existing.id });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------- Lesson Library ----------
router.get('/lessons', requireStaff, async (req, res) => {
  try {
    const lessons = await listLessons();
    const scoped =
      req.authUser!.role === 'teacher'
        ? lessons.filter((l) => canAccessDepartment(req.authUser!, l.department))
        : lessons;
    res.json({ lessons: scoped });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/lessons', requireStaff, async (req, res) => {
  try {
    const { department, titleAm, titleEn, summaryAm, summaryEn, contentUrlOrBody, scheduleNoteAm, scheduleNoteEn } =
      req.body || {};
    if (!VALID_DEPTS.includes(department)) {
      res.status(400).json({ error: 'Invalid department.' });
      return;
    }
    if (!canAccessDepartment(req.authUser!, department)) {
      res.status(403).json({ error: 'Department access denied.' });
      return;
    }
    if (typeof titleEn !== 'string' || !titleEn.trim()) {
      res.status(400).json({ error: 'Lesson title is required.' });
      return;
    }

    const lesson = await createLesson({
      department,
      titleAm: String(titleAm || titleEn).trim(),
      titleEn: titleEn.trim(),
      summaryAm: String(summaryAm || '').trim(),
      summaryEn: String(summaryEn || '').trim(),
      contentUrlOrBody: String(contentUrlOrBody || '').trim(),
      scheduleNoteAm: String(scheduleNoteAm || '').trim(),
      scheduleNoteEn: String(scheduleNoteEn || '').trim(),
      createdBy: req.authUser!.username,
    });
    res.status(201).json({ lesson });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/lessons/:id', requireStaff, async (req, res) => {
  try {
    const all = await listLessons();
    const target = all.find((l) => l.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    if (!canAccessDepartment(req.authUser!, target.department)) {
      res.status(403).json({ error: 'Department access denied.' });
      return;
    }
    await deleteLesson(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------- Support & Leave Desk ----------
router.get('/tickets', requireStaff, async (req, res) => {
  try {
    const tickets = await listSupportTickets();
    const scoped =
      req.authUser!.role === 'teacher'
        ? tickets.filter((t) => canAccessDepartment(req.authUser!, t.department) || t.department === 'GEN')
        : tickets;
    res.json({ tickets: scoped });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/tickets/:id/reply', requireStaff, async (req, res) => {
  try {
    const tickets = await listSupportTickets();
    const target = tickets.find((t) => t.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (!canAccessDepartment(req.authUser!, target.department) && target.department !== 'GEN') {
      res.status(403).json({ error: 'Department access denied.' });
      return;
    }
    const { replyText, status } = req.body || {};
    if (typeof replyText !== 'string' || !replyText.trim()) {
      res.status(400).json({ error: 'Reply text is required.' });
      return;
    }

    const updated = await updateSupportTicket(target.id, {
      adminReply: replyText.trim(),
      repliedBy: req.authUser!.username,
      status: status === 'closed' ? 'closed' : 'replied',
    });

    let telegramDelivered = false;
    if (target.telegramId) {
      const result = await sendTelegramMessage(
        target.telegramId,
        `💬 Reply from Bete Abreham Sunday School Desk (${req.authUser!.fullName}):\n\n${replyText.trim()}`
      );
      telegramDelivered = result.ok;
    }

    res.json({ ticket: updated, telegramDelivered });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/tickets/:id', requireStaff, async (req, res) => {
  try {
    const tickets = await listSupportTickets();
    const target = tickets.find((t) => t.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (!canAccessDepartment(req.authUser!, target.department) && target.department !== 'GEN') {
      res.status(403).json({ error: 'Department access denied.' });
      return;
    }
    const { status } = req.body || {};
    if (status !== 'open' && status !== 'replied' && status !== 'closed') {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const updated = await updateSupportTicket(target.id, { status });
    res.json({ ticket: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/tickets/:id/close', requireStaff, async (req, res) => {
  try {
    const tickets = await listSupportTickets();
    const target = tickets.find((t) => t.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (!canAccessDepartment(req.authUser!, target.department) && target.department !== 'GEN') {
      res.status(403).json({ error: 'Department access denied.' });
      return;
    }
    const updated = await updateSupportTicket(target.id, { status: 'closed' });
    res.json({ ticket: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/tickets/:id', requireAdminOrSuper, async (req, res) => {
  try {
    const deleted = await deleteSupportTicket(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------- Broadcast Center ----------
router.get('/broadcasts', requireAdminOrSuper, async (_req, res) => {
  try {
    const broadcasts = await listBroadcasts();
    res.json({ broadcasts });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/broadcasts/:id', requireAdminOrSuper, async (req, res) => {
  try {
    const deleted = await deleteBroadcastLog(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Broadcast not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------- Super Admin Website, Jubilee, Alumni & Admin Management ----------
router.put('/site-config', requireSuperAdmin, async (req, res) => {
  try {
    const current = await getPublicSiteConfig();
    const incoming = req.body as Partial<PublicSiteConfig>;
    let nextChurchPhoto = current.churchPhotoDataUrl;
    if (incoming.churchPhotoDataUrl === '') {
      nextChurchPhoto = undefined;
    } else if (typeof incoming.churchPhotoDataUrl === 'string' && incoming.churchPhotoDataUrl !== current.churchPhotoDataUrl) {
      const check = validatePhotoDataUrl(incoming.churchPhotoDataUrl);
      if (!check.valid) {
        res.status(400).json({ error: check.reason });
        return;
      }
      nextChurchPhoto = check.value;
    }

    const merged: PublicSiteConfig = {
      ...current,
      ...incoming,
      contactPhone: typeof incoming.contactPhone === 'string' ? incoming.contactPhone.trim() : current.contactPhone,
      googleMapsUrl:
        typeof incoming.googleMapsUrl === 'string' && /^https?:\/\//i.test(incoming.googleMapsUrl.trim())
          ? incoming.googleMapsUrl.trim()
          : current.googleMapsUrl,
      churchPhotoDataUrl: nextChurchPhoto,
    };
    const saved = await savePublicSiteConfig(merged);
    res.json({ config: saved });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/alumni', requireAdminOrSuper, async (_req, res) => {
  try {
    const memories = await listAlumniMemories(false);
    res.json({ memories });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/alumni/:id', requireAdminOrSuper, async (req, res) => {
  try {
    const { status } = req.body || {};
    if (status !== 'approved' && status !== 'rejected' && status !== 'pending') {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const updated = await updateAlumniMemoryStatus(req.params.id, status, req.authUser!.username);
    if (!updated) {
      res.status(404).json({ error: 'Alumni submission not found.' });
      return;
    }
    res.json({ memory: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/alumni/:id', requireAdminOrSuper, async (req, res) => {
  try {
    const ok = await deleteAlumniMemory(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Alumni submission not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/alumni/export.csv', requireAdminOrSuper, async (_req, res) => {
  try {
    const all = await listAlumniMemories(false);
    const esc = (v: string | boolean | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['ID', 'Full Name', 'Era', 'Department', 'Contact', 'Attending Jubilee', 'Status', 'Memory', 'Created At'].join(',');
    const rows = all.map((m) =>
      [
        esc(m.id),
        esc(m.fullName),
        esc(m.era),
        esc(m.department),
        esc(m.contactHandle),
        esc(m.attendingJubilee ? 'Yes' : 'No'),
        esc(m.status),
        esc(m.memoryText),
        esc(m.createdAt),
      ].join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bete-abreham-50th-alumni.csv"');
    res.send('\uFEFF' + [header, ...rows].join('\n'));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------- Super Admin Account Management (Zewdneh Only) ----------
router.get('/users', requireSuperAdmin, async (_req, res) => {
  try {
    const users = await listAdminUsers();
    const safeUsers = users.map(({ passwordHash: _omitted, ...u }) => u);
    const hasSuper = safeUsers.some((u) => u.role === 'super_admin');
    if (!hasSuper) {
      safeUsers.unshift({
        id: 'admin_zewdneh',
        username: 'Zewdneh',
        fullName: 'Zewdneh',
        role: 'super_admin',
        departments: VALID_DEPTS,
        email: process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() || undefined,
        telegramId: '',
        active: true,
        createdAt: new Date().toISOString(),
      });
    }
    res.json({ users: safeUsers });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/users', requireSuperAdmin, async (req, res) => {
  try {
    const { username, fullName, role, departments, email, telegramId, password } = req.body || {};
    if (typeof username !== 'string' || username.trim().length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }
    if (username.trim().toLowerCase() === 'zewdneh' || role === 'super_admin') {
      res.status(400).json({ error: 'Zewdneh is the sole super_admin. Create admin or teacher accounts only.' });
      return;
    }
    if (role !== 'admin' && role !== 'teacher') {
      res.status(400).json({ error: 'Role must be admin or teacher.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Initial password must be at least 8 characters.' });
      return;
    }
    const duplicate = await findAdminByUsername(username);
    if (duplicate) {
      res.status(409).json({ error: 'Username already exists.' });
      return;
    }

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (cleanEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid Google email address.' });
        return;
      }
      const dupEmail = await findAdminByEmail(cleanEmail);
      if (dupEmail) {
        res.status(409).json({ error: 'That Google email is already linked to another staff account.' });
        return;
      }
    }

    const validDepts = Array.isArray(departments)
      ? (departments.filter((d) => VALID_DEPTS.includes(d)) as DepartmentCode[])
      : VALID_DEPTS;

    const created: StoredAdminUser = {
      id: `adm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      username: username.trim(),
      fullName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : username.trim(),
      role: role as AdminRole,
      departments: validDepts.length > 0 ? validDepts : ['GEN'],
      ...(cleanEmail ? { email: cleanEmail } : {}),
      telegramId: typeof telegramId === 'string' ? telegramId.trim() : '',
      active: true,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };

    await saveAdminUser(created);
    const { passwordHash: _omitted, ...safe } = created;
    res.status(201).json({ user: safe });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/users/:id', requireSuperAdmin, async (req, res) => {
  try {
    let existing = await getAdminById(req.params.id);
    if (!existing && req.params.id === 'admin_zewdneh') {
      existing = await findAdminByUsername('Zewdneh');
      if (!existing) {
        existing = {
          id: 'admin_zewdneh',
          username: 'Zewdneh',
          fullName: 'Zewdneh',
          role: 'super_admin',
          departments: VALID_DEPTS,
          email: process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() || undefined,
          telegramId: '',
          active: true,
          createdAt: new Date().toISOString(),
        };
      }
    }
    if (!existing) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const { fullName, role, departments, email, telegramId, active, newPassword } = req.body || {};

    let nextEmail = existing.email;
    if (typeof email === 'string') {
      const normalizedEmail = email.trim().toLowerCase();
      if (normalizedEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
          res.status(400).json({ error: 'Please enter a valid Google email address.' });
          return;
        }
        const dupEmail = await findAdminByEmail(normalizedEmail);
        if (dupEmail && dupEmail.id !== existing.id) {
          res.status(409).json({ error: 'That Google email is already linked to another staff account.' });
          return;
        }
      }
      nextEmail = normalizedEmail || undefined;
    }

    const nextPasswordHash =
      typeof newPassword === 'string' && newPassword.length >= 8
        ? hashPassword(newPassword)
        : existing.passwordHash;

    if (existing.role === 'super_admin') {
      // Allow Zewdneh to update his own email, telegramId or password, never demote
      const { email: _oldEmail, passwordHash: _oldHash, ...baseSuper } = existing;
      const updatedSuper: StoredAdminUser = {
        ...baseSuper,
        ...(nextEmail ? { email: nextEmail } : {}),
        telegramId: typeof telegramId === 'string' ? telegramId.trim() : existing.telegramId,
        ...(nextPasswordHash ? { passwordHash: nextPasswordHash } : {}),
      };
      await saveAdminUser(updatedSuper);
      const { passwordHash: _omitted, ...safe } = updatedSuper;
      res.json({ user: safe });
      return;
    }

    const nextRole = role === 'admin' || role === 'teacher' ? role : existing.role;
    const validDepts = Array.isArray(departments)
      ? (departments.filter((d) => VALID_DEPTS.includes(d)) as DepartmentCode[])
      : existing.departments;

    const { email: _oldStaffEmail, passwordHash: _oldStaffHash, ...baseStaff } = existing;
    const updated: StoredAdminUser = {
      ...baseStaff,
      fullName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : existing.fullName,
      role: nextRole,
      departments: validDepts,
      ...(nextEmail ? { email: nextEmail } : {}),
      telegramId: typeof telegramId === 'string' ? telegramId.trim() : existing.telegramId,
      active: typeof active === 'boolean' ? active : existing.active,
      ...(nextPasswordHash ? { passwordHash: nextPasswordHash } : {}),
    };
    await saveAdminUser(updated);
    const { passwordHash: _omitted, ...safe } = updated;
    res.json({ user: safe });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/users/:id', requireSuperAdmin, async (req, res) => {
  try {
    const existing = await getAdminById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (existing.role === 'super_admin') {
      res.status(403).json({ error: 'The sole super_admin account (Zewdneh) cannot be deleted.' });
      return;
    }
    await deleteAdminUser(existing.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Export helper route logic for /api/telegram/send
export async function handleTelegramProxySend(
  senderUsername: string,
  targetDepartment: DepartmentCode | 'ALL' | 'DIRECT',
  message: string,
  directChatId?: string
) {
  if (targetDepartment === 'DIRECT' && directChatId) {
    const res = await sendTelegramMessage(directChatId, message);
    return { recipientCount: 1, sentCount: res.ok ? 1 : 0, failedCount: res.ok ? 0 : 1, error: res.error };
  }

  const students = await listStudents();
  const recipients = students.filter(
    (s) =>
      s.status === 'approved' &&
      s.telegramId &&
      (targetDepartment === 'ALL' || s.department === targetDepartment)
  );

  const uniqueChatIds = Array.from(new Set(recipients.map((s) => s.telegramId!)));
  let sentCount = 0;
  let failedCount = 0;
  for (const chatId of uniqueChatIds) {
    const result = await sendTelegramMessage(chatId, message);
    if (result.ok) sentCount++;
    else failedCount++;
  }

  const log = await createBroadcastLog({
    targetDepartment: targetDepartment === 'DIRECT' ? 'ALL' : targetDepartment,
    message,
    recipientCount: uniqueChatIds.length,
    sentCount,
    failedCount,
    sentBy: senderUsername,
  });

  return { log, recipientCount: uniqueChatIds.length, sentCount, failedCount };
}

// ---------- Official Telegram Channel Publishing & AI Writer ----------
const VALID_CHANNEL_LANGUAGES: ChannelPostLanguage[] = ['am', 'en', 'both'];
const VALID_CHANNEL_CATEGORIES: ChannelPostCategory[] = [
  'sunday_lesson',
  'feast_event',
  'choir_mezmur',
  'jubilee_update',
  'general_notice',
];

// Safe non-secret status visible to admin & super_admin (no botToken, no super_admin name)
router.get('/channel/status', requireAdminOrSuper, async (_req, res) => {
  try {
    const status = await getPublicChannelStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// List published official channel posts (admin & super_admin)
router.get('/channel/posts', requireAdminOrSuper, async (_req, res) => {
  try {
    const posts = await listChannelPosts();
    res.json({ posts });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Remove a post entry from dashboard history (admin & super_admin)
router.delete('/channel/posts/:id', requireAdminOrSuper, async (req, res) => {
  try {
    const ok = await deleteChannelPost(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Channel post record not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Generate a ready-to-publish Amharic/English/Bilingual channel post via Gemini AI
router.post('/channel/ai-write', requireAdminOrSuper, async (req, res) => {
  try {
    const { topic, language, category, includeEmojis, includeHashtags } = req.body || {};
    if (typeof topic !== 'string' || !topic.trim()) {
      res.status(400).json({ error: 'Please enter a topic or brief details for the AI Writer.' });
      return;
    }
    const safeLang: ChannelPostLanguage = VALID_CHANNEL_LANGUAGES.includes(language) ? language : 'both';
    const safeCategory: ChannelPostCategory = VALID_CHANNEL_CATEGORIES.includes(category)
      ? category
      : 'general_notice';

    const generatedText = await generateChannelPost({
      topic: topic.slice(0, 1500),
      language: safeLang,
      category: safeCategory,
      includeEmojis: includeEmojis !== false,
      includeHashtags: includeHashtags !== false,
    });
    res.json({ text: generatedText });
  } catch (err) {
    const msg = (err as Error).message || 'AI Writer request failed.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

// Publish text and/or uploaded image directly to the official Telegram channel
router.post('/channel/publish', requireAdminOrSuper, async (req, res) => {
  try {
    const { messageText, imageDataUrl, category, language, aiGenerated } = req.body || {};
    const text = typeof messageText === 'string' ? messageText.trim() : '';
    let validatedImage: string | undefined;

    if (typeof imageDataUrl === 'string' && imageDataUrl.trim()) {
      const check = validatePhotoDataUrl(imageDataUrl);
      if (!check.valid) {
        res.status(400).json({ error: check.reason || 'Invalid image.' });
        return;
      }
      validatedImage = check.value;
    }

    if (!text && !validatedImage) {
      res.status(400).json({ error: 'Please enter post text or attach an image.' });
      return;
    }
    if (text.length > 4000) {
      res.status(400).json({ error: 'Message exceeds Telegram text limit (4000 characters).' });
      return;
    }

    const published = await publishToOfficialChannel({
      text,
      imageDataUrl: validatedImage,
    });

    const record = await createChannelPost({
      channelHandle: published.channelHandle,
      messageText: text,
      category: VALID_CHANNEL_CATEGORIES.includes(category) ? category : undefined,
      language: VALID_CHANNEL_LANGUAGES.includes(language) ? language : undefined,
      hasImage: Boolean(validatedImage),
      imageDataUrl: validatedImage,
      telegramMessageId: published.telegramMessageId,
      aiGenerated: Boolean(aiGenerated),
      postedBy: req.authUser!.fullName || req.authUser!.username,
    });

    res.status(201).json({ post: record });
  } catch (err) {
    const msg = (err as Error).message || 'Failed to publish to channel.';
    const status = msg.includes('not configured') ? 400 : 500;
    res.status(status).json({ error: msg });
  }
});

// Super Admin ONLY: Read, update, and verify the official channel & bot integration
router.get('/channel/config', requireSuperAdmin, async (_req, res) => {
  try {
    const view = await getSuperAdminChannelView();
    res.json(view);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.put('/channel/config', requireSuperAdmin, async (req, res) => {
  try {
    const { channelHandle, botToken, clearDedicatedToken } = req.body || {};
    const existing = await getChannelIntegrationConfig();
    const normalizedHandle =
      typeof channelHandle === 'string' ? normalizeChannelHandle(channelHandle) : '';

    if (!normalizedHandle) {
      res.status(400).json({ error: 'Please enter the official channel @username or numeric chat ID (-100...).' });
      return;
    }

    let nextToken = existing?.botToken;
    if (clearDedicatedToken === true) {
      nextToken = undefined;
    } else if (typeof botToken === 'string' && botToken.trim()) {
      const trimmedToken = botToken.trim();
      if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(trimmedToken)) {
        res.status(400).json({ error: 'Invalid Telegram bot token format.' });
        return;
      }
      nextToken = trimmedToken;
    }

    const tokenToTest = nextToken || process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
    if (!tokenToTest) {
      res.status(400).json({
        error: 'Provide a dedicated bot token or configure TELEGRAM_BOT_TOKEN on the server.',
      });
      return;
    }

    const check = await verifyChannelAccess(tokenToTest, normalizedHandle);
    if (!check.ok) {
      res.status(400).json({ error: check.error || 'Could not verify bot access to the channel.' });
      return;
    }

    await saveChannelIntegrationConfig({
      channelHandle: normalizedHandle,
      ...(nextToken ? { botToken: nextToken } : {}),
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser!.username,
    });

    const view = await getSuperAdminChannelView();
    res.json({
      ...view,
      channelTitle: check.channelTitle,
      verified: true,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/channel/test', requireSuperAdmin, async (_req, res) => {
  try {
    const creds = await resolveChannelCredentials();
    if (!creds.channelHandle || !creds.botToken) {
      res.status(400).json({ error: 'Channel handle and bot token must be configured first.' });
      return;
    }
    const check = await verifyChannelAccess(creds.botToken, creds.channelHandle);
    if (!check.ok) {
      res.status(400).json({ error: check.error || 'Channel verification failed.' });
      return;
    }
    res.json({ ok: true, botUsername: check.botUsername, channelTitle: check.channelTitle });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------- Official Parish Photo Gallery ----------
const VALID_GALLERY_CATEGORIES: GalleryCategory[] = [
  'heritage',
  'liturgy',
  'education',
  'fellowship',
  'events',
];

router.get('/gallery', requireAdminOrSuper, async (_req, res) => {
  try {
    const items = await listGalleryItems();
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/gallery', requireAdminOrSuper, async (req, res) => {
  try {
    const { titleAm, titleEn, captionAm, captionEn, category, imageDataUrl, dateLabel } = req.body || {};
    const safeTitleAm = typeof titleAm === 'string' ? titleAm.trim() : '';
    const safeTitleEn = typeof titleEn === 'string' ? titleEn.trim() : '';
    if (!safeTitleAm && !safeTitleEn) {
      res.status(400).json({ error: 'Please provide a title in Amharic or English.' });
      return;
    }
    const check = validatePhotoDataUrl(imageDataUrl);
    if (!check.valid || !check.value) {
      res.status(400).json({ error: check.reason || 'Please upload a valid JPG, PNG, or WebP photo.' });
      return;
    }
    const safeCategory: GalleryCategory = VALID_GALLERY_CATEGORIES.includes(category)
      ? category
      : 'events';

    const item = await createGalleryItem({
      titleAm: safeTitleAm || safeTitleEn,
      titleEn: safeTitleEn || safeTitleAm,
      captionAm: typeof captionAm === 'string' ? captionAm.trim().slice(0, 400) : undefined,
      captionEn: typeof captionEn === 'string' ? captionEn.trim().slice(0, 400) : undefined,
      category: safeCategory,
      imageDataUrl: check.value,
      dateLabel: typeof dateLabel === 'string' ? dateLabel.trim().slice(0, 40) : undefined,
      uploadedBy: req.authUser!.fullName || req.authUser!.username,
    });
    res.status(201).json({ item });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/gallery/:id', requireAdminOrSuper, async (req, res) => {
  try {
    const ok = await deleteGalleryItem(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Gallery photo not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
