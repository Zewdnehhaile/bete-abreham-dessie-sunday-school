import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  findStudentsByTelegramId,
  getPublicSiteConfig,
  getStudentById,
  listAttendance,
  listLessons,
} from '../services/datastore.js';
import { generateStudentIdCardPng } from '../services/idCardGenerator.js';

const router = Router();

router.get('/portal', requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser!;
    if (authUser.role !== 'parent' || !authUser.telegramId) {
      res.status(403).json({ error: 'Parent or verified student Telegram session required.' });
      return;
    }

    const linked = (await findStudentsByTelegramId(authUser.telegramId)).filter((s) => s.status === 'approved');
    const studentIds = new Set(linked.map((s) => s.id));
    const departments = new Set(linked.map((s) => s.department));

    const [allAttendance, allLessons, siteConfig] = await Promise.all([
      listAttendance(),
      listLessons(),
      getPublicSiteConfig(),
    ]);

    const attendance = allAttendance.filter((a) => studentIds.has(a.studentId));
    const lessons = allLessons.filter((l) => departments.has(l.department));
    const schedules = siteConfig.departmentSchedules.filter((s) => departments.has(s.code));

    res.json({
      students: linked,
      attendance,
      lessons,
      schedules,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/id-card/:studentId', requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser!;
    if (authUser.role !== 'parent' || !authUser.telegramId) {
      res.status(403).json({ error: 'Parent session required.' });
      return;
    }
    const student = await getStudentById(req.params.studentId);
    if (
      !student ||
      student.status !== 'approved' ||
      (student.telegramId !== authUser.telegramId && student.parentTelegramId !== authUser.telegramId)
    ) {
      res.status(403).json({ error: 'Access denied to this ID card.' });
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

export default router;
