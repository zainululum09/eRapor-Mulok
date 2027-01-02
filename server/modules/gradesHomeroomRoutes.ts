import mongoose from 'mongoose';
import type { Router, Request, Response } from 'express';
import { appConfig } from '../config.js';
import { AuthenticatedRequest, hasAnyRole, requireAuth } from '../auth.js';
import {
  GEMINI_TEXT_MODEL,
  extractInteractionText,
  getGeminiHttpError,
  parseGeminiJson,
  runGeminiWithRetry,
} from '../ai.js';
import {
  Attendance,
  ClassModel,
  DEFAULT_CAPAIAN_RANGES,
  DEFAULT_HURUF_OPTIONS,
  DEFAULT_LEVEL_OPTIONS,
  EkskulGradeDesc,
  EkskulList,
  Extracurricular,
  Grade,
  HomeroomNote,
  type ISubSubject,
  Period,
  Setting,
  Student,
  Subject,
  SubSubjectWeight,
  TeacherSubject,
  TranskripSemesterGrade,
  TranskripSubject,
} from '../models.js';
import {
  buildAttendanceExcelWorkbook,
  buildGradesExcelWorkbook,
  buildHomeroomEkskulExcelWorkbook,
  buildLegerExcelWorkbook,
  matchStudentInList,
  normalizeSheetCompare,
  parseOfficialEraporLeger,
  readWorkbookSafe,
  sheetToRows,
} from '../excel.js';
import { generateLegerPdfFile } from '../pdf.js';
import {
  angkaKeTerbilang,
  capaianKurikulumMerdeka,
  clampAndRoundUpGrade,
  ekskulPredicateLabel,
  filterActiveSubMapelForTingkat,
  formatNamaDenganGelar,
  formatNipOrNuptk,
  hitungPredikat,
  trimTextMax,
} from '../utils.js';
import { applyReportMappingForTingkat, canManageHomeroomClass, ensureActiveAsasPeriod, ensureDefaultTranskripSubjects } from './helpers.js';
import { attendanceBulkSchema, notesBulkSchema, validateBody } from '../middleware/validate.js';
import { uploadExcel, validateExcelUpload } from './uploads.js';

export function registerGradesHomeroomRoutes(router: Router): void {
  // --- GRADES (INPUT NILAI STS & MULOK) ---
  router.get('/grades', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const period_id = String(req.query.period_id || '');
    const kelas_id = String(req.query.kelas_id || '');
    const subject_id = String(req.query.subject_id || '');
    if (!period_id || !kelas_id || !subject_id) {
      res.status(400).json({ error: 'Parameter period_id, kelas_id, dan subject_id wajib diisi.' });
      return;
    }

    const [students, subject, grades, weightDoc] = await Promise.all([
      Student.find({ kelas_id, is_active: true }).sort({ nama: 1 }),
      Subject.findById(subject_id),
      Grade.find({ period_id, subject_id }),
      SubSubjectWeight.findOne({ period_id, subject_id, kelas_id }),
    ]);

    if (!subject) {
      res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
      return;
    }

    res.json({ students, subject, grades, weights: weightDoc?.weights || [] });
  });

  router.put('/grades/weights', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, subject_id, weights } = req.body || {};
      if (!period_id || !kelas_id || !subject_id || !Array.isArray(weights)) {
        res.status(400).json({ error: 'Data bobot sub-mapel tidak lengkap.' });
        return;
      }

      const subject = await Subject.findById(subject_id);
      if (!subject) {
        res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
        return;
      }

      if (!hasAnyRole(req.user, 'admin', 'kurikulum')) {
        const assigned = await TeacherSubject.findOne({
          guru_id: req.user!.id,
          mapel_id: subject_id,
          kelas_id,
        });
        if (!assigned) {
          res.status(403).json({
            error: 'Bobot sub-mapel hanya boleh ditentukan oleh Kurikulum atau Guru Pengampu.',
          });
          return;
        }
      }

      const sanitized = weights
        .filter((w: { sub_subject_id?: string }) => Boolean(w?.sub_subject_id))
        .map((w: { sub_subject_id: string; bobot?: number }) => ({
          sub_subject_id: w.sub_subject_id,
          bobot: Math.max(0, Math.min(100, Number(w.bobot ?? 0))),
        }));
      const total = sanitized.reduce((acc, w) => acc + w.bobot, 0);
      if (sanitized.length > 0 && Math.abs(total - 100) > 0.01) {
        res.status(400).json({ error: `Total bobot persentase sub-mapel harus tepat 100% (saat ini ${total}%).` });
        return;
      }

      const saved = await SubSubjectWeight.findOneAndUpdate(
        { period_id, subject_id, kelas_id },
        { period_id, subject_id, kelas_id, weights: sanitized },
        { upsert: true, new: true }
      );
      res.json({ weights: saved.weights, message: 'Bobot persentase sub-mapel berhasil disimpan.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan bobot sub-mapel.' });
    }
  });

  router.post('/grades/bulk', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, subject_id, items, weights } = req.body || {};
      if (!period_id || !kelas_id || !subject_id || !Array.isArray(items)) {
        res.status(400).json({ error: 'Data input nilai tidak lengkap.' });
        return;
      }

      const [subject, settings, classDoc] = await Promise.all([
        Subject.findById(subject_id),
        Setting.findOne().select('capaian_ranges allow_wali_kelas_input_sts allow_wali_kelas_input_mulok'),
        ClassModel.findById(kelas_id).select('tingkat'),
      ]);
      if (!subject) {
        res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
        return;
      }

      const isMulok = Boolean(subject.is_mulok || subject.kelompok === 'Mulok');
      const waliAllowed = isMulok
        ? settings?.allow_wali_kelas_input_mulok !== false
        : settings?.allow_wali_kelas_input_sts !== false;

      const isGlobalAdmin = hasAnyRole(req.user, 'admin', 'kurikulum');
      let canEditWeights = isGlobalAdmin;
      if (!isGlobalAdmin) {
        const isHomeroomClass = req.user!.homeroomClassIds.includes(String(kelas_id));
        const assigned = await TeacherSubject.findOne({
          guru_id: req.user!.id,
          mapel_id: subject_id,
          kelas_id,
        });
        canEditWeights = Boolean(assigned);
        if (!assigned && !(isHomeroomClass && waliAllowed)) {
          res.status(403).json({
            error: isHomeroomClass && !waliAllowed
              ? `Kurikulum sedang menonaktifkan izin input nilai ${isMulok ? 'Mulok' : 'STS'} untuk akun Wali Kelas pada mapel yang tidak Anda ampu.`
              : 'Anda hanya dapat menginput nilai untuk mapel yang ditugaskan atau kelas perwalian Anda (jika diizinkan Kurikulum).',
          });
          return;
        }
      }

      const activeSubMapel = filterActiveSubMapelForTingkat(subject.sub_mapel, classDoc?.tingkat);
      if (canEditWeights && Array.isArray(weights) && weights.length > 0 && activeSubMapel.length > 0) {
        const sanitizedWeights = weights
          .filter((w: { sub_subject_id?: string }) => Boolean(w?.sub_subject_id))
          .map((w: { sub_subject_id: string; bobot?: number }) => ({
            sub_subject_id: w.sub_subject_id,
            bobot: Math.max(0, Math.min(100, Number(w.bobot ?? 0))),
          }));
        const totalBobot = sanitizedWeights.reduce((acc, w) => acc + w.bobot, 0);
        if (Math.abs(totalBobot - 100) > 0.01) {
          res.status(400).json({ error: `Total bobot persentase sub-mapel harus tepat 100% (saat ini ${totalBobot}%).` });
          return;
        }
        await SubSubjectWeight.findOneAndUpdate(
          { period_id, subject_id, kelas_id },
          { period_id, subject_id, kelas_id, weights: sanitizedWeights },
          { upsert: true, new: true }
        );
      }

      let savedCount = 0;
      for (const item of items) {
        if (!item?.student_id) continue;
        const subId = item.sub_subject_id || null;
        const subObj = subId
          ? subject.sub_mapel.find((s: { _id: unknown }) => String(s._id) === String(subId))
          : null;

        const effectiveFormat = subObj?.format_nilai || subject.format_nilai;
        const effectiveKkm = subObj?.kkm ?? subject.kkm;

        let nilaiAngka: number | null = null;
        let nilaiHuruf = '';
        let terbilang = '-';

        if (effectiveFormat === 'angka') {
          if (item.nilai_angka !== '' && item.nilai_angka !== null && item.nilai_angka !== undefined) {
            const rawStr = String(item.nilai_angka).replace(',', '.').trim();
            const parsed = Number(rawStr);
            if (rawStr !== '' && Number.isFinite(parsed)) {
              nilaiAngka = clampAndRoundUpGrade(parsed);
              terbilang = angkaKeTerbilang(nilaiAngka);
            }
          }
        } else {
          nilaiHuruf = typeof item.nilai_huruf === 'string' ? item.nilai_huruf.trim() : '';
          terbilang = nilaiHuruf || '-';
        }

        const predikat = hitungPredikat(nilaiAngka, nilaiHuruf, effectiveKkm, effectiveFormat);
        const autoCapaian = capaianKurikulumMerdeka(nilaiAngka, nilaiHuruf, effectiveFormat, settings?.capaian_ranges);
        const capaian =
          typeof item.capaian_kompetensi === 'string' && item.capaian_kompetensi.trim()
            ? item.capaian_kompetensi.trim()
            : autoCapaian;

        await Grade.findOneAndUpdate(
          {
            student_id: item.student_id,
            period_id,
            subject_id,
            sub_subject_id: subId,
          },
          {
            student_id: item.student_id,
            period_id,
            subject_id,
            sub_subject_id: subId,
            nilai_angka: nilaiAngka,
            nilai_huruf: nilaiHuruf,
            predikat,
            terbilang,
            capaian_kompetensi: capaian,
          },
          { upsert: true, new: true }
        );
        savedCount++;
      }

      res.json({ message: `${savedCount} data nilai berhasil disimpan.`, savedCount });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan nilai.' });
    }
  });

  // --- WALI KELAS (HOMEROOM) ---
  router.get('/homeroom/data', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const period_id = String(req.query.period_id || '');
    const kelas_id = String(req.query.kelas_id || '');
    if (!period_id || !kelas_id) {
      res.status(400).json({ error: 'Parameter period_id dan kelas_id wajib diisi.' });
      return;
    }

    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: 'Anda bukan Wali Kelas untuk kelas yang dipilih.' });
      return;
    }

    const [kelasDoc, students] = await Promise.all([
      ClassModel.findById(kelas_id).select('tingkat').lean(),
      Student.find({ kelas_id, is_active: true }).sort({ nama: 1 }),
    ]);
    const studentIds = students.map((s) => s._id);

    const [baseSubjects, grades, attendances, extracurriculars, notes, subSubjectWeights, classAssignments] =
      await Promise.all([
        Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
        Grade.find({ period_id, student_id: { $in: studentIds } }),
        Attendance.find({ period_id, student_id: { $in: studentIds } }),
        Extracurricular.find({ period_id, student_id: { $in: studentIds } }),
        HomeroomNote.find({ period_id, student_id: { $in: studentIds } }),
        SubSubjectWeight.find({ period_id, kelas_id }),
        TeacherSubject.find({ kelas_id }).select('mapel_id'),
      ]);

    const { subjects } = await applyReportMappingForTingkat(baseSubjects, kelasDoc?.tingkat);
    const assignedSubjectIds = classAssignments.map((a) => String(a.mapel_id));

    res.json({
      students,
      subjects,
      grades,
      attendances,
      extracurriculars,
      notes,
      subSubjectWeights,
      assignedSubjectIds,
    });
  });

  router.post('/homeroom/attendance/bulk', requireAuth, validateBody(attendanceBulkSchema), async (req: AuthenticatedRequest, res: Response) => {
    const { period_id, kelas_id, items } = req.body || {};
    if (!period_id || !kelas_id || !Array.isArray(items)) {
      res.status(400).json({ error: 'Data kehadiran tidak lengkap.' });
      return;
    }
    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
      return;
    }

    for (const item of items) {
      if (!item?.student_id) continue;
      await Attendance.findOneAndUpdate(
        { student_id: item.student_id, period_id },
        {
          student_id: item.student_id,
          period_id,
          sakit: Math.max(0, Number(item.sakit || 0)),
          izin: Math.max(0, Number(item.izin || 0)),
          tanpa_keterangan: Math.max(0, Number(item.tanpa_keterangan || 0)),
        },
        { upsert: true, new: true }
      );
    }
    res.json({ message: 'Data kehadiran murid berhasil disimpan.' });
  });

  router.post('/homeroom/notes/bulk', requireAuth, validateBody(notesBulkSchema), async (req: AuthenticatedRequest, res: Response) => {
    const { period_id, kelas_id, items } = req.body || {};
    if (!period_id || !kelas_id || !Array.isArray(items)) {
      res.status(400).json({ error: 'Data catatan wali kelas tidak lengkap.' });
      return;
    }
    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
      return;
    }

    for (const item of items) {
      if (!item?.student_id) continue;
      await HomeroomNote.findOneAndUpdate(
        { student_id: item.student_id, period_id },
        {
          student_id: item.student_id,
          period_id,
          catatan: trimTextMax(typeof item.catatan === 'string' ? item.catatan : '', 300),
        },
        { upsert: true, new: true }
      );
    }
    res.json({ message: 'Catatan wali kelas berhasil disimpan.' });
  });

  type HomeroomNoteStyle = 'formal' | 'hangat' | 'santai';

  const resolveNoteStyle = (raw: unknown): HomeroomNoteStyle => {
    const v = String(raw || '').trim().toLowerCase();
    if (v === 'formal' || v === 'santai' || v === 'hangat') return v;
    return 'hangat';
  };

  const NOTE_STYLE_META: Record<HomeroomNoteStyle, { label: string; systemTone: string; rules: string }> = {
    formal: {
      label: 'Formal & Santun',
      systemTone: 'formal, santun, resmi, dan bermartabat',
      rules:
        'Gunakan bahasa Indonesia baku yang formal, santun, dan resmi (cocok untuk rapor akhir semester). Hindari bahasa gaul maupun candaan. Tutup dengan 1 kalimat mutiara singkat yang bermartabat.',
    },
    hangat: {
      label: 'Hangat & Memotivasi',
      systemTone: 'semi-formal, hangat, personal, dan memotivasi',
      rules:
        'Gunakan bahasa semi-formal yang hangat, personal, dan menyemangati. Apresiasi perkembangan belajar dengan tulus dan tutup dengan 1 kalimat mutiara/motivasi membangun yang relevan dengan capaian murid.',
    },
    santai: {
      label: 'Santai & Inspiratif',
      systemTone: 'non-formal yang sopan, ceria, bersahabat, dan inspiratif',
      rules:
        'Gunakan bahasa non-formal yang sopan dan bersahabat, boleh menyelipkan sedikit candaan ringan yang positif & akrab (DILARANG menyindir nilai rendah, ketidakhadiran, atau kekurangan pribadi). Tutup dengan 1 kalimat mutiara membangun yang nyambung dengan prestasi nilai, kehadiran, dan ekskul.',
    },
  };

  const buildStudentAcademicSummaries = async (
    periodId: string,
    classId: string,
    studentIds: Array<mongoose.Types.ObjectId | string>
  ) => {
    const [periodDoc, classDoc, grades, weightDocs] = await Promise.all([
      Period.findById(periodId).select('tahun_ajaran semester type').lean(),
      ClassModel.findById(classId).select('nama_kelas tingkat').lean(),
      Grade.find({ period_id: periodId, student_id: { $in: studentIds } })
        .populate('subject_id', 'nama_mapel kelompok is_mulok kkm format_nilai sub_mapel urutan')
        .lean(),
      SubSubjectWeight.find({ period_id: periodId, kelas_id: classId }).lean(),
    ]);

    const transkripGrades = periodDoc
      ? await TranskripSemesterGrade.find({
          student_id: { $in: studentIds },
          tahun_ajaran: periodDoc.tahun_ajaran,
          semester: periodDoc.semester,
        })
          .populate('transkrip_subject_id', 'nama_mapel kategori urutan')
          .lean()
      : [];

    const weightMapBySubject = new Map<string, Map<string, number>>();
    for (const wd of weightDocs) {
      const m = new Map<string, number>();
      for (const item of wd.weights || []) {
        m.set(String(item.sub_subject_id), Number(item.bobot) || 0);
      }
      weightMapBySubject.set(String(wd.subject_id), m);
    }

    const normKey = (name: string) =>
      name
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .trim();

    type AggSubject = {
      name: string;
      isMulok: boolean;
      numericValue: number | null;
      textValue: string;
      display: string;
      order: number;
    };

    const classTingkat = classDoc?.tingkat ?? null;
    const perStudentSubjectBuckets = new Map<
      string,
      Map<
        string,
        {
          subjectId: string;
          name: string;
          isMulok: boolean;
          order: number;
          directNum: number | null;
          directText: string;
          subScores: Array<{ subId: string; subName: string; num: number | null; text: string }>;
        }
      >
    >();

    for (const g of grades) {
      const sid = String(g.student_id);
      const subj = g.subject_id as unknown as {
        _id?: mongoose.Types.ObjectId;
        nama_mapel?: string;
        kelompok?: string;
        is_mulok?: boolean;
        urutan?: number;
        sub_mapel?: ISubSubject[];
      } | null;
      if (!subj?._id || !subj.nama_mapel) continue;

      const subjId = String(subj._id);
      const isMulok = Boolean(subj.is_mulok || subj.kelompok === 'Mulok');
      const hasNum = g.nilai_angka !== null && g.nilai_angka !== undefined && Number.isFinite(Number(g.nilai_angka));
      const numVal = hasNum ? clampAndRoundUpGrade(Number(g.nilai_angka)) : null;
      const textVal = typeof g.nilai_huruf === 'string' ? g.nilai_huruf.trim() : '';
      if (numVal === null && !textVal) continue;

      let stuMap = perStudentSubjectBuckets.get(sid);
      if (!stuMap) {
        stuMap = new Map();
        perStudentSubjectBuckets.set(sid, stuMap);
      }

      let bucket = stuMap.get(subjId);
      if (!bucket) {
        bucket = {
          subjectId: subjId,
          name: subj.nama_mapel,
          isMulok,
          order: Number(subj.urutan ?? 99),
          directNum: null,
          directText: '',
          subScores: [],
        };
        stuMap.set(subjId, bucket);
      }

      if (g.sub_subject_id) {
        const subObj = filterActiveSubMapelForTingkat(subj.sub_mapel, classTingkat).find(
          (sm) => String(sm._id) === String(g.sub_subject_id)
        );
        bucket.subScores.push({
          subId: String(g.sub_subject_id),
          subName: subObj?.nama_sub || '',
          num: numVal,
          text: textVal,
        });
      } else {
        bucket.directNum = numVal;
        bucket.directText = textVal;
      }
    }

    const resultMap = new Map<
      string,
      {
        nasionalText: string;
        mulokText: string;
        statsText: string;
        totalSubjects: number;
      }
    >();

    for (const rawSid of studentIds) {
      const sid = String(rawSid);
      const aggList: AggSubject[] = [];
      const seenNasionalKeys = new Set<string>();
      const seenMulokKeys = new Set<string>();

      const stuMap = perStudentSubjectBuckets.get(sid);
      if (stuMap) {
        for (const bucket of stuMap.values()) {
          let numericValue: number | null = bucket.directNum;
          let textValue = bucket.directText;

          if (numericValue === null && bucket.subScores.length > 0) {
            const numSubs = bucket.subScores.filter((s) => s.num !== null);
            if (numSubs.length > 0) {
              const weightMap = weightMapBySubject.get(bucket.subjectId);
              let sumWeighted = 0;
              let sumWeight = 0;
              for (const ns of numSubs) {
                const w = weightMap?.get(ns.subId);
                const weight = w !== undefined && w > 0 ? w : 1;
                sumWeighted += (ns.num as number) * weight;
                sumWeight += weight;
              }
              if (sumWeight > 0) {
                numericValue = clampAndRoundUpGrade(sumWeighted / sumWeight);
              }
            }
          }

          let display = '';
          if (numericValue !== null) {
            display = `${bucket.name}: ${numericValue}`;
          } else if (textValue) {
            display = `${bucket.name}: ${textValue}`;
          } else if (bucket.subScores.length > 0) {
            const parts = bucket.subScores
              .map((s) => `${s.subName ? `${s.subName} ` : ''}${s.num ?? s.text}`)
              .filter(Boolean);
            if (parts.length > 0) {
              display = `${bucket.name}: ${parts.join('/')}`;
              textValue = parts.join('/');
            }
          }
          if (!display) continue;

          const nk = normKey(bucket.name);
          if (bucket.isMulok) {
            seenMulokKeys.add(nk);
          } else {
            seenNasionalKeys.add(nk);
          }
          aggList.push({
            name: bucket.name,
            isMulok: bucket.isMulok,
            numericValue,
            textValue,
            display,
            order: bucket.order,
          });
        }
      }

      // Gabungkan nilai dari leger TranskripSemesterGrade (penting terutama saat periode ASAS untuk mapel nasional!)
      for (const tg of transkripGrades) {
        if (String(tg.student_id) !== sid) continue;
        const ts = tg.transkrip_subject_id as unknown as {
          nama_mapel?: string;
          kategori?: 'nasional' | 'mulok';
          urutan?: number;
        } | null;
        if (!ts?.nama_mapel || !Number.isFinite(Number(tg.nilai))) continue;
        const val = clampAndRoundUpGrade(Number(tg.nilai));
        const isMulok = ts.kategori === 'mulok';
        const nk = normKey(ts.nama_mapel);
        if (isMulok ? seenMulokKeys.has(nk) : seenNasionalKeys.has(nk)) continue;

        if (isMulok) {
          seenMulokKeys.add(nk);
        } else {
          seenNasionalKeys.add(nk);
        }
        aggList.push({
          name: ts.nama_mapel,
          isMulok,
          numericValue: val,
          textValue: '',
          display: `${ts.nama_mapel}: ${val}`,
          order: Number(ts.urutan ?? 50),
        });
      }

      aggList.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
      const nasionalItems = aggList.filter((i) => !i.isMulok);
      const mulokItems = aggList.filter((i) => i.isMulok);

      const allNumeric = aggList.filter((i) => i.numericValue !== null);
      let statsText = 'Belum ada nilai angka';
      if (allNumeric.length > 0) {
        const sorted = [...allNumeric].sort((a, b) => (b.numericValue ?? 0) - (a.numericValue ?? 0));
        const avg = Math.round((allNumeric.reduce((acc, i) => acc + (i.numericValue ?? 0), 0) / allNumeric.length) * 10) / 10;
        const top = sorted[0];
        const low = sorted[sorted.length - 1];
        statsText = `Rata-rata ${avg} dari ${allNumeric.length} mapel; tertinggi ${top.name} (${top.numericValue}); perlu ditingkatkan ${low.name} (${low.numericValue})`;
      }

      resultMap.set(sid, {
        nasionalText: nasionalItems.map((i) => i.display).join(', ') || 'Belum ada nilai mapel nasional',
        mulokText: mulokItems.map((i) => i.display).join(', ') || 'Belum ada nilai mulok',
        statsText,
        totalSubjects: aggList.length,
      });
    }

    return {
      periodType: periodDoc?.type || 'STS',
      summaries: resultMap,
    };
  };

  router.post('/homeroom/ai-note-suggest', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, student_id, style } = req.body || {};
      if (!period_id || !kelas_id || !student_id) {
        res.status(400).json({ error: 'Data murid, kelas, dan periode wajib diisi.' });
        return;
      }
      if (
        !mongoose.Types.ObjectId.isValid(String(period_id)) ||
        !mongoose.Types.ObjectId.isValid(String(kelas_id)) ||
        !mongoose.Types.ObjectId.isValid(String(student_id))
      ) {
        res.status(400).json({ error: 'ID murid, kelas, atau periode tidak valid.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, String(kelas_id))) {
        res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
        return;
      }

      const resolvedStyle = resolveNoteStyle(style);
      const styleMeta = NOTE_STYLE_META[resolvedStyle];

      const [student, academic, att, ekskuls] = await Promise.all([
        Student.findById(student_id),
        buildStudentAcademicSummaries(String(period_id), String(kelas_id), [String(student_id)]),
        Attendance.findOne({ period_id, student_id }),
        Extracurricular.find({ period_id, student_id }),
      ]);

      if (!student) {
        res.status(404).json({ error: 'Murid tidak ditemukan.' });
        return;
      }

      const stuSummary = academic.summaries.get(String(student_id));
      const ekskulSummary =
        ekskuls.length > 0
          ? ekskuls.map((e) => `${e.nama_ekskul} (${e.nilai || 'B'})`).join(', ')
          : 'Belum mengikuti ekskul';

      const attSummary = `Sakit ${att?.sakit ?? 0} hari, Izin ${att?.izin ?? 0} hari, Tanpa Keterangan ${att?.tanpa_keterangan ?? 0} hari`;

      const prompt = `Buatkan satu catatan wali kelas rapor (${academic.periodType}) untuk murid bernama ${student.nama}.
Ringkasan Akademik: ${stuSummary?.statsText || 'Belum ada nilai masuk'}
Nilai Mapel Nasional: ${stuSummary?.nasionalText || 'Belum ada nilai mapel nasional'}
Nilai Muatan Lokal (Mulok): ${stuSummary?.mulokText || 'Belum ada nilai mulok'}
Data Ekstrakurikuler: ${ekskulSummary}
Data Kehadiran: ${attSummary}

Gaya Bahasa (${styleMeta.label}): ${styleMeta.rules}
Aturan WAJIB:
- Pertimbangkan SELURUH nilai mapel nasional maupun mulok yang tercantum di atas secara berkesinambungan dengan kehadiran dan keaktifan ekskul.
- Panjang tulisan WAJIB maksimal 300 karakter termasuk spasi, tanpa tanda kutip dan tanpa format poin.`;

      const suggestion = await runGeminiWithRetry('homeroom-single', async (ai) => {
        const interaction = await ai.interactions.create({
          model: GEMINI_TEXT_MODEL,
          input: prompt,
          system_instruction: `Anda adalah wali kelas sekolah Indonesia yang menulis catatan rapor dengan gaya ${styleMeta.systemTone}. Jawaban WAJIB paling banyak 300 karakter termasuk spasi.`,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        });
        const raw = extractInteractionText(interaction).replace(/^["']|["']$/g, '').trim();
        const cleaned = trimTextMax(raw, 300);
        if (!cleaned) {
          throw new Error('Gemini tidak mengembalikan saran catatan.');
        }
        return cleaned;
      });

      res.json({ suggestion, style: resolvedStyle, totalSubjects: stuSummary?.totalSubjects ?? 0 });
    } catch (err) {
      const { status, message } = getGeminiHttpError(err, 'Gagal menyusun saran catatan wali kelas.');
      res.status(status).json({ error: message });
    }
  });

  router.post('/homeroom/ai-note-suggest-bulk', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, style } = req.body || {};
      if (!period_id || !kelas_id) {
        res.status(400).json({ error: 'Data kelas dan periode wajib diisi.' });
        return;
      }
      if (
        !mongoose.Types.ObjectId.isValid(String(period_id)) ||
        !mongoose.Types.ObjectId.isValid(String(kelas_id))
      ) {
        res.status(400).json({ error: 'ID kelas atau periode tidak valid.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, String(kelas_id))) {
        res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
        return;
      }

      const resolvedStyle = resolveNoteStyle(style);
      const styleMeta = NOTE_STYLE_META[resolvedStyle];

      const students = await Student.find({ kelas_id, is_active: true }).sort({ nama: 1 });
      if (students.length === 0) {
        res.json({ suggestions: {}, style: resolvedStyle, maxSubjectsRead: 0 });
        return;
      }

      const studentIds = students.map((s) => s._id);
      const [academic, attendances, ekskuls] = await Promise.all([
        buildStudentAcademicSummaries(String(period_id), String(kelas_id), studentIds),
        Attendance.find({ period_id, student_id: { $in: studentIds } }),
        Extracurricular.find({ period_id, student_id: { $in: studentIds } }),
      ]);

      const attByStudent = new Map<string, { sakit: number; izin: number; alpha: number }>();
      for (const a of attendances) {
        attByStudent.set(String(a.student_id), {
          sakit: a.sakit ?? 0,
          izin: a.izin ?? 0,
          alpha: a.tanpa_keterangan ?? 0,
        });
      }

      const ekskulByStudent = new Map<string, string[]>();
      for (const e of ekskuls) {
        const sid = String(e.student_id);
        const list = ekskulByStudent.get(sid) || [];
        if (e.nama_ekskul) {
          list.push(`${e.nama_ekskul}(${e.nilai || 'B'})`);
          ekskulByStudent.set(sid, list);
        }
      }

      let maxSubjectsRead = 0;
      for (const s of academic.summaries.values()) {
        if (s.totalSubjects > maxSubjectsRead) maxSubjectsRead = s.totalSubjects;
      }

      const chunkSize = 6;
      const chunks: (typeof students)[] = [];
      for (let i = 0; i < students.length; i += chunkSize) {
        chunks.push(students.slice(i, i + chunkSize));
      }

      const processChunk = async (
        chunk: typeof students,
        chunkIdx: number
      ): Promise<Array<{ student_id: string; catatan: string }>> => {
        const studentPayloads = chunk.map((st) => {
          const sid = String(st._id);
          const stAtt = attByStudent.get(sid);
          const stuAcademic = academic.summaries.get(sid);
          return {
            student_id: sid,
            nama: st.nama,
            ringkasan_akademik: stuAcademic?.statsText || 'Belum ada nilai',
            nilai_nasional: stuAcademic?.nasionalText || 'Belum ada',
            nilai_mulok: stuAcademic?.mulokText || 'Belum ada',
            ekskul: (ekskulByStudent.get(sid) || []).join(', ') || 'Belum ada',
            absen: stAtt ? `S${stAtt.sakit} I${stAtt.izin} A${stAtt.alpha}` : 'S0 I0 A0',
          };
        });

        const prompt = `Buatkan catatan wali kelas rapor (${academic.periodType}) untuk setiap murid berikut:
${JSON.stringify(studentPayloads)}

Gaya Bahasa (${styleMeta.label}): ${styleMeta.rules}
Aturan WAJIB:
- Pertimbangkan SELURUH nilai mapel nasional maupun mulok yang sudah terinput, lalu kaitkan secara berkesinambungan dengan keaktifan ekskul dan kehadiran tiap murid.
- Variasikan kalimat mutiara/penutup antar murid agar terasa personal dan tidak monoton.
- Panjang tiap catatan MAKSIMAL 300 karakter termasuk spasi, tanpa tanda kutip atau bullet.
- Gunakan student_id yang persis sama dengan input. Kembalikan JSON array [{ student_id, catatan }].`;

        return runGeminiWithRetry(`homeroom-bulk-${chunkIdx + 1}`, async (ai) => {
          const interaction = await ai.interactions.create({
            model: GEMINI_TEXT_MODEL,
            input: prompt,
            system_instruction: `Anda adalah wali kelas sekolah Indonesia yang menulis catatan rapor dengan gaya ${styleMeta.systemTone}. Kembalikan JSON array [{student_id, catatan}] dengan catatan paling banyak 300 karakter termasuk spasi.`,
            generation_config: { thinking_level: 'minimal' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    student_id: { type: 'string' },
                    catatan: { type: 'string' },
                  },
                  required: ['student_id', 'catatan'],
                },
              },
            },
          });

          const rawText = extractInteractionText(interaction);
          const list = parseGeminiJson<Array<Record<string, unknown>>>(rawText, 'array');
          const results: Array<{ student_id: string; catatan: string }> = [];
          for (const item of list) {
            const sid = String(item?.student_id || item?.id || '').trim();
            const catatan = typeof item?.catatan === 'string' ? trimTextMax(item.catatan.trim(), 300) : '';
            if (sid && catatan) {
              results.push({ student_id: sid, catatan });
            }
          }
          if (results.length === 0) {
            throw new Error('Gemini mengembalikan daftar catatan kosong.');
          }
          return results;
        });
      };

      const suggestions: Record<string, string> = {};
      const concurrency = 3;
      for (let i = 0; i < chunks.length; i += concurrency) {
        const batch = chunks.slice(i, i + concurrency);
        const batchResults = await Promise.all(
          batch.map((chunk, offset) => processChunk(chunk, i + offset))
        );
        for (const chunkItems of batchResults) {
          for (const item of chunkItems) {
            suggestions[item.student_id] = item.catatan;
          }
        }
      }

      res.json({ suggestions, style: resolvedStyle, maxSubjectsRead });
    } catch (err) {
      console.error('[GEMINI:homeroom-bulk] Request error:', err);
      const { status, message } = getGeminiHttpError(
        err,
        'Gagal menyusun saran catatan wali kelas massal.'
      );
      res.status(status).json({ error: message });
    }
  });

  router.post('/homeroom/extracurricular', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { period_id, kelas_id, student_id, nama_ekskul, nilai, keterangan } = req.body || {};
    if (!period_id || !kelas_id || !student_id || !nama_ekskul) {
      res.status(400).json({ error: 'Data ekstrakurikuler tidak lengkap.' });
      return;
    }
    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
      return;
    }
    const settings = await Setting.findOne();
    if (settings?.ekskul_input_by === 'pembina' && !hasAnyRole(req.user, 'admin', 'kurikulum')) {
      res.status(403).json({
        error: 'Input nilai ekstrakurikuler saat ini diatur untuk Pembina / Koordinator Ekskul.',
      });
      return;
    }
    const predNilai = typeof nilai === 'string' && nilai.trim() ? nilai.trim().toUpperCase() : 'B';
    const rawKet = typeof keterangan === 'string' ? keterangan.trim() : '';
    const created = await Extracurricular.create({
      student_id,
      period_id,
      nama_ekskul: String(nama_ekskul).trim(),
      nilai: predNilai,
      keterangan: trimTextMax(rawKet || ekskulPredicateLabel(predNilai), 120),
    });
    res.status(201).json(created);
  });

  router.delete('/homeroom/extracurricular/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const item = await Extracurricular.findById(req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Catatan ekskul tidak ditemukan.' });
      return;
    }
    const student = await Student.findById(item.student_id);
    if (student && !canManageHomeroomClass(req.user, String(student.kelas_id))) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    const settings = await Setting.findOne();
    if (settings?.ekskul_input_by === 'pembina' && !hasAnyRole(req.user, 'admin', 'kurikulum')) {
      res.status(403).json({
        error: 'Input nilai ekstrakurikuler saat ini diatur untuk Pembina / Koordinator Ekskul.',
      });
      return;
    }
    await item.deleteOne();
    res.json({ message: 'Data ekstrakurikuler dihapus.' });
  });

  router.post('/homeroom/extracurricular/bulk', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, items } = req.body || {};
      if (!period_id || !kelas_id || !Array.isArray(items)) {
        res.status(400).json({ error: 'Data ekstrakurikuler tidak lengkap.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
        return;
      }
      const settings = await Setting.findOne();
      if (settings?.ekskul_input_by === 'pembina' && !hasAnyRole(req.user, 'admin', 'kurikulum')) {
        res.status(403).json({
          error: 'Input nilai ekstrakurikuler saat ini diatur untuk Pembina / Koordinator Ekskul.',
        });
        return;
      }

      let savedCount = 0;
      for (const item of items) {
        if (!item?.student_id) continue;
        const slots = Array.isArray(item.slots) ? item.slots.slice(0, 3) : [];
        const seenNames = new Set<string>();
        const docsToInsert: Array<{
          student_id: string;
          period_id: string;
          nama_ekskul: string;
          nilai: string;
          keterangan: string;
        }> = [];

        for (const slot of slots) {
          const nama = typeof slot?.nama_ekskul === 'string' ? slot.nama_ekskul.trim() : '';
          if (!nama || seenNames.has(nama.toLowerCase())) continue;
          seenNames.add(nama.toLowerCase());
          const rawNilai = typeof slot?.nilai === 'string' ? slot.nilai.trim().toUpperCase() : 'B';
          const nilai = ['A', 'B', 'C', 'D'].includes(rawNilai) ? rawNilai : 'B';
          docsToInsert.push({
            student_id: item.student_id,
            period_id,
            nama_ekskul: nama,
            nilai,
            keterangan: ekskulPredicateLabel(nilai),
          });
        }

        await Extracurricular.deleteMany({ student_id: item.student_id, period_id });
        if (docsToInsert.length > 0) {
          await Extracurricular.insertMany(docsToInsert);
          savedCount += docsToInsert.length;
        }
      }

      const freshEntries = await Extracurricular.find({
        period_id,
        student_id: { $in: items.map((i: { student_id?: string }) => i.student_id).filter(Boolean) },
      });

      res.json({
        message: `Berhasil menyimpan ${savedCount} entri nilai ekstrakurikuler (maks. 3 ekskul per murid).`,
        extracurriculars: freshEntries,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan data ekskul kelas.' });
    }
  });

  // --- EXCEL EXPORT & IMPORT (NILAI, KEHADIRAN, EKSKUL) ---
  const handleGradesExcelDownload = async (
    req: AuthenticatedRequest,
    res: Response,
    purpose: 'template' | 'export'
  ): Promise<void> => {
    try {
      const period_id = String(req.query.period_id || '');
      const subject_id = String(req.query.subject_id || '');
      const kelas_id_filter = String(req.query.kelas_id || '').trim();
      const mode = String(req.query.mode || 'STS').toUpperCase() === 'MULOK' ? 'MULOK' : 'STS';
      if (!period_id || !subject_id) {
        res.status(400).json({ error: 'Parameter period_id dan subject_id wajib diisi.' });
        return;
      }

      const subject = await Subject.findById(subject_id);
      if (!subject) {
        res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
        return;
      }

      const settings = await Setting.findOne().select(
        'allow_wali_kelas_input_sts allow_wali_kelas_input_mulok huruf_options level_options'
      );
      const isMulok = Boolean(subject.is_mulok || subject.kelompok === 'Mulok');
      const waliAllowed = isMulok
        ? settings?.allow_wali_kelas_input_mulok !== false
        : settings?.allow_wali_kelas_input_sts !== false;

      let targetClasses = await ClassModel.find({ is_active: true }).sort({ tingkat: 1, nama_kelas: 1 });
      if (!hasAnyRole(req.user, 'admin', 'kurikulum')) {
        const myAssigns = await TeacherSubject.find({
          guru_id: req.user!.id,
          mapel_id: subject_id,
        });
        const allowedIds = new Set(myAssigns.map((a) => String(a.kelas_id)));
        if (waliAllowed) {
          for (const hcid of req.user!.homeroomClassIds) {
            allowedIds.add(String(hcid));
          }
        }
        targetClasses = targetClasses.filter((c) => allowedIds.has(String(c._id)));
        if (targetClasses.length === 0) {
          res.status(403).json({ error: 'Anda belum ditugaskan mengampu mata pelajaran ini pada kelas manapun.' });
          return;
        }
      }

      if (kelas_id_filter) {
        targetClasses = targetClasses.filter((c) => String(c._id) === kelas_id_filter);
        if (targetClasses.length === 0) {
          res.status(403).json({ error: 'Kelas yang dipilih tidak tersedia atau bukan kelas yang Anda ampu.' });
          return;
        }
      }

      if (targetClasses.length === 0) {
        res.status(400).json({ error: 'Belum ada data kelas aktif.' });
        return;
      }

      const classIds = targetClasses.map((c) => c._id);
      const [students, grades] = await Promise.all([
        Student.find({ kelas_id: { $in: classIds }, is_active: true }).sort({ nama: 1 }),
        Grade.find({ period_id, subject_id }),
      ]);

      const studentsByClass = new Map<string, typeof students>();
      for (const st of students) {
        const cid = String(st.kelas_id);
        const list = studentsByClass.get(cid) || [];
        list.push(st);
        studentsByClass.set(cid, list);
      }

      const buffer = await buildGradesExcelWorkbook({
        subject,
        classes: targetClasses,
        studentsByClass,
        grades,
        mode,
        purpose,
        hurufOptions: settings?.huruf_options,
        levelOptions: settings?.level_options,
      });

      const safeMapel = subject.nama_mapel.replace(/[^a-zA-Z0-9_-]/g, '_');
      const scopeSuffix =
        kelas_id_filter && targetClasses.length === 1
          ? `_${targetClasses[0].nama_kelas.replace(/[^a-zA-Z0-9_-]/g, '_')}`
          : '_Massal';
      const prefix = purpose === 'export' ? 'Export_Nilai' : 'Template_Nilai';
      const filename = `${prefix}_${safeMapel}${scopeSuffix}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : purpose === 'export'
              ? 'Gagal mengekspor Excel nilai.'
              : 'Gagal membuat template Excel nilai.',
      });
    }
  };

  router.get('/grades/excel-template', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    await handleGradesExcelDownload(req, res, 'template');
  });

  router.get('/grades/excel-export', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    await handleGradesExcelDownload(req, res, 'export');
  });

  router.post(
    '/grades/excel-import',
    requireAuth,
    uploadExcel.single('file'),
    validateExcelUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const period_id = String(req.body?.period_id || '');
        const subject_id = String(req.body?.subject_id || '');
        if (!period_id || !subject_id || !req.file) {
          res.status(400).json({ error: 'File Excel, period_id, dan subject_id wajib disediakan.' });
          return;
        }

        const [subject, settings] = await Promise.all([
          Subject.findById(subject_id),
          Setting.findOne().select('capaian_ranges allow_wali_kelas_input_sts allow_wali_kelas_input_mulok'),
        ]);
        if (!subject) {
          res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
          return;
        }

        const isMulok = Boolean(subject.is_mulok || subject.kelompok === 'Mulok');
        const waliAllowed = isMulok
          ? settings?.allow_wali_kelas_input_mulok !== false
          : settings?.allow_wali_kelas_input_sts !== false;

        const allClasses = await ClassModel.find({ is_active: true });
        let allowedClassIds: Set<string> | null = null;
        if (!hasAnyRole(req.user, 'admin', 'kurikulum')) {
          const myAssigns = await TeacherSubject.find({ guru_id: req.user!.id, mapel_id: subject_id });
          allowedClassIds = new Set(myAssigns.map((a) => String(a.kelas_id)));
          if (waliAllowed) {
            for (const hcid of req.user!.homeroomClassIds) {
              allowedClassIds.add(String(hcid));
            }
          }
          if (allowedClassIds.size === 0) {
            res.status(403).json({
              error: !waliAllowed && req.user!.homeroomClassIds.length > 0
                ? `Kurikulum sedang menonaktifkan izin import nilai ${isMulok ? 'Mulok' : 'STS'} untuk akun Wali Kelas pada mapel yang tidak Anda ampu.`
                : 'Anda tidak terdaftar sebagai pengampu mata pelajaran ini.',
            });
            return;
          }
        }

        const wb = await readWorkbookSafe(req.file.buffer, req.file.originalname);
        let importedCount = 0;
        const classesProcessed: string[] = [];
        const skippedSheets: string[] = [];
        const rangeWarnings: Array<{
          className: string;
          studentName: string;
          subName?: string;
          rawValue: number;
          type: 'above_100' | 'below_10';
        }> = [];

        for (const sheetName of wb.SheetNames) {
          const normSheet = normalizeSheetCompare(sheetName);
          if (normSheet === 'petunjuk pengisian') continue;
          const matchedClass = allClasses.find((c) => normalizeSheetCompare(c.nama_kelas) === normSheet);
          if (!matchedClass) {
            skippedSheets.push(`${sheetName} (kelas tidak ditemukan)`);
            continue;
          }
          if (allowedClassIds && !allowedClassIds.has(String(matchedClass._id))) {
            skippedSheets.push(`${sheetName} (bukan kelas yang Anda ampu)`);
            continue;
          }

          const activeSubMapel = filterActiveSubMapelForTingkat<ISubSubject>(subject.sub_mapel, matchedClass.tingkat);
          const hasSubMapel = activeSubMapel.length > 0;

          const ws = wb.Sheets[sheetName];
          const rows = sheetToRows(ws);
          const classStudents = await Student.find({ kelas_id: matchedClass._id, is_active: true });
          classesProcessed.push(matchedClass.nama_kelas);

          for (const row of rows) {
            const student = matchStudentInList(row, classStudents);
            if (!student) continue;

            if (hasSubMapel) {
              for (const sub of activeSubMapel) {
                const subNameLow = String(sub?.nama_sub ?? '').trim().toLowerCase();
                if (!subNameLow) continue;
                const subKey = Object.keys(row).find(
                  (k) => String(k ?? '').trim().toLowerCase() === subNameLow
                );
                if (!subKey) continue;
                const rawVal = row[subKey];
                if (rawVal === '' || rawVal === null || rawVal === undefined) continue;

                const fmt = sub.format_nilai || subject.format_nilai;
                let nilaiAngka: number | null = null;
                let nilaiHuruf = '';
                let terbilang = '-';
                if (fmt === 'angka') {
                  const parsed = Number(String(rawVal).replace(',', '.').trim());
                  if (!Number.isFinite(parsed)) continue;
                  if (parsed > 100 || parsed < 10) {
                    rangeWarnings.push({
                      className: matchedClass.nama_kelas,
                      studentName: student.nama,
                      subName: sub.nama_sub,
                      rawValue: parsed,
                      type: parsed > 100 ? 'above_100' : 'below_10',
                    });
                  }
                  nilaiAngka = clampAndRoundUpGrade(parsed);
                  terbilang = angkaKeTerbilang(nilaiAngka);
                } else {
                  nilaiHuruf = String(rawVal).trim();
                  terbilang = nilaiHuruf || '-';
                }

                await Grade.findOneAndUpdate(
                  { student_id: student._id, period_id, subject_id, sub_subject_id: sub._id },
                  {
                    student_id: student._id,
                    period_id,
                    subject_id,
                    sub_subject_id: sub._id,
                    nilai_angka: nilaiAngka,
                    nilai_huruf: nilaiHuruf,
                    predikat: hitungPredikat(nilaiAngka, nilaiHuruf, sub.kkm ?? subject.kkm, fmt),
                    terbilang,
                    capaian_kompetensi: capaianKurikulumMerdeka(nilaiAngka, nilaiHuruf, fmt, settings?.capaian_ranges),
                  },
                  { upsert: true, new: true }
                );
                importedCount++;
              }
            } else {
              const nilaiKey = Object.keys(row).find((k) => {
                const lk = String(k ?? '').trim().toLowerCase();
                return lk === 'nilai' || lk === 'nilai akhir' || lk.startsWith('nilai');
              });
              const catatanKey = Object.keys(row).find((k) => {
                const lk = String(k ?? '').trim().toLowerCase();
                return lk === 'catatan' || lk === 'deskripsi' || lk === 'keterangan';
              });
              if (!nilaiKey) continue;
              const rawVal = row[nilaiKey];
              if (rawVal === '' || rawVal === null || rawVal === undefined) continue;

              let nilaiAngka: number | null = null;
              let nilaiHuruf = '';
              let terbilang = '-';
              if (subject.format_nilai === 'angka') {
                const parsed = Number(String(rawVal).replace(',', '.').trim());
                if (!Number.isFinite(parsed)) continue;
                if (parsed > 100 || parsed < 10) {
                  rangeWarnings.push({
                    className: matchedClass.nama_kelas,
                    studentName: student.nama,
                    rawValue: parsed,
                    type: parsed > 100 ? 'above_100' : 'below_10',
                  });
                }
                nilaiAngka = clampAndRoundUpGrade(parsed);
                terbilang = angkaKeTerbilang(nilaiAngka);
              } else {
                nilaiHuruf = String(rawVal).trim();
                terbilang = nilaiHuruf || '-';
              }

              const manualNote = catatanKey ? String(row[catatanKey] ?? '').trim() : '';
              const capaian = manualNote || capaianKurikulumMerdeka(nilaiAngka, nilaiHuruf, subject.format_nilai, settings?.capaian_ranges);

              await Grade.findOneAndUpdate(
                { student_id: student._id, period_id, subject_id, sub_subject_id: null },
                {
                  student_id: student._id,
                  period_id,
                  subject_id,
                  sub_subject_id: null,
                  nilai_angka: nilaiAngka,
                  nilai_huruf: nilaiHuruf,
                  predikat: hitungPredikat(nilaiAngka, nilaiHuruf, subject.kkm, subject.format_nilai),
                  terbilang,
                  capaian_kompetensi: capaian,
                },
                { upsert: true, new: true }
              );
              importedCount++;
            }
          }
        }

        if (classesProcessed.length === 0) {
          res.status(400).json({
            error: `Tidak ada sheet yang cocok dengan kelas yang diampu (${skippedSheets.join(', ') || 'sheet kosong'}).`,
          });
          return;
        }

        const warnMsg =
          rangeWarnings.length > 0
            ? ` Peringatan: ditemukan ${rangeWarnings.length} nilai di luar rentang 10–100 (periksa kembali data Excel).`
            : '';

        res.json({
          importedCount,
          classesProcessed,
          skippedSheets,
          warnings: rangeWarnings,
          message: `Berhasil mengimpor ${importedCount} entri nilai pada ${classesProcessed.join(', ')}.${
            skippedSheets.length > 0 ? ` Sheet dilewati: ${skippedSheets.join('; ')}.` : ''
          }${warnMsg}`,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengimpor Excel nilai.' });
      }
    }
  );

  router.get('/homeroom/attendance/excel-template', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const period_id = String(req.query.period_id || '');
      const kelas_id = String(req.query.kelas_id || '');
      if (!period_id || !kelas_id) {
        res.status(400).json({ error: 'Parameter period_id dan kelas_id wajib diisi.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
        return;
      }

      const [kelas, students, attendances] = await Promise.all([
        ClassModel.findById(kelas_id),
        Student.find({ kelas_id, is_active: true }).sort({ nama: 1 }),
        Attendance.find({ period_id }),
      ]);

      const buffer = await buildAttendanceExcelWorkbook({ students, attendances });
      const safeKelas = (kelas?.nama_kelas || 'Kelas').replace(/[^a-zA-Z0-9_-]/g, '_');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="Template_Kehadiran_${safeKelas}.xlsx"`);
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat template Excel kehadiran.' });
    }
  });

  router.post(
    '/homeroom/attendance/excel-import',
    requireAuth,
    uploadExcel.single('file'),
    validateExcelUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const period_id = String(req.body?.period_id || '');
        const kelas_id = String(req.body?.kelas_id || '');
        if (!period_id || !kelas_id || !req.file) {
          res.status(400).json({ error: 'File Excel, period_id, dan kelas_id wajib disediakan.' });
          return;
        }
        if (!canManageHomeroomClass(req.user, kelas_id)) {
          res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
          return;
        }

        const wb = await readWorkbookSafe(req.file.buffer, req.file.originalname);
        const firstSheet = wb.SheetNames.find((n) => normalizeSheetCompare(n) !== 'petunjuk pengisian') || wb.SheetNames[0];
        if (!firstSheet) {
          res.status(400).json({ error: 'File Excel tidak memiliki sheet.' });
          return;
        }
        const rows = sheetToRows(wb.Sheets[firstSheet]);
        const students = await Student.find({ kelas_id, is_active: true });

        let importedCount = 0;
        for (const row of rows) {
          const st = matchStudentInList(row, students);
          if (!st) continue;
          const getNum = (names: string[]) => {
            for (const key of Object.keys(row)) {
              if (names.includes(key.trim().toLowerCase())) {
                const n = Number(row[key] ?? 0);
                return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
              }
            }
            return 0;
          };
          await Attendance.findOneAndUpdate(
            { student_id: st._id, period_id },
            {
              student_id: st._id,
              period_id,
              sakit: getNum(['sakit']),
              izin: getNum(['izin']),
              tanpa_keterangan: getNum(['tanpa keterangan', 'alpa', 'alpha', 'tanpa_keterangan']),
            },
            { upsert: true, new: true }
          );
          importedCount++;
        }

        res.json({ importedCount, message: `Berhasil mengimpor kehadiran untuk ${importedCount} murid.` });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengimpor Excel kehadiran.' });
      }
    }
  );


  // --- LEGER NILAI (WALI KELAS & KURIKULUM) ---
  // Ambil nilai eRapor resmi yang sudah tersimpan di database untuk Leger Gabungan
  router.get('/leger/saved-erapor', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const kelasId = typeof req.query.kelas_id === 'string' ? req.query.kelas_id.trim() : '';
      const periodId = typeof req.query.period_id === 'string' ? req.query.period_id.trim() : '';
      if (!kelasId || !mongoose.isValidObjectId(kelasId)) {
        res.status(400).json({ error: 'kelas_id wajib valid.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelasId)) {
        res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
        return;
      }

      await ensureDefaultTranskripSubjects();
      const [kelas, period, students, allTranskripSubjects, internalMulokSubjects] = await Promise.all([
        ClassModel.findById(kelasId),
        periodId && mongoose.isValidObjectId(periodId)
          ? Period.findById(periodId)
          : Period.findOne({ is_active: true }),
        Student.find({ kelas_id: kelasId, is_active: true }).sort({ nama: 1 }),
        TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
        Subject.find({ is_active: true, is_mulok: true }).select('_id nama_mapel'),
      ]);

      if (!kelas) {
        res.status(404).json({ error: 'Kelas tidak ditemukan.' });
        return;
      }
      if (!period) {
        res.status(400).json({ error: 'Periode akademik aktif belum diatur.' });
        return;
      }

      const studentIds = students.map((s) => s._id);
      const savedGrades =
        studentIds.length > 0
          ? await TranskripSemesterGrade.find({
              student_id: { $in: studentIds },
              tahun_ajaran: period.tahun_ajaran,
              semester: period.semester,
              source: { $ne: 'internal_mulok' },
            })
          : [];

      const internalMulokIdSet = new Set(internalMulokSubjects.map((s) => String(s._id)));
      const internalMulokNameNorm = new Set(
        internalMulokSubjects.map((s) => String(s.nama_mapel || '').trim().toLowerCase())
      );

      // Include all national subjects with saved grades + any non-overlapping official eRapor mulok subject (source='excel')
      const presentSubjIds = new Set(savedGrades.map((g) => String(g.transkrip_subject_id)));
      const excelOnlySubjIds = new Set(
        savedGrades.filter((g) => g.source === 'excel').map((g) => String(g.transkrip_subject_id))
      );

      const selectedSubjects = allTranskripSubjects.filter((ts) => {
        const idStr = String(ts._id);
        if (!presentSubjIds.has(idStr)) return false;
        if (ts.kategori === 'nasional') return true;
        // Avoid duplicating internal Mulok columns already present in this app
        if (!excelOnlySubjIds.has(idStr)) return false;
        const linkedToInternal = (ts.source_subject_ids || []).some((sid: unknown) =>
          internalMulokIdSet.has(String(sid))
        );
        if (linkedToInternal) return false;
        const cleanName = String(ts.nama_mapel || '')
          .replace(/^muatan lokal\s+/i, '')
          .trim()
          .toLowerCase();
        if (internalMulokNameNorm.has(cleanName) || internalMulokNameNorm.has(String(ts.nama_mapel || '').trim().toLowerCase())) {
          return false;
        }
        return true;
      });

      const selectedSubjMap = new Map(selectedSubjects.map((s) => [String(s._id), s]));
      const nationalSubjects = selectedSubjects.map((s) => s.nama_mapel);
      const scoresByStudent: Record<string, Record<string, number | null>> = {};
      const matchedStudentIds = new Set<string>();
      let latestUpdatedAt: Date | null = null;

      for (const st of students) {
        scoresByStudent[String(st._id)] = {};
      }
      for (const g of savedGrades) {
        const subj = selectedSubjMap.get(String(g.transkrip_subject_id));
        if (!subj) continue;
        const sid = String(g.student_id);
        if (!scoresByStudent[sid]) scoresByStudent[sid] = {};
        scoresByStudent[sid][subj.nama_mapel] = g.nilai;
        matchedStudentIds.add(sid);
        if (g.updatedAt && (!latestUpdatedAt || g.updatedAt > latestUpdatedAt)) {
          latestUpdatedAt = g.updatedAt;
        }
      }

      res.json({
        hasData: nationalSubjects.length > 0 && matchedStudentIds.size > 0,
        tahun_ajaran: period.tahun_ajaran,
        semester: period.semester,
        kelasNama: kelas.nama_kelas,
        fileName: `Data eRapor Resmi (${period.tahun_ajaran} ${period.semester})`,
        sheetName: 'Database Tersimpan',
        detectedClass: kelas.nama_kelas,
        matchedCount: matchedStudentIds.size,
        totalRows: students.length,
        nationalSubjects,
        scoresByStudent,
        updatedAt: latestUpdatedAt ? latestUpdatedAt.toISOString() : null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengambil nilai eRapor resmi tersimpan.' });
    }
  });

  router.post(
    '/leger/parse-erapor',
    requireAuth,
    uploadExcel.single('file'),
    validateExcelUpload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await ensureActiveAsasPeriod(res))) return;
        const kelas_id = String(req.body?.kelas_id || '');
        if (!kelas_id || !req.file) {
          res.status(400).json({ error: 'File Leger eRapor resmi (.xlsx/.csv) dan kelas_id wajib disediakan.' });
          return;
        }
        if (!canManageHomeroomClass(req.user, kelas_id)) {
          res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
          return;
        }
        const [kelas, students] = await Promise.all([
          ClassModel.findById(kelas_id),
          Student.find({ kelas_id, is_active: true }).sort({ nama: 1 }),
        ]);
        const parsed = await parseOfficialEraporLeger(req.file.buffer, students, kelas?.nama_kelas, req.file.originalname);
        res.json(parsed);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal membaca file Leger eRapor resmi.' });
      }
    }
  );

  router.post('/leger/excel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, mode, mulokWeightPct, nasionalWeightPct, mulokColumns, nasionalColumns, rows, sortLabel } =
        req.body || {};
      if (!period_id || !kelas_id || !Array.isArray(rows) || !Array.isArray(mulokColumns)) {
        res.status(400).json({ error: 'Data leger nilai tidak lengkap.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
        return;
      }
      const [settings, period, kelas] = await Promise.all([
        Setting.findOne(),
        Period.findById(period_id),
        ClassModel.findById(kelas_id).populate('wali_kelas_id', 'nama_lengkap nip nuptk gelar'),
      ]);
      if (!period || !kelas) {
        res.status(404).json({ error: 'Periode atau kelas tidak ditemukan.' });
        return;
      }

      const waliObj = kelas.wali_kelas_id as unknown as {
        nama_lengkap?: string;
        nip?: string;
        nuptk?: string;
        gelar?: string;
      } | null;

      const buffer = await buildLegerExcelWorkbook({
        title:
          mode === 'gabungan'
            ? `LEGER NILAI GABUNGAN (MULOK ${mulokWeightPct ?? 50}% + NASIONAL ${nasionalWeightPct ?? 50}%)`
            : mode === 'mulok'
            ? 'LEGER NILAI MUATAN LOKAL (MULOK)'
            : 'LEGER NILAI TENGAH SEMESTER (STS)',
        subtitle: `Kelas ${kelas.nama_kelas} · Tahun Ajaran ${period.tahun_ajaran} · Semester ${period.semester} (${period.type})${
          sortLabel ? ` · Urutan: ${sortLabel}` : ''
        }`,
        schoolName: settings?.nama_sekolah || appConfig.defaultSchoolName,
        schoolAddr: settings?.alamat || '',
        kelasName: kelas.nama_kelas,
        waliName: formatNamaDenganGelar(waliObj?.nama_lengkap || 'Belum Ditentukan', waliObj?.gelar),
        waliNipLine: formatNipOrNuptk(waliObj?.nip, waliObj?.nuptk),
        kepsekName: formatNamaDenganGelar(settings?.nama_kepsek || 'Kepala Sekolah', settings?.gelar_kepsek),
        kepsekNipLine: formatNipOrNuptk(settings?.nip_kepsek, settings?.nuptk_kepsek),
        tempatCetak: settings?.tempat_cetak || 'Ciomas',
        titimangsa: period.titimangsa || settings?.titimangsa || '',
        mode: mode === 'gabungan' ? 'gabungan' : mode === 'mulok' ? 'mulok' : 'sts',
        mulokWeightPct,
        nasionalWeightPct,
        mulokColumns,
        nasionalColumns: Array.isArray(nasionalColumns) ? nasionalColumns : [],
        rows,
      });

      const safeClass = kelas.nama_kelas.replace(/[^a-zA-Z0-9_-]/g, '_');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="Leger_Nilai_${safeClass}.xlsx"`);
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat file Excel Leger Nilai.' });
    }
  });

  router.post('/leger/pdf', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, mode, mulokWeightPct, nasionalWeightPct, mulokColumns, nasionalColumns, rows, sortLabel } =
        req.body || {};
      if (!period_id || !kelas_id || !Array.isArray(rows) || !Array.isArray(mulokColumns)) {
        res.status(400).json({ error: 'Data leger nilai tidak lengkap.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
        return;
      }
      const [settings, period, kelas] = await Promise.all([
        Setting.findOne(),
        Period.findById(period_id),
        ClassModel.findById(kelas_id).populate('wali_kelas_id', 'nama_lengkap nip nuptk gelar'),
      ]);
      if (!period || !kelas) {
        res.status(404).json({ error: 'Periode atau kelas tidak ditemukan.' });
        return;
      }

      const waliObj = kelas.wali_kelas_id as unknown as {
        nama_lengkap?: string;
        nip?: string;
        nuptk?: string;
        gelar?: string;
      } | null;

      const { fileId, filename } = await generateLegerPdfFile({
        title:
          mode === 'gabungan'
            ? `LEGER NILAI GABUNGAN (MULOK ${mulokWeightPct ?? 50}% + NASIONAL ${nasionalWeightPct ?? 50}%)`
            : mode === 'mulok'
            ? 'LEGER NILAI MUATAN LOKAL (MULOK)'
            : 'LEGER NILAI TENGAH SEMESTER (STS)',
        subtitle: `Kelas ${kelas.nama_kelas} · Tahun Ajaran ${period.tahun_ajaran} · Semester ${period.semester} (${period.type})${
          sortLabel ? ` · Urutan: ${sortLabel}` : ''
        }`,
        schoolName: settings?.nama_sekolah || appConfig.defaultSchoolName,
        schoolAddr: settings?.alamat || '',
        kelasName: kelas.nama_kelas,
        waliName: formatNamaDenganGelar(waliObj?.nama_lengkap || 'Belum Ditentukan', waliObj?.gelar),
        waliNipLine: formatNipOrNuptk(waliObj?.nip, waliObj?.nuptk),
        kepsekName: formatNamaDenganGelar(settings?.nama_kepsek || 'Kepala Sekolah', settings?.gelar_kepsek),
        kepsekNipLine: formatNipOrNuptk(settings?.nip_kepsek, settings?.nuptk_kepsek),
        tempatCetak: settings?.tempat_cetak || 'Ciomas',
        titimangsa: period.titimangsa || settings?.titimangsa || '',
        mode: mode === 'gabungan' ? 'gabungan' : mode === 'mulok' ? 'mulok' : 'sts',
        mulokWeightPct,
        nasionalWeightPct,
        mulokColumns,
        nasionalColumns: Array.isArray(nasionalColumns) ? nasionalColumns : [],
        rows,
      });

      res.json({ fileId, filename });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat file PDF Leger Nilai.' });
    }
  });

}
