import mongoose from 'mongoose';
import type { Router, Request, Response } from 'express';
import { AuthenticatedRequest, hasAnyRole, requireAuth, requireRoles } from '../auth.js';
import {
  createClassSchema,
  createPeriodSchema,
  createStudentSchema,
  createSubjectSchema,
  validateBody,
} from '../middleware/validate.js';
import {
  ClassModel,
  type ISubSubject,
  Period,
  ReportMapping,
  Student,
  Subject,
  TeacherSubject,
  User,
} from '../models.js';
import { sanitizeTingkatList } from '../utils.js';
import { applyReportMappingForTingkat, sanitizePlainValue } from './helpers.js';

export function registerAcademicRoutes(router: Router): void {
  // --- PERIODS ---
  router.get('/periods', requireAuth, async (_req: Request, res: Response) => {
    const periods = await Period.find().sort({ tahun_ajaran: -1, semester: 1, type: -1 });
    res.json(periods);
  });

  router.post('/periods', requireAuth, requireRoles('kurikulum', 'admin'), validateBody(createPeriodSchema), async (req: Request, res: Response) => {
    try {
      const tahun_ajaran = typeof req.body?.tahun_ajaran === 'string' ? req.body.tahun_ajaran.trim() : '';
      const semester = req.body?.semester;
      const type = req.body?.type;
      const titimangsa = typeof req.body?.titimangsa === 'string' ? req.body.titimangsa.trim() : '';
      if (!tahun_ajaran || !['Ganjil', 'Genap'].includes(semester) || !['STS', 'ASAS'].includes(type)) {
        res.status(400).json({ error: 'Data Tahun Ajaran, Semester, dan Jenis Rapor wajib valid.' });
        return;
      }
      const created = await Period.create({ tahun_ajaran, semester, type, titimangsa, is_active: false });
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menambah periode.' });
    }
  });

  router.put('/periods/:id', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const period = await Period.findById(req.params.id);
    if (!period) {
      res.status(404).json({ error: 'Periode tidak ditemukan.' });
      return;
    }
    if (typeof req.body?.titimangsa === 'string') period.titimangsa = req.body.titimangsa.trim();
    if (typeof req.body?.tahun_ajaran === 'string' && req.body.tahun_ajaran.trim()) {
      period.tahun_ajaran = req.body.tahun_ajaran.trim();
    }
    if (req.body?.semester && ['Ganjil', 'Genap'].includes(req.body.semester)) {
      period.semester = req.body.semester;
    }
    if (req.body?.type && ['STS', 'ASAS'].includes(req.body.type)) {
      period.type = req.body.type;
    }
    await period.save();
    res.json(period);
  });

  router.delete('/periods/:id', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const period = await Period.findById(req.params.id);
    if (!period) {
      res.status(404).json({ error: 'Periode tidak ditemukan.' });
      return;
    }
    if (period.is_active) {
      res.status(400).json({ error: 'Periode yang sedang aktif tidak dapat dihapus. Aktifkan periode lain terlebih dahulu.' });
      return;
    }
    await Period.findByIdAndDelete(period._id);
    res.json({ message: 'Periode berhasil dihapus.' });
  });

  router.post('/periods/:id/activate', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const target = await Period.findById(req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Periode tidak ditemukan.' });
      return;
    }
    await Period.updateMany({}, { $set: { is_active: false } });
    const updated = await Period.findByIdAndUpdate(
      target._id,
      { $set: { is_active: true } },
      { new: true }
    );
    res.json(updated);
  });

  // --- CLASSES ---
  router.get('/classes', requireAuth, async (_req: Request, res: Response) => {
    const [classes, counts] = await Promise.all([
      ClassModel.find({ is_active: true })
        .populate('wali_kelas_id', 'nama_lengkap gelar nip ttd_path')
        .sort({ tingkat: 1, nama_kelas: 1 }),
      Student.aggregate([
        { $match: { is_active: true, kelas_id: { $ne: null } } },
        { $group: { _id: '$kelas_id', count: { $sum: 1 } } },
      ]),
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
    const result = classes.map((c) => ({
      ...c.toObject(),
      studentCount: countMap.get(String(c._id)) || 0,
    }));
    res.json(result);
  });

  router.post('/classes', requireAuth, requireRoles('kurikulum', 'admin'), validateBody(createClassSchema), async (req: Request, res: Response) => {
    const nama_kelas = typeof req.body?.nama_kelas === 'string' ? req.body.nama_kelas.trim() : '';
    const tingkat = Number(req.body?.tingkat || 1);
    const wali_kelas_id = req.body?.wali_kelas_id || null;
    if (!nama_kelas) {
      res.status(400).json({ error: 'Nama kelas wajib diisi.' });
      return;
    }
    const created = await ClassModel.create({ nama_kelas, tingkat, wali_kelas_id });
    res.status(201).json(created);
  });

  router.put('/classes/:id', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const cls = await ClassModel.findById(req.params.id);
    if (!cls) {
      res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return;
    }
    if (typeof req.body?.nama_kelas === 'string' && req.body.nama_kelas.trim()) {
      cls.nama_kelas = req.body.nama_kelas.trim();
    }
    if (req.body?.tingkat !== undefined) cls.tingkat = Number(req.body.tingkat);
    if (req.body?.wali_kelas_id !== undefined) cls.wali_kelas_id = req.body.wali_kelas_id || null;
    await cls.save();
    const populated = await cls.populate('wali_kelas_id', 'nama_lengkap gelar nip ttd_path');
    res.json(populated);
  });

  router.delete('/classes/:id', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    await ClassModel.findByIdAndUpdate(req.params.id, { is_active: false });
    res.json({ message: 'Kelas dinonaktifkan.' });
  });

  // --- CLASS MEMBERS (ANGGOTA KELAS) ---
  router.get('/classes/:id/members', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const cls = await ClassModel.findById(req.params.id).populate('wali_kelas_id', 'nama_lengkap gelar nip ttd_path');
    if (!cls) {
      res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return;
    }
    const [members, unassigned] = await Promise.all([
      Student.find({ is_active: true, kelas_id: cls._id })
        .sort({ nama: 1 })
        .collation({ locale: 'id', strength: 2 }),
      Student.find({ is_active: true, kelas_id: null })
        .sort({ nama: 1 })
        .collation({ locale: 'id', strength: 2 }),
    ]);
    res.json({ classInfo: cls, members, unassigned });
  });

  router.post('/classes/:id/members/add', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const cls = await ClassModel.findById(req.params.id);
    if (!cls) {
      res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return;
    }
    const studentIds = Array.isArray(req.body?.studentIds)
      ? req.body.studentIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
    if (studentIds.length === 0) {
      res.status(400).json({ error: 'Pilih minimal 1 murid untuk ditambahkan ke kelas.' });
      return;
    }
    const result = await Student.updateMany(
      { _id: { $in: studentIds }, is_active: true },
      { $set: { kelas_id: cls._id } }
    );
    res.json({
      message: `${result.modifiedCount} murid berhasil ditambahkan ke kelas ${cls.nama_kelas}.`,
      modifiedCount: result.modifiedCount,
    });
  });

  router.post('/classes/:id/members/remove', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const cls = await ClassModel.findById(req.params.id);
    if (!cls) {
      res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return;
    }
    const studentIds = Array.isArray(req.body?.studentIds)
      ? req.body.studentIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
    if (studentIds.length === 0) {
      res.status(400).json({ error: 'Pilih minimal 1 murid untuk dikeluarkan dari kelas.' });
      return;
    }
    const result = await Student.updateMany(
      { _id: { $in: studentIds }, kelas_id: cls._id },
      { $set: { kelas_id: null } }
    );
    res.json({
      message: `${result.modifiedCount} murid dikeluarkan dari kelas ${cls.nama_kelas} (data murid tetap tersimpan di database).`,
      modifiedCount: result.modifiedCount,
    });
  });

  // --- STUDENTS (MURID) ---
  router.get('/students', requireAuth, async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.include_inactive !== 'true') {
      filter.is_active = true;
    }
    if (req.query.unassigned === 'true') {
      filter.kelas_id = null;
    } else if (typeof req.query.kelas_id === 'string' && req.query.kelas_id) {
      filter.kelas_id = req.query.kelas_id;
    }
    const students = await Student.find(filter)
      .populate('kelas_id', 'nama_kelas tingkat')
      .sort({ nama: 1 })
      .collation({ locale: 'id', strength: 2 });
    res.json(students);
  });

  router.post('/students', requireAuth, requireRoles('kurikulum', 'admin'), validateBody(createStudentSchema), async (req: Request, res: Response) => {
    const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim().toUpperCase() : '';
    const kelas_id = req.body?.kelas_id || null;
    if (!nama) {
      res.status(400).json({ error: 'Nama murid wajib diisi.' });
      return;
    }
    const created = await Student.create({
      nama,
      nisn: typeof req.body?.nisn === 'string' ? req.body.nisn.trim() : '',
      nis: typeof req.body?.nis === 'string' ? req.body.nis.trim() : '',
      jk: req.body?.jk === 'P' ? 'P' : 'L',
      kelas_id,
      is_active: true,
    });
    res.status(201).json(created);
  });

  router.put('/students/:id', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const student = await Student.findById(req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Data murid tidak ditemukan.' });
      return;
    }
    if (typeof req.body?.nama === 'string' && req.body.nama.trim()) student.nama = req.body.nama.trim().toUpperCase();
    if (typeof req.body?.nisn === 'string') student.nisn = req.body.nisn.trim();
    if (typeof req.body?.nis === 'string') student.nis = req.body.nis.trim();
    if (req.body?.jk === 'L' || req.body?.jk === 'P') student.jk = req.body.jk;
    if (req.body?.kelas_id !== undefined) student.kelas_id = req.body.kelas_id || null;
    if (typeof req.body?.is_active === 'boolean') student.is_active = req.body.is_active;
    await student.save();
    res.json(student);
  });

  router.delete('/students/:id', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    await Student.findByIdAndUpdate(req.params.id, { is_active: false });
    res.json({ message: 'Murid berhasil dinonaktifkan (soft delete).' });
  });


  // --- SUBJECTS & MAPPING RAPOR ---
  router.get('/subjects', requireAuth, async (_req: Request, res: Response) => {
    const subjects = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
    res.json(subjects);
  });

  router.post('/subjects', requireAuth, requireRoles('kurikulum', 'admin'), validateBody(createSubjectSchema), async (req: Request, res: Response) => {
    const nama_mapel = typeof req.body?.nama_mapel === 'string' ? req.body.nama_mapel.trim() : '';
    if (!nama_mapel) {
      res.status(400).json({ error: 'Nama mata pelajaran wajib diisi.' });
      return;
    }
    const rawKelompok = typeof req.body?.kelompok === 'string' ? req.body.kelompok : '';
    const kelompok = ['A', 'B', 'C', 'Mulok', ''].includes(rawKelompok) ? rawKelompok : '';
    const is_mulok = Boolean(req.body?.is_mulok) || kelompok === 'Mulok';
    const mainFormat = ['angka', 'huruf', 'level'].includes(req.body?.format_nilai) ? req.body.format_nilai : 'angka';
    const subMapel = Array.isArray(req.body?.sub_mapel)
      ? req.body.sub_mapel
          .filter((s: { nama_sub?: string }) => s?.nama_sub && s.nama_sub.trim())
          .map((s: { nama_sub: string; kkm?: number; format_nilai?: string; is_active?: boolean; tingkat?: unknown }) => {
            const subFormat = ['angka', 'huruf', 'level'].includes(s.format_nilai || '') ? s.format_nilai! : 'angka';
            return {
              nama_sub: s.nama_sub.trim(),
              kkm: subFormat === 'angka' ? Number(s.kkm ?? 75) : 0,
              format_nilai: subFormat,
              is_active: s.is_active !== false,
              tingkat: sanitizeTingkatList(s.tingkat),
            };
          })
      : [];

    const created = await Subject.create({
      nama_mapel,
      kode_mapel: typeof req.body?.kode_mapel === 'string' ? req.body.kode_mapel.trim().toUpperCase() : '',
      kelompok,
      is_mulok,
      kkm: mainFormat === 'angka' ? Number(req.body?.kkm ?? 75) : 0,
      format_nilai: mainFormat,
      sub_mapel: subMapel,
      urutan: Number(req.body?.urutan || 99),
      is_dapodik: false,
      is_active: true,
    });
    res.status(201).json(created);
  });

  router.get('/subjects/mapping', requireAuth, async (req: Request, res: Response) => {
    try {
      const classes = await ClassModel.find({ is_active: true }).select('tingkat').lean();
      const dynamicTingkats = Array.from(
        new Set(classes.map((c) => Number(c.tingkat)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 12))
      ).sort((a, b) => a - b);
      const availableTingkats = dynamicTingkats.length > 0 ? dynamicTingkats : [7, 8, 9];

      const requestedTingkat = Number(req.query.tingkat);
      const tingkat =
        Number.isInteger(requestedTingkat) && requestedTingkat >= 1 && requestedTingkat <= 12
          ? requestedTingkat
          : availableTingkats[0];

      const baseSubjects = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
      const { subjects, hasCustomMapping } = await applyReportMappingForTingkat(baseSubjects, tingkat);

      res.json({
        tingkat,
        hasCustomMapping,
        availableTingkats,
        subjects,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat mapping rapor.' });
    }
  });

  router.put('/subjects/mapping/bulk', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const rawTingkat = req.body?.tingkat;
      const hasTingkat = rawTingkat !== undefined && rawTingkat !== null && rawTingkat !== '';

      if (hasTingkat) {
        const tingkat = Number(rawTingkat);
        if (!Number.isInteger(tingkat) || tingkat < 1 || tingkat > 12) {
          res.status(400).json({ error: 'Tingkat kelas tidak valid (1–12).' });
          return;
        }
        const cleanItems = items
          .filter((item: { _id?: unknown }) => item?._id && mongoose.isValidObjectId(String(item._id)))
          .map((item: { _id: unknown; urutan?: unknown; kelompok?: unknown }, idx: number) => {
            const rawKelompok = typeof item.kelompok === 'string' ? item.kelompok : '';
            const kelompok = ['A', 'B', 'C', 'Mulok', ''].includes(rawKelompok) ? rawKelompok : '';
            const urutanNum = Number(item.urutan);
            return {
              subject_id: new mongoose.Types.ObjectId(String(item._id)),
              urutan: Number.isFinite(urutanNum) && urutanNum >= 1 ? Math.round(urutanNum) : idx + 1,
              kelompok,
            };
          });

        await ReportMapping.findOneAndUpdate(
          { tingkat },
          { tingkat, items: cleanItems },
          { upsert: true, new: true }
        );

        const baseSubjects = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
        const { subjects, hasCustomMapping } = await applyReportMappingForTingkat(baseSubjects, tingkat);
        res.json({ tingkat, hasCustomMapping, subjects, message: `Mapping rapor Tingkat ${tingkat} berhasil disimpan.` });
        return;
      }

      for (const item of items) {
        if (!item?._id || !mongoose.isValidObjectId(String(item._id))) continue;
        const update: Record<string, unknown> = {};
        if (item.urutan !== undefined) update.urutan = Number(item.urutan);
        if (typeof item.kelompok === 'string' && ['A', 'B', 'C', 'Mulok', ''].includes(item.kelompok)) {
          update.kelompok = item.kelompok;
          update.is_mulok = item.kelompok === 'Mulok';
        }
        await Subject.findByIdAndUpdate(item._id, update);
      }
      const updated = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan mapping rapor.' });
    }
  });

  router.post('/subjects/mapping/copy', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    try {
      const fromTingkat = Number(req.body?.fromTingkat);
      const toTingkat = Number(req.body?.toTingkat);
      if (
        !Number.isInteger(fromTingkat) ||
        !Number.isInteger(toTingkat) ||
        fromTingkat < 1 ||
        fromTingkat > 12 ||
        toTingkat < 1 ||
        toTingkat > 12
      ) {
        res.status(400).json({ error: 'Tingkat asal dan tingkat tujuan harus angka bulat 1–12.' });
        return;
      }
      if (fromTingkat === toTingkat) {
        res.status(400).json({ error: 'Tingkat asal dan tingkat tujuan tidak boleh sama.' });
        return;
      }

      const baseSubjects = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
      const { subjects: sourceSubjects } = await applyReportMappingForTingkat(baseSubjects, fromTingkat);

      const copiedItems = sourceSubjects.map((s, idx) => {
        const rawKelompok = typeof s.kelompok === 'string' ? s.kelompok : '';
        const kelompok = ['A', 'B', 'C', 'Mulok', ''].includes(rawKelompok) ? rawKelompok : '';
        return {
          subject_id: new mongoose.Types.ObjectId(String(s._id)),
          urutan: Number.isFinite(Number(s.urutan)) && Number(s.urutan) >= 1 ? Math.round(Number(s.urutan)) : idx + 1,
          kelompok,
        };
      });

      await ReportMapping.findOneAndUpdate(
        { tingkat: toTingkat },
        { tingkat: toTingkat, items: copiedItems },
        { upsert: true, new: true }
      );

      const { subjects, hasCustomMapping } = await applyReportMappingForTingkat(baseSubjects, toTingkat);
      res.json({
        tingkat: toTingkat,
        hasCustomMapping,
        subjects,
        message: `Mapping rapor berhasil disalin dari Tingkat ${fromTingkat} ke Tingkat ${toTingkat}.`,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyalin mapping rapor.' });
    }
  });

  router.put('/subjects/:id', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const subj = await Subject.findById(req.params.id);
    if (!subj) {
      res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
      return;
    }
    if (typeof req.body?.nama_mapel === 'string' && req.body.nama_mapel.trim()) {
      subj.nama_mapel = req.body.nama_mapel.trim();
    }
    if (typeof req.body?.kode_mapel === 'string') subj.kode_mapel = req.body.kode_mapel.trim().toUpperCase();
    if (typeof req.body?.kelompok === 'string' && ['A', 'B', 'C', 'Mulok', ''].includes(req.body.kelompok)) {
      subj.kelompok = req.body.kelompok;
      subj.is_mulok = req.body.kelompok === 'Mulok' || Boolean(req.body.is_mulok);
    }
    if (req.body?.format_nilai && ['angka', 'huruf', 'level'].includes(req.body.format_nilai)) {
      subj.format_nilai = req.body.format_nilai;
    }
    if (subj.format_nilai === 'angka') {
      if (req.body?.kkm !== undefined) subj.kkm = Number(req.body.kkm);
    } else {
      subj.kkm = 0;
    }
    if (req.body?.urutan !== undefined) subj.urutan = Number(req.body.urutan);
    if (Array.isArray(req.body?.sub_mapel)) {
      subj.sub_mapel = req.body.sub_mapel
        .filter((s: { nama_sub?: string }) => s?.nama_sub && s.nama_sub.trim())
        .map((s: { _id?: string; nama_sub: string; kkm?: number; format_nilai?: string; is_active?: boolean; tingkat?: unknown }) => {
          const subFormat = ['angka', 'huruf', 'level'].includes(s.format_nilai || '') ? s.format_nilai! : subj.format_nilai;
          return {
            ...(s._id ? { _id: s._id } : {}),
            nama_sub: s.nama_sub.trim(),
            kkm: subFormat === 'angka' ? Number(s.kkm ?? subj.kkm ?? 75) : 0,
            format_nilai: subFormat,
            is_active: s.is_active !== false,
            tingkat: sanitizeTingkatList(s.tingkat),
          };
        });
    }
    await subj.save();
    res.json(subj);
  });

  router.delete('/subjects/:id', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    await Subject.findByIdAndUpdate(req.params.id, { is_active: false });
    res.json({ message: 'Mata pelajaran dinonaktifkan.' });
  });

  // --- TEACHER SUBJECT ASSIGNMENTS (PEMBELAJARAN) ---
  router.get('/teacher-subjects', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.mine === 'true' || !hasAnyRole(req.user, 'admin', 'kurikulum')) {
      filter.guru_id = req.user!.id;
    }
    const list = await TeacherSubject.find(filter)
      .populate('guru_id', 'nama_lengkap gelar username')
      .populate('mapel_id', 'nama_mapel kelompok is_mulok kkm format_nilai sub_mapel')
      .populate('kelas_id', 'nama_kelas tingkat');
    res.json(list);
  });

  router.put(
    '/teacher-subjects/by-guru/:guruId',
    requireAuth,
    requireRoles('kurikulum', 'admin'),
    async (req: Request, res: Response) => {
      try {
        const guruId = req.params.guruId;
        const assignments = Array.isArray(req.body?.assignments) ? req.body.assignments : [];
        await TeacherSubject.deleteMany({ guru_id: guruId });
        const uniquePairs = new Map<string, { guru_id: string; mapel_id: string; kelas_id: string }>();
        for (const item of assignments) {
          if (item?.mapel_id && item?.kelas_id) {
            uniquePairs.set(`${item.mapel_id}:${item.kelas_id}`, {
              guru_id: guruId,
              mapel_id: String(item.mapel_id),
              kelas_id: String(item.kelas_id),
            });
          }
        }
        if (uniquePairs.size > 0) {
          await TeacherSubject.insertMany(Array.from(uniquePairs.values()));
        }
        const updated = await TeacherSubject.find({ guru_id: guruId })
          .populate('guru_id', 'nama_lengkap gelar username')
          .populate('mapel_id', 'nama_mapel kelompok is_mulok kkm format_nilai sub_mapel')
          .populate('kelas_id', 'nama_kelas tingkat');
        res.json(updated);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan penugasan guru.' });
      }
    }
  );

  router.post('/teacher-subjects', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    try {
      const { guru_id, mapel_id, kelas_id } = req.body || {};
      if (!guru_id || !mapel_id || !kelas_id) {
        res.status(400).json({ error: 'Guru, mata pelajaran, dan kelas wajib dipilih.' });
        return;
      }
      const doc = await TeacherSubject.findOneAndUpdate(
        { guru_id, mapel_id, kelas_id },
        { guru_id, mapel_id, kelas_id },
        { upsert: true, new: true }
      );
      const populated = await doc.populate([
        { path: 'guru_id', select: 'nama_lengkap gelar username' },
        { path: 'mapel_id', select: 'nama_mapel kelompok is_mulok kkm format_nilai sub_mapel' },
        { path: 'kelas_id', select: 'nama_kelas tingkat' },
      ]);
      res.status(201).json(populated);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan pengampu mapel.' });
    }
  });

  router.delete('/teacher-subjects/:id', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    await TeacherSubject.findByIdAndDelete(req.params.id);
    res.json({ message: 'Pengampu mapel dihapus.' });
  });

}
