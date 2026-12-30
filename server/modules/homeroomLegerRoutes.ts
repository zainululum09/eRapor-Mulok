import mongoose from "mongoose";
import { Router, type Response } from "express";
import { appConfig } from "../config.js";
import {
  ClassModel,
  Period,
  Setting,
  Student,
  TranskripSemesterGrade,
  TranskripSubject,
} from "../models.js";
import { type AuthenticatedRequest, requireAuth } from "../auth.js";
import {
  buildTranskripRecapDetailExcel,
  buildTranskripRecapMatrixExcel,
  inspectTranskripLegerWorkbook,
  parseTranskripLegerWorkbook,
} from "../excel.js";
import {
  canManageHomeroomClass,
  computeClassSemesterRecapData,
  ensureActiveAsasPeriod,
  ensureDefaultTranskripSubjects,
} from "./helpers.js";
import { uploadExcel, validateExcelUpload } from "./uploads.js";

export function registerHomeroomLegerRoutes(router: Router): void {
  router.get('/homeroom/leger/classes', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      await ensureDefaultTranskripSubjects();
      const user = req.user!;
      const isGlobal = user.role === 'admin' || user.role === 'kurikulum';
      const classQuery = isGlobal
        ? { is_active: true }
        : { is_active: true, _id: { $in: user.homeroomClassIds } };

      const [classes, activePeriod, subjects] = await Promise.all([
        isGlobal || user.homeroomClassIds.length > 0
          ? ClassModel.find(classQuery).sort({ tingkat: 1, nama_kelas: 1 }).select('_id nama_kelas tingkat')
          : Promise.resolve([]),
        Period.findOne({ is_active: true }),
        TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }).select('_id nama_mapel kategori tingkat'),
      ]);

      res.json({
        classes: classes.map((c) => ({ _id: String(c._id), nama_kelas: c.nama_kelas, tingkat: c.tingkat })),
        activePeriod: activePeriod
          ? {
              _id: String(activePeriod._id),
              tahun_ajaran: activePeriod.tahun_ajaran,
              semester: activePeriod.semester,
              type: activePeriod.type,
            }
          : null,
        subjects: subjects.map((s) => ({
          _id: String(s._id),
          nama_mapel: s.nama_mapel,
          kategori: s.kategori,
          tingkat: s.tingkat,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat daftar kelas perwalian.' });
    }
  });

  router.post(
    '/homeroom/leger/inspect-active',
    requireAuth,
    uploadExcel.single('file'),
    validateExcelUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await ensureActiveAsasPeriod(res))) return;
        await ensureDefaultTranskripSubjects();
        const kelasId = String(req.body?.kelas_id || '').trim();
        if (!kelasId || !mongoose.isValidObjectId(kelasId)) {
          res.status(400).json({ error: 'Kelas perwalian wajib dipilih.' });
          return;
        }
        if (!canManageHomeroomClass(req.user, kelasId)) {
          res.status(403).json({ error: 'Akses ditolak. Fitur ini hanya untuk kelas perwalian Anda.' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'File Excel leger eRapor (.xlsx/.csv) wajib diunggah.' });
          return;
        }

        const [kelas, activePeriod, students, subjects] = await Promise.all([
          ClassModel.findOne({ _id: kelasId, is_active: true }),
          Period.findOne({ is_active: true }),
          Student.find({ is_active: true, kelas_id: kelasId }).sort({ nama: 1 }),
          TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
        ]);

        if (!kelas) {
          res.status(404).json({ error: 'Kelas tidak ditemukan.' });
          return;
        }
        if (!activePeriod) {
          res.status(403).json({ error: 'Belum ada periode akademik aktif. Upload leger hanya aktif ketika periode ASAS aktif.' });
          return;
        }
        if (activePeriod.type !== 'ASAS') {
          res.status(403).json({
            error: `Upload leger hanya aktif ketika periode ASAS sedang aktif (periode saat ini: ${activePeriod.type}).`,
          });
          return;
        }

        const preferredSheetName = String(req.body?.sheet_name || '').trim() || undefined;
        const inspection = await inspectTranskripLegerWorkbook({
          buffer: req.file.buffer,
          filename: req.file.originalname,
          students,
          subjects,
          preferredSheetName,
          uploadMode: 'per_semester',
        });

        res.json({
          ...inspection,
          activePeriod: {
            tahun_ajaran: activePeriod.tahun_ajaran,
            semester: activePeriod.semester,
            type: activePeriod.type,
          },
          kelas: {
            _id: String(kelas._id),
            nama_kelas: kelas.nama_kelas,
            tingkat: kelas.tingkat,
          },
          classStudentCount: students.length,
          subjects: subjects.map((s) => ({
            _id: String(s._id),
            nama_mapel: s.nama_mapel,
            kategori: s.kategori,
          })),
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menganalisis file Excel leger eRapor.' });
      }
    }
  );

  router.post(
    '/homeroom/leger/upload-active',
    requireAuth,
    uploadExcel.single('file'),
    validateExcelUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await ensureActiveAsasPeriod(res))) return;
        await ensureDefaultTranskripSubjects();
        const kelasId = String(req.body?.kelas_id || '').trim();
        if (!kelasId || !mongoose.isValidObjectId(kelasId)) {
          res.status(400).json({ error: 'Kelas perwalian wajib dipilih.' });
          return;
        }
        if (!canManageHomeroomClass(req.user, kelasId)) {
          res.status(403).json({ error: 'Akses ditolak. Fitur ini hanya untuk kelas perwalian Anda.' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'File Excel leger eRapor (.xlsx/.csv) wajib diunggah.' });
          return;
        }

        let columnMappings: Record<string, string> = {};
        if (typeof req.body?.column_mappings === 'string' && req.body.column_mappings.trim()) {
          try {
            const parsedMap = JSON.parse(req.body.column_mappings);
            if (parsedMap && typeof parsedMap === 'object' && !Array.isArray(parsedMap)) {
              for (const [k, v] of Object.entries(parsedMap)) {
                if (typeof v === 'string' && v.trim()) {
                  columnMappings[k] = v.trim();
                }
              }
            }
          } catch {
            res.status(400).json({ error: 'Format konfirmasi mapping kolom tidak valid.' });
            return;
          }
        }

        const [kelas, activePeriod, students, subjects] = await Promise.all([
          ClassModel.findOne({ _id: kelasId, is_active: true }),
          Period.findOne({ is_active: true }),
          // Strictly isolate to active students belonging ONLY to kelasId
          Student.find({ is_active: true, kelas_id: kelasId }).sort({ nama: 1 }),
          TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
        ]);

        if (!kelas) {
          res.status(404).json({ error: 'Kelas tidak ditemukan.' });
          return;
        }
        if (!activePeriod) {
          res.status(403).json({ error: 'Belum ada periode akademik aktif. Upload leger hanya aktif ketika periode ASAS aktif.' });
          return;
        }
        if (activePeriod.type !== 'ASAS') {
          res.status(403).json({
            error: `Upload leger hanya aktif ketika periode ASAS sedang aktif (periode saat ini: ${activePeriod.type}).`,
          });
          return;
        }

        const preferredSheetName = String(req.body?.sheet_name || '').trim() || undefined;
        const parsed = await parseTranskripLegerWorkbook({
          buffer: req.file.buffer,
          filename: req.file.originalname,
          students,
          subjects,
          preferredSheetName,
          uploadMode: 'per_semester',
          columnMappings,
        });

        if (parsed.entries.length === 0) {
          res.status(400).json({
            error: `Tidak ada nilai murid kelas ${kelas.nama_kelas} yang cocok tersimpan. Pastikan file leger sesuai kelas perwalian dan mapping kolom mata pelajaran sudah benar.`,
            unmatchedColumns: parsed.unmatchedColumns,
            unmatchedStudentSamples: parsed.unmatchedStudentSamples,
          });
          return;
        }

        // Strict guard: only persist for students in this homeroom class
        const allowedStudentIds = new Set(students.map((s) => String(s._id)));
        const validEntries = parsed.entries.filter((e) => allowedStudentIds.has(String(e.student_id)));
        if (validEntries.length === 0) {
          res.status(400).json({ error: `Tidak ada murid kelas ${kelas.nama_kelas} yang cocok pada file Excel.` });
          return;
        }

        const ops = validEntries.map((e) => ({
          updateOne: {
            filter: {
              student_id: new mongoose.Types.ObjectId(e.student_id),
              tahun_ajaran: activePeriod.tahun_ajaran,
              semester: activePeriod.semester,
              transkrip_subject_id: new mongoose.Types.ObjectId(e.transkrip_subject_id),
            },
            update: {
              $set: {
                nisn: e.nisn,
                nama: e.nama,
                tingkat: kelas.tingkat,
                kelas_label: kelas.nama_kelas,
                nilai: e.nilai,
                source: 'excel',
                updated_by: req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : null,
              },
            },
            upsert: true,
          },
        }));

        await TranskripSemesterGrade.bulkWrite(ops);

        res.json({
          savedCount: validEntries.length,
          matchedStudents: parsed.matchedStudents,
          totalRows: parsed.totalRows,
          kelasNama: kelas.nama_kelas,
          tahunAjaran: activePeriod.tahun_ajaran,
          semester: activePeriod.semester,
          unmatchedColumns: parsed.unmatchedColumns,
          unmatchedStudentSamples: parsed.unmatchedStudentSamples,
          message: `Berhasil menyimpan ${validEntries.length} nilai (${parsed.matchedStudents} murid) kelas ${kelas.nama_kelas} untuk TA ${activePeriod.tahun_ajaran} ${activePeriod.semester}.`,
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan leger eRapor kelas perwalian.' });
      }
    }
  );

  router.get('/homeroom/leger/recap', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id.trim() : '';
      if (!kelasId || !mongoose.isValidObjectId(kelasId)) {
        res.status(400).json({ error: 'Kelas perwalian wajib dipilih.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelasId)) {
        res.status(403).json({ error: 'Akses ditolak. Fitur ini hanya untuk kelas perwalian Anda.' });
        return;
      }
      const data = await computeClassSemesterRecapData(kelasId);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memuat rekap nilai semester kelas.' });
    }
  });

  router.get('/homeroom/leger/export-excel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id.trim() : '';
      const mode = req.query.mode === 'detail' ? 'detail' : 'matrix';
      const studentId =
        typeof req.query.student_id === 'string' && req.query.student_id.trim()
          ? req.query.student_id.trim()
          : undefined;

      if (!kelasId || !mongoose.isValidObjectId(kelasId)) {
        res.status(400).json({ error: 'Kelas perwalian wajib dipilih.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelasId)) {
        res.status(403).json({ error: 'Akses ditolak. Fitur ini hanya untuk kelas perwalian Anda.' });
        return;
      }

      const [settings, recap] = await Promise.all([
        Setting.findOne(),
        computeClassSemesterRecapData(kelasId, { studentId }),
      ]);

      const schoolName = settings?.nama_sekolah || appConfig.defaultSchoolName;
      const safeKelas = recap.kelas.nama_kelas.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');

      let buffer: Buffer;
      let filename: string;
      if (mode === 'detail') {
        const targetLabel =
          studentId && recap.students[0] ? recap.students[0].nama : `Kelas ${recap.kelas.nama_kelas}`;
        buffer = await buildTranskripRecapDetailExcel({
          schoolName,
          title: `Rincian Nilai Semua Semester — ${targetLabel}`,
          subtitle: `Kelas ${recap.kelas.nama_kelas} · ${recap.students.length} murid · ${recap.semesters.length} semester tersimpan`,
          subjects: recap.subjects,
          semesters: recap.semesters,
          students: recap.students,
        });
        const safeTarget = targetLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
        filename = `Rincian_Semester_${safeTarget || safeKelas}.xlsx`;
      } else {
        buffer = await buildTranskripRecapMatrixExcel({
          schoolName,
          title: `Rekap Nilai Semua Semester — Kelas ${recap.kelas.nama_kelas}`,
          subtitle: `${recap.students.length} murid · ${recap.semesters.length} semester tersimpan · ${recap.subjects.length} mata pelajaran`,
          subjects: recap.subjects,
          semesters: recap.semesters,
          students: recap.students,
        });
        filename = `Rekap_Semester_Kelas_${safeKelas}.xlsx`;
      }

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengunduh file Excel rekap semester.' });
    }
  });
}
