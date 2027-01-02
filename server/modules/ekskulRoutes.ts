import mongoose from 'mongoose';
import type { Router, Request, Response } from 'express';
import { AuthenticatedRequest, hasAnyRole, requireAuth, requireRoles } from '../auth.js';
import {
  GEMINI_TEXT_MODEL,
  extractInteractionText,
  getGeminiHttpError,
  parseGeminiJson,
  runGeminiWithRetry,
} from '../ai.js';
import {
  ClassModel,
  EkskulGradeDesc,
  EkskulList,
  Extracurricular,
  Period,
  Setting,
  Student,
} from '../models.js';
import {
  buildEkskulExcelWorkbook,
  buildHomeroomEkskulExcelWorkbook,
  matchStudentInList,
  normalizeSheetCompare,
  readWorkbookSafe,
  sheetToRows,
} from '../excel.js';
import { ekskulPredicateLabel, trimTextMax } from '../utils.js';
import { canManageHomeroomClass } from './helpers.js';
import { createEkskulSchema, validateBody } from '../middleware/validate.js';
import { uploadExcel, validateExcelUpload } from './uploads.js';

async function isUserPembinaOfEkskul(userId: string, namaEkskul: string): Promise<boolean> {
  if (!userId || !namaEkskul.trim()) return false;
  const found = await EkskulList.findOne({
    nama_ekskul: namaEkskul.trim(),
    pembina_id: userId,
    is_active: true,
  }).select('_id');
  return Boolean(found);
}

export function registerEkskulRoutes(router: Router): void {
  // --- EKSKUL & KOORDINATOR EKSKUL ---
  router.get('/ekskul-list', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const filter: Record<string, unknown> = { is_active: true };
    if (req.query.mine === 'true') {
      filter.pembina_id = req.user!.id;
    }
    const list = await EkskulList.find(filter)
      .populate('pembina_id', 'nama_lengkap gelar username')
      .sort({ nama_ekskul: 1 });
    res.json(list);
  });

  router.post(
    '/ekskul-list',
    requireAuth,
    requireRoles('kurikulum', 'admin', 'koordinator_ekskul'),
    validateBody(createEkskulSchema),
    async (req: Request, res: Response) => {
      try {
        const nama_ekskul = typeof req.body?.nama_ekskul === 'string' ? req.body.nama_ekskul.trim() : '';
        const pembina = typeof req.body?.pembina === 'string' ? req.body.pembina.trim() : '';
        const pembina_id = req.body?.pembina_id || null;
        const deskripsi_umum = typeof req.body?.deskripsi_umum === 'string' ? req.body.deskripsi_umum.trim() : '';
        if (!nama_ekskul) {
          res.status(400).json({ error: 'Nama ekstrakurikuler wajib diisi.' });
          return;
        }
        const item = await EkskulList.findOneAndUpdate(
          { nama_ekskul },
          { nama_ekskul, pembina, pembina_id, deskripsi_umum, is_active: true },
          { upsert: true, new: true }
        );
        res.status(201).json(item);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menambah ekskul.' });
      }
    }
  );

  router.put(
    '/ekskul-list/:id',
    requireAuth,
    requireRoles('kurikulum', 'admin', 'koordinator_ekskul'),
    async (req: Request, res: Response) => {
      const item = await EkskulList.findById(req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Ekstrakurikuler tidak ditemukan.' });
        return;
      }
      if (typeof req.body?.nama_ekskul === 'string' && req.body.nama_ekskul.trim()) {
        item.nama_ekskul = req.body.nama_ekskul.trim();
      }
      if (typeof req.body?.pembina === 'string') item.pembina = req.body.pembina.trim();
      if (req.body?.pembina_id !== undefined) item.pembina_id = req.body.pembina_id || null;
      if (typeof req.body?.deskripsi_umum === 'string') item.deskripsi_umum = req.body.deskripsi_umum.trim();
      await item.save();
      const populated = await item.populate('pembina_id', 'nama_lengkap gelar username');
      res.json(populated);
    }
  );

  router.delete(
    '/ekskul-list/:id',
    requireAuth,
    requireRoles('kurikulum', 'admin', 'koordinator_ekskul'),
    async (req: Request, res: Response) => {
      await EkskulList.findByIdAndUpdate(req.params.id, { is_active: false });
      res.json({ message: 'Ekstrakurikuler dinonaktifkan.' });
    }
  );

  router.get(
    '/ekskul/dashboard',
    requireAuth,
    requireRoles('koordinator_ekskul', 'admin', 'kurikulum'),
    async (_req: Request, res: Response) => {
    const [activePeriod, settings, ekskulList, totalStudents] = await Promise.all([
      Period.findOne({ is_active: true }),
      Setting.findOne(),
      EkskulList.find({ is_active: true }).populate('pembina_id', 'nama_lengkap gelar'),
      Student.countDocuments({ is_active: true }),
    ]);

    const entries = activePeriod
      ? await Extracurricular.find({ period_id: activePeriod._id })
      : [];
    const templates = await EkskulGradeDesc.find();

    const perEkskul = ekskulList.map((ex) => {
      const exEntries = entries.filter((e) => e.nama_ekskul === ex.nama_ekskul);
      const dinilai = exEntries.filter((e) => e.keterangan && e.keterangan.trim()).length;
      const dist: Record<'A' | 'B' | 'C' | 'D', number> = { A: 0, B: 0, C: 0, D: 0 };
      for (const e of exEntries) {
        if (e.nilai === 'A' || e.nilai === 'B' || e.nilai === 'C' || e.nilai === 'D') {
          dist[e.nilai as 'A' | 'B' | 'C' | 'D']++;
        }
      }
      const templateCount = templates.filter((t) => String(t.ekskul_id) === String(ex._id)).length;
      return {
        _id: ex._id,
        nama_ekskul: ex.nama_ekskul,
        pembina: ex.pembina || '-',
        jumlahPeserta: exEntries.length,
        jumlahDinilai: dinilai,
        distribusi: dist,
        templateCount,
      };
    });

    res.json({
      activePeriod,
      ekskulInputBy: settings?.ekskul_input_by || 'walikelas',
      totalStudents,
      perEkskul,
    });
  });

  router.get('/ekskul/descriptions', requireAuth, async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (typeof req.query.ekskul_id === 'string' && req.query.ekskul_id) {
      filter.ekskul_id = req.query.ekskul_id;
    }
    const list = await EkskulGradeDesc.find(filter);
    res.json(list);
  });

  router.put(
    '/ekskul/descriptions',
    requireAuth,
    requireRoles('koordinator_ekskul', 'admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      const { ekskul_id, nilai, deskripsi } = req.body || {};
      if (!ekskul_id || !['A', 'B', 'C', 'D'].includes(nilai)) {
        res.status(400).json({ error: 'Ekskul dan predikat nilai (A/B/C/D) wajib valid.' });
        return;
      }
      const rawDesc = typeof deskripsi === 'string' ? deskripsi.trim() : '';
      const saved = await EkskulGradeDesc.findOneAndUpdate(
        { ekskul_id, nilai },
        { ekskul_id, nilai, deskripsi: trimTextMax(rawDesc, 120) },
        { upsert: true, new: true }
      );
      res.json(saved);
    }
  );

  router.post(
    '/ekskul/ai-suggest',
    requireAuth,
    requireRoles('koordinator_ekskul', 'admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      try {
        const namaEkskul = typeof req.body?.nama_ekskul === 'string' ? req.body.nama_ekskul.trim() : '';
        const nilai = typeof req.body?.nilai === 'string' ? req.body.nilai.trim() : 'B';
        const konteks = typeof req.body?.konteks === 'string' ? req.body.konteks.trim() : '';
        if (!namaEkskul) {
          res.status(400).json({ error: 'Nama ekstrakurikuler wajib diisi.' });
          return;
        }

        const predikatMap: Record<string, string> = {
          A: 'Sangat Baik',
          B: 'Baik',
          C: 'Cukup',
          D: 'Perlu Bimbingan',
        };
        const labelPredikat = predikatMap[nilai] || nilai;

        const prompt = `Buatlah satu saran deskripsi nilai rapor ekstrakurikuler sekolah di Indonesia dalam Bahasa Indonesia yang baku, positif, dan padat (WAJIB maksimal 120 karakter termasuk spasi, tanpa tanda kutip dan tanpa awalan daftar).
Ekstrakurikuler: ${namaEkskul}
Predikat Nilai: ${nilai} (${labelPredikat})
${konteks ? `Catatan tambahan pembina: ${konteks}` : ''}
Fokus pada sikap, keaktifan latihan, dan capaian keterampilan murid pada kegiatan tersebut.`;

        const suggestion = await runGeminiWithRetry('ekskul-single', async (ai) => {
          const interaction = await ai.interactions.create({
            model: GEMINI_TEXT_MODEL,
            input: prompt,
            system_instruction:
              'Anda adalah koordinator ekstrakurikuler sekolah Indonesia. Setiap jawaban HARUS tidak lebih dari 120 karakter termasuk spasi.',
            generation_config: { thinking_level: 'minimal' },
            store: false,
          });
          const raw = extractInteractionText(interaction).replace(/^["']|["']$/g, '').trim();
          const cleaned = trimTextMax(raw, 120);
          if (!cleaned) {
            throw new Error('Gemini tidak mengembalikan teks saran.');
          }
          return cleaned;
        });

        res.json({ suggestion });
      } catch (err) {
        const { status, message } = getGeminiHttpError(err, 'Gagal membuat saran deskripsi dengan Gemini.');
        res.status(status).json({ error: message });
      }
    }
  );

  router.post(
    '/ekskul/ai-suggest-bulk',
    requireAuth,
    requireRoles('koordinator_ekskul', 'admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      try {
        const namaEkskul = typeof req.body?.nama_ekskul === 'string' ? req.body.nama_ekskul.trim() : '';
        const konteks = typeof req.body?.konteks === 'string' ? req.body.konteks.trim() : '';
        if (!namaEkskul) {
          res.status(400).json({ error: 'Nama ekstrakurikuler wajib diisi.' });
          return;
        }

        const prompt = `Buatlah saran deskripsi nilai rapor ekstrakurikuler sekolah di Indonesia untuk keempat predikat nilai sekaligus (A = Sangat Baik, B = Baik, C = Cukup, D = Perlu Bimbingan).
Ekstrakurikuler: ${namaEkskul}
${konteks ? `Fokus/konteks pembina: ${konteks}` : ''}
Aturan WAJIB:
- Bahasa Indonesia baku, positif, dan padat.
- MASING-MASING deskripsi (A, B, C, dan D) HARUS tidak lebih dari 120 karakter termasuk spasi.
- Tanpa tanda kutip pembuka/penutup.`;

        const suggestions = await runGeminiWithRetry('ekskul-bulk', async (ai) => {
          const interaction = await ai.interactions.create({
            model: GEMINI_TEXT_MODEL,
            input: prompt,
            system_instruction:
              'Anda adalah koordinator ekstrakurikuler sekolah Indonesia. Kembalikan JSON object berisi key A, B, C, D dengan panjang masing-masing string maksimal 120 karakter.',
            generation_config: { thinking_level: 'minimal' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  A: { type: 'string' },
                  B: { type: 'string' },
                  C: { type: 'string' },
                  D: { type: 'string' },
                },
                required: ['A', 'B', 'C', 'D'],
              },
            },
          });

          const rawText = extractInteractionText(interaction);
          const parsed = parseGeminiJson<Record<string, unknown>>(rawText, 'object');
          return {
            A: trimTextMax(String(parsed.A || '').trim(), 120),
            B: trimTextMax(String(parsed.B || '').trim(), 120),
            C: trimTextMax(String(parsed.C || '').trim(), 120),
            D: trimTextMax(String(parsed.D || '').trim(), 120),
          };
        });

        res.json({ suggestions });
      } catch (err) {
        const { status, message } = getGeminiHttpError(
          err,
          'Gagal membuat saran massal deskripsi ekskul dengan Gemini.'
        );
        res.status(status).json({ error: message });
      }
    }
  );

  router.get('/ekskul/grades', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const period_id = String(req.query.period_id || '').trim();
    const nama_ekskul = String(req.query.nama_ekskul || '').trim();
    const kelas_id = String(req.query.kelas_id || '').trim();
    if (!period_id || !nama_ekskul) {
      res.status(400).json({ error: 'Parameter period_id dan nama_ekskul wajib diisi.' });
      return;
    }
    if (!mongoose.isValidObjectId(period_id) || (kelas_id && !mongoose.isValidObjectId(kelas_id))) {
      res.status(400).json({ error: 'ID periode atau kelas tidak valid.' });
      return;
    }

    const isCoordinator = hasAnyRole(req.user, 'admin', 'kurikulum', 'koordinator_ekskul');
    const isPembina = !isCoordinator && (await isUserPembinaOfEkskul(req.user!.id, nama_ekskul));
    const isHomeroom = Boolean(kelas_id) && canManageHomeroomClass(req.user, kelas_id);
    if (!isCoordinator && !isPembina && !isHomeroom) {
      res.status(403).json({
        error: 'Anda hanya dapat melihat daftar peserta & nilai ekstrakurikuler yang Anda bina.',
      });
      return;
    }

    const onlyParticipants = String(req.query.only_participants || '') === 'true';
    const studentFilter: Record<string, unknown> = { is_active: true };
    if (kelas_id) studentFilter.kelas_id = kelas_id;

    if (onlyParticipants) {
      const existingEntries = await Extracurricular.find({ period_id, nama_ekskul });
      const participantIds = existingEntries.map((e) => e.student_id);
      if (participantIds.length === 0) {
        res.json({ students: [], entries: [] });
        return;
      }
      studentFilter._id = { $in: participantIds };
      const students = await Student.find(studentFilter).populate('kelas_id', 'nama_kelas').sort({ nama: 1 });
      const idSet = new Set(students.map((s) => String(s._id)));
      const filteredEntries = existingEntries.filter((e) => idSet.has(String(e.student_id)));
      res.json({ students, entries: filteredEntries });
      return;
    }

    const students = await Student.find(studentFilter).populate('kelas_id', 'nama_kelas').sort({ nama: 1 });
    const entries = await Extracurricular.find({
      period_id,
      nama_ekskul,
      student_id: { $in: students.map((s) => s._id) },
    });
    res.json({ students, entries });
  });

  router.post(
    '/ekskul/participants/bulk',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const period_id = String(req.body?.period_id || '').trim();
        const nama_ekskul = String(req.body?.nama_ekskul || '').trim();
        const rawStudentIds = Array.isArray(req.body?.student_ids) ? req.body.student_ids : [];
        const rawScopeIds = Array.isArray(req.body?.scope_student_ids) ? req.body.scope_student_ids : null;

        if (!period_id || !nama_ekskul) {
          res.status(400).json({ error: 'Parameter period_id dan nama_ekskul wajib diisi.' });
          return;
        }
        if (!mongoose.isValidObjectId(period_id)) {
          res.status(400).json({ error: 'ID periode tidak valid.' });
          return;
        }

        const isCoordinator = hasAnyRole(req.user, 'admin', 'kurikulum', 'koordinator_ekskul');
        const isPembina = !isCoordinator && (await isUserPembinaOfEkskul(req.user!.id, nama_ekskul));
        if (!isCoordinator && !isPembina) {
          res.status(403).json({
            error: 'Anda hanya dapat mengatur peserta untuk ekstrakurikuler yang Anda bina.',
          });
          return;
        }

        const selectedSet = new Set<string>(
          rawStudentIds.map((id: unknown) => String(id || '').trim()).filter((id: string) => mongoose.isValidObjectId(id))
        );
        const scopeIds = rawScopeIds
          ? rawScopeIds
              .map((id: unknown) => String(id || '').trim())
              .filter((id: string) => mongoose.isValidObjectId(id))
          : null;

        // Hapus peserta yang di-uncheck hanya dalam cakupan kelas/filter saat ini
        const removeFilter: Record<string, unknown> = { period_id, nama_ekskul };
        if (scopeIds && scopeIds.length > 0) {
          const toRemove = scopeIds.filter((id: string) => !selectedSet.has(id));
          if (toRemove.length > 0) {
            removeFilter.student_id = { $in: toRemove };
            await Extracurricular.deleteMany(removeFilter);
          }
        } else if (scopeIds === null) {
          const keepArr = Array.from(selectedSet);
          if (keepArr.length > 0) {
            removeFilter.student_id = { $nin: keepArr };
          }
          await Extracurricular.deleteMany(removeFilter);
        }

        // Tambahkan peserta baru tanpa menimpa nilai/deskripsi peserta yang sudah ada
        const selectedArr = Array.from(selectedSet);
        const existingDocs =
          selectedArr.length > 0
            ? await Extracurricular.find({ period_id, nama_ekskul, student_id: { $in: selectedArr } }).select('student_id')
            : [];
        const existingSet = new Set(existingDocs.map((d) => String(d.student_id)));

        const toInsert = selectedArr
          .filter((sid) => !existingSet.has(sid))
          .map((sid) => ({
            student_id: new mongoose.Types.ObjectId(sid),
            period_id: new mongoose.Types.ObjectId(period_id),
            nama_ekskul,
            nilai: 'B',
            keterangan: ekskulPredicateLabel('B'),
          }));

        if (toInsert.length > 0) {
          await Extracurricular.insertMany(toInsert);
        }

        res.json({
          addedCount: toInsert.length,
          totalSelected: selectedArr.length,
          message: `Daftar peserta ${nama_ekskul} berhasil disimpan (${selectedArr.length} peserta dipilih, ${toInsert.length} ditambahkan baru).`,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan daftar peserta ekskul.' });
      }
    }
  );

  router.post(
    '/ekskul/grades/bulk',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const period_id = String(req.body?.period_id || '').trim();
        const nama_ekskul = String(req.body?.nama_ekskul || '').trim();
        const items = req.body?.items;
        if (!period_id || !nama_ekskul || !Array.isArray(items)) {
          res.status(400).json({ error: 'Data penilaian ekskul tidak lengkap.' });
          return;
        }
        if (!mongoose.isValidObjectId(period_id)) {
          res.status(400).json({ error: 'ID periode tidak valid.' });
          return;
        }

        const isCoordinator = hasAnyRole(req.user, 'admin', 'kurikulum', 'koordinator_ekskul');
        const isPembina = !isCoordinator && (await isUserPembinaOfEkskul(req.user!.id, nama_ekskul));
        if (!isCoordinator && !isPembina) {
          res.status(403).json({
            error: 'Anda hanya dapat menginput peserta & nilai untuk ekstrakurikuler yang Anda bina.',
          });
          return;
        }

        let saved = 0;
        for (const item of items) {
          const studentId = String(item?.student_id || '').trim();
          if (!studentId || !mongoose.isValidObjectId(studentId)) continue;
          if (!item.ikut) {
            await Extracurricular.deleteMany({ student_id: studentId, period_id, nama_ekskul });
            continue;
          }
          const rawKet = typeof item.keterangan === 'string' ? item.keterangan.trim() : '';
          const rawNilai = typeof item.nilai === 'string' ? item.nilai.trim().toUpperCase() : 'B';
          const predNilai = ['A', 'B', 'C', 'D'].includes(rawNilai) ? rawNilai : 'B';
          const finalKet = trimTextMax(rawKet || ekskulPredicateLabel(predNilai), 120);
          await Extracurricular.findOneAndUpdate(
            { student_id: studentId, period_id, nama_ekskul },
            {
              student_id: studentId,
              period_id,
              nama_ekskul,
              nilai: predNilai,
              keterangan: finalKet,
            },
            { upsert: true, new: true }
          );
          saved++;
        }
        res.json({ message: `${saved} data peserta & nilai ekstrakurikuler disimpan.` });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan nilai ekskul.' });
      }
    }
  );


  router.get('/ekskul/excel-template', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const period_id = String(req.query.period_id || '');
      const nama_ekskul = String(req.query.nama_ekskul || '').trim();
      const kelas_id = String(req.query.kelas_id || '').trim();
      if (!period_id) {
        res.status(400).json({ error: 'Parameter period_id wajib diisi.' });
        return;
      }

      const isCoordinator = hasAnyRole(req.user, 'admin', 'kurikulum', 'koordinator_ekskul');
      if (!isCoordinator) {
        if (nama_ekskul) {
          const isPembina = await isUserPembinaOfEkskul(req.user!.id, nama_ekskul);
          const isHomeroom = Boolean(kelas_id) && canManageHomeroomClass(req.user, kelas_id);
          if (!isPembina && !isHomeroom) {
            res.status(403).json({
              error: 'Anda hanya dapat mengunduh template untuk ekstrakurikuler yang Anda bina.',
            });
            return;
          }
        } else if (!kelas_id || !canManageHomeroomClass(req.user, kelas_id)) {
          res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
          return;
        }
      }

      if (!nama_ekskul) {
        if (!kelas_id) {
          res.status(400).json({ error: 'Parameter kelas_id wajib diisi untuk template ekskul wali kelas.' });
          return;
        }
        const [kelas, students, ekskulMasterList] = await Promise.all([
          ClassModel.findById(kelas_id),
          Student.find({ kelas_id, is_active: true }).sort({ nama: 1 }),
          EkskulList.find({ is_active: true }).sort({ nama_ekskul: 1 }),
        ]);
        const entries = await Extracurricular.find({
          period_id,
          student_id: { $in: students.map((s) => s._id) },
        });
        const buffer = await buildHomeroomEkskulExcelWorkbook({
          kelasName: kelas?.nama_kelas || 'Kelas',
          students,
          entries,
          ekskulNames: ekskulMasterList.map((e) => e.nama_ekskul),
        });
        const safeKelas = (kelas?.nama_kelas || 'Kelas').replace(/[^a-zA-Z0-9_-]/g, '_');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="Template_Ekskul_Kelas_${safeKelas}.xlsx"`);
        res.status(200).end(buffer);
        return;
      }

      const studentFilter: Record<string, unknown> = { is_active: true };
      if (kelas_id) studentFilter.kelas_id = kelas_id;

      const [students, entries] = await Promise.all([
        Student.find(studentFilter).populate('kelas_id', 'nama_kelas').sort({ nama: 1 }),
        Extracurricular.find({ period_id, nama_ekskul }),
      ]);

      const buffer = await buildEkskulExcelWorkbook({ students, entries });
      const safeEx = nama_ekskul.replace(/[^a-zA-Z0-9_-]/g, '_');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="Template_Ekskul_${safeEx}.xlsx"`);
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat template Excel ekskul.' });
    }
  });

  router.post(
    '/ekskul/excel-import',
    requireAuth,
    uploadExcel.single('file'),
    validateExcelUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const period_id = String(req.body?.period_id || '');
        const nama_ekskul = String(req.body?.nama_ekskul || '').trim();
        const kelas_id = String(req.body?.kelas_id || '').trim();
        if (!period_id || !req.file) {
          res.status(400).json({ error: 'File Excel dan period_id wajib disediakan.' });
          return;
        }

        const settings = await Setting.findOne();
        const isAllowedCoordinator = hasAnyRole(req.user, 'admin', 'kurikulum', 'koordinator_ekskul');
        const isAllowedPembina = Boolean(nama_ekskul) && (await isUserPembinaOfEkskul(req.user!.id, nama_ekskul));
        const isAllowedHomeroom =
          Boolean(kelas_id) &&
          canManageHomeroomClass(req.user, kelas_id) &&
          (settings?.ekskul_input_by || 'walikelas') === 'walikelas';

        if (!isAllowedCoordinator && !isAllowedPembina && !isAllowedHomeroom) {
          res.status(403).json({
            error: nama_ekskul
              ? 'Anda hanya dapat mengimpor Excel untuk ekstrakurikuler yang Anda bina.'
              : 'Anda tidak memiliki izin mengimpor nilai ekstrakurikuler pada mode penilai saat ini.',
          });
          return;
        }

        const wb = await readWorkbookSafe(req.file.buffer, req.file.originalname);
        const firstSheet = wb.SheetNames.find((n) => normalizeSheetCompare(n) !== 'petunjuk pengisian') || wb.SheetNames[0];
        if (!firstSheet) {
          res.status(400).json({ error: 'File Excel tidak memiliki sheet.' });
          return;
        }
        const rows = sheetToRows(wb.Sheets[firstSheet]);

        const studentFilter: Record<string, unknown> = { is_active: true };
        if (kelas_id) studentFilter.kelas_id = kelas_id;
        const students = await Student.find(studentFilter);

        if (!nama_ekskul) {
          // Mode 3-slot ekskul wali kelas
          let importedEntries = 0;
          let matchedStudents = 0;
          for (const row of rows) {
            const st = matchStudentInList(row, students);
            if (!st) continue;
            matchedStudents++;

            const getVal = (candidates: string[]) => {
              for (const key of Object.keys(row)) {
                if (candidates.includes(key.trim().toLowerCase())) {
                  return String(row[key] ?? '').trim();
                }
              }
              return '';
            };

            const slotCandidates = [
              { nama: getVal(['ekskul 1', 'ekstrakurikuler 1']), nilai: getVal(['nilai 1', 'predikat 1']) },
              { nama: getVal(['ekskul 2', 'ekstrakurikuler 2']), nilai: getVal(['nilai 2', 'predikat 2']) },
              { nama: getVal(['ekskul 3', 'ekstrakurikuler 3']), nilai: getVal(['nilai 3', 'predikat 3']) },
            ];

            const seen = new Set<string>();
            const toSave: Array<{
              student_id: typeof st._id;
              period_id: string;
              nama_ekskul: string;
              nilai: string;
              keterangan: string;
            }> = [];

            for (const s of slotCandidates) {
              if (!s.nama || seen.has(s.nama.toLowerCase())) continue;
              seen.add(s.nama.toLowerCase());
              const rawN = s.nilai.toUpperCase();
              const pred = ['A', 'B', 'C', 'D'].includes(rawN) ? rawN : 'B';
              toSave.push({
                student_id: st._id,
                period_id,
                nama_ekskul: s.nama,
                nilai: pred,
                keterangan: ekskulPredicateLabel(pred),
              });
            }

            await Extracurricular.deleteMany({ student_id: st._id, period_id });
            if (toSave.length > 0) {
              await Extracurricular.insertMany(toSave);
              importedEntries += toSave.length;
            }
          }

          res.json({
            importedCount: importedEntries,
            message: `Berhasil mengimpor ${importedEntries} entri ekskul untuk ${matchedStudents} murid.`,
          });
          return;
        }

        let importedCount = 0;
        for (const row of rows) {
          const st = matchStudentInList(row, students);
          if (!st) continue;

          const getField = (candidates: string[]) => {
            for (const key of Object.keys(row)) {
              if (candidates.includes(key.trim().toLowerCase())) {
                return String(row[key] ?? '').trim();
              }
            }
            return '';
          };

          const ikutRaw = getField(['ikut (ya/tidak)', 'ikut', 'peserta']).toLowerCase();
          const predRaw = getField(['predikat (a/b/c/d)', 'predikat', 'nilai']).toUpperCase();
          const descRaw = getField(['deskripsi', 'keterangan', 'keterangan (opsional)', 'deskripsi (maks 120 karakter)']);

          const isNotParticipating = ['tidak', 'no', 'n', '0', 'false'].includes(ikutRaw);
          const isParticipating =
            ['ya', 'yes', 'y', '1', 'true', 'ikut'].includes(ikutRaw) ||
            (!isNotParticipating && ['A', 'B', 'C', 'D'].includes(predRaw));

          if (isNotParticipating) {
            await Extracurricular.deleteMany({ student_id: st._id, period_id, nama_ekskul });
            continue;
          }
          if (!isParticipating) continue;

          const nilai = ['A', 'B', 'C', 'D'].includes(predRaw) ? predRaw : 'B';
          const finalDesc = trimTextMax(descRaw || ekskulPredicateLabel(nilai), 120);

          await Extracurricular.findOneAndUpdate(
            { student_id: st._id, period_id, nama_ekskul },
            {
              student_id: st._id,
              period_id,
              nama_ekskul,
              nilai,
              keterangan: finalDesc,
            },
            { upsert: true, new: true }
          );
          importedCount++;
        }

        res.json({
          importedCount,
          message: `Berhasil mengimpor ${importedCount} data peserta & nilai ekskul ${nama_ekskul}.`,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengimpor Excel ekskul.' });
      }
    }
  );

}
