import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import { Router, type Request, type Response } from "express";
import { appConfig } from "../config.js";
import {
  ClassModel,
  Grade,
  Period,
  Setting,
  Student,
  Subject,
  TeacherSubject,
  TranskripSemesterGrade,
  TranskripSubject,
  DEFAULT_TRANSKRIP_SUBJECTS,
  type ISubSubject,
} from "../models.js";
import { type AuthenticatedRequest, requireAuth, requireRoles } from "../auth.js";
import {
  TEMP_PDF_DIR,
  buildTranskripHtml,
  generateTranskripPdfFile,
  generateTranskripZipFile,
} from "../pdf.js";
import {
  buildTranskripAllSemestersTemplate,
  buildTranskripLegerTemplate,
  buildTranskripNomorIjazahTemplate,
  buildTranskripRecapDetailExcel,
  buildTranskripRecapMatrixExcel,
  inspectTranskripLegerWorkbook,
  matchStudentInList,
  parseTranskripLegerWorkbook,
  readWorkbookSafe,
  sheetToRows,
  type TranskripUploadMode,
} from "../excel.js";
import {
  filterActiveSubMapelForTingkat,
  formatNamaDenganGelar,
  safeResolveInside,
  sanitizeTingkatList,
} from "../utils.js";
import {
  computeTranskripRecapData,
  deduplicateTranskripSubjects,
  ensureActiveAsasPeriod,
  ensureDefaultTranskripSubjects,
  isTranskripSubjectForKelas9,
} from "./helpers.js";
import {
  transkripGradesBulk6SemSchema,
  transkripGradesBulkSchema,
  validateBody,
} from "../middleware/validate.js";
import { uploadExcel, validateExcelUpload } from "./uploads.js";

export function registerTranskripRoutes(router: Router): void {
  router.get('/transkrip/meta', requireAuth, requireRoles('admin', 'kurikulum'), async (_req: Request, res: Response) => {
    try {
      await ensureDefaultTranskripSubjects();
      const [activePeriod, settings, kelas9List, allClasses, allPeriods, activeTSubjects, mulokSubjects, totalGradeEntries] =
        await Promise.all([
          Period.findOne({ is_active: true }),
          Setting.findOne(),
          ClassModel.find({ is_active: true, tingkat: 9 }).sort({ nama_kelas: 1 }),
          ClassModel.find({ is_active: true }).sort({ tingkat: 1, nama_kelas: 1 }),
          Period.find().sort({ tahun_ajaran: -1, semester: -1, type: -1 }),
          TranskripSubject.find({ is_active: true }),
          Subject.find({ is_active: true, is_mulok: true }).sort({ urutan: 1, nama_mapel: 1 }).select('_id nama_mapel sub_mapel'),
          TranskripSemesterGrade.countDocuments(),
        ]);

      const mulokMap = new Map(mulokSubjects.map((s) => [String(s._id), s]));
      const subjectCount = activeTSubjects.filter((ts) => isTranskripSubjectForKelas9(ts, mulokMap)).length;

      const kelas9Ids = kelas9List.map((k) => k._id);
      const totalKelas9Students =
        kelas9Ids.length > 0 ? await Student.countDocuments({ is_active: true, kelas_id: { $in: kelas9Ids } }) : 0;

      res.json({
        activePeriod,
        isAsasActive: activePeriod?.type === 'ASAS',
        kelas9List,
        allClasses,
        allPeriods,
        mulokSubjects,
        counts: {
          subjectCount,
          totalKelas9Students,
          totalGradeEntries,
        },
        settings: {
          nama_sekolah: settings?.nama_sekolah || '',
          npsn: settings?.npsn || '',
          nama_kepsek: settings?.nama_kepsek || '',
          gelar_kepsek: settings?.gelar_kepsek || '',
          nip_kepsek: settings?.nip_kepsek || '',
          transkrip_nomor_surat: settings?.transkrip_nomor_surat || '',
          transkrip_tanggal_kelulusan: settings?.transkrip_tanggal_kelulusan || '',
          transkrip_tempat_cetak: settings?.transkrip_tempat_cetak || settings?.tempat_cetak || '',
          transkrip_tanggal_cetak: settings?.transkrip_tanggal_cetak || settings?.titimangsa || '',
          transkrip_margin_top: settings?.transkrip_margin_top ?? 10,
          transkrip_margin_right: settings?.transkrip_margin_right ?? 16,
          transkrip_margin_bottom: settings?.transkrip_margin_bottom ?? 14,
          transkrip_margin_left: settings?.transkrip_margin_left ?? 16,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat metadata transkrip.' });
    }
  });

  // Mapping Mapel Transkrip (terpisah dari STS & Mulok)
  router.get('/transkrip/subjects', requireAuth, requireRoles('admin', 'kurikulum'), async (_req: Request, res: Response) => {
    try {
      await ensureDefaultTranskripSubjects();
      const list = await TranskripSubject.find()
        .sort({ urutan: 1, nama_mapel: 1 })
        .populate('source_subject_ids', 'nama_mapel is_mulok');
      res.json(list);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat mapping mapel transkrip.' });
    }
  });

  router.post(
    '/transkrip/subjects',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      try {
        const nama_mapel = String(req.body?.nama_mapel || '').trim();
        if (!nama_mapel) {
          res.status(400).json({ error: 'Nama mata pelajaran transkrip wajib diisi.' });
          return;
        }
        const dup = await TranskripSubject.findOne({
          nama_mapel: { $regex: `^${nama_mapel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
        });
        if (dup) {
          res.status(400).json({ error: `Mata pelajaran "${nama_mapel}" sudah ada pada mapping transkrip.` });
          return;
        }
        const kategori = req.body?.kategori === 'mulok' ? 'mulok' : 'nasional';
        const urutan = Number.isFinite(Number(req.body?.urutan)) ? Math.max(1, Number(req.body.urutan)) : 1;
        const aliases = Array.isArray(req.body?.aliases)
          ? req.body.aliases.map((a: unknown) => String(a || '').trim()).filter(Boolean)
          : String(req.body?.aliases || '')
              .split(',')
              .map((a) => a.trim())
              .filter(Boolean);
        const source_subject_ids = Array.isArray(req.body?.source_subject_ids)
          ? req.body.source_subject_ids.filter((id: unknown) => mongoose.isValidObjectId(String(id)))
          : [];
        const tingkat = sanitizeTingkatList(req.body?.tingkat);
        const is_active = req.body?.is_active !== false;

        const created = await TranskripSubject.create({
          nama_mapel,
          kategori,
          urutan,
          aliases,
          tingkat,
          source_subject_ids,
          is_active,
        });
        res.status(201).json(created);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menambahkan mapel transkrip.' });
      }
    }
  );

  router.put(
    '/transkrip/subjects/:id',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      try {
        const doc = await TranskripSubject.findById(req.params.id);
        if (!doc) {
          res.status(404).json({ error: 'Mapping mapel transkrip tidak ditemukan.' });
          return;
        }
        if (typeof req.body?.nama_mapel === 'string' && req.body.nama_mapel.trim()) {
          const nextName = req.body.nama_mapel.trim();
          const dup = await TranskripSubject.findOne({
            _id: { $ne: doc._id },
            nama_mapel: { $regex: `^${nextName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
          });
          if (dup) {
            res.status(400).json({ error: `Mata pelajaran "${nextName}" sudah ada pada mapping transkrip.` });
            return;
          }
          doc.nama_mapel = nextName;
        }
        if (req.body?.kategori === 'mulok' || req.body?.kategori === 'nasional') {
          doc.kategori = req.body.kategori;
        }
        if (req.body?.urutan !== undefined && Number.isFinite(Number(req.body.urutan))) {
          doc.urutan = Math.max(1, Number(req.body.urutan));
        }
        if (req.body?.aliases !== undefined) {
          doc.aliases = Array.isArray(req.body.aliases)
            ? req.body.aliases.map((a: unknown) => String(a || '').trim()).filter(Boolean)
            : String(req.body.aliases || '')
                .split(',')
                .map((a) => a.trim())
                .filter(Boolean);
        }
        if (req.body?.tingkat !== undefined) {
          doc.tingkat = sanitizeTingkatList(req.body.tingkat);
        }
        if (Array.isArray(req.body?.source_subject_ids)) {
          doc.source_subject_ids = req.body.source_subject_ids.filter((id: unknown) =>
            mongoose.isValidObjectId(String(id))
          );
        }
        if (typeof req.body?.is_active === 'boolean') {
          doc.is_active = req.body.is_active;
        }
        await doc.save();
        res.json(doc);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memperbarui mapel transkrip.' });
      }
    }
  );

  router.delete(
    '/transkrip/subjects/:id',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      try {
        const deleted = await TranskripSubject.findByIdAndDelete(req.params.id);
        if (!deleted) {
          res.status(404).json({ error: 'Mapping mapel transkrip tidak ditemukan.' });
          return;
        }
        await TranskripSemesterGrade.deleteMany({ transkrip_subject_id: deleted._id });
        res.json({ deleted: true });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menghapus mapel transkrip.' });
      }
    }
  );

  router.post(
    '/transkrip/subjects/reset-defaults',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    async (_req: Request, res: Response) => {
      try {
        await deduplicateTranskripSubjects();
        const existing = await TranskripSubject.find();
        const existingKeys = new Set(existing.map((e) => e.nama_mapel.trim().toLowerCase()));
        const internalMulok = await Subject.find({ is_mulok: true, is_active: true }).select('_id nama_mapel');
        let added = 0;
        for (const def of DEFAULT_TRANSKRIP_SUBJECTS) {
          if (existingKeys.has(def.nama_mapel.toLowerCase())) continue;
          let sourceIds: mongoose.Types.ObjectId[] = [];
          if (def.kategori === 'mulok') {
            const lowerName = def.nama_mapel.toLowerCase();
            const lowerAliases = def.aliases.map((a) => a.toLowerCase());
            sourceIds = internalMulok
              .filter((m) => {
                const mn = String(m.nama_mapel || '').toLowerCase();
                return (
                  lowerName.includes(mn) ||
                  mn.includes(lowerName.replace(/^muatan lokal\s+/i, '').trim()) ||
                  lowerAliases.some((al) => al.length >= 3 && (mn === al || mn.includes(al)))
                );
              })
              .map((m) => m._id as mongoose.Types.ObjectId);
          }
          await TranskripSubject.create({
            nama_mapel: def.nama_mapel,
            kategori: def.kategori,
            aliases: def.aliases,
            urutan: def.urutan,
            source_subject_ids: sourceIds,
            is_active: true,
          });
          added++;
        }
        res.json({ added, message: `${added} mapel default transkrip ditambahkan.` });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menambahkan default mapel.' });
      }
    }
  );

  // Gabungkan satu atau beberapa mapel (mis. QURPI / IPI) ke satu payung utama (mis. BTA / PKKa)
  router.post(
    '/transkrip/subjects/merge',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      try {
        const targetId = String(req.body?.target_id || '').trim();
        const rawSourceIds = Array.isArray(req.body?.source_ids) ? req.body.source_ids : [];
        const sourceIds = Array.from(
          new Set<string>(
            rawSourceIds
              .map((id: unknown) => String(id || '').trim())
              .filter((id: string) => id && id !== targetId && mongoose.isValidObjectId(id))
          )
        );
        const strategy: 'average' | 'keep_target' | 'prefer_source' =
          req.body?.strategy === 'keep_target' || req.body?.strategy === 'prefer_source'
            ? req.body.strategy
            : 'average';
        const mergeAliases = req.body?.merge_aliases !== false;
        const deleteSources = req.body?.delete_sources !== false;

        if (!targetId || !mongoose.isValidObjectId(targetId)) {
          res.status(400).json({ error: 'Payung mapel tujuan wajib dipilih.' });
          return;
        }
        if (sourceIds.length === 0) {
          res.status(400).json({ error: 'Pilih minimal 1 mapel sumber yang akan digabung.' });
          return;
        }

        const targetDoc = await TranskripSubject.findById(targetId);
        if (!targetDoc) {
          res.status(404).json({ error: 'Payung mapel tujuan tidak ditemukan.' });
          return;
        }

        const sourceDocs = await TranskripSubject.find({ _id: { $in: sourceIds } });
        if (sourceDocs.length === 0) {
          res.status(404).json({ error: 'Mapel sumber yang dipilih tidak ditemukan.' });
          return;
        }

        const aliasMap = new Map<string, string>();
        const targetNameNorm = String(targetDoc.nama_mapel || '').trim().toLowerCase();
        for (const al of targetDoc.aliases || []) {
          const clean = String(al || '').trim();
          if (clean && !aliasMap.has(clean.toLowerCase())) aliasMap.set(clean.toLowerCase(), clean);
        }
        const sourceSubjSet = new Set<string>(
          (targetDoc.source_subject_ids || []).map((id: unknown) => String(id))
        );
        const tingkatSet = new Set<number>(Array.isArray(targetDoc.tingkat) ? targetDoc.tingkat : []);
        let targetTingkatEmpty = tingkatSet.size === 0;

        let movedGrades = 0;
        let mergedGrades = 0;
        let removedSubjects = 0;
        const mergedNames: string[] = [];

        for (const src of sourceDocs) {
          mergedNames.push(src.nama_mapel);

          if (mergeAliases) {
            const srcNameClean = String(src.nama_mapel || '').trim();
            if (srcNameClean && srcNameClean.toLowerCase() !== targetNameNorm && !aliasMap.has(srcNameClean.toLowerCase())) {
              aliasMap.set(srcNameClean.toLowerCase(), srcNameClean);
            }
            for (const al of src.aliases || []) {
              const clean = String(al || '').trim();
              if (clean && clean.toLowerCase() !== targetNameNorm && !aliasMap.has(clean.toLowerCase())) {
                aliasMap.set(clean.toLowerCase(), clean);
              }
            }
          }

          for (const sid of src.source_subject_ids || []) {
            sourceSubjSet.add(String(sid));
          }

          // Jika sumber berlaku untuk semua tingkat, payung tujuan juga berlaku untuk semua tingkat
          const srcTingkat = Array.isArray(src.tingkat) ? src.tingkat : [];
          if (srcTingkat.length === 0) {
            targetTingkatEmpty = true;
          } else if (!targetTingkatEmpty) {
            for (const t of srcTingkat) tingkatSet.add(t);
          }

          const srcGrades = await TranskripSemesterGrade.find({ transkrip_subject_id: src._id });
          for (const g of srcGrades) {
            const existing = await TranskripSemesterGrade.findOne({
              student_id: g.student_id,
              tahun_ajaran: g.tahun_ajaran,
              semester: g.semester,
              transkrip_subject_id: targetDoc._id,
            });
            if (!existing) {
              g.transkrip_subject_id = targetDoc._id as mongoose.Types.ObjectId;
              await g.save();
              movedGrades++;
            } else {
              if (strategy === 'average') {
                existing.nilai = Math.round(((Number(existing.nilai) + Number(g.nilai)) / 2) * 100) / 100;
                await existing.save();
              } else if (strategy === 'prefer_source') {
                existing.nilai = g.nilai;
                existing.tingkat = g.tingkat;
                existing.kelas_label = g.kelas_label;
                existing.source = g.source;
                await existing.save();
              }
              await TranskripSemesterGrade.deleteOne({ _id: g._id });
              mergedGrades++;
            }
          }

          if (deleteSources) {
            await TranskripSubject.deleteOne({ _id: src._id });
            removedSubjects++;
          }
        }

        targetDoc.aliases = Array.from(aliasMap.values());
        targetDoc.source_subject_ids = Array.from(sourceSubjSet).map((id) => new mongoose.Types.ObjectId(id));
        targetDoc.tingkat = targetTingkatEmpty ? [] : Array.from(tingkatSet).sort((a, b) => a - b);
        await targetDoc.save();

        const stratLabel =
          strategy === 'average'
            ? 'dirata-ratakan'
            : strategy === 'prefer_source'
            ? 'diutamakan nilai sumber'
            : 'dipertahankan nilai tujuan';
        res.json({
          target: targetDoc,
          movedGrades,
          mergedGrades,
          removedSubjects,
          message: `Berhasil menggabungkan ${mergedNames.join(', ')} ke payung "${targetDoc.nama_mapel}" (${movedGrades} nilai dipindahkan${
            mergedGrades > 0 ? `, ${mergedGrades} nilai bentrok ${stratLabel}` : ''
          }).`,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menggabungkan mapel transkrip.' });
      }
    }
  );

  // Siswa Kelas 9 + Nomor Ijazah & TTL
  router.get('/transkrip/students', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id : '';
      const kelas9List = await ClassModel.find({ is_active: true, tingkat: 9 }).sort({ nama_kelas: 1 });
      const kelasMap = new Map(kelas9List.map((k) => [String(k._id), k.nama_kelas]));
      const allowedIds = kelas9List.map((k) => String(k._id));
      const filterIds =
        kelasId && kelasId !== 'ALL' ? allowedIds.filter((id) => id === kelasId) : allowedIds;

      const students =
        filterIds.length > 0
          ? await Student.find({ is_active: true, kelas_id: { $in: filterIds } }).sort({ nama: 1 })
          : [];

      res.json(
        students.map((st) => ({
          _id: String(st._id),
          nisn: st.nisn || '',
          nis: st.nis || '',
          nama: st.nama,
          jk: st.jk,
          kelas_id: st.kelas_id ? String(st.kelas_id) : '',
          kelasNama: kelasMap.get(String(st.kelas_id)) || '-',
          tempat_lahir: st.tempat_lahir || '',
          tanggal_lahir: st.tanggal_lahir || '',
          nomor_ijazah: st.nomor_ijazah || '',
        }))
      );
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat daftar murid kelas 9.' });
    }
  });

  router.put(
    '/transkrip/students/:id',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      try {
        const student = await Student.findById(req.params.id);
        if (!student) {
          res.status(404).json({ error: 'Data murid tidak ditemukan.' });
          return;
        }
        if (typeof req.body?.tempat_lahir === 'string') {
          student.tempat_lahir = req.body.tempat_lahir.trim();
        }
        if (typeof req.body?.tanggal_lahir === 'string') {
          student.tanggal_lahir = req.body.tanggal_lahir.trim();
        }
        if (typeof req.body?.nomor_ijazah === 'string') {
          student.nomor_ijazah = req.body.nomor_ijazah.trim();
        }
        await student.save();
        res.json({
          _id: String(student._id),
          tempat_lahir: student.tempat_lahir || '',
          tanggal_lahir: student.tanggal_lahir || '',
          nomor_ijazah: student.nomor_ijazah || '',
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan data ijazah/TTL murid.' });
      }
    }
  );

  router.get('/transkrip/ijazah-template', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id : '';
      const kelas9List = await ClassModel.find({ is_active: true, tingkat: 9 }).sort({ nama_kelas: 1 });
      const kelasMap = new Map(kelas9List.map((k) => [String(k._id), k.nama_kelas]));
      const allowedIds = kelas9List.map((k) => String(k._id));
      const filterIds = kelasId && kelasId !== 'ALL' ? allowedIds.filter((id) => id === kelasId) : allowedIds;

      const students =
        filterIds.length > 0
          ? await Student.find({ is_active: true, kelas_id: { $in: filterIds } }).sort({ nama: 1 })
          : [];

      const buffer = await buildTranskripNomorIjazahTemplate(
        students.map((st) => ({
          nisn: st.nisn || '',
          nis: st.nis || '',
          nama: st.nama,
          kelasNama: kelasMap.get(String(st.kelas_id)) || '-',
          tempat_lahir: st.tempat_lahir || '',
          tanggal_lahir: st.tanggal_lahir || '',
          nomor_ijazah: st.nomor_ijazah || '',
        }))
      );

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="Template_Nomor_Ijazah_TTL_Kelas_9.xlsx"');
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat template nomor ijazah.' });
    }
  });

  router.post(
    '/transkrip/ijazah-import',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    uploadExcel.single('file'),
    validateExcelUpload,
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'File Excel (.xlsx/.xls) wajib diunggah.' });
          return;
        }
        const kelas9List = await ClassModel.find({ is_active: true, tingkat: 9 }).select('_id');
        const kelas9Ids = kelas9List.map((k) => k._id);
        const students = await Student.find({ is_active: true, kelas_id: { $in: kelas9Ids } });

        const wb = await readWorkbookSafe(req.file.buffer, req.file.originalname);
        const targetSheet =
          wb.SheetNames.find((n) => n.toLowerCase().includes('ijazah') || n.toLowerCase().includes('data')) ||
          wb.SheetNames.find((n) => !['panduan', 'petunjuk', 'info'].includes(n.toLowerCase())) ||
          wb.SheetNames[0];
        const ws = wb.Sheets[targetSheet];
        const rows = sheetToRows(ws);

        let updatedCount = 0;
        let unmatchedCount = 0;
        let ttlPreservedTotal = 0;
        const getField = (row: Record<string, unknown>, keys: string[]) => {
          for (const k of Object.keys(row)) {
            const norm = String(k || '').trim().toLowerCase();
            if (keys.includes(norm)) return String(row[k] ?? '').trim();
          }
          return '';
        };

        for (const row of rows) {
          const st = matchStudentInList(row, students);
          if (!st) {
            const hasAnyId = getField(row, ['nisn', 'nis', 'nama', 'nama murid', 'nama siswa']);
            if (hasAnyId) unmatchedCount++;
            continue;
          }
          const tempat = getField(row, ['tempat lahir', 'tempat_lahir', 'tempat']);
          const tanggal = getField(row, ['tanggal lahir', 'tanggal_lahir', 'tgl lahir', 'tgl_lahir']);
          const ijazah = getField(row, ['nomor ijazah', 'no ijazah', 'no. ijazah', 'nomor_ijazah', 'no_ijazah', 'ijazah']);

          let changed = false;
          let ttlPreserved = 0;
          // TTL tidak menimpa data yang sudah ada di database
          if (tempat) {
            if (!String(st.tempat_lahir || '').trim()) {
              st.tempat_lahir = tempat;
              changed = true;
            } else if (String(st.tempat_lahir || '').trim().toLowerCase() !== tempat.toLowerCase()) {
              ttlPreserved++;
            }
          }
          if (tanggal) {
            if (!String(st.tanggal_lahir || '').trim()) {
              st.tanggal_lahir = tanggal;
              changed = true;
            } else if (String(st.tanggal_lahir || '').trim().toLowerCase() !== tanggal.toLowerCase()) {
              ttlPreserved++;
            }
          }
          if (ijazah) {
            st.nomor_ijazah = ijazah;
            changed = true;
          }
          if (ttlPreserved > 0) ttlPreservedTotal += ttlPreserved;
          if (changed) {
            await st.save();
            updatedCount++;
          }
        }

        res.json({
          updatedCount,
          unmatchedCount,
          ttlPreservedCount: ttlPreservedTotal,
          message: `Berhasil memperbarui data untuk ${updatedCount} murid kelas 9${
            ttlPreservedTotal > 0 ? ` (${ttlPreservedTotal} kolom TTL di database dipertahankan dan tidak ditimpa)` : ''
          }${unmatchedCount > 0 ? ` (${unmatchedCount} baris tidak cocok)` : ''}.`,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengimpor file Excel nomor ijazah.' });
      }
    }
  );

  // Template & Upload Leger Semester (mendukung TA sebelumnya & multi-sheet)
  router.get('/transkrip/leger-template', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      await ensureDefaultTranskripSubjects();
      const tahunAjaran = String(req.query.tahun_ajaran || '2025/2026').trim();
      const semester = req.query.semester === 'Genap' ? 'Genap' : 'Ganjil';
      const tingkat = Number(req.query.tingkat) || 9;
      const kelasLabel = String(req.query.kelas_label || '').trim();
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id : '';

      const kelas9List = await ClassModel.find({ is_active: true, tingkat: 9 }).sort({ nama_kelas: 1 });
      const kelasMap = new Map(kelas9List.map((k) => [String(k._id), k.nama_kelas]));
      const allowedIds = kelas9List.map((k) => String(k._id));
      const filterIds = kelasId && kelasId !== 'ALL' ? allowedIds.filter((id) => id === kelasId) : allowedIds;

      const [students, rawSubjects, internalSubjects] = await Promise.all([
        filterIds.length > 0
          ? Student.find({ is_active: true, kelas_id: { $in: filterIds } }).sort({ nama: 1 })
          : Promise.resolve([]),
        TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
        Subject.find({ is_active: true }).select('_id sub_mapel'),
      ]);
      const internalSubjMap = new Map(internalSubjects.map((s) => [String(s._id), s]));
      const subjects = rawSubjects.filter((ts) => isTranskripSubjectForKelas9(ts, internalSubjMap));

      const buffer = await buildTranskripLegerTemplate({
        tahunAjaran,
        semester,
        tingkat,
        kelasLabel: kelasLabel || undefined,
        students: students.map((st) => ({
          nisn: st.nisn || '',
          nis: st.nis || '',
          nama: st.nama,
          kelasNama: kelasMap.get(String(st.kelas_id)) || '-',
        })),
        subjects: subjects.map((s) => ({ nama_mapel: s.nama_mapel, kategori: s.kategori })),
      });

      const safeTa = tahunAjaran.replace(/[^a-zA-Z0-9_-]/g, '-');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="Template_Leger_Transkrip_TA_${safeTa}_${semester}_Kls${tingkat}.xlsx"`
      );
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat template leger transkrip.' });
    }
  });

  // Template Excel semua mapel × semua semester (Smt1 s.d. Smt6 + rerata)
  router.get('/transkrip/leger-all-template', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      await ensureDefaultTranskripSubjects();
      const baseTaKelas9 = String(req.query.base_ta_kelas_9 || '2026/2027').trim();
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id : 'ALL';
      const kelasLabelQuery = String(req.query.kelas_label || '').trim();

      const [settings, recap] = await Promise.all([
        Setting.findOne(),
        computeTranskripRecapData({ kelasId }),
      ]);

      const selectedKelasNama =
        kelasLabelQuery ||
        (kelasId && kelasId !== 'ALL'
          ? recap.kelas9List.find((k) => String(k._id) === kelasId)?.nama_kelas || ''
          : '');

      const existingSlotValues: Record<string, Record<string, Array<number | null>>> = {};
      for (const st of recap.students) {
        existingSlotValues[st._id] = st.slotValues;
      }

      const buffer = await buildTranskripAllSemestersTemplate({
        schoolName: settings?.nama_sekolah || appConfig.defaultSchoolName,
        baseTaKelas9,
        kelasLabel: selectedKelasNama || undefined,
        students: recap.students.map((st) => ({
          _id: st._id,
          nisn: st.nisn,
          nis: st.nis,
          nama: st.nama,
          kelasNama: st.kelasNama,
        })),
        subjects: recap.subjects.map((s) => ({
          _id: String(s._id),
          nama_mapel: s.nama_mapel,
          kategori: s.kategori,
        })),
        existingSlotValues,
      });

      const safeTa = baseTaKelas9.replace(/[^a-zA-Z0-9_-]/g, '-');
      const safeKelas = selectedKelasNama ? `_${selectedKelasNama.replace(/[^a-zA-Z0-9_-]/g, '_')}` : '';
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="Template_Leger_6_Semester_TA_${safeTa}${safeKelas}.xlsx"`
      );
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat template leger 6 semester.' });
    }
  });

  router.post(
    '/transkrip/inspect-leger',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    uploadExcel.single('file'),
    validateExcelUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await ensureActiveAsasPeriod(res))) return;
        await ensureDefaultTranskripSubjects();
        if (!req.file) {
          res.status(400).json({ error: 'File Excel leger (.xlsx/.csv) wajib diunggah.' });
          return;
        }
        const preferredSheetName = String(req.body?.sheet_name || '').trim() || undefined;
        const rawMode = String(req.body?.upload_mode || 'auto').trim();
        const uploadMode: 'auto' | TranskripUploadMode =
          rawMode === 'per_semester' || rawMode === 'all_semesters' ? rawMode : 'auto';

        const [students, subjects] = await Promise.all([
          Student.find({ is_active: true }).sort({ nama: 1 }),
          TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
        ]);

        const inspection = await inspectTranskripLegerWorkbook({
          buffer: req.file.buffer,
          filename: req.file.originalname,
          students,
          subjects,
          preferredSheetName,
          uploadMode,
        });

        res.json({
          ...inspection,
          subjects: subjects.map((s) => ({
            _id: String(s._id),
            nama_mapel: s.nama_mapel,
            kategori: s.kategori,
          })),
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menganalisis file Excel leger.' });
      }
    }
  );

  router.post(
    '/transkrip/upload-leger',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    uploadExcel.single('file'),
    validateExcelUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await ensureActiveAsasPeriod(res))) return;
        await ensureDefaultTranskripSubjects();
        if (!req.file) {
          res.status(400).json({ error: 'File Excel leger (.xlsx/.csv) wajib diunggah.' });
          return;
        }
        const rawMode = String(req.body?.upload_mode || 'auto').trim();
        const uploadMode: 'auto' | TranskripUploadMode =
          rawMode === 'per_semester' || rawMode === 'all_semesters' ? rawMode : 'auto';
        const inputTa = String(req.body?.tahun_ajaran || '').trim();
        const inputSemester =
          req.body?.semester === 'Genap' ? 'Genap' : req.body?.semester === 'Ganjil' ? 'Ganjil' : '';
        const inputTingkat = Number(req.body?.tingkat);
        const baseTaKelas9 = String(req.body?.base_ta_kelas_9 || '').trim();
        const kelasLabelOverride = String(req.body?.kelas_label || '').trim();
        const preferredSheetName = String(req.body?.sheet_name || '').trim() || undefined;
        const saveAliases =
          req.body?.save_aliases === '1' ||
          req.body?.save_aliases === 'true' ||
          req.body?.save_aliases === true;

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

        const [students, subjects] = await Promise.all([
          Student.find({ is_active: true }).sort({ nama: 1 }),
          TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
        ]);

        const effectiveBaseTa = baseTaKelas9 || inputTa;
        const parsed = await parseTranskripLegerWorkbook({
          buffer: req.file.buffer,
          filename: req.file.originalname,
          students,
          subjects,
          preferredSheetName,
          uploadMode,
          baseTaKelas9: effectiveBaseTa || undefined,
          columnMappings,
        });

        const finalMode = parsed.detectedMode;
        const resolvedTa = inputTa || parsed.detectedTahunAjaran;
        const resolvedSemester = inputSemester || parsed.detectedSemester;
        const resolvedTingkat = [7, 8, 9].includes(inputTingkat)
          ? inputTingkat
          : parsed.detectedTingkat || 0;

        if (finalMode === 'per_semester') {
          if (!resolvedTa || !resolvedSemester || ![7, 8, 9].includes(resolvedTingkat)) {
            res.status(400).json({
              error:
                'Tahun ajaran, semester (Ganjil/Genap), dan tingkat (7/8/9) wajib terisi atau terbaca otomatis dari file.',
            });
            return;
          }
        } else if (!effectiveBaseTa) {
          res.status(400).json({
            error: 'Tahun Ajaran acuan Kelas 9 (contoh: 2026/2027) wajib diisi untuk upload mode Semua Semester.',
          });
          return;
        }

        if (parsed.entries.length === 0) {
          res.status(400).json({
            error:
              'Tidak ada nilai murid yang cocok tersimpan. Pastikan NISN/NIS/Nama murid dan mapping kolom mata pelajaran sudah sesuai.',
            unmatchedColumns: parsed.unmatchedColumns,
            unmatchedStudentSamples: parsed.unmatchedStudentSamples,
          });
          return;
        }

        // Save confirmed custom column codes as aliases if requested
        let aliasesSavedCount = 0;
        if (saveAliases && Object.keys(columnMappings).length > 0) {
          const subjectById = new Map(subjects.map((s) => [String(s._id), s]));
          for (const [rawLabel, targetId] of Object.entries(columnMappings)) {
            if (!rawLabel.trim() || targetId === '__SKIP__') continue;
            const subj = subjectById.get(targetId);
            if (!subj) continue;
            const cleanLabel = rawLabel.trim();
            const existingNorm = new Set(
              [subj.nama_mapel, ...(subj.aliases || [])].map((a) => String(a).trim().toLowerCase())
            );
            if (!existingNorm.has(cleanLabel.toLowerCase())) {
              subj.aliases = [...(subj.aliases || []), cleanLabel];
              await subj.save();
              aliasesSavedCount++;
            }
          }
        }

        const semestersTouchedSet = new Set<string>();
        const ops = parsed.entries.map((e) => {
          const entryTa = finalMode === 'all_semesters' ? e.tahun_ajaran : resolvedTa;
          const entrySemester = finalMode === 'all_semesters' ? e.semester : resolvedSemester;
          const entryTingkat = finalMode === 'all_semesters' ? e.tingkat : resolvedTingkat;
          semestersTouchedSet.add(`Kls ${entryTingkat} · ${entryTa} ${entrySemester}`);
          return {
            updateOne: {
              filter: {
                student_id: new mongoose.Types.ObjectId(e.student_id),
                tahun_ajaran: entryTa,
                semester: entrySemester,
                transkrip_subject_id: new mongoose.Types.ObjectId(e.transkrip_subject_id),
              },
              update: {
                $set: {
                  nisn: e.nisn,
                  nama: e.nama,
                  tingkat: entryTingkat,
                  kelas_label: kelasLabelOverride || e.kelas_label,
                  nilai: e.nilai,
                  source: 'excel',
                  updated_by: req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : null,
                },
              },
              upsert: true,
            },
          };
        });

        await TranskripSemesterGrade.bulkWrite(ops);

        const semestersTouched = Array.from(semestersTouchedSet).sort();
        const aliasMsg =
          aliasesSavedCount > 0 ? ` (${aliasesSavedCount} alias kode mapel baru disimpan)` : '';
        const message =
          finalMode === 'all_semesters'
            ? `Berhasil menyimpan ${parsed.entries.length} nilai (${parsed.matchedStudents} murid) dari ${semestersTouched.length} semester${aliasMsg}.`
            : `Berhasil menyimpan ${parsed.entries.length} nilai (${parsed.matchedStudents} murid) untuk TA ${resolvedTa} ${resolvedSemester} (Kelas ${resolvedTingkat})${aliasMsg}.`;

        res.json({
          uploadMode: finalMode,
          detectedTahunAjaran: parsed.detectedTahunAjaran,
          detectedSemester: parsed.detectedSemester,
          detectedTingkat: parsed.detectedTingkat,
          detectedKelasLabel: parsed.detectedKelasLabel,
          savedCount: parsed.entries.length,
          matchedStudents: parsed.matchedStudents,
          totalRows: parsed.totalRows,
          semestersTouched,
          aliasesSavedCount,
          sheetNamesProcessed: parsed.sheetNamesProcessed,
          matchedSubjectLabels: parsed.matchedSubjectLabels,
          unmatchedColumns: parsed.unmatchedColumns,
          unmatchedStudentSamples: parsed.unmatchedStudentSamples,
          message,
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal membaca file Excel leger.' });
      }
    }
  );

  // Tarik nilai Mulok internal (rata-rata sub-mapel per mapel induk Mulok)
  router.post(
    '/transkrip/pull-mulok',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await ensureDefaultTranskripSubjects();
        const periodId = String(req.body?.period_id || '').trim();
        const kelasId = String(req.body?.kelas_id || 'ALL').trim();
        if (!periodId || !mongoose.isValidObjectId(periodId)) {
          res.status(400).json({ error: 'Periode internal wajib dipilih.' });
          return;
        }
        const period = await Period.findById(periodId);
        if (!period) {
          res.status(404).json({ error: 'Periode tidak ditemukan.' });
          return;
        }

        const tahunAjaran = String(req.body?.tahun_ajaran || period.tahun_ajaran).trim();
        const semester =
          req.body?.semester === 'Genap' || req.body?.semester === 'Ganjil'
            ? req.body.semester
            : period.semester;

        const targetClasses =
          kelasId && kelasId !== 'ALL'
            ? await ClassModel.find({ _id: kelasId, is_active: true })
            : await ClassModel.find({ is_active: true }).sort({ tingkat: 1, nama_kelas: 1 });

        if (targetClasses.length === 0) {
          res.status(404).json({ error: 'Kelas tidak ditemukan.' });
          return;
        }

        const [transkripMulokSubjects, allInternalSubjects] = await Promise.all([
          TranskripSubject.find({ is_active: true, kategori: 'mulok' }).sort({ urutan: 1 }),
          Subject.find({ is_active: true }),
        ]);

        const internalSubjectMap = new Map(allInternalSubjects.map((s) => [String(s._id), s]));
        const linkedSubjects = transkripMulokSubjects.filter(
          (ts) =>
            isTranskripSubjectForKelas9(ts, internalSubjectMap) &&
            Array.isArray(ts.source_subject_ids) &&
            ts.source_subject_ids.length > 0
        );
        if (linkedSubjects.length === 0) {
          res.status(400).json({
            error:
              'Belum ada mapel Muatan Lokal berlaku untuk Kelas 9 di Mapping Transkrip yang ditautkan ke mapel Mulok aplikasi.',
          });
          return;
        }
        const ops: Parameters<typeof TranskripSemesterGrade.bulkWrite>[0] = [];
        const touchedStudents = new Set<string>();

        for (const kelas of targetClasses) {
          const students = await Student.find({ kelas_id: kelas._id, is_active: true });
          if (students.length === 0) continue;
          const studentIds = students.map((s) => s._id);
          const grades = await Grade.find({ period_id: period._id, student_id: { $in: studentIds } });
          const gradesByStudent = new Map<string, typeof grades>();
          for (const g of grades) {
            const sid = String(g.student_id);
            if (!gradesByStudent.has(sid)) gradesByStudent.set(sid, []);
            gradesByStudent.get(sid)!.push(g);
          }

          const resolvedTingkat =
            [7, 8, 9].includes(Number(req.body?.tingkat)) ? Number(req.body.tingkat) : kelas.tingkat || 9;

          for (const st of students) {
            const stGrades = gradesByStudent.get(String(st._id)) || [];
            if (stGrades.length === 0) continue;

            for (const ts of linkedSubjects) {
              const parentAverages: number[] = [];

              for (const srcId of ts.source_subject_ids) {
                const parentDoc = internalSubjectMap.get(String(srcId));
                if (!parentDoc) continue;

                const activeSubs = filterActiveSubMapelForTingkat<ISubSubject>(
                  parentDoc.sub_mapel || [],
                  kelas.tingkat
                );
                const parentGrades = stGrades.filter((g) => String(g.subject_id) === String(parentDoc._id));
                if (parentGrades.length === 0) continue;

                if (activeSubs.length > 0) {
                  const subIdSet = new Set(activeSubs.map((s) => String(s._id)));
                  const numericVals = parentGrades
                    .filter(
                      (g) =>
                        g.sub_subject_id &&
                        subIdSet.has(String(g.sub_subject_id)) &&
                        g.nilai_angka !== null &&
                        g.nilai_angka !== undefined &&
                        Number.isFinite(Number(g.nilai_angka))
                    )
                    .map((g) => Number(g.nilai_angka));
                  if (numericVals.length > 0) {
                    const avgSub = numericVals.reduce((acc, v) => acc + v, 0) / numericVals.length;
                    parentAverages.push(avgSub);
                  }
                } else {
                  const directVals = parentGrades
                    .filter(
                      (g) =>
                        !g.sub_subject_id &&
                        g.nilai_angka !== null &&
                        g.nilai_angka !== undefined &&
                        Number.isFinite(Number(g.nilai_angka))
                    )
                    .map((g) => Number(g.nilai_angka));
                  if (directVals.length > 0) {
                    const avgDirect = directVals.reduce((acc, v) => acc + v, 0) / directVals.length;
                    parentAverages.push(avgDirect);
                  }
                }
              }

              if (parentAverages.length === 0) continue;
              const finalVal =
                Math.round((parentAverages.reduce((acc, v) => acc + v, 0) / parentAverages.length) * 100) / 100;

              touchedStudents.add(String(st._id));
              ops.push({
                updateOne: {
                  filter: {
                    student_id: st._id,
                    tahun_ajaran: tahunAjaran,
                    semester,
                    transkrip_subject_id: ts._id,
                  },
                  update: {
                    $set: {
                      nisn: st.nisn || '',
                      nama: st.nama,
                      tingkat: resolvedTingkat,
                      kelas_label: kelas.nama_kelas,
                      nilai: finalVal,
                      source: 'internal_mulok',
                      updated_by: req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : null,
                    },
                  },
                  upsert: true,
                },
              });
            }
          }
        }

        if (ops.length === 0) {
          res.status(400).json({
            error: 'Tidak ditemukan nilai angka Mulok pada periode/kelas yang dipilih.',
          });
          return;
        }

        await TranskripSemesterGrade.bulkWrite(ops);
        res.json({
          savedCount: ops.length,
          matchedStudents: touchedStudents.size,
          message: `Berhasil menarik ${ops.length} nilai rata-rata Mulok (${touchedStudents.size} murid) untuk TA ${tahunAjaran} ${semester}.`,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menarik nilai Mulok internal.' });
      }
    }
  );

  router.get('/transkrip/semesters', requireAuth, requireRoles('admin', 'kurikulum'), async (_req: Request, res: Response) => {
    try {
      const grouped = await TranskripSemesterGrade.aggregate([
        {
          $group: {
            _id: {
              tahun_ajaran: '$tahun_ajaran',
              semester: '$semester',
              tingkat: '$tingkat',
              source: '$source',
            },
            entryCount: { $sum: 1 },
            studentIds: { $addToSet: '$student_id' },
            kelasLabels: { $addToSet: '$kelas_label' },
            lastUpdated: { $max: '$updatedAt' },
          },
        },
        {
          $project: {
            _id: 0,
            tahun_ajaran: '$_id.tahun_ajaran',
            semester: '$_id.semester',
            tingkat: '$_id.tingkat',
            source: '$_id.source',
            entryCount: 1,
            studentCount: { $size: '$studentIds' },
            kelasLabels: 1,
            lastUpdated: 1,
          },
        },
        { $sort: { tahun_ajaran: 1, semester: 1, tingkat: 1, source: 1 } },
      ]);
      res.json(grouped);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat riwayat upload semester.' });
    }
  });

  router.delete(
    '/transkrip/semesters',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      try {
        const tahunAjaran = String(req.query.tahun_ajaran || req.body?.tahun_ajaran || '').trim();
        const semester = String(req.query.semester || req.body?.semester || '').trim();
        const tingkat = Number(req.query.tingkat || req.body?.tingkat);
        const source = String(req.query.source || req.body?.source || '').trim();

        if (!tahunAjaran || !semester || !Number.isFinite(tingkat)) {
          res.status(400).json({ error: 'Parameter tahun_ajaran, semester, dan tingkat wajib diisi.' });
          return;
        }
        const filter: Record<string, unknown> = { tahun_ajaran: tahunAjaran, semester, tingkat };
        if (source && ['excel', 'internal_mulok', 'manual'].includes(source)) {
          filter.source = source;
        }
        const result = await TranskripSemesterGrade.deleteMany(filter);
        res.json({ deletedCount: result.deletedCount });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menghapus data semester.' });
      }
    }
  );

  // Rekap multi-semester + rata-rata akhir transkrip (admin & kurikulum)
  router.get('/transkrip/recap', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id : 'ALL';
      const data = await computeTranskripRecapData({ kelasId });
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat rekap nilai transkrip.' });
    }
  });

  // Grid input nilai manual transkrip (admin & kurikulum)
  router.get('/transkrip/grades-grid', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      await ensureDefaultTranskripSubjects();
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id.trim() : 'ALL';
      const tahunAjaran = typeof req.query.tahun_ajaran === 'string' ? req.query.tahun_ajaran.trim() : '';
      const semester: 'Ganjil' | 'Genap' = req.query.semester === 'Genap' ? 'Genap' : 'Ganjil';
      const tingkat = [7, 8, 9].includes(Number(req.query.tingkat)) ? Number(req.query.tingkat) : 9;

      if (!tahunAjaran) {
        res.status(400).json({ error: 'Tahun ajaran wajib diisi.' });
        return;
      }

      const [kelas9List, allActiveSubjects, allInternalSubjects] = await Promise.all([
        ClassModel.find({ is_active: true, tingkat: 9 }).sort({ nama_kelas: 1 }),
        TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
        Subject.find({ is_active: true }).select('_id sub_mapel'),
      ]);
      const internalSubjMap = new Map(allInternalSubjects.map((s) => [String(s._id), s]));
      const subjects = allActiveSubjects.filter((ts) => isTranskripSubjectForKelas9(ts, internalSubjMap));

      const kelas9Ids = kelas9List.map((k) => String(k._id));
      const kelasNameMap = new Map(kelas9List.map((k) => [String(k._id), k.nama_kelas]));
      const targetClassIds =
        kelasId && kelasId !== 'ALL' ? (kelas9Ids.includes(kelasId) ? [kelasId] : []) : kelas9Ids;

      const students =
        targetClassIds.length > 0
          ? await Student.find({ is_active: true, kelas_id: { $in: targetClassIds } }).sort({ nama: 1 })
          : [];
      const studentIds = students.map((s) => s._id);

      const grades =
        studentIds.length > 0
          ? await TranskripSemesterGrade.find({
              student_id: { $in: studentIds },
              tahun_ajaran: tahunAjaran,
              semester,
            })
          : [];

      const values: Record<string, Record<string, { nilai: number; source: string; tingkat: number }>> = {};
      for (const g of grades) {
        const sid = String(g.student_id);
        const subId = String(g.transkrip_subject_id);
        if (!values[sid]) values[sid] = {};
        values[sid][subId] = { nilai: g.nilai, source: g.source, tingkat: g.tingkat };
      }

      res.json({
        tahun_ajaran: tahunAjaran,
        semester,
        tingkat,
        kelas_id: kelasId || 'ALL',
        kelas9List,
        subjects: subjects.map((s) => ({
          _id: String(s._id),
          nama_mapel: s.nama_mapel,
          kategori: s.kategori,
          urutan: s.urutan,
        })),
        students: students.map((st) => ({
          _id: String(st._id),
          nisn: st.nisn || '',
          nis: st.nis || '',
          nama: st.nama,
          kelas_id: st.kelas_id ? String(st.kelas_id) : '',
          kelasNama: kelasNameMap.get(String(st.kelas_id)) || '-',
        })),
        values,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat grid input nilai transkrip.' });
    }
  });

  // Simpan massal nilai manual transkrip (admin & kurikulum)
  router.post(
    '/transkrip/grades-bulk',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    validateBody(transkripGradesBulkSchema),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await ensureDefaultTranskripSubjects();
        const tahunAjaran = String(req.body?.tahun_ajaran || '').trim();
        const semester: 'Ganjil' | 'Genap' | '' =
          req.body?.semester === 'Genap' ? 'Genap' : req.body?.semester === 'Ganjil' ? 'Ganjil' : '';
        const tingkat = Number(req.body?.tingkat);
        const kelasLabelOverride = String(req.body?.kelas_label || '').trim();
        const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

        if (!tahunAjaran || !semester || ![7, 8, 9].includes(tingkat)) {
          res.status(400).json({ error: 'Tahun ajaran, semester (Ganjil/Genap), dan tingkat (7/8/9) wajib valid.' });
          return;
        }
        if (entries.length === 0) {
          res.status(400).json({ error: 'Tidak ada perubahan nilai untuk disimpan.' });
          return;
        }

        const studentIdSet = new Set<string>();
        const subjectIdSet = new Set<string>();
        for (const item of entries) {
          if (item?.student_id && mongoose.isValidObjectId(item.student_id)) {
            studentIdSet.add(String(item.student_id));
          }
          if (item?.transkrip_subject_id && mongoose.isValidObjectId(item.transkrip_subject_id)) {
            subjectIdSet.add(String(item.transkrip_subject_id));
          }
        }

        const [students, subjects, classes] = await Promise.all([
          Student.find({ _id: { $in: Array.from(studentIdSet) }, is_active: true }).select('_id nisn nama kelas_id'),
          TranskripSubject.find({ _id: { $in: Array.from(subjectIdSet) }, is_active: true }).select('_id'),
          ClassModel.find({ is_active: true }).select('_id nama_kelas'),
        ]);
        const studentMap = new Map(students.map((s) => [String(s._id), s]));
        const validSubjectIds = new Set(subjects.map((s) => String(s._id)));
        const classNameMap = new Map(classes.map((c) => [String(c._id), c.nama_kelas]));

        const ops: Array<Parameters<typeof TranskripSemesterGrade.bulkWrite>[0][number]> = [];
        let upsertedCount = 0;
        let deletedCount = 0;

        for (const item of entries) {
          const sid = String(item?.student_id || '');
          const subId = String(item?.transkrip_subject_id || '');
          const student = studentMap.get(sid);
          if (!student || !validSubjectIds.has(subId)) continue;

          const rawNilai = item?.nilai;
          if (rawNilai === null || rawNilai === undefined || String(rawNilai).trim() === '') {
            ops.push({
              deleteOne: {
                filter: {
                  student_id: student._id,
                  tahun_ajaran: tahunAjaran,
                  semester,
                  transkrip_subject_id: new mongoose.Types.ObjectId(subId),
                },
              },
            });
            deletedCount++;
            continue;
          }

          const num = Number(String(rawNilai).replace(',', '.').trim());
          if (!Number.isFinite(num) || num < 0 || num > 100) {
            res.status(400).json({
              error: `Nilai untuk ${student.nama} tidak valid (${String(rawNilai)}). Gunakan angka 0 sampai 100.`,
            });
            return;
          }
          const rounded = Math.round(num * 100) / 100;
          const kelasLabel = kelasLabelOverride || classNameMap.get(String(student.kelas_id)) || '';

          ops.push({
            updateOne: {
              filter: {
                student_id: student._id,
                tahun_ajaran: tahunAjaran,
                semester,
                transkrip_subject_id: new mongoose.Types.ObjectId(subId),
              },
              update: {
                $set: {
                  nisn: student.nisn || '',
                  nama: student.nama,
                  tingkat,
                  kelas_label: kelasLabel,
                  nilai: rounded,
                  source: 'manual',
                  updated_by: req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : null,
                },
              },
              upsert: true,
            },
          });
          upsertedCount++;
        }

        if (ops.length === 0) {
          res.status(400).json({ error: 'Tidak ada baris murid atau mapel valid untuk disimpan.' });
          return;
        }

        await TranskripSemesterGrade.bulkWrite(ops);
        res.json({
          upsertedCount,
          deletedCount,
          message: `Berhasil menyimpan ${upsertedCount} nilai${deletedCount > 0 ? ` dan menghapus ${deletedCount} nilai kosong` : ''} untuk TA ${tahunAjaran} ${semester} (Kelas ${tingkat}).`,
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan nilai manual transkrip.' });
      }
    }
  );

  // Helper slot 1..6 -> { index, tingkat, semester, label, fullLabel }
  const TRANSKRIP_SLOTS = [
    { slot: 1, index: 0, tingkat: 7, semester: 'Ganjil' as const, label: 'S1', fullLabel: 'Kls 7 Ganjil' },
    { slot: 2, index: 1, tingkat: 7, semester: 'Genap' as const, label: 'S2', fullLabel: 'Kls 7 Genap' },
    { slot: 3, index: 2, tingkat: 8, semester: 'Ganjil' as const, label: 'S3', fullLabel: 'Kls 8 Ganjil' },
    { slot: 4, index: 3, tingkat: 8, semester: 'Genap' as const, label: 'S4', fullLabel: 'Kls 8 Genap' },
    { slot: 5, index: 4, tingkat: 9, semester: 'Ganjil' as const, label: 'S5', fullLabel: 'Kls 9 Ganjil' },
    { slot: 6, index: 5, tingkat: 9, semester: 'Genap' as const, label: 'S6', fullLabel: 'Kls 9 Genap' },
  ];

  const deriveTaForTingkat = (baseTaKelas9: string, tingkat: number): string => {
    const m = String(baseTaKelas9 || '').match(/\b(20\d{2})\b/);
    const y9 = m ? Number(m[1]) : new Date().getFullYear();
    const offset = 9 - tingkat;
    const startYear = y9 - offset;
    return `${startYear}/${startYear + 1}`;
  };

  // Grid input nilai manual 6 semester (seperti Excel: 1 mapel punya 6 kolom S1..S6)
  router.get('/transkrip/grades-grid-6sem', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      await ensureDefaultTranskripSubjects();
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id.trim() : 'ALL';
      const requestedBaseTa = typeof req.query.base_ta_kelas_9 === 'string' ? req.query.base_ta_kelas_9.trim() : '';

      const [activePeriod, kelas9List, allActiveSubjects, allInternalSubjects] = await Promise.all([
        Period.findOne({ is_active: true }).select('tahun_ajaran semester'),
        ClassModel.find({ is_active: true, tingkat: 9 }).sort({ nama_kelas: 1 }),
        TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
        Subject.find({ is_active: true }).select('_id sub_mapel'),
      ]);
      const internalSubjMap = new Map(allInternalSubjects.map((s) => [String(s._id), s]));
      const subjects = allActiveSubjects.filter((ts) => isTranskripSubjectForKelas9(ts, internalSubjMap));

      const kelas9Ids = kelas9List.map((k) => String(k._id));
      const kelasNameMap = new Map(kelas9List.map((k) => [String(k._id), k.nama_kelas]));
      const targetClassIds =
        kelasId && kelasId !== 'ALL' ? (kelas9Ids.includes(kelasId) ? [kelasId] : []) : kelas9Ids;

      const students =
        targetClassIds.length > 0
          ? await Student.find({ is_active: true, kelas_id: { $in: targetClassIds } }).sort({ nama: 1 })
          : [];
      const studentIds = students.map((s) => s._id);

      const grades =
        studentIds.length > 0
          ? await TranskripSemesterGrade.find({ student_id: { $in: studentIds } })
          : [];

      // Deteksi TA dominan per slot (tingkat + semester) dari data yang sudah ada
      const taFreqBySlot = new Map<number, Map<string, number>>();
      let detectedKelas9Ta = '';
      for (const g of grades) {
        const t = Number(g.tingkat);
        const ta = String(g.tahun_ajaran || '').trim();
        if (t >= 7 && t <= 9 && ta) {
          const slotIdx = (t - 7) * 2 + (g.semester === 'Genap' ? 1 : 0);
          if (!taFreqBySlot.has(slotIdx)) taFreqBySlot.set(slotIdx, new Map());
          const freq = taFreqBySlot.get(slotIdx)!;
          freq.set(ta, (freq.get(ta) || 0) + 1);
          if (t === 9 && (!detectedKelas9Ta || ta.localeCompare(detectedKelas9Ta) > 0)) {
            detectedKelas9Ta = ta;
          }
        }
      }

      const resolvedBaseTa =
        requestedBaseTa || detectedKelas9Ta || activePeriod?.tahun_ajaran || `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`;

      const slotDominantTa: string[] = TRANSKRIP_SLOTS.map((sl) => {
        const freq = taFreqBySlot.get(sl.index);
        if (freq && freq.size > 0) {
          let bestTa = '';
          let bestCount = -1;
          for (const [ta, cnt] of freq.entries()) {
            if (cnt > bestCount || (cnt === bestCount && ta.localeCompare(bestTa) > 0)) {
              bestCount = cnt;
              bestTa = ta;
            }
          }
          if (bestTa) return bestTa;
        }
        return deriveTaForTingkat(resolvedBaseTa, sl.tingkat);
      });

      const slots = TRANSKRIP_SLOTS.map((sl) => ({
        ...sl,
        defaultTa: slotDominantTa[sl.index],
      }));

      // Susun nilai per murid -> mapel -> [slot0..slot5] (pilih record terbaru bila duplikat TA di slot yang sama)
      type CellMeta = {
        nilai: number;
        source: string;
        tahun_ajaran: string;
        semester: 'Ganjil' | 'Genap';
        tingkat: number;
        updatedAtMs: number;
      };
      const valuesInternal: Record<string, Record<string, Array<CellMeta | null>>> = {};
      const filledSlotsByStudent = new Map<string, Set<number>>();

      for (const g of grades) {
        const sid = String(g.student_id);
        const subId = String(g.transkrip_subject_id);
        const t = Number(g.tingkat);
        const semClean: 'Ganjil' | 'Genap' = g.semester === 'Genap' ? 'Genap' : 'Ganjil';
        const nilaiNum = Number(g.nilai);
        if (!Number.isFinite(nilaiNum) || t < 7 || t > 9) continue;

        const slotIdx = (t - 7) * 2 + (semClean === 'Genap' ? 1 : 0);
        if (!filledSlotsByStudent.has(sid)) filledSlotsByStudent.set(sid, new Set());
        filledSlotsByStudent.get(sid)!.add(slotIdx);

        if (!valuesInternal[sid]) valuesInternal[sid] = {};
        if (!valuesInternal[sid][subId]) {
          valuesInternal[sid][subId] = [null, null, null, null, null, null];
        }
        const prev = valuesInternal[sid][subId][slotIdx];
        const ts = g.updatedAt ? new Date(g.updatedAt).getTime() : 0;
        const src = String(g.source || 'excel');
        const taClean = String(g.tahun_ajaran || '').trim();
        const shouldReplace =
          !prev ||
          ts > prev.updatedAtMs ||
          (ts === prev.updatedAtMs && src === 'manual' && prev.source !== 'manual') ||
          (ts === prev.updatedAtMs && src === prev.source && taClean.localeCompare(prev.tahun_ajaran) >= 0);
        if (shouldReplace) {
          valuesInternal[sid][subId][slotIdx] = {
            nilai: nilaiNum,
            source: src,
            tahun_ajaran: taClean,
            semester: semClean,
            tingkat: t,
            updatedAtMs: ts,
          };
        }
      }

      const values: Record<
        string,
        Record<
          string,
          Array<{
            nilai: number;
            source: string;
            tahun_ajaran: string;
            semester: 'Ganjil' | 'Genap';
            tingkat: number;
          } | null>
        >
      > = {};
      for (const [sid, subMap] of Object.entries(valuesInternal)) {
        values[sid] = {};
        for (const [subId, arr] of Object.entries(subMap)) {
          values[sid][subId] = arr.map((item) =>
            item
              ? {
                  nilai: item.nilai,
                  source: item.source,
                  tahun_ajaran: item.tahun_ajaran,
                  semester: item.semester,
                  tingkat: item.tingkat,
                }
              : null
          );
        }
      }

      // Hitung modus semester terisi agar InputTab bisa menandai & memfilter murid dengan semester berbeda
      const studentSemCounts = students.map((st) => filledSlotsByStudent.get(String(st._id))?.size || 0);
      const countFreq = new Map<number, number>();
      for (const c of studentSemCounts) countFreq.set(c, (countFreq.get(c) || 0) + 1);
      let expectedSemesterCount = 0;
      let bestFreq = -1;
      for (const [cnt, f] of countFreq.entries()) {
        if (f > bestFreq || (f === bestFreq && cnt > expectedSemesterCount)) {
          bestFreq = f;
          expectedSemesterCount = cnt;
        }
      }

      res.json({
        base_ta_kelas_9: resolvedBaseTa,
        kelas_id: kelasId || 'ALL',
        expectedSemesterCount,
        kelas9List,
        slots,
        subjects: subjects.map((s) => ({
          _id: String(s._id),
          nama_mapel: s.nama_mapel,
          kategori: s.kategori,
          urutan: s.urutan,
        })),
        students: students.map((st) => {
          const filledSemesterCount = filledSlotsByStudent.get(String(st._id))?.size || 0;
          return {
            _id: String(st._id),
            nisn: st.nisn || '',
            nis: st.nis || '',
            nama: st.nama,
            kelas_id: st.kelas_id ? String(st.kelas_id) : '',
            kelasNama: kelasNameMap.get(String(st.kelas_id)) || '-',
            filledSemesterCount,
            isSemMismatch: expectedSemesterCount > 0 && filledSemesterCount !== expectedSemesterCount,
          };
        }),
        values,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat grid nilai 6 semester.' });
    }
  });

  // Simpan massal nilai manual transkrip 6 semester (menjaga 1 record bersih per slot agar sinkron dengan rata-rata & cetak detail)
  router.post(
    '/transkrip/grades-bulk-6sem',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    validateBody(transkripGradesBulk6SemSchema),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await ensureDefaultTranskripSubjects();
        const activePeriod = await Period.findOne({ is_active: true }).select('tahun_ajaran');
        const requestedBaseTa = String(req.body?.base_ta_kelas_9 || '').trim();
        const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

        if (entries.length === 0) {
          res.status(400).json({ error: 'Tidak ada perubahan nilai untuk disimpan.' });
          return;
        }

        const studentIdSet = new Set<string>();
        const subjectIdSet = new Set<string>();
        for (const item of entries) {
          if (item?.student_id && mongoose.isValidObjectId(item.student_id)) {
            studentIdSet.add(String(item.student_id));
          }
          if (item?.transkrip_subject_id && mongoose.isValidObjectId(item.transkrip_subject_id)) {
            subjectIdSet.add(String(item.transkrip_subject_id));
          }
        }

        const [students, subjects, classes, existingForStudents, allGradeSlotTa] = await Promise.all([
          Student.find({ _id: { $in: Array.from(studentIdSet) }, is_active: true }).select('_id nisn nama kelas_id'),
          TranskripSubject.find({ _id: { $in: Array.from(subjectIdSet) }, is_active: true }).select('_id'),
          ClassModel.find({ is_active: true }).select('_id nama_kelas'),
          TranskripSemesterGrade.find({
            student_id: { $in: Array.from(studentIdSet) },
            transkrip_subject_id: { $in: Array.from(subjectIdSet) },
          }),
          TranskripSemesterGrade.aggregate<{ _id: { tingkat: number; semester: string; tahun_ajaran: string }; cnt: number }>([
            {
              $group: {
                _id: { tingkat: '$tingkat', semester: '$semester', tahun_ajaran: '$tahun_ajaran' },
                cnt: { $sum: 1 },
              },
            },
          ]),
        ]);

        const studentMap = new Map(students.map((s) => [String(s._id), s]));
        const validSubjectIds = new Set(subjects.map((s) => String(s._id)));
        const classNameMap = new Map(classes.map((c) => [String(c._id), c.nama_kelas]));

        // Hitung TA dominan per (tingkat, semester) secara global
        const slotTaBest = new Map<string, { ta: string; cnt: number }>();
        let detectedKelas9Ta = '';
        for (const row of allGradeSlotTa) {
          const t = Number(row._id?.tingkat);
          const sem = row._id?.semester === 'Genap' ? 'Genap' : 'Ganjil';
          const ta = String(row._id?.tahun_ajaran || '').trim();
          if (!ta || t < 7 || t > 9) continue;
          const k = `${t}__${sem}`;
          const prev = slotTaBest.get(k);
          if (!prev || row.cnt > prev.cnt || (row.cnt === prev.cnt && ta.localeCompare(prev.ta) > 0)) {
            slotTaBest.set(k, { ta, cnt: row.cnt });
          }
          if (t === 9 && (!detectedKelas9Ta || ta.localeCompare(detectedKelas9Ta) > 0)) {
            detectedKelas9Ta = ta;
          }
        }
        const effectiveBaseTa =
          requestedBaseTa || detectedKelas9Ta || activePeriod?.tahun_ajaran || `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`;

        // Indeks existing docs per (student, subject, tingkat, semester)
        const existingBucket = new Map<string, typeof existingForStudents>();
        for (const g of existingForStudents) {
          const key = `${String(g.student_id)}__${String(g.transkrip_subject_id)}__${Number(g.tingkat)}__${g.semester}`;
          if (!existingBucket.has(key)) existingBucket.set(key, []);
          existingBucket.get(key)!.push(g);
        }

        const ops: Array<Parameters<typeof TranskripSemesterGrade.bulkWrite>[0][number]> = [];
        let upsertedCount = 0;
        let deletedCount = 0;

        for (const item of entries) {
          const sid = String(item?.student_id || '');
          const subId = String(item?.transkrip_subject_id || '');
          const slotNum = Number(item?.slot);
          const slotDef = TRANSKRIP_SLOTS.find((s) => s.slot === slotNum);
          const student = studentMap.get(sid);
          if (!student || !validSubjectIds.has(subId) || !slotDef) continue;

          const bucketKey = `${sid}__${subId}__${slotDef.tingkat}__${slotDef.semester}`;
          const existingDocs = (existingBucket.get(bucketKey) || []).sort((a, b) => {
            const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
            const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
            return tb - ta;
          });

          const rawNilai = item?.nilai;
          if (rawNilai === null || rawNilai === undefined || String(rawNilai).trim() === '') {
            if (existingDocs.length > 0) {
              ops.push({
                deleteMany: {
                  filter: {
                    student_id: student._id,
                    transkrip_subject_id: new mongoose.Types.ObjectId(subId),
                    tingkat: slotDef.tingkat,
                    semester: slotDef.semester,
                  },
                },
              });
              deletedCount++;
            }
            continue;
          }

          const num = Number(String(rawNilai).replace(',', '.').trim());
          if (!Number.isFinite(num) || num < 0 || num > 100) {
            res.status(400).json({
              error: `Nilai untuk ${student.nama} (${slotDef.fullLabel}) tidak valid (${String(rawNilai)}). Gunakan angka 0 sampai 100.`,
            });
            return;
          }
          const rounded = Math.round(num * 100) / 100;
          const kelasLabel = classNameMap.get(String(student.kelas_id)) || '';

          if (existingDocs.length > 0) {
            const primary = existingDocs[0];
            ops.push({
              updateOne: {
                filter: { _id: primary._id },
                update: {
                  $set: {
                    nisn: student.nisn || '',
                    nama: student.nama,
                    tingkat: slotDef.tingkat,
                    semester: slotDef.semester,
                    kelas_label: kelasLabel,
                    nilai: rounded,
                    source: 'manual',
                    updated_by: req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : null,
                  },
                },
              },
            });
            // Bersihkan duplikat lama di slot yang sama agar rata-rata & detail 100% sinkron
            for (let i = 1; i < existingDocs.length; i++) {
              ops.push({ deleteOne: { filter: { _id: existingDocs[i]._id } } });
            }
          } else {
            const optTa = typeof item?.tahun_ajaran === 'string' ? item.tahun_ajaran.trim() : '';
            const taToUse =
              optTa ||
              slotTaBest.get(`${slotDef.tingkat}__${slotDef.semester}`)?.ta ||
              deriveTaForTingkat(effectiveBaseTa, slotDef.tingkat);
            ops.push({
              updateOne: {
                filter: {
                  student_id: student._id,
                  tahun_ajaran: taToUse,
                  semester: slotDef.semester,
                  transkrip_subject_id: new mongoose.Types.ObjectId(subId),
                },
                update: {
                  $set: {
                    nisn: student.nisn || '',
                    nama: student.nama,
                    tingkat: slotDef.tingkat,
                    kelas_label: kelasLabel,
                    nilai: rounded,
                    source: 'manual',
                    updated_by: req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : null,
                  },
                },
                upsert: true,
              },
            });
          }
          upsertedCount++;
        }

        if (ops.length === 0) {
          res.json({
            upsertedCount: 0,
            deletedCount: 0,
            message: 'Tidak ada perubahan nilai yang perlu disimpan.',
          });
          return;
        }

        await TranskripSemesterGrade.bulkWrite(ops);
        res.json({
          upsertedCount,
          deletedCount,
          message: `Berhasil menyimpan ${upsertedCount} nilai${deletedCount > 0 ? ` dan menghapus ${deletedCount} nilai kosong` : ''}. Data sudah disinkronkan ke rekap, rata-rata, dan pratinjau transkrip detail.`,
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan nilai 6 semester.' });
      }
    }
  );

  // Export Excel rekap nilai transkrip (rata-rata / rincian per semester)
  router.get('/transkrip/recap-export', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      const kelasId = typeof req.query.kelas_id === 'string' && req.query.kelas_id ? req.query.kelas_id : 'ALL';
      const mode = req.query.mode === 'detail' ? 'detail' : 'matrix';
      const studentId =
        typeof req.query.student_id === 'string' && req.query.student_id.trim()
          ? req.query.student_id.trim()
          : undefined;

      if (studentId && !mongoose.isValidObjectId(studentId)) {
        res.status(400).json({ error: 'ID murid tidak valid.' });
        return;
      }

      const [settings, recap] = await Promise.all([
        Setting.findOne(),
        computeTranskripRecapData({ kelasId, studentId }),
      ]);

      const schoolName = settings?.nama_sekolah || appConfig.defaultSchoolName;
      const kelasLabel =
        kelasId !== 'ALL'
          ? recap.kelas9List.find((k) => String(k._id) === kelasId)?.nama_kelas || 'Kelas 9'
          : 'Semua Kelas 9';
      const subjectsPayload = recap.subjects.map((s) => ({
        _id: String(s._id),
        nama_mapel: s.nama_mapel,
        kategori: s.kategori,
      }));

      let buffer: Buffer;
      let filename: string;
      if (mode === 'detail') {
        const targetLabel =
          studentId && recap.students[0] ? recap.students[0].nama : kelasLabel;
        buffer = await buildTranskripRecapDetailExcel({
          schoolName,
          title: `Rincian Nilai Per Semester — ${targetLabel}`,
          subtitle: `${recap.students.length} murid · ${recap.semesters.length} semester · ${subjectsPayload.length} mata pelajaran`,
          subjects: subjectsPayload,
          semesters: recap.semesters,
          students: recap.students,
        });
        const safeName = targetLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
        filename = `Rincian_Transkrip_${safeName || 'Murid'}.xlsx`;
      } else {
        buffer = await buildTranskripRecapMatrixExcel({
          schoolName,
          title: `Rekap Rata-rata Nilai Transkrip — ${kelasLabel}`,
          subtitle: `${recap.students.length} murid · ${recap.semesters.length} semester · ${subjectsPayload.length} mata pelajaran`,
          subjects: subjectsPayload,
          semesters: recap.semesters,
          students: recap.students,
        });
        const safeKelas = kelasLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
        filename = `Rekap_RataRata_Transkrip_${safeKelas || 'Kelas_9'}.xlsx`;
      }

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat file Excel rekap transkrip.' });
    }
  });

  async function buildTranskripPayload(
    kelasId?: string,
    studentId?: string,
    customMargins?: { top?: number; right?: number; bottom?: number; left?: number },
    layout: 'summary' | 'detail' = 'summary'
  ) {
    const [settings, recap] = await Promise.all([
      Setting.findOne(),
      computeTranskripRecapData({ kelasId, studentId }),
    ]);

    if (recap.students.length === 0) {
      throw new Error('Tidak ada murid kelas 9 aktif untuk dicetak pada pilihan ini.');
    }

    const kepsekName = formatNamaDenganGelar(settings?.nama_kepsek || 'Kepala Sekolah', settings?.gelar_kepsek);
    const studentsPayload = recap.students.map((st) => ({
      nama: st.nama,
      nisn: st.nisn,
      tempat_lahir: st.tempat_lahir,
      tanggal_lahir: st.tanggal_lahir,
      nomor_ijazah: st.nomor_ijazah,
      kelasNama: st.kelasNama,
      rows: recap.subjects.map((subj, idx) => ({
        no: idx + 1,
        nama_mapel: subj.nama_mapel,
        nilai: st.subjectAverages[String(subj._id)] ?? null,
        ...(layout === 'detail'
          ? { semesterScores: st.slotValues[String(subj._id)] || [null, null, null, null, null, null] }
          : {}),
      })),
      rataRata: st.overallAverage,
    }));

    const prefix = layout === 'detail' ? 'Transkrip_Detail' : 'Transkrip';
    const safeName =
      studentId && recap.students.length === 1
        ? `${prefix}_${recap.students[0].nama.replace(/[^a-zA-Z0-9_-]/g, '_')}`
        : kelasId && kelasId !== 'ALL'
        ? `${prefix}_Kelas_${(recap.students[0]?.kelasNama || '9').replace(/[^a-zA-Z0-9_-]/g, '_')}`
        : `${prefix}_Nilai_Semua_Kelas_9`;

    return {
      layout,
      schoolName: settings?.nama_sekolah || appConfig.defaultSchoolName,
      npsn: settings?.npsn || '',
      alamat: settings?.alamat || '',
      kontak: settings?.kontak || '',
      akreditasi: settings?.status_akreditasi || '',
      logoPath: settings?.logo_path || '',
      kopPath: settings?.kop_path || '',
      ttdKepsekPath: settings?.ttd_kepsek_path || '',
      kepsekName,
      kepsekNip: settings?.nip_kepsek || '',
      nomorSurat: settings?.transkrip_nomor_surat || '',
      tanggalKelulusan: settings?.transkrip_tanggal_kelulusan || '',
      tempatCetak: settings?.transkrip_tempat_cetak || settings?.tempat_cetak || '',
      tanggalCetak: settings?.transkrip_tanggal_cetak || settings?.titimangsa || '',
      students: studentsPayload,
      filenameBase: safeName,
      margins: {
        top: customMargins?.top ?? settings?.transkrip_margin_top ?? 10,
        right: customMargins?.right ?? settings?.transkrip_margin_right ?? 16,
        bottom: customMargins?.bottom ?? settings?.transkrip_margin_bottom ?? 14,
        left: customMargins?.left ?? settings?.transkrip_margin_left ?? 16,
      },
    };
  }

  router.post('/transkrip/preview', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      const kelasId = typeof req.body?.kelas_id === 'string' ? req.body.kelas_id : 'ALL';
      const studentId = typeof req.body?.student_id === 'string' && req.body.student_id ? req.body.student_id : undefined;
      const layout = req.body?.layout === 'detail' ? 'detail' : 'summary';
      const payload = await buildTranskripPayload(kelasId, studentId, req.body?.margins, layout);
      const html = buildTranskripHtml(payload);
      res.json({ html, filename: `${payload.filenameBase}.pdf`, count: payload.students.length });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal membuat pratinjau transkrip.' });
    }
  });

  router.post('/transkrip/generate', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      const kelasId = typeof req.body?.kelas_id === 'string' ? req.body.kelas_id : 'ALL';
      const studentId = typeof req.body?.student_id === 'string' && req.body.student_id ? req.body.student_id : undefined;
      const layout = req.body?.layout === 'detail' ? 'detail' : 'summary';
      const payload = await buildTranskripPayload(kelasId, studentId, req.body?.margins, layout);
      const { fileId, filename } = await generateTranskripPdfFile(payload);
      res.json({ fileId, filename, count: payload.students.length });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat file PDF transkrip nilai.' });
    }
  });

  router.post('/transkrip/generate-zip', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      const kelasId = typeof req.body?.kelas_id === 'string' ? req.body.kelas_id : 'ALL';
      const studentId = typeof req.body?.student_id === 'string' && req.body.student_id ? req.body.student_id : undefined;
      const layout = req.body?.layout === 'detail' ? 'detail' : 'summary';
      const payload = await buildTranskripPayload(kelasId, studentId, req.body?.margins, layout);
      const { fileId, filename, count } = await generateTranskripZipFile(payload);
      res.json({ fileId, filename, count });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat file ZIP transkrip nilai.' });
    }
  });

  router.get('/transkrip/download-zip/:fileId', requireAuth, requireRoles('admin', 'kurikulum'), async (req: Request, res: Response) => {
    try {
      const cleanFileId = path.basename(req.params.fileId);
      if (!/^transkrip_\d+_[a-z0-9]+\.zip$/i.test(cleanFileId)) {
        res.status(400).json({ error: 'Nama file ZIP tidak valid.' });
        return;
      }
      const targetPath = safeResolveInside(TEMP_PDF_DIR, cleanFileId);
      if (!targetPath || !fs.existsSync(targetPath)) {
        res.status(404).json({ error: 'File ZIP sudah kedaluwarsa atau telah dihapus.' });
        return;
      }

      const downloadName =
        typeof req.query.name === 'string' && req.query.name.trim()
          ? path.basename(req.query.name.trim()).replace(/[^a-zA-Z0-9._-]/g, '_')
          : cleanFileId;

      const zipBuffer = await fs.promises.readFile(targetPath);
      fs.unlink(targetPath, () => {});

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).end(zipBuffer);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengunduh ZIP transkrip.' });
      }
    }
  });

}
