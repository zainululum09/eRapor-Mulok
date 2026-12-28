import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import multer from 'multer';
import { Router, type Request, type Response } from 'express';
import {
  GEMINI_TEXT_MODEL,
  extractInteractionText,
  getGeminiHttpError,
  parseGeminiJson,
  runGeminiWithRetry,
} from './ai.js';
import * as XLSX from 'xlsx';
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
  LoginLog,
  Period,
  Setting,
  Student,
  Subject,
  SubSubjectWeight,
  TeacherSubject,
  TranskripSemesterGrade,
  TranskripSubject,
  DEFAULT_TRANSKRIP_SUBJECTS,
  User,
} from './models.js';
import { AuthenticatedRequest, requireAuth, requireRoles, signAuthToken } from './auth.js';
import {
  DapodikModuleId,
  DapodikProgressUpdate,
  DapodikPullMode,
  DapodikSyncResult,
  SIMULATED_DAPODIK_DATA,
  pullFromDapodik,
} from './dapodik.js';
import {
  TEMP_PDF_DIR,
  UPLOADS_DIR,
  buildReportHtml,
  buildTranskripHtml,
  cleanupOldTempPdfs,
  ensureDirectories,
  generateClassPerStudentPdfFiles,
  generateLegerPdfFile,
  generatePdfFile,
  generateTranskripPdfFile,
  generateTranskripZipFile,
  listTempPdfFiles,
} from './pdf.js';
import { processSignatureTransparentPng } from './imageUtils.js';
import {
  buildAttendanceExcelWorkbook,
  buildEkskulExcelWorkbook,
  buildGradesExcelWorkbook,
  buildHomeroomEkskulExcelWorkbook,
  buildLegerExcelWorkbook,
  buildTranskripAllSemestersTemplate,
  buildTranskripLegerTemplate,
  buildTranskripNomorIjazahTemplate,
  buildTranskripRecapDetailExcel,
  buildTranskripRecapMatrixExcel,
  inspectTranskripLegerWorkbook,
  matchStudentInList,
  normalizeSheetCompare,
  parseOfficialEraporLeger,
  parseTranskripLegerWorkbook,
  readWorkbookSafe,
  type TranskripUploadMode,
} from './excel.js';
import {
  angkaKeTerbilang,
  capaianKurikulumMerdeka,
  clampAndRoundUpGrade,
  ekskulPredicateLabel,
  filterActiveSubMapelForTingkat,
  formatNamaDenganGelar,
  formatNipOrNuptk,
  generateUsername,
  hitungPredikat,
  safeResolveInside,
  sanitizeTingkatList,
  trimTextMax,
} from './utils.js';

ensureDirectories();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExt = ['.png', '.jpg', '.jpeg', '.webp'];
    const safeExt = allowedExt.includes(ext) ? ext : '.png';
    cb(null, `asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Format file harus PNG, JPG, atau WEBP (maksimal 2MB).'));
    }
  },
});

const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const uploadBackup = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function sanitizePlainValue(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.map(sanitizePlainValue);
  if (typeof val === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype' || k.startsWith('$')) continue;
      clean[k] = sanitizePlainValue(v);
    }
    return clean;
  }
  return val;
}

function canManageHomeroomClass(user: AuthenticatedRequest['user'], kelasId: string): boolean {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'kurikulum') return true;
  return user.homeroomClassIds.includes(String(kelasId));
}

export function createApiRouter(): Router {
  const router = Router();

  // --- PUBLIC ---
  router.get('/public/school', async (_req: Request, res: Response) => {
    const [settings, activePeriod] = await Promise.all([
      Setting.findOne(),
      Period.findOne({ is_active: true }),
    ]);
    res.json({
      nama_sekolah: settings?.nama_sekolah || 'SMP IBNU AQIL',
      alamat: settings?.alamat || 'Jl. Lingkar Laladon No. 256, Laladon, Kec. Ciomas, Kab. Bogor, Jawa Barat 16610',
      npsn: settings?.npsn || '20231072',
      logo_path: settings?.logo_path || '',
      activePeriodType: activePeriod?.type || null,
      isProduction: process.env.NODE_ENV === 'production',
    });
  });

  const ROLE_MANUAL_FILES: Record<string, string> = {
    admin: 'Panduan_eRapor_Admin_Teknis.pdf',
    kurikulum: 'Panduan_eRapor_Kurikulum.pdf',
    wali_kelas: 'Panduan_eRapor_Wali_Kelas.pdf',
    guru: 'Panduan_eRapor_Guru_Pengampu.pdf',
    koordinator_ekskul: 'Panduan_eRapor_Koordinator_Ekskul.pdf',
  };

  router.get('/public/panduan/:role', async (req: Request, res: Response) => {
    const role = String(req.params.role || '').trim();
    const filename = ROLE_MANUAL_FILES[role];
    if (!filename) {
      res.status(404).json({ error: 'Panduan untuk role tersebut tidak ditemukan.' });
      return;
    }
    const baseDirs = [
      path.resolve(process.cwd(), 'public', 'panduan'),
      path.resolve(process.cwd(), 'dist', 'panduan'),
    ];
    let targetPath: string | undefined;
    for (const baseDir of baseDirs) {
      const candidate = path.resolve(baseDir, filename);
      if (candidate.startsWith(baseDir + path.sep) && fs.existsSync(candidate)) {
        targetPath = candidate;
        break;
      }
    }
    if (!targetPath) {
      res.status(404).json({ error: 'File panduan PDF belum tersedia di server.' });
      return;
    }
    try {
      const pdfBuffer = await fs.promises.readFile(targetPath);
      if (pdfBuffer.length < 100 || pdfBuffer.subarray(0, 4).toString('ascii') !== '%PDF') {
        res.status(500).json({ error: 'File panduan PDF di server tidak valid atau kosong.' });
        return;
      }
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(pdfBuffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membaca file panduan.' });
    }
  });

  // --- AUTH ---
  router.post('/auth/login', async (req: Request, res: Response) => {
    try {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!username || !password) {
        res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
        return;
      }

      const user = await User.findOne({ username });
      if (!user || !user.is_active) {
        res.status(401).json({ error: 'Username atau kata sandi salah, atau akun tidak aktif.' });
        return;
      }

      const isValid = await bcrypt.compare(password, user.password);
      if (!isValid) {
        res.status(401).json({ error: 'Username atau kata sandi salah.' });
        return;
      }

      const [homeroomClasses, teacherAssigns] = await Promise.all([
        ClassModel.find({ wali_kelas_id: user._id, is_active: true }).select('_id nama_kelas'),
        TeacherSubject.find({ guru_id: user._id }).populate('mapel_id', 'is_mulok kelompok'),
      ]);

      const hasMulokAssignment = teacherAssigns.some((a) => {
        const m = a.mapel_id as unknown as { is_mulok?: boolean; kelompok?: string } | null;
        return Boolean(m && (m.is_mulok || m.kelompok === 'Mulok'));
      });

      const token = signAuthToken({
        id: String(user._id),
        username: user.username,
        role: user.role,
        nama_lengkap: user.nama_lengkap,
      });

      // Catat log aktivitas login pengguna (dibatasi 200 log terbaru)
      try {
        await LoginLog.create({
          user_id: user._id,
          username: user.username,
          nama_lengkap: user.nama_lengkap,
          gelar: user.gelar || '',
          role: user.role,
          logged_in_at: new Date(),
        });
        const totalLogs = await LoginLog.countDocuments();
        if (totalLogs > 200) {
          const oldLogs = await LoginLog.find()
            .sort({ logged_in_at: -1 })
            .skip(200)
            .select('_id');
          if (oldLogs.length > 0) {
            await LoginLog.deleteMany({ _id: { $in: oldLogs.map((l) => l._id) } });
          }
        }
      } catch {
        // Jangan gagalkan login jika pencatatan log bermasalah
      }

      res.json({
        token,
        user: {
          id: String(user._id),
          username: user.username,
          role: user.role,
          nama_lengkap: user.nama_lengkap,
          nip: user.nip || '',
          nuptk: user.nuptk || '',
          gelar: user.gelar || '',
          ttd_path: user.ttd_path || '',
          homeroomClassIds: homeroomClasses.map((c) => String(c._id)),
          hasMulokAssignment,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memproses login.' });
    }
  });

  router.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  router.post('/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
        return;
      }

      const user = await User.findById(req.user!.id);
      if (!user) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }

      const match = await bcrypt.compare(currentPassword, user.password);
      if (!match) {
        res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
        return;
      }

      user.password = await bcrypt.hash(newPassword, 10);
      await user.save();
      res.json({ message: 'Kata sandi berhasil diperbarui.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengubah kata sandi.' });
    }
  });

  router.post('/auth/upload-ttd', requireAuth, upload.single('file'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'File tanda tangan belum dipilih.' });
        return;
      }
      const user = await User.findById(req.user!.id);
      if (!user) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      const transparentFilename = await processSignatureTransparentPng(req.file.filename);
      user.ttd_path = transparentFilename;
      await user.save();
      res.json({ ttd_path: user.ttd_path });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengunggah tanda tangan.' });
    }
  });

  // --- DASHBOARD ---
  router.get('/dashboard', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const [activePeriod, totalMurid, totalKelas, totalMapel, totalGuru, settings] = await Promise.all([
      Period.findOne({ is_active: true }),
      Student.countDocuments({ is_active: true }),
      ClassModel.countDocuments({ is_active: true }),
      Subject.countDocuments({ is_active: true }),
      User.countDocuments({ is_active: true, role: { $in: ['guru', 'wali_kelas', 'kurikulum'] } }),
      Setting.findOne(),
    ]);

    const tempFiles = req.user?.role === 'admin' ? listTempPdfFiles() : [];
    const myAssignments = await TeacherSubject.find({ guru_id: req.user!.id })
      .populate('mapel_id', 'nama_mapel kelompok is_mulok format_nilai kkm')
      .populate('kelas_id', 'nama_kelas tingkat');

    const myHomeroomClasses = await ClassModel.find({
      _id: { $in: req.user!.homeroomClassIds },
      is_active: true,
    });

    // Statistik status penilaian untuk Guru (per mapel -> daftar kelas yang sudah/belum dikirim)
    const teacherStats: Array<{
      assignmentId: string;
      mapelId: string;
      namaMapel: string;
      kelompok: string;
      kelasId: string;
      namaKelas: string;
      totalMurid: number;
      dinilaiCount: number;
      status: 'Lengkap' | 'Sebagian' | 'Belum';
    }> = [];

    // Statistik status penilaian per mapel untuk Wali Kelas
    const homeroomStats: Array<{
      kelasId: string;
      namaKelas: string;
      totalMurid: number;
      attendanceCount: number;
      noteCount: number;
      ekskulStudentCount: number;
      subjects: Array<{
        subjectId: string;
        namaMapel: string;
        kelompok: string;
        pengampu: string;
        dinilaiCount: number;
        totalMurid: number;
        status: 'Sudah Mengirim' | 'Sebagian' | 'Belum Mengirim';
      }>;
    }> = [];

    if (activePeriod) {
      const isAsasPeriod = activePeriod.type === 'ASAS';
      const activeStudents = await Student.find({ is_active: true }).select('_id kelas_id');
      const studentsByClass = new Map<string, string[]>();
      for (const st of activeStudents) {
        const cid = String(st.kelas_id);
        const list = studentsByClass.get(cid) || [];
        list.push(String(st._id));
        studentsByClass.set(cid, list);
      }

      const periodGrades = await Grade.find({ period_id: activePeriod._id }).select(
        'student_id subject_id nilai_angka nilai_huruf'
      );

      // Build lookup: `${subjectId}:${studentId}` => hasGrade
      const gradedSet = new Set<string>();
      for (const g of periodGrades) {
        const hasVal =
          (g.nilai_angka !== null && g.nilai_angka !== undefined) ||
          Boolean(g.nilai_huruf && g.nilai_huruf.trim());
        if (hasVal) {
          gradedSet.add(`${String(g.subject_id)}:${String(g.student_id)}`);
        }
      }

      for (const assign of myAssignments) {
        const mapelObj = assign.mapel_id as unknown as {
          _id: unknown;
          nama_mapel: string;
          kelompok: string;
          is_mulok?: boolean;
        } | null;
        const kelasObj = assign.kelas_id as unknown as { _id: unknown; nama_kelas: string } | null;
        if (!mapelObj || !kelasObj) continue;
        // Saat ASAS aktif, hanya hitung statistik untuk mapel Mulok
        if (isAsasPeriod && !(mapelObj.is_mulok || mapelObj.kelompok === 'Mulok')) continue;

        const classStudents = studentsByClass.get(String(kelasObj._id)) || [];
        let count = 0;
        for (const sid of classStudents) {
          if (gradedSet.has(`${String(mapelObj._id)}:${sid}`)) count++;
        }
        const total = classStudents.length;
        const status: 'Lengkap' | 'Sebagian' | 'Belum' =
          total > 0 && count >= total ? 'Lengkap' : count > 0 ? 'Sebagian' : 'Belum';

        teacherStats.push({
          assignmentId: String(assign._id),
          mapelId: String(mapelObj._id),
          namaMapel: mapelObj.nama_mapel,
          kelompok: mapelObj.kelompok || 'Umum',
          kelasId: String(kelasObj._id),
          namaKelas: kelasObj.nama_kelas,
          totalMurid: total,
          dinilaiCount: count,
          status,
        });
      }

      if (myHomeroomClasses.length > 0) {
        const homeroomStudentIds = myHomeroomClasses.flatMap((c) => studentsByClass.get(String(c._id)) || []);
        const [allSubjects, allAssigns, homeroomAtts, homeroomNotes, homeroomEkskuls] = await Promise.all([
          Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
          TeacherSubject.find({ kelas_id: { $in: myHomeroomClasses.map((c) => c._id) } }).populate(
            'guru_id',
            'nama_lengkap gelar'
          ),
          Attendance.find({ period_id: activePeriod._id, student_id: { $in: homeroomStudentIds } }).select('student_id'),
          HomeroomNote.find({ period_id: activePeriod._id, student_id: { $in: homeroomStudentIds } }).select(
            'student_id catatan'
          ),
          Extracurricular.find({ period_id: activePeriod._id, student_id: { $in: homeroomStudentIds } }).select(
            'student_id'
          ),
        ]);

        const attSet = new Set(homeroomAtts.map((a) => String(a.student_id)));
        const noteSet = new Set(
          homeroomNotes.filter((n) => Boolean(n.catatan && n.catatan.trim())).map((n) => String(n.student_id))
        );
        const ekskulSet = new Set(homeroomEkskuls.map((e) => String(e.student_id)));

        for (const cls of myHomeroomClasses) {
          const classStudents = studentsByClass.get(String(cls._id)) || [];
          const total = classStudents.length;
          const classAssigns = allAssigns.filter((a) => String(a.kelas_id) === String(cls._id));
          const relevantSubjects = allSubjects.filter((subj) => {
            if (isAsasPeriod && !(subj.is_mulok || subj.kelompok === 'Mulok')) return false;
            const hasAssign = classAssigns.some((a) => String(a.mapel_id) === String(subj._id));
            if (classAssigns.length > 0 && !hasAssign) {
              return classStudents.some((sid) => gradedSet.has(`${String(subj._id)}:${sid}`));
            }
            return true;
          });

          const subjRows = relevantSubjects.map((subj) => {
            let count = 0;
            for (const sid of classStudents) {
              if (gradedSet.has(`${String(subj._id)}:${sid}`)) count++;
            }
            const assign = classAssigns.find((a) => String(a.mapel_id) === String(subj._id));
            const guruObj = assign?.guru_id as unknown as { nama_lengkap?: string; gelar?: string } | null;
            const pengampu = guruObj
              ? guruObj.gelar
                ? `${guruObj.nama_lengkap}, ${guruObj.gelar}`
                : guruObj.nama_lengkap || '-'
              : 'Belum diatur';

            const status: 'Sudah Mengirim' | 'Sebagian' | 'Belum Mengirim' =
              total > 0 && count >= total ? 'Sudah Mengirim' : count > 0 ? 'Sebagian' : 'Belum Mengirim';

            return {
              subjectId: String(subj._id),
              namaMapel: subj.nama_mapel,
              kelompok: subj.kelompok || 'Tanpa Kelompok',
              pengampu,
              dinilaiCount: count,
              totalMurid: total,
              status,
            };
          });

          homeroomStats.push({
            kelasId: String(cls._id),
            namaKelas: cls.nama_kelas,
            totalMurid: total,
            attendanceCount: classStudents.filter((sid) => attSet.has(sid)).length,
            noteCount: classStudents.filter((sid) => noteSet.has(sid)).length,
            ekskulStudentCount: classStudents.filter((sid) => ekskulSet.has(sid)).length,
            subjects: subjRows,
          });
        }
      }
    }

    const rawLoginLogs = await LoginLog.find().sort({ logged_in_at: -1 }).limit(15);
    const dateFmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const timeFmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const loginPhrases = [
      'baru saja masuk ke portal',
      'berhasil login',
      'mulai mengakses e-Rapor',
      'aktif kembali di portal',
    ];
    const loginLogs = rawLoginLogs.map((log, idx) => {
      const dt = new Date(log.logged_in_at);
      const displayName = formatNamaDenganGelar(log.nama_lengkap, log.gelar);
      const timeStr = timeFmt.format(dt).replace(/\./g, ':');
      return {
        id: String(log._id),
        username: log.username,
        nama: displayName,
        role: log.role,
        tanggal: dateFmt.format(dt),
        waktu: timeStr,
        pesan: `${displayName} ${loginPhrases[idx % loginPhrases.length]}`,
      };
    });

    res.json({
      activePeriod,
      stats: {
        totalMurid,
        totalKelas,
        totalMapel,
        totalGuru,
      },
      school: {
        nama_sekolah: settings?.nama_sekolah || '',
        npsn: settings?.npsn || '',
        alamat: settings?.alamat || '',
        tempat_cetak: settings?.tempat_cetak || '',
        titimangsa: activePeriod?.titimangsa || settings?.titimangsa || '',
        ekskul_input_by: settings?.ekskul_input_by || 'walikelas',
        allow_wali_kelas_input_sts: settings?.allow_wali_kelas_input_sts !== false,
        allow_wali_kelas_input_mulok: settings?.allow_wali_kelas_input_mulok !== false,
      },
      myAssignments,
      myHomeroomClasses,
      teacherStats,
      homeroomStats,
      loginLogs,
      tempFilesCount: tempFiles.length,
      isProduction: process.env.NODE_ENV === 'production',
    });
  });

  // --- SETTINGS ---
  router.get('/settings', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const settings = await Setting.findOne();
      if (!settings) {
        res.status(404).json({ error: 'Pengaturan tidak ditemukan.' });
        return;
      }
      const obj = settings.toObject();
      if (!Array.isArray(obj.capaian_ranges) || obj.capaian_ranges.length === 0) {
        obj.capaian_ranges = DEFAULT_CAPAIAN_RANGES.map((r) => ({ ...r }));
      }
      if (!Array.isArray(obj.huruf_options) || obj.huruf_options.length === 0) {
        obj.huruf_options = [...DEFAULT_HURUF_OPTIONS];
      }
      if (!Array.isArray(obj.level_options) || obj.level_options.length === 0) {
        obj.level_options = [...DEFAULT_LEVEL_OPTIONS];
      }
      if (typeof obj.pdf_col_terbilang_pct !== 'number') {
        obj.pdf_col_terbilang_pct = 31;
      }
      if (typeof obj.pdf_col_capaian_pct !== 'number') {
        obj.pdf_col_capaian_pct = 26;
      }
      if (process.env.NODE_ENV === 'production') {
        obj.dapodik_use_simulator = false;
      }
      if (req.user!.role !== 'admin') {
        // Mask technical secrets from non-admin roles
        obj.dapodik_token = '';
        obj.default_password = '';
      }
      res.json(obj);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat pengaturan.' });
    }
  });

  router.put(
    '/settings',
    requireAuth,
    requireRoles('admin', 'kurikulum', 'koordinator_ekskul', 'wali_kelas'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const settings = await Setting.findOne();
        if (!settings) {
          res.status(404).json({ error: 'Pengaturan tidak ditemukan.' });
          return;
        }

        const body = req.body || {};
        const academicFields = [
          'nama_kepsek',
          'nip_kepsek',
          'nuptk_kepsek',
          'gelar_kepsek',
          'tempat_cetak',
          'titimangsa',
          'transkrip_nomor_surat',
          'transkrip_tanggal_kelulusan',
          'transkrip_tempat_cetak',
          'transkrip_tanggal_cetak',
        ] as const;

        const adminFields = [
          'nama_sekolah',
          'alamat',
          'npsn',
          'status_akreditasi',
          'kontak',
          'email_sekolah',
          'default_password',
          'dapodik_ip',
          'dapodik_port',
          'dapodik_token',
          'dapodik_use_simulator',
          'temp_cleanup_minutes',
        ] as const;

        if (req.user!.role === 'admin' || req.user!.role === 'kurikulum') {
          for (const f of academicFields) {
            if (typeof body[f] === 'string') {
              (settings as unknown as Record<string, unknown>)[f] = body[f].trim();
            }
          }

          if (body.capaian_ranges !== undefined) {
            if (!Array.isArray(body.capaian_ranges) || body.capaian_ranges.length < 2 || body.capaian_ranges.length > 8) {
              res.status(400).json({ error: 'Range predikat Capaian Kompetensi minimal 2 baris dan maksimal 8 baris.' });
              return;
            }
            const sanitizedRanges: Array<{ label: string; min: number; max: number }> = [];
            for (const item of body.capaian_ranges) {
              const label = typeof item?.label === 'string' ? item.label.trim() : '';
              const min = Number(item?.min);
              const max = Number(item?.max);
              if (!label) {
                res.status(400).json({ error: 'Semua label predikat Capaian Kompetensi wajib diisi.' });
                return;
              }
              if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max > 100 || min > max) {
                res.status(400).json({ error: `Rentang nilai predikat "${label}" harus berada antara 0–100 dengan Min <= Max.` });
                return;
              }
              sanitizedRanges.push({ label, min: Math.round(min), max: Math.round(max) });
            }
            sanitizedRanges.sort((a, b) => b.min - a.min);
            settings.capaian_ranges = sanitizedRanges;
          }

          if (body.huruf_options !== undefined) {
            if (!Array.isArray(body.huruf_options)) {
              res.status(400).json({ error: 'Daftar nilai huruf harus berupa array teks.' });
              return;
            }
            const seen = new Set<string>();
            const sanitized: string[] = [];
            for (const raw of body.huruf_options) {
              const val = String(raw ?? '').trim().replace(/[,"]/g, '');
              if (!val) continue;
              if (val.length > 40) {
                res.status(400).json({ error: `Opsi nilai huruf "${val.slice(0, 20)}..." maksimal 40 karakter.` });
                return;
              }
              const key = val.toLowerCase();
              if (!seen.has(key)) {
                seen.add(key);
                sanitized.push(val);
              }
            }
            if (sanitized.length < 1 || sanitized.length > 20) {
              res.status(400).json({ error: 'Daftar nilai huruf minimal 1 opsi dan maksimal 20 opsi.' });
              return;
            }
            settings.huruf_options = sanitized;
          }

          if (body.level_options !== undefined) {
            if (!Array.isArray(body.level_options)) {
              res.status(400).json({ error: 'Daftar nilai level harus berupa array teks.' });
              return;
            }
            const seen = new Set<string>();
            const sanitized: string[] = [];
            for (const raw of body.level_options) {
              const val = String(raw ?? '').trim().replace(/[,"]/g, '');
              if (!val) continue;
              if (val.length > 40) {
                res.status(400).json({ error: `Opsi nilai level "${val.slice(0, 20)}..." maksimal 40 karakter.` });
                return;
              }
              const key = val.toLowerCase();
              if (!seen.has(key)) {
                seen.add(key);
                sanitized.push(val);
              }
            }
            if (sanitized.length < 1 || sanitized.length > 20) {
              res.status(400).json({ error: 'Daftar nilai level minimal 1 opsi dan maksimal 20 opsi.' });
              return;
            }
            settings.level_options = sanitized;
          }

          if (body.pdf_col_terbilang_pct !== undefined || body.pdf_col_capaian_pct !== undefined) {
            const nextTerbilang =
              body.pdf_col_terbilang_pct !== undefined
                ? Math.round(Number(body.pdf_col_terbilang_pct))
                : Number(settings.pdf_col_terbilang_pct ?? 31);
            const nextCapaian =
              body.pdf_col_capaian_pct !== undefined
                ? Math.round(Number(body.pdf_col_capaian_pct))
                : Number(settings.pdf_col_capaian_pct ?? 26);

            if (
              !Number.isFinite(nextTerbilang) ||
              !Number.isFinite(nextCapaian) ||
              nextTerbilang < 10 ||
              nextTerbilang > 50 ||
              nextCapaian < 10 ||
              nextCapaian > 50
            ) {
              res.status(400).json({ error: 'Lebar kolom Terbilang dan Capaian Kompetensi masing-masing harus antara 10% hingga 50%.' });
              return;
            }
            if (nextTerbilang + nextCapaian > 69) {
              res.status(400).json({
                error: 'Total lebar kolom Terbilang + Capaian Kompetensi maksimal 69% agar kolom Mata Pelajaran minimal 15%.',
              });
              return;
            }
            settings.pdf_col_terbilang_pct = nextTerbilang;
            settings.pdf_col_capaian_pct = nextCapaian;
          }

          if (typeof body.allow_wali_kelas_input_sts === 'boolean') {
            settings.allow_wali_kelas_input_sts = body.allow_wali_kelas_input_sts;
          }
          if (typeof body.allow_wali_kelas_input_mulok === 'boolean') {
            settings.allow_wali_kelas_input_mulok = body.allow_wali_kelas_input_mulok;
          }
        }

        if (['admin', 'kurikulum', 'wali_kelas'].includes(req.user!.role)) {
          const marginFields = [
            'pdf_margin_top',
            'pdf_margin_right',
            'pdf_margin_bottom',
            'pdf_margin_left',
            'transkrip_margin_top',
            'transkrip_margin_right',
            'transkrip_margin_bottom',
            'transkrip_margin_left',
          ] as const;
          for (const mf of marginFields) {
            if (body[mf] !== undefined) {
              const num = Number(body[mf]);
              if (Number.isFinite(num)) {
                (settings as unknown as Record<string, unknown>)[mf] = Math.max(0, Math.min(40, Math.round(num)));
              }
            }
          }
        }

        if (
          (req.user!.role === 'admin' || req.user!.role === 'koordinator_ekskul') &&
          body.ekskul_input_by &&
          ['walikelas', 'pembina'].includes(body.ekskul_input_by)
        ) {
          settings.ekskul_input_by = body.ekskul_input_by;
        }

        if (req.user!.role === 'admin') {
          for (const f of adminFields) {
            if (body[f] !== undefined) {
              if (f === 'dapodik_use_simulator') {
                settings.dapodik_use_simulator =
                  process.env.NODE_ENV === 'production' ? false : Boolean(body[f]);
              } else if (f === 'temp_cleanup_minutes') {
                const mins = Number(body[f]);
                if (Number.isFinite(mins) && mins >= 5 && mins <= 1440) {
                  settings.temp_cleanup_minutes = mins;
                }
              } else if (typeof body[f] === 'string') {
                (settings as unknown as Record<string, unknown>)[f] = body[f].trim();
              }
            }
          }
        }

        await settings.save();
        res.json(settings);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.' });
      }
    }
  );

  router.post(
    '/settings/upload/:field',
    requireAuth,
    requireRoles('admin', 'kurikulum'),
    upload.single('file'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const field = req.params.field;
        if (!['logo_path', 'kop_path', 'ttd_kepsek_path'].includes(field)) {
          res.status(400).json({ error: 'Kolom unggahan tidak valid.' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'File gambar belum dipilih.' });
          return;
        }
        const settings = await Setting.findOne();
        if (!settings) {
          res.status(404).json({ error: 'Pengaturan tidak ditemukan.' });
          return;
        }
        const finalFilename =
          field === 'ttd_kepsek_path'
            ? await processSignatureTransparentPng(req.file.filename)
            : req.file.filename;
        (settings as unknown as Record<string, unknown>)[field] = finalFilename;
        await settings.save();
        res.json({ [field]: finalFilename, settings });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengunggah gambar.' });
      }
    }
  );

  // --- TEMP PDF MANAGEMENT ---
  router.get('/temp-pdf', requireAuth, requireRoles('admin'), async (_req: Request, res: Response) => {
    res.json({ files: listTempPdfFiles() });
  });

  router.post('/temp-pdf/cleanup', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
    const cleanAll = Boolean(req.body?.all);
    const settings = await Setting.findOne();
    const deleted = await cleanupOldTempPdfs(cleanAll ? 0 : settings?.temp_cleanup_minutes || 30);
    res.json({ deleted, files: listTempPdfFiles() });
  });

  // --- USERS ---
  router.get('/users', requireAuth, requireRoles('admin', 'kurikulum', 'koordinator_ekskul'), async (_req: Request, res: Response) => {
    const users = await User.find().select('-password').sort({ role: 1, nama_lengkap: 1 });
    res.json(users);
  });

  router.post('/users', requireAuth, requireRoles('admin', 'kurikulum'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const namaLengkap = typeof req.body?.nama_lengkap === 'string' ? req.body.nama_lengkap.trim() : '';
      if (!namaLengkap) {
        res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
        return;
      }

      const requestedRole = req.body?.role || 'guru';
      if (req.user!.role === 'kurikulum' && !['guru', 'wali_kelas'].includes(requestedRole)) {
        res.status(403).json({ error: 'Kurikulum hanya dapat menambahkan akun Guru atau Wali Kelas.' });
        return;
      }

      let username =
        typeof req.body?.username === 'string' && req.body.username.trim()
          ? generateUsername(req.body.username)
          : generateUsername(namaLengkap);

      const exists = await User.findOne({ username });
      if (exists) {
        username = `${username}${Math.floor(10 + Math.random() * 89)}`;
      }

      const settings = await Setting.findOne();
      const rawPass =
        typeof req.body?.password === 'string' && req.body.password.trim().length >= 6
          ? req.body.password.trim()
          : settings?.default_password || 'erapor123';

      const hash = await bcrypt.hash(rawPass, 10);
      const created = await User.create({
        username,
        password: hash,
        role: requestedRole,
        nama_lengkap: namaLengkap.toUpperCase(),
        nip: typeof req.body?.nip === 'string' ? req.body.nip.trim() : '',
        nuptk: typeof req.body?.nuptk === 'string' ? req.body.nuptk.trim() : '',
        gelar: typeof req.body?.gelar === 'string' ? req.body.gelar.trim() : '',
        is_dapodik: false,
        is_active: typeof req.body?.is_active === 'boolean' ? req.body.is_active : true,
      });

      const obj = created.toObject();
      delete (obj as Partial<typeof obj>).password;
      res.status(201).json(obj);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat akun pengguna.' });
    }
  });

  router.put('/users/:id', requireAuth, requireRoles('admin', 'kurikulum'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = await User.findById(req.params.id);
      if (!user) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }

      if (typeof req.body?.nama_lengkap === 'string' && req.body.nama_lengkap.trim()) {
        user.nama_lengkap = req.body.nama_lengkap.trim().toUpperCase();
      }
      if (typeof req.body?.nip === 'string') user.nip = req.body.nip.trim();
      if (typeof req.body?.nuptk === 'string') user.nuptk = req.body.nuptk.trim();
      if (typeof req.body?.gelar === 'string') user.gelar = req.body.gelar.trim();

      if (req.user!.role === 'admin') {
        if (typeof req.body?.username === 'string' && req.body.username.trim()) {
          const cleanUsername = generateUsername(req.body.username.trim());
          if (!cleanUsername) {
            res.status(400).json({ error: 'Username tidak valid (gunakan huruf/angka tanpa spasi).' });
            return;
          }
          if (cleanUsername !== user.username) {
            const duplicate = await User.findOne({ username: cleanUsername, _id: { $ne: user._id } });
            if (duplicate) {
              res.status(400).json({ error: `Username "${cleanUsername}" sudah digunakan oleh akun lain.` });
              return;
            }
            user.username = cleanUsername;
          }
        }
        if (typeof req.body?.password === 'string' && req.body.password.trim()) {
          const cleanPass = req.body.password.trim();
          if (cleanPass.length < 6) {
            res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
            return;
          }
          user.password = await bcrypt.hash(cleanPass, 10);
        }
        if (
          req.body?.role &&
          ['admin', 'kurikulum', 'guru', 'wali_kelas', 'koordinator_ekskul'].includes(req.body.role)
        ) {
          if (String(user._id) === String(req.user!.id) && req.body.role !== 'admin') {
            res.status(400).json({ error: 'Tidak dapat mengubah peran akun Admin yang sedang Anda gunakan.' });
            return;
          }
          user.role = req.body.role;
        }
        if (typeof req.body?.is_active === 'boolean') {
          if (String(user._id) === String(req.user!.id) && !req.body.is_active) {
            res.status(400).json({ error: 'Tidak dapat menonaktifkan akun yang sedang Anda gunakan.' });
            return;
          }
          user.is_active = req.body.is_active;
        }
      }

      await user.save();
      const obj = user.toObject();
      delete (obj as Partial<typeof obj>).password;
      res.json(obj);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memperbarui pengguna.' });
    }
  });

  router.delete('/users/:id', requireAuth, requireRoles('admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = await User.findById(req.params.id);
      if (!user) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      if (String(user._id) === String(req.user!.id)) {
        res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang Anda gunakan.' });
        return;
      }

      await Promise.all([
        ClassModel.updateMany({ wali_kelas_id: user._id }, { $set: { wali_kelas_id: null } }),
        TeacherSubject.deleteMany({ guru_id: user._id }),
        EkskulList.updateMany({ pembina_id: user._id }, { $set: { pembina_id: null } }),
      ]);

      await User.findByIdAndDelete(user._id);
      res.json({ message: `Akun ${user.username} berhasil dihapus.` });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menghapus akun pengguna.' });
    }
  });

  router.post('/users/:id/reset-password', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
    const user = await User.findById(req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    const settings = await Setting.findOne();
    const defaultPass = settings?.default_password || 'erapor123';
    user.password = await bcrypt.hash(defaultPass, 10);
    await user.save();
    res.json({ message: `Kata sandi ${user.username} berhasil direset ke kata sandi default.` });
  });

  router.post('/users/generate-from-teachers', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
    try {
      const settings = await Setting.findOne();
      const rawInput = typeof req.body?.default_password === 'string' ? req.body.default_password.trim() : '';
      const defaultPass = rawInput || settings?.default_password || 'erapor123';
      if (defaultPass.length < 6) {
        res.status(400).json({ error: 'Password default minimal 6 karakter.' });
        return;
      }
      if (settings && rawInput) {
        settings.default_password = rawInput;
        await settings.save();
      }

      const hash = await bcrypt.hash(defaultPass, 10);
      let createdCount = 0;

      // Pastikan seluruh data GTK/guru Dapodik memiliki akun
      for (const g of SIMULATED_DAPODIK_DATA.gtk) {
        const username = generateUsername(g.nama);
        if (!username) continue;
        const exists = await User.findOne({ username });
        if (!exists) {
          await User.create({
            username,
            password: hash,
            role: g.jenis_ptk?.toLowerCase().includes('kelas') ? 'wali_kelas' : 'guru',
            nama_lengkap: g.nama.toUpperCase(),
            nip: g.nip || '',
            nuptk: g.nuptk || '',
            gelar: '',
            is_dapodik: true,
            is_active: true,
          });
          createdCount++;
        }
      }

      // Sinkronkan password default ke semua akun Guru & Wali Kelas
      const syncResult = await User.updateMany(
        { role: { $in: ['guru', 'wali_kelas'] }, is_active: true },
        { $set: { password: hash } }
      );

      res.json({
        createdCount,
        syncedCount: syncResult.modifiedCount || syncResult.matchedCount || 0,
        default_password: defaultPass,
        message: `${createdCount} akun guru baru dibuat & ${syncResult.matchedCount} akun guru/wali kelas disinkronkan dengan password default.`,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal generate akun guru.' });
    }
  });

  router.post(
    '/users/:id/upload-ttd',
    requireAuth,
    requireRoles('admin', 'kurikulum', 'wali_kelas', 'guru'),
    upload.single('file'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (
          req.user!.role !== 'admin' &&
          req.user!.role !== 'kurikulum' &&
          req.user!.id !== req.params.id
        ) {
          res.status(403).json({ error: 'Tidak berhak mengubah tanda tangan akun lain.' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'File gambar belum dipilih.' });
          return;
        }
        const user = await User.findById(req.params.id);
        if (!user) {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }
        const transparentFilename = await processSignatureTransparentPng(req.file.filename);
        user.ttd_path = transparentFilename;
        await user.save();
        res.json({ ttd_path: user.ttd_path });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengunggah TTD.' });
      }
    }
  );

  // --- PERIODS ---
  router.get('/periods', requireAuth, async (_req: Request, res: Response) => {
    const periods = await Period.find().sort({ tahun_ajaran: -1, semester: 1, type: -1 });
    res.json(periods);
  });

  router.post('/periods', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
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

  router.post('/classes', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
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

  router.post('/students', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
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

  // --- DAPODIK SYNC (ADMIN ONLY) ---
  const ALL_DAPODIK_MODULES: DapodikModuleId[] = [
    'getSekolah',
    'getGtk',
    'getPesertaDidik',
    'getRombonganBelajar',
  ];

  const DAPODIK_MODULE_LABELS: Record<DapodikModuleId, string> = {
    getSekolah: 'Data Profil Sekolah',
    getGtk: 'Data Guru & Tenaga Kependidikan',
    getPesertaDidik: 'Data Anggota Murid Buku Induk',
    getRombonganBelajar: 'Data Rombongan Belajar (Kelas)',
  };

  interface DapodikJobStep {
    id: DapodikProgressUpdate['stepId'];
    label: string;
    status: 'pending' | 'running' | 'done' | 'error';
    progress: number;
    detail: string;
  }

  interface DapodikJobState {
    jobId: string;
    status: 'running' | 'done' | 'error';
    syncType: DapodikPullMode;
    steps: DapodikJobStep[];
    result?: DapodikSyncResult;
    error?: string;
    updatedAt: number;
  }

  const dapodikJobs = new Map<string, DapodikJobState>();

  const saveConnectionPayload = async (conn: unknown) => {
    if (!conn || typeof conn !== 'object') return;
    const c = conn as Record<string, unknown>;
    const settings = await Setting.findOne();
    if (!settings) return;
    if (typeof c.npsn === 'string') settings.npsn = c.npsn.trim();
    if (typeof c.dapodik_ip === 'string') settings.dapodik_ip = c.dapodik_ip.trim();
    if (typeof c.dapodik_port === 'string') settings.dapodik_port = c.dapodik_port.trim();
    if (typeof c.dapodik_token === 'string') settings.dapodik_token = c.dapodik_token.trim();
    if (typeof c.dapodik_use_simulator === 'boolean') {
      settings.dapodik_use_simulator =
        process.env.NODE_ENV === 'production' ? false : c.dapodik_use_simulator;
    }
    await settings.save();
  };

  router.post('/dapodik/sync/start', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
    try {
      const isProd = process.env.NODE_ENV === 'production';
      const forceSimulator: boolean | undefined = isProd
        ? false
        : req.body?.useSimulator === undefined
          ? undefined
          : Boolean(req.body.useSimulator);
      const syncType: DapodikPullMode = req.body?.mode === 'fresh' ? 'fresh' : 'sync';
      const requestedModulesRaw = Array.isArray(req.body?.modules)
        ? req.body.modules
        : typeof req.body?.moduleId === 'string'
          ? [req.body.moduleId]
          : ALL_DAPODIK_MODULES;
      const targetModules = requestedModulesRaw.filter((m: unknown): m is DapodikModuleId =>
        typeof m === 'string' && (ALL_DAPODIK_MODULES as string[]).includes(m)
      );
      const modulesToRun: DapodikModuleId[] =
        targetModules.length > 0 ? targetModules : ALL_DAPODIK_MODULES;

      if (forceSimulator !== true) {
        await saveConnectionPayload(req.body?.connection);
      }

      // Clean stale jobs older than 15 minutes
      const cutoff = Date.now() - 15 * 60 * 1000;
      for (const [k, v] of dapodikJobs.entries()) {
        if (v.updatedAt < cutoff) dapodikJobs.delete(k);
      }

      const jobId = `dp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const initialSteps: DapodikJobStep[] = [
        ...(syncType === 'fresh'
          ? [
              {
                id: 'clear' as const,
                label: 'Kosongkan Data Awal (Murid, Guru & Akun, Kelas, Mapel, Pembelajaran)',
                status: 'pending' as const,
                progress: 0,
                detail: 'Menunggu antrean',
              },
            ]
          : []),
        ...modulesToRun.map((m) => ({
          id: m,
          label: DAPODIK_MODULE_LABELS[m],
          status: 'pending' as const,
          progress: 0,
          detail: 'Menunggu antrean',
        })),
      ];

      const job: DapodikJobState = {
        jobId,
        status: 'running',
        syncType,
        steps: initialSteps,
        updatedAt: Date.now(),
      };
      dapodikJobs.set(jobId, job);

      void pullFromDapodik({
        forceSimulator,
        syncType,
        modules: modulesToRun,
        onProgress: (ev) => {
          const step = job.steps.find((s) => s.id === ev.stepId);
          if (step) {
            step.status = ev.status;
            if (typeof ev.progress === 'number') {
              step.progress = ev.progress;
            } else if (ev.status === 'done' || ev.status === 'error') {
              step.progress = 100;
            }
            if (ev.detail !== undefined) step.detail = ev.detail;
          }
          job.updatedAt = Date.now();
        },
      })
        .then((summary) => {
          job.status = 'done';
          job.result = summary;
          job.updatedAt = Date.now();
        })
        .catch((err) => {
          console.error('[DAPODIK ASYNC SYNC ERROR]', err);
          job.status = 'error';
          job.error = err instanceof Error ? err.message : 'Gagal menarik data dari Dapodik.';
          let hitError = false;
          for (const st of job.steps) {
            if (st.status === 'error') {
              hitError = true;
              st.progress = 100;
              continue;
            }
            if (st.status === 'running' && !hitError) {
              st.status = 'error';
              st.progress = 100;
              st.detail = job.error;
              hitError = true;
            }
          }
          if (!hitError && job.steps.length > 0) {
            job.steps[0].status = 'error';
            job.steps[0].progress = 100;
            job.steps[0].detail = job.error;
          }
          job.updatedAt = Date.now();
        });

      res.json({ jobId });
    } catch (err) {
      console.error('[DAPODIK START ERROR]', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memulai sinkronisasi Dapodik.' });
    }
  });

  router.get('/dapodik/sync/status/:jobId', requireAuth, requireRoles('admin'), (req: Request, res: Response) => {
    const job = dapodikJobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Sesi progres sinkronisasi tidak ditemukan.' });
      return;
    }
    res.json(job);
  });

  router.post('/dapodik/sync', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
    try {
      const isProd = process.env.NODE_ENV === 'production';
      const forceSimulator: boolean | undefined = isProd
        ? false
        : req.body?.useSimulator === undefined
          ? undefined
          : Boolean(req.body.useSimulator);
      const syncType: DapodikPullMode = req.body?.mode === 'fresh' ? 'fresh' : 'sync';
      if (forceSimulator !== true) {
        await saveConnectionPayload(req.body?.connection);
      }
      const summary = await pullFromDapodik({ forceSimulator, syncType });
      res.json(summary);
    } catch (err) {
      console.error('[DAPODIK SYNC ERROR]', err);
      res.status(502).json({ error: err instanceof Error ? err.message : 'Gagal menarik data dari Dapodik.' });
    }
  });

  // --- SUBJECTS & MAPPING RAPOR ---
  router.get('/subjects', requireAuth, async (_req: Request, res: Response) => {
    const subjects = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
    res.json(subjects);
  });

  router.post('/subjects', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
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

  router.put('/subjects/mapping/bulk', requireAuth, requireRoles('kurikulum', 'admin'), async (req: Request, res: Response) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    for (const item of items) {
      if (!item?._id) continue;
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
    if (req.query.mine === 'true' || req.user!.role === 'guru' || req.user!.role === 'wali_kelas') {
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

  // --- EKSKUL & KOORDINATOR EKSKUL ---
  router.get('/ekskul-list', requireAuth, async (_req: Request, res: Response) => {
    const list = await EkskulList.find({ is_active: true })
      .populate('pembina_id', 'nama_lengkap gelar username')
      .sort({ nama_ekskul: 1 });
    res.json(list);
  });

  router.post(
    '/ekskul-list',
    requireAuth,
    requireRoles('kurikulum', 'admin', 'koordinator_ekskul'),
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

  router.get('/ekskul/dashboard', requireAuth, async (_req: Request, res: Response) => {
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

  router.get('/ekskul/grades', requireAuth, async (req: Request, res: Response) => {
    const period_id = String(req.query.period_id || '');
    const nama_ekskul = String(req.query.nama_ekskul || '');
    const kelas_id = String(req.query.kelas_id || '');
    if (!period_id || !nama_ekskul) {
      res.status(400).json({ error: 'Parameter period_id dan nama_ekskul wajib diisi.' });
      return;
    }
    const studentFilter: Record<string, unknown> = { is_active: true };
    if (kelas_id) studentFilter.kelas_id = kelas_id;

    const students = await Student.find(studentFilter).populate('kelas_id', 'nama_kelas').sort({ nama: 1 });
    const entries = await Extracurricular.find({
      period_id,
      nama_ekskul,
      student_id: { $in: students.map((s) => s._id) },
    });
    res.json({ students, entries });
  });

  router.post(
    '/ekskul/grades/bulk',
    requireAuth,
    requireRoles('koordinator_ekskul', 'admin', 'kurikulum'),
    async (req: Request, res: Response) => {
      const { period_id, nama_ekskul, items } = req.body || {};
      if (!period_id || !nama_ekskul || !Array.isArray(items)) {
        res.status(400).json({ error: 'Data penilaian ekskul tidak lengkap.' });
        return;
      }
      let saved = 0;
      for (const item of items) {
        if (!item?.student_id) continue;
        if (!item.ikut) {
          await Extracurricular.deleteMany({ student_id: item.student_id, period_id, nama_ekskul });
          continue;
        }
        const rawKet = typeof item.keterangan === 'string' ? item.keterangan.trim() : '';
        const predNilai = typeof item.nilai === 'string' && item.nilai.trim() ? item.nilai.trim().toUpperCase() : 'B';
        const finalKet = trimTextMax(rawKet || ekskulPredicateLabel(predNilai), 120);
        await Extracurricular.findOneAndUpdate(
          { student_id: item.student_id, period_id, nama_ekskul },
          {
            student_id: item.student_id,
            period_id,
            nama_ekskul,
            nilai: predNilai,
            keterangan: finalKet,
          },
          { upsert: true, new: true }
        );
        saved++;
      }
      res.json({ message: `${saved} data nilai ekstrakurikuler disimpan.` });
    }
  );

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

      if (req.user!.role === 'guru' || req.user!.role === 'wali_kelas') {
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

      let canEditWeights = req.user!.role === 'admin' || req.user!.role === 'kurikulum';
      if (req.user!.role === 'guru' || req.user!.role === 'wali_kelas') {
        if (req.user!.role === 'wali_kelas' && !waliAllowed) {
          res.status(403).json({
            error: `Kurikulum sedang menonaktifkan izin input nilai ${isMulok ? 'Mulok' : 'STS'} untuk akun Wali Kelas.`,
          });
          return;
        }
        const isHomeroomClass = req.user!.homeroomClassIds.includes(String(kelas_id));
        const assigned = await TeacherSubject.findOne({
          guru_id: req.user!.id,
          mapel_id: subject_id,
          kelas_id,
        });
        canEditWeights = Boolean(assigned);
        if (!assigned && !(isHomeroomClass && waliAllowed)) {
          res.status(403).json({ error: 'Anda hanya dapat menginput nilai untuk mapel yang ditugaskan atau kelas perwalian Anda (jika diizinkan Kurikulum).' });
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

    const students = await Student.find({ kelas_id, is_active: true }).sort({ nama: 1 });
    const studentIds = students.map((s) => s._id);

    const [subjects, grades, attendances, extracurriculars, notes, subSubjectWeights, classAssignments] =
      await Promise.all([
        Subject.find({ is_active: true }).sort({ kelompok: 1, urutan: 1, nama_mapel: 1 }),
        Grade.find({ period_id, student_id: { $in: studentIds } }),
        Attendance.find({ period_id, student_id: { $in: studentIds } }),
        Extracurricular.find({ period_id, student_id: { $in: studentIds } }),
        HomeroomNote.find({ period_id, student_id: { $in: studentIds } }),
        SubSubjectWeight.find({ period_id, kelas_id }),
        TeacherSubject.find({ kelas_id }).select('mapel_id'),
      ]);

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

  router.post('/homeroom/attendance/bulk', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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

  router.post('/homeroom/notes/bulk', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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

  router.post('/homeroom/ai-note-suggest', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, student_id } = req.body || {};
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

      const [student, grades, att, ekskuls] = await Promise.all([
        Student.findById(student_id),
        Grade.find({ period_id, student_id }).populate('subject_id', 'nama_mapel kkm format_nilai'),
        Attendance.findOne({ period_id, student_id }),
        Extracurricular.find({ period_id, student_id }),
      ]);

      if (!student) {
        res.status(404).json({ error: 'Murid tidak ditemukan.' });
        return;
      }

      const nilaiSummary = grades
        .map((g) => {
          const s = g.subject_id as unknown as { nama_mapel?: string } | null;
          const val = g.nilai_angka !== null && g.nilai_angka !== undefined ? g.nilai_angka : g.nilai_huruf || '-';
          return `${s?.nama_mapel || 'Mapel'}: ${val}`;
        })
        .slice(0, 14)
        .join(', ');

      const ekskulSummary =
        ekskuls.length > 0
          ? ekskuls.map((e) => `${e.nama_ekskul} (${e.nilai || 'B'})`).join(', ')
          : 'Belum mengikuti ekskul';

      const attSummary = `Sakit ${att?.sakit ?? 0} hari, Izin ${att?.izin ?? 0} hari, Tanpa Keterangan ${att?.tanpa_keterangan ?? 0} hari`;

      const prompt = `Buatkan satu catatan wali kelas rapor yang hangat, konstruktif, dan memotivasi untuk murid bernama ${student.nama}.
Data Akademik: ${nilaiSummary || 'Belum ada nilai masuk'}
Data Ekstrakurikuler: ${ekskulSummary}
Data Kehadiran: ${attSummary}
Aturan WAJIB: Gabungkan apresiasi capaian akademik/ekskul, perhatian terhadap kehadiran (jika ada ketidakhadiran), serta berikan saran atau motivasi belajar yang membangun. Panjang tulisan WAJIB maksimal 300 karakter termasuk spasi, tanpa tanda kutip dan tanpa format poin.`;

      const suggestion = await runGeminiWithRetry('homeroom-single', async (ai) => {
        const interaction = await ai.interactions.create({
          model: GEMINI_TEXT_MODEL,
          input: prompt,
          system_instruction:
            'Anda adalah wali kelas sekolah Indonesia yang menulis catatan rapor personal, santun, dan memotivasi. Jawaban WAJIB paling banyak 300 karakter.',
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

      res.json({ suggestion });
    } catch (err) {
      const { status, message } = getGeminiHttpError(err, 'Gagal menyusun saran catatan wali kelas.');
      res.status(status).json({ error: message });
    }
  });

  router.post('/homeroom/ai-note-suggest-bulk', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id } = req.body || {};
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

      const students = await Student.find({ kelas_id, is_active: true }).sort({ nama: 1 });
      if (students.length === 0) {
        res.json({ suggestions: {} });
        return;
      }

      const studentIds = students.map((s) => s._id);
      const [grades, attendances, ekskuls] = await Promise.all([
        Grade.find({ period_id, student_id: { $in: studentIds } }).populate('subject_id', 'nama_mapel'),
        Attendance.find({ period_id, student_id: { $in: studentIds } }),
        Extracurricular.find({ period_id, student_id: { $in: studentIds } }),
      ]);

      const gradesByStudent = new Map<string, string[]>();
      for (const g of grades) {
        const sid = String(g.student_id);
        const s = g.subject_id as unknown as { nama_mapel?: string } | null;
        const val = g.nilai_angka !== null && g.nilai_angka !== undefined ? g.nilai_angka : g.nilai_huruf || '';
        if (!val && val !== 0) continue;
        const list = gradesByStudent.get(sid) || [];
        if (list.length < 8) {
          list.push(`${s?.nama_mapel || 'Mapel'}:${val}`);
          gradesByStudent.set(sid, list);
        }
      }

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

      const chunkSize = 8;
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
          return {
            student_id: sid,
            nama: st.nama,
            nilai: (gradesByStudent.get(sid) || []).join(', ') || 'Belum ada nilai',
            ekskul: (ekskulByStudent.get(sid) || []).join(', ') || 'Belum ada',
            absen: stAtt ? `S${stAtt.sakit} I${stAtt.izin} A${stAtt.alpha}` : 'S0 I0 A0',
          };
        });

        const prompt = `Buatkan catatan wali kelas rapor yang hangat, konstruktif, dan memotivasi untuk setiap murid berikut:
${JSON.stringify(studentPayloads)}

Aturan WAJIB:
- Gabungkan apresiasi capaian akademik/ekskul, perhatian kehadiran, dan motivasi belajar personal.
- Panjang tiap catatan MAKSIMAL 300 karakter termasuk spasi, tanpa tanda kutip atau bullet.
- Gunakan student_id yang persis sama dengan input. Kembalikan JSON array [{ student_id, catatan }].`;

        return runGeminiWithRetry(`homeroom-bulk-${chunkIdx + 1}`, async (ai) => {
          const interaction = await ai.interactions.create({
            model: GEMINI_TEXT_MODEL,
            input: prompt,
            system_instruction:
              'Anda adalah wali kelas sekolah Indonesia. Kembalikan JSON array [{student_id, catatan}] dengan catatan paling banyak 300 karakter termasuk spasi.',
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

      res.json({ suggestions });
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
    if (
      settings?.ekskul_input_by === 'pembina' &&
      req.user!.role !== 'admin' &&
      req.user!.role !== 'kurikulum'
    ) {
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
    if (
      settings?.ekskul_input_by === 'pembina' &&
      req.user!.role !== 'admin' &&
      req.user!.role !== 'kurikulum'
    ) {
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
      if (
        settings?.ekskul_input_by === 'pembina' &&
        req.user!.role !== 'admin' &&
        req.user!.role !== 'kurikulum'
      ) {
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
  router.get('/grades/excel-template', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
      if (req.user!.role === 'guru' || req.user!.role === 'wali_kelas') {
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
        hurufOptions: settings?.huruf_options,
        levelOptions: settings?.level_options,
      });

      const safeMapel = subject.nama_mapel.replace(/[^a-zA-Z0-9_-]/g, '_');
      const scopeSuffix =
        kelas_id_filter && targetClasses.length === 1
          ? `_${targetClasses[0].nama_kelas.replace(/[^a-zA-Z0-9_-]/g, '_')}`
          : '_Massal';
      const filename = `Template_Nilai_${safeMapel}${scopeSuffix}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat template Excel nilai.' });
    }
  });

  router.post(
    '/grades/excel-import',
    requireAuth,
    uploadExcel.single('file'),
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

        if (req.user!.role === 'wali_kelas' && !waliAllowed) {
          res.status(403).json({
            error: `Kurikulum sedang menonaktifkan izin import nilai ${isMulok ? 'Mulok' : 'STS'} untuk akun Wali Kelas.`,
          });
          return;
        }

        const allClasses = await ClassModel.find({ is_active: true });
        let allowedClassIds: Set<string> | null = null;
        if (req.user!.role === 'guru' || req.user!.role === 'wali_kelas') {
          const myAssigns = await TeacherSubject.find({ guru_id: req.user!.id, mapel_id: subject_id });
          allowedClassIds = new Set(myAssigns.map((a) => String(a.kelas_id)));
          if (waliAllowed) {
            for (const hcid of req.user!.homeroomClassIds) {
              allowedClassIds.add(String(hcid));
            }
          }
          if (allowedClassIds.size === 0) {
            res.status(403).json({ error: 'Anda tidak terdaftar sebagai pengampu mata pelajaran ini.' });
            return;
          }
        }

        const wb = readWorkbookSafe(req.file.buffer);
        let importedCount = 0;
        const classesProcessed: string[] = [];
        const skippedSheets: string[] = [];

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
          const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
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

        res.json({
          importedCount,
          classesProcessed,
          skippedSheets,
          message: `Berhasil mengimpor ${importedCount} entri nilai pada ${classesProcessed.join(', ')}.${
            skippedSheets.length > 0 ? ` Sheet dilewati: ${skippedSheets.join('; ')}` : ''
          }`,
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

        const wb = readWorkbookSafe(req.file.buffer);
        const firstSheet = wb.SheetNames.find((n) => normalizeSheetCompare(n) !== 'petunjuk pengisian') || wb.SheetNames[0];
        if (!firstSheet) {
          res.status(400).json({ error: 'File Excel tidak memiliki sheet.' });
          return;
        }
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], { defval: '' });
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

  router.get('/ekskul/excel-template', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const period_id = String(req.query.period_id || '');
      const nama_ekskul = String(req.query.nama_ekskul || '').trim();
      const kelas_id = String(req.query.kelas_id || '').trim();
      if (!period_id) {
        res.status(400).json({ error: 'Parameter period_id wajib diisi.' });
        return;
      }

      if (req.user!.role === 'wali_kelas' && (!kelas_id || !canManageHomeroomClass(req.user, kelas_id))) {
        res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
        return;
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
        const isAllowedCoordinator = ['admin', 'kurikulum', 'koordinator_ekskul'].includes(req.user!.role);
        const isAllowedHomeroom =
          Boolean(kelas_id) &&
          canManageHomeroomClass(req.user, kelas_id) &&
          (settings?.ekskul_input_by || 'walikelas') === 'walikelas';

        if (!isAllowedCoordinator && !isAllowedHomeroom) {
          res.status(403).json({
            error: 'Anda tidak memiliki izin mengimpor nilai ekstrakurikuler pada mode penilai saat ini.',
          });
          return;
        }

        const wb = readWorkbookSafe(req.file.buffer);
        const firstSheet = wb.SheetNames.find((n) => normalizeSheetCompare(n) !== 'petunjuk pengisian') || wb.SheetNames[0];
        if (!firstSheet) {
          res.status(400).json({ error: 'File Excel tidak memiliki sheet.' });
          return;
        }
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], { defval: '' });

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
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const kelas_id = String(req.body?.kelas_id || '');
        if (!kelas_id || !req.file) {
          res.status(400).json({ error: 'File Leger eRapor resmi (.xlsx/.xls) dan kelas_id wajib disediakan.' });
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
        const parsed = parseOfficialEraporLeger(req.file.buffer, students, kelas?.nama_kelas);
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
        schoolName: settings?.nama_sekolah || 'SMP IBNU AQIL',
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
        schoolName: settings?.nama_sekolah || 'SMP IBNU AQIL',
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

  // --- ADMIN BACKUP & RESTORE DB ---
  router.get('/admin/backup', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
    try {
      const scopeRaw = String(req.query.scope || 'full');
      const scope = ['full', 'semester', 'period'].includes(scopeRaw) ? scopeRaw : 'full';

      const [
        settings,
        users,
        periods,
        classes,
        students,
        subjects,
        teacherSubjects,
        ekskulLists,
        ekskulGradeDescs,
      ] = await Promise.all([
        Setting.find().lean(),
        User.find().lean(),
        Period.find().lean(),
        ClassModel.find().lean(),
        Student.find().lean(),
        Subject.find().lean(),
        TeacherSubject.find().lean(),
        EkskulList.find().lean(),
        EkskulGradeDesc.find().lean(),
      ]);

      let targetPeriods = periods;
      let periodFilter: Record<string, unknown> = {};

      if (scope === 'semester' || scope === 'period') {
        const activePeriod = periods.find((p) => p.is_active) || periods[0];
        if (!activePeriod) {
          res.status(400).json({ error: 'Belum ada periode Tahun Ajaran aktif untuk di-backup.' });
          return;
        }
        if (scope === 'semester') {
          targetPeriods = periods.filter(
            (p) => p.tahun_ajaran === activePeriod.tahun_ajaran && p.semester === activePeriod.semester
          );
        } else {
          targetPeriods = [activePeriod];
        }
        periodFilter = { period_id: { $in: targetPeriods.map((p) => p._id) } };
      }

      const [grades, attendances, extracurriculars, homeroomNotes] = await Promise.all([
        Grade.find(periodFilter).lean(),
        Attendance.find(periodFilter).lean(),
        Extracurricular.find(periodFilter).lean(),
        HomeroomNote.find(periodFilter).lean(),
      ]);

      const activePeriodMeta = periods.find((p) => p.is_active);
      const payload = {
        app: 'e-Rapor STS & Mulok SMP Ibnu Aqil',
        version: 1,
        scope,
        createdAt: new Date().toISOString(),
        activePeriodMeta: activePeriodMeta
          ? {
              tahun_ajaran: activePeriodMeta.tahun_ajaran,
              semester: activePeriodMeta.semester,
              type: activePeriodMeta.type,
            }
          : null,
        collections: {
          settings,
          users,
          periods: targetPeriods,
          classes,
          students,
          subjects,
          teacherSubjects,
          ekskulLists,
          ekskulGradeDescs,
          grades,
          attendances,
          extracurriculars,
          homeroomNotes,
        },
      };

      const dateTag = new Date().toISOString().slice(0, 10);
      const filename = `backup_erapor_${scope}_${dateTag}.json`;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(JSON.stringify(payload, null, 2));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat backup database.' });
    }
  });

  router.post(
    '/admin/restore',
    requireAuth,
    requireRoles('admin'),
    uploadBackup.single('file'),
    async (req: Request, res: Response) => {
      try {
        let parsedRaw: unknown = req.body;
        if (req.file) {
          parsedRaw = JSON.parse(req.file.buffer.toString('utf8'));
        }
        const safePayload = sanitizePlainValue(parsedRaw) as {
          scope?: string;
          collections?: Record<string, unknown[]>;
        };

        if (!safePayload || typeof safePayload !== 'object' || !safePayload.collections) {
          res.status(400).json({ error: 'Format file backup JSON tidak valid.' });
          return;
        }

        const scope = ['full', 'semester', 'period'].includes(String(safePayload.scope || ''))
          ? String(safePayload.scope)
          : 'full';
        const cols = safePayload.collections;
        const asArr = (name: string) => (Array.isArray(cols[name]) ? cols[name] : []);

        const masterPairs: Array<[string, typeof Setting]> = [
          ['settings', Setting],
          ['users', User],
          ['classes', ClassModel],
          ['students', Student],
          ['subjects', Subject],
          ['teacherSubjects', TeacherSubject],
          ['ekskulLists', EkskulList],
          ['ekskulGradeDescs', EkskulGradeDesc],
        ];

        const restoredCounts: Record<string, number> = {};

        if (scope === 'full') {
          for (const [key, Model] of masterPairs) {
            const arr = asArr(key);
            await Model.deleteMany({});
            if (arr.length > 0) await Model.insertMany(arr);
            restoredCounts[key] = arr.length;
          }

          const fullAcademicPairs: Array<[string, typeof Grade]> = [
            ['periods', Period],
            ['grades', Grade],
            ['attendances', Attendance],
            ['extracurriculars', Extracurricular],
            ['homeroomNotes', HomeroomNote],
          ];
          for (const [key, Model] of fullAcademicPairs) {
            const arr = asArr(key);
            await Model.deleteMany({});
            if (arr.length > 0) await Model.insertMany(arr);
            restoredCounts[key] = arr.length;
          }
        } else {
          // Restore semester or period backup: update/upsert master collections if present, replace matching periods & academic rows
          for (const [key, Model] of masterPairs) {
            const arr = asArr(key);
            if (arr.length === 0) continue;
            for (const doc of arr) {
              const rec = doc as Record<string, unknown>;
              if (rec._id) {
                await Model.findByIdAndUpdate(rec._id, rec, { upsert: true });
              }
            }
            restoredCounts[key] = arr.length;
          }

          const backupPeriods = asArr('periods') as Array<Record<string, unknown>>;
          const targetPeriodIds = backupPeriods.map((p) => p._id).filter(Boolean);
          if (targetPeriodIds.length > 0) {
            await Period.deleteMany({ _id: { $in: targetPeriodIds } });
            await Period.insertMany(backupPeriods);
            restoredCounts.periods = backupPeriods.length;

            const academicPairs: Array<[string, typeof Grade]> = [
              ['grades', Grade],
              ['attendances', Attendance],
              ['extracurriculars', Extracurricular],
              ['homeroomNotes', HomeroomNote],
            ];
            for (const [key, Model] of academicPairs) {
              const arr = asArr(key);
              await Model.deleteMany({ period_id: { $in: targetPeriodIds } });
              if (arr.length > 0) await Model.insertMany(arr);
              restoredCounts[key] = arr.length;
            }
          }
        }

        // Ensure at least one period remains active
        const hasActivePeriod = await Period.exists({ is_active: true });
        if (!hasActivePeriod) {
          const firstPeriod = await Period.findOne();
          if (firstPeriod) {
            firstPeriod.is_active = true;
            await firstPeriod.save();
          }
        }

        res.json({
          scope,
          restoredCounts,
          message: `Restore database (${scope}) berhasil diterapkan.`,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal me-restore database.' });
      }
    }
  );

  // --- KOSONGKAN DATA PER KATEGORI / PERIODE & RESET AWAL (KHUSUS ADMIN) ---
  router.post('/admin/data/clear-category', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
    try {
      const confirmText = typeof req.body?.confirmText === 'string' ? req.body.confirmText.trim().toUpperCase() : '';
      if (confirmText !== 'KOSONGKAN') {
        res.status(400).json({ error: 'Konfirmasi tidak sesuai. Ketik persis KOSONGKAN untuk melanjutkan.' });
        return;
      }

      const rawCategories = Array.isArray(req.body?.categories) ? req.body.categories : [];
      const allowedCategories = ['grades_sts', 'grades_mulok', 'attendances', 'homeroom_notes', 'extracurriculars'];
      const categories = rawCategories.filter((c: unknown): c is string => typeof c === 'string' && allowedCategories.includes(c));
      if (categories.length === 0) {
        res.status(400).json({ error: 'Pilih minimal 1 kategori data yang akan dikosongkan.' });
        return;
      }

      const scope = ['active_period', 'specific_period', 'all_periods'].includes(req.body?.scope)
        ? String(req.body.scope)
        : 'active_period';
      const periodId = typeof req.body?.periodId === 'string' ? req.body.periodId.trim() : '';

      let targetPeriodFilter: Record<string, unknown> = {};
      let scopeLabel = 'Semua Periode';
      if (scope === 'active_period') {
        const active = await Period.findOne({ is_active: true });
        if (!active) {
          res.status(400).json({ error: 'Tidak ada periode aktif yang ditemukan.' });
          return;
        }
        targetPeriodFilter = { period_id: active._id };
        scopeLabel = `Periode Aktif (${active.type} ${active.semester} ${active.tahun_ajaran})`;
      } else if (scope === 'specific_period') {
        if (!periodId || !mongoose.Types.ObjectId.isValid(periodId)) {
          res.status(400).json({ error: 'Pilih periode rapor tujuan dengan benar.' });
          return;
        }
        const chosen = await Period.findById(periodId);
        if (!chosen) {
          res.status(404).json({ error: 'Periode rapor tujuan tidak ditemukan.' });
          return;
        }
        targetPeriodFilter = { period_id: chosen._id };
        scopeLabel = `Periode ${chosen.type} ${chosen.semester} ${chosen.tahun_ajaran}`;
      }

      const deletedCounts: Record<string, number> = {};

      if (categories.includes('grades_sts')) {
        const nonMulokSubjects = await Subject.find({ is_mulok: { $ne: true }, kelompok: { $ne: 'Mulok' } }).select('_id');
        const ids = nonMulokSubjects.map((s) => s._id);
        const del = await Grade.deleteMany({ ...targetPeriodFilter, subject_id: { $in: ids } });
        deletedCounts['Nilai STS'] = del.deletedCount || 0;
      }
      if (categories.includes('grades_mulok')) {
        const mulokSubjects = await Subject.find({ $or: [{ is_mulok: true }, { kelompok: 'Mulok' }] }).select('_id');
        const ids = mulokSubjects.map((s) => s._id);
        const del = await Grade.deleteMany({ ...targetPeriodFilter, subject_id: { $in: ids } });
        deletedCounts['Nilai Mulok'] = del.deletedCount || 0;
      }
      if (categories.includes('attendances')) {
        const del = await Attendance.deleteMany(targetPeriodFilter);
        deletedCounts['Kehadiran Murid'] = del.deletedCount || 0;
      }
      if (categories.includes('homeroom_notes')) {
        const del = await HomeroomNote.deleteMany(targetPeriodFilter);
        deletedCounts['Catatan Wali Kelas'] = del.deletedCount || 0;
      }
      if (categories.includes('extracurriculars')) {
        const del = await Extracurricular.deleteMany(targetPeriodFilter);
        deletedCounts['Nilai Ekstrakurikuler'] = del.deletedCount || 0;
      }

      res.json({
        message: `Berhasil mengosongkan ${Object.keys(deletedCounts).length} kategori data pada ${scopeLabel}.`,
        scopeLabel,
        deletedCounts,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengosongkan data kategori.' });
    }
  });

  // --- PDF PREVIEW & GENERATION ---
  // Catatan file PDF per siswa per (periodId:classId:templateType:studentId)
  const generatedStudentReports = new Map<
    string,
    { fileId: string; filename: string; createdAt: string }
  >();

  router.post('/admin/data/factory-reset', requireAuth, requireRoles('admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const confirmText = typeof req.body?.confirmText === 'string' ? req.body.confirmText.trim().toUpperCase() : '';
      if (confirmText !== 'RESET SEMUA') {
        res.status(400).json({ error: 'Konfirmasi tidak sesuai. Ketik persis RESET SEMUA untuk melanjutkan.' });
        return;
      }

      const keepDapodikSettings = req.body?.keepDapodikSettings !== false;
      const keepSchoolAssets = req.body?.keepSchoolAssets !== false;
      const keepLoginLogs = Boolean(req.body?.keepLoginLogs);

      const deletedCounts: Record<string, number> = {};
      deletedCounts['Nilai'] = (await Grade.deleteMany({})).deletedCount || 0;
      deletedCounts['Bobot Sub-Mapel'] = (await SubSubjectWeight.deleteMany({})).deletedCount || 0;
      deletedCounts['Kehadiran'] = (await Attendance.deleteMany({})).deletedCount || 0;
      deletedCounts['Catatan Wali Kelas'] = (await HomeroomNote.deleteMany({})).deletedCount || 0;
      deletedCounts['Nilai Ekskul'] = (await Extracurricular.deleteMany({})).deletedCount || 0;
      deletedCounts['Master Ekskul'] = (await EkskulList.deleteMany({})).deletedCount || 0;
      deletedCounts['Template Ekskul'] = (await EkskulGradeDesc.deleteMany({})).deletedCount || 0;
      deletedCounts['Pembelajaran'] = (await TeacherSubject.deleteMany({})).deletedCount || 0;
      deletedCounts['Mata Pelajaran'] = (await Subject.deleteMany({})).deletedCount || 0;
      deletedCounts['Murid'] = (await Student.deleteMany({})).deletedCount || 0;
      deletedCounts['Kelas'] = (await ClassModel.deleteMany({})).deletedCount || 0;
      deletedCounts['Periode Rapor'] = (await Period.deleteMany({})).deletedCount || 0;

      // Selalu pertahankan akun Admin yang sedang login agar tidak terkunci keluar
      const delUsers = await User.deleteMany({ _id: { $ne: req.user!.id } });
      deletedCounts['Akun Lain'] = delUsers.deletedCount || 0;

      if (!keepLoginLogs) {
        deletedCounts['Log Login'] = (await LoginLog.deleteMany({})).deletedCount || 0;
      }

      const existingSetting = await Setting.findOne();
      if (existingSetting) {
        if (!keepDapodikSettings) {
          existingSetting.dapodik_ip = '';
          existingSetting.dapodik_port = '5774';
          existingSetting.dapodik_token = '';
          existingSetting.dapodik_use_simulator = process.env.NODE_ENV !== 'production';
        }
        if (!keepSchoolAssets) {
          existingSetting.logo_path = '';
          existingSetting.kop_path = '';
          existingSetting.ttd_kepsek_path = '';
        }
        await existingSetting.save();
      }

      generatedStudentReports.clear();

      res.json({
        message: 'Database berhasil direset ke kondisi awal. Akun Admin Anda saat ini tetap dipertahankan.',
        deletedCounts,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mereset seluruh database.' });
    }
  });

  router.post('/pdf/preview', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, student_id, template_type, margins } = req.body || {};
      if (!period_id || !kelas_id || !['STS', 'MULOK'].includes(template_type)) {
        res.status(400).json({ error: 'Parameter pratinjau rapor tidak valid.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: 'Anda tidak memiliki izin mencetak rapor untuk kelas ini.' });
        return;
      }
      const { html, filename } = await buildReportHtml({
        periodId: period_id,
        classId: kelas_id,
        studentId: student_id || undefined,
        templateType: template_type,
        margins,
      });
      res.json({ html, filename });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat pratinjau rapor.' });
    }
  });

  router.get('/pdf/class-files', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const period_id = String(req.query.period_id || '');
    const kelas_id = String(req.query.kelas_id || '');
    const template_type = String(req.query.template_type || 'STS');
    if (!period_id || !kelas_id) {
      res.status(400).json({ error: 'Parameter period_id dan kelas_id wajib diisi.' });
      return;
    }
    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: 'Akses ditolak untuk kelas ini.' });
      return;
    }

    const students = await Student.find({ kelas_id, is_active: true }).select('_id');
    const files: Record<string, { fileId: string; filename: string; createdAt: string }> = {};
    for (const st of students) {
      const key = `${period_id}:${kelas_id}:${template_type}:${String(st._id)}`;
      const entry = generatedStudentReports.get(key);
      if (entry) {
        const target = safeResolveInside(TEMP_PDF_DIR, entry.fileId);
        if (target && fs.existsSync(target)) {
          files[String(st._id)] = entry;
        } else {
          generatedStudentReports.delete(key);
        }
      }
    }
    res.json({ files });
  });

  router.post('/pdf/generate-class-files', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, template_type, margins } = req.body || {};
      if (!period_id || !kelas_id || !['STS', 'MULOK'].includes(template_type)) {
        res.status(400).json({ error: 'Parameter generate rapor kelas tidak valid.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: 'Anda tidak memiliki izin mencetak rapor untuk kelas ini.' });
        return;
      }

      const generated = await generateClassPerStudentPdfFiles({
        periodId: period_id,
        classId: kelas_id,
        templateType: template_type,
        margins,
      });

      const files: Record<string, { fileId: string; filename: string; createdAt: string }> = {};
      const nowIso = new Date().toISOString();
      for (const item of generated) {
        const key = `${period_id}:${kelas_id}:${template_type}:${item.studentId}`;
        const entry = { fileId: item.fileId, filename: item.filename, createdAt: nowIso };
        generatedStudentReports.set(key, entry);
        files[item.studentId] = entry;
      }
      res.json({ count: generated.length, files });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat file PDF per murid.' });
    }
  });

  router.post('/pdf/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, student_id, template_type, margins } = req.body || {};
      if (!period_id || !kelas_id || !['STS', 'MULOK'].includes(template_type)) {
        res.status(400).json({ error: 'Parameter cetak PDF tidak valid.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: 'Anda tidak memiliki izin mencetak rapor untuk kelas ini.' });
        return;
      }
      const { fileId, filename } = await generatePdfFile({
        periodId: period_id,
        classId: kelas_id,
        studentId: student_id || undefined,
        templateType: template_type,
        margins,
      });
      if (student_id) {
        const key = `${period_id}:${kelas_id}:${template_type}:${String(student_id)}`;
        generatedStudentReports.set(key, {
          fileId,
          filename,
          createdAt: new Date().toISOString(),
        });
      }
      res.json({ fileId, filename });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat file PDF.' });
    }
  });

  router.get('/pdf/download/:fileId', requireAuth, async (req: Request, res: Response) => {
    try {
      const cleanFileId = path.basename(req.params.fileId);
      if (!/^rapor_\d+_[a-z0-9]+\.pdf$/i.test(cleanFileId)) {
        res.status(400).json({ error: 'Nama file PDF tidak valid.' });
        return;
      }
      const targetPath = safeResolveInside(TEMP_PDF_DIR, cleanFileId);
      if (!targetPath || !fs.existsSync(targetPath)) {
        res.status(404).json({ error: 'File PDF sudah kedaluwarsa atau telah dihapus.' });
        return;
      }

      const downloadName =
        typeof req.query.name === 'string' && req.query.name.trim()
          ? path.basename(req.query.name.trim()).replace(/[^a-zA-Z0-9._-]/g, '_')
          : cleanFileId;

      const pdfBuffer = await fs.promises.readFile(targetPath);
      if (req.query.keep !== '1') {
        fs.unlink(targetPath, () => {});
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).end(pdfBuffer);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mengunduh PDF.' });
      }
    }
  });

  // --- TRANSKRIP NILAI (KHUSUS KELAS 9 — AKTIF SAAT ASAS, SEMUA ROLE) ---
  let ensureTranskripPromise: Promise<void> | null = null;
  let transkripDedupedOnce = false;

  async function deduplicateTranskripSubjects(): Promise<{ removedSubjects: number; movedGrades: number; removedGrades: number }> {
    const allDocs = await TranskripSubject.find().sort({ urutan: 1, createdAt: 1, _id: 1 });
    const groups = new Map<string, typeof allDocs>();
    for (const doc of allDocs) {
      const key = String(doc.nama_mapel || '').trim().toLowerCase();
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(doc);
    }

    const dupGroups = Array.from(groups.values()).filter((g) => g.length > 1);
    if (dupGroups.length === 0) {
      return { removedSubjects: 0, movedGrades: 0, removedGrades: 0 };
    }

    const gradeCountsRaw = await TranskripSemesterGrade.aggregate<{ _id: mongoose.Types.ObjectId; cnt: number }>([
      { $group: { _id: '$transkrip_subject_id', cnt: { $sum: 1 } } },
    ]);
    const gradeCountMap = new Map<string, number>();
    for (const row of gradeCountsRaw) {
      gradeCountMap.set(String(row._id), row.cnt);
    }

    let removedSubjects = 0;
    let movedGrades = 0;
    let removedGrades = 0;

    for (const group of dupGroups) {
      // Pilih dokumen utama: paling banyak nilai terkait, lalu mapping sumber terbanyak, lalu alias terbanyak, lalu paling lama
      const sorted = [...group].sort((a, b) => {
        const ga = gradeCountMap.get(String(a._id)) || 0;
        const gb = gradeCountMap.get(String(b._id)) || 0;
        if (ga !== gb) return gb - ga;
        const sa = Array.isArray(a.source_subject_ids) ? a.source_subject_ids.length : 0;
        const sb = Array.isArray(b.source_subject_ids) ? b.source_subject_ids.length : 0;
        if (sa !== sb) return sb - sa;
        const aa = Array.isArray(a.aliases) ? a.aliases.length : 0;
        const ab = Array.isArray(b.aliases) ? b.aliases.length : 0;
        if (aa !== ab) return ab - aa;
        return String(a._id).localeCompare(String(b._id));
      });

      const keeper = sorted[0];
      const duplicates = sorted.slice(1);

      const aliasSet = new Map<string, string>();
      for (const al of keeper.aliases || []) {
        const t = String(al || '').trim();
        if (t && !aliasSet.has(t.toLowerCase())) aliasSet.set(t.toLowerCase(), t);
      }
      const sourceSet = new Set<string>((keeper.source_subject_ids || []).map((id: unknown) => String(id)));
      const tingkatSet = new Set<number>(Array.isArray(keeper.tingkat) ? keeper.tingkat : []);
      let keeperDirty = false;

      for (const dup of duplicates) {
        for (const al of dup.aliases || []) {
          const t = String(al || '').trim();
          if (t && !aliasSet.has(t.toLowerCase())) {
            aliasSet.set(t.toLowerCase(), t);
            keeperDirty = true;
          }
        }
        for (const sid of dup.source_subject_ids || []) {
          const s = String(sid);
          if (!sourceSet.has(s)) {
            sourceSet.add(s);
            keeperDirty = true;
          }
        }
        if (Array.isArray(dup.tingkat)) {
          for (const t of dup.tingkat) {
            if (!tingkatSet.has(t)) {
              tingkatSet.add(t);
              keeperDirty = true;
            }
          }
        }

        // Pindahkan seluruh nilai dari dokumen duplikat ke dokumen utama tanpa menghilangkan nilai
        const dupGrades = await TranskripSemesterGrade.find({ transkrip_subject_id: dup._id });
        for (const g of dupGrades) {
          const existingKeeperGrade = await TranskripSemesterGrade.findOne({
            student_id: g.student_id,
            tahun_ajaran: g.tahun_ajaran,
            semester: g.semester,
            transkrip_subject_id: keeper._id,
          });
          if (!existingKeeperGrade) {
            g.transkrip_subject_id = keeper._id as mongoose.Types.ObjectId;
            await g.save();
            movedGrades++;
          } else {
            const gTime = g.updatedAt ? new Date(g.updatedAt).getTime() : 0;
            const kTime = existingKeeperGrade.updatedAt ? new Date(existingKeeperGrade.updatedAt).getTime() : 0;
            if (gTime > kTime) {
              existingKeeperGrade.nilai = g.nilai;
              existingKeeperGrade.tingkat = g.tingkat;
              existingKeeperGrade.kelas_label = g.kelas_label;
              existingKeeperGrade.source = g.source;
              await existingKeeperGrade.save();
            }
            await TranskripSemesterGrade.deleteOne({ _id: g._id });
            removedGrades++;
          }
        }

        await TranskripSubject.deleteOne({ _id: dup._id });
        removedSubjects++;
      }

      if (keeperDirty) {
        keeper.aliases = Array.from(aliasSet.values());
        keeper.source_subject_ids = Array.from(sourceSet).map((id) => new mongoose.Types.ObjectId(id));
        if (tingkatSet.size > 0) {
          keeper.tingkat = Array.from(tingkatSet).sort((a, b) => a - b);
        }
        await keeper.save();
      }
    }

    return { removedSubjects, movedGrades, removedGrades };
  }

  async function ensureDefaultTranskripSubjects() {
    if (ensureTranskripPromise) {
      return ensureTranskripPromise;
    }
    ensureTranskripPromise = (async () => {
      if (!transkripDedupedOnce) {
        await deduplicateTranskripSubjects();
        transkripDedupedOnce = true;
      }
      const count = await TranskripSubject.countDocuments();
      if (count > 0) return;
      const internalMulok = await Subject.find({ is_mulok: true, is_active: true }).select('_id nama_mapel');
      const docs = DEFAULT_TRANSKRIP_SUBJECTS.map((def) => {
        let sourceIds: mongoose.Types.ObjectId[] = [];
        if (def.kategori === 'mulok') {
          const lowerName = def.nama_mapel.toLowerCase();
          const lowerAliases = def.aliases.map((a) => a.toLowerCase());
          const matched = internalMulok.filter((m) => {
            const mn = String(m.nama_mapel || '').toLowerCase();
            return (
              lowerName.includes(mn) ||
              mn.includes(lowerName.replace(/^muatan lokal\s+/i, '').trim()) ||
              lowerAliases.some((al) => al.length >= 3 && (mn === al || mn.includes(al)))
            );
          });
          sourceIds = matched.map((m) => m._id as mongoose.Types.ObjectId);
        }
        return {
          nama_mapel: def.nama_mapel,
          kategori: def.kategori,
          aliases: def.aliases,
          urutan: def.urutan,
          source_subject_ids: sourceIds,
          is_active: true,
        };
      });
      await TranskripSubject.insertMany(docs);
    })().finally(() => {
      ensureTranskripPromise = null;
    });
    return ensureTranskripPromise;
  }

  interface TranskripRecapRow {
    _id: string;
    nisn: string;
    nis: string;
    nama: string;
    jk: 'L' | 'P';
    kelas_id: string;
    kelasNama: string;
    tempat_lahir: string;
    tanggal_lahir: string;
    nomor_ijazah: string;
    semesterValues: Record<string, Record<string, number>>;
    slotValues: Record<string, Array<number | null>>;
    subjectAverages: Record<string, number | null>;
    overallAverage: number | null;
    filledSemesterCount: number;
    filledSubjectCount: number;
    totalSubjects: number;
  }

  function isTranskripSubjectForKelas9(
    ts: { is_active?: boolean; tingkat?: number[]; kategori?: string; source_subject_ids?: unknown[] },
    internalSubjectMap: Map<string, { sub_mapel?: ISubSubject[] }>
  ): boolean {
    if (ts.is_active === false) return false;
    if (Array.isArray(ts.tingkat) && ts.tingkat.length > 0 && !ts.tingkat.includes(9)) {
      return false;
    }
    if (ts.kategori === 'mulok' && Array.isArray(ts.source_subject_ids) && ts.source_subject_ids.length > 0) {
      const linkedDocs = ts.source_subject_ids
        .map((id) => internalSubjectMap.get(String(id)))
        .filter((d): d is { sub_mapel?: ISubSubject[] } => Boolean(d));
      if (linkedDocs.length > 0) {
        const allHaveSubMapel = linkedDocs.every((d) => Array.isArray(d.sub_mapel) && d.sub_mapel.length > 0);
        if (allHaveSubMapel) {
          const hasAnyForKelas9 = linkedDocs.some(
            (d) => filterActiveSubMapelForTingkat<ISubSubject>(d.sub_mapel || [], 9).length > 0
          );
          if (!hasAnyForKelas9) return false;
        }
      }
    }
    return true;
  }

  async function computeTranskripRecapData(opts: { kelasId?: string; studentId?: string } = {}) {
    await ensureDefaultTranskripSubjects();
    const [kelas9List, allActiveSubjects, allInternalSubjects] = await Promise.all([
      ClassModel.find({ is_active: true, tingkat: 9 }).sort({ nama_kelas: 1 }),
      TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
      Subject.find({ is_active: true }).select('_id sub_mapel'),
    ]);
    const internalSubjMap = new Map(allInternalSubjects.map((s) => [String(s._id), s]));
    const subjects = allActiveSubjects.filter((ts) => isTranskripSubjectForKelas9(ts, internalSubjMap));

    const kelas9Ids = kelas9List.map((k) => String(k._id));
    const kelasNameMap = new Map(kelas9List.map((k) => [String(k._id), k.nama_kelas]));

    let targetClassIds = kelas9Ids;
    if (opts.kelasId && opts.kelasId !== 'ALL') {
      if (!kelas9Ids.includes(opts.kelasId)) {
        return {
          kelas9List,
          subjects,
          semesters: [] as Array<{ key: string; tahun_ajaran: string; semester: string; tingkat: number; label: string }>,
          students: [] as TranskripRecapRow[],
        };
      }
      targetClassIds = [opts.kelasId];
    }

    const studentQuery: Record<string, unknown> = {
      is_active: true,
      kelas_id: { $in: targetClassIds },
    };
    if (opts.studentId) {
      studentQuery._id = opts.studentId;
    }

    const students = await Student.find(studentQuery).sort({ nama: 1 });
    const studentIds = students.map((s) => s._id);
    const grades =
      studentIds.length > 0
        ? await TranskripSemesterGrade.find({ student_id: { $in: studentIds } })
        : [];

    const semMetaMap = new Map<
      string,
      { key: string; tahun_ajaran: string; semester: string; tingkatCounts: Map<number, number> }
    >();
    const gradesByStudent = new Map<string, typeof grades>();

    for (const g of grades) {
      const sid = String(g.student_id);
      if (!gradesByStudent.has(sid)) gradesByStudent.set(sid, []);
      gradesByStudent.get(sid)!.push(g);

      const semKey = `${g.tahun_ajaran}__${g.semester}`;
      if (!semMetaMap.has(semKey)) {
        semMetaMap.set(semKey, {
          key: semKey,
          tahun_ajaran: g.tahun_ajaran,
          semester: g.semester,
          tingkatCounts: new Map<number, number>(),
        });
      }
      const meta = semMetaMap.get(semKey)!;
      meta.tingkatCounts.set(g.tingkat, (meta.tingkatCounts.get(g.tingkat) || 0) + 1);
    }

    const semesters = Array.from(semMetaMap.values())
      .map((m) => {
        let bestTingkat = 7;
        let bestCount = -1;
        for (const [t, c] of m.tingkatCounts.entries()) {
          if (c > bestCount) {
            bestCount = c;
            bestTingkat = t;
          }
        }
        return {
          key: m.key,
          tahun_ajaran: m.tahun_ajaran,
          semester: m.semester,
          tingkat: bestTingkat,
          label: `Kls ${bestTingkat} · ${m.tahun_ajaran} ${m.semester}`,
        };
      })
      .sort((a, b) => {
        if (a.tahun_ajaran !== b.tahun_ajaran) return a.tahun_ajaran.localeCompare(b.tahun_ajaran);
        return a.semester === b.semester ? 0 : a.semester === 'Ganjil' ? -1 : 1;
      });

    const studentRows: TranskripRecapRow[] = students.map((st) => {
      const sid = String(st._id);
      const stGrades = gradesByStudent.get(sid) || [];
      const semesterValues: Record<string, Record<string, number>> = {};
      const slotValues: Record<string, Array<number | null>> = {};
      const slotYearTracker: Record<string, string[]> = {};
      const subjectBuckets = new Map<string, number[]>();

      for (const g of stGrades) {
        const semKey = `${g.tahun_ajaran}__${g.semester}`;
        const subjId = String(g.transkrip_subject_id);
        if (!semesterValues[semKey]) semesterValues[semKey] = {};
        semesterValues[semKey][subjId] = g.nilai;
        if (!subjectBuckets.has(subjId)) subjectBuckets.set(subjId, []);
        subjectBuckets.get(subjId)!.push(g.nilai);

        if (g.tingkat >= 7 && g.tingkat <= 9) {
          const slotIdx = (g.tingkat - 7) * 2 + (g.semester === 'Genap' ? 1 : 0);
          if (!slotValues[subjId]) {
            slotValues[subjId] = [null, null, null, null, null, null];
            slotYearTracker[subjId] = ['', '', '', '', '', ''];
          }
          if (!slotYearTracker[subjId][slotIdx] || g.tahun_ajaran.localeCompare(slotYearTracker[subjId][slotIdx]) >= 0) {
            slotValues[subjId][slotIdx] = g.nilai;
            slotYearTracker[subjId][slotIdx] = g.tahun_ajaran;
          }
        }
      }

      const subjectAverages: Record<string, number | null> = {};
      const validSubjAvgs: number[] = [];
      let filledSubjectCount = 0;

      for (const subj of subjects) {
        const subId = String(subj._id);
        const vals = subjectBuckets.get(subId) || [];
        if (vals.length === 0) {
          subjectAverages[subId] = null;
        } else {
          const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
          const rounded = Math.round(avg * 100) / 100;
          subjectAverages[subId] = rounded;
          validSubjAvgs.push(rounded);
          filledSubjectCount++;
        }
      }

      const overallAverage =
        validSubjAvgs.length > 0
          ? Math.round((validSubjAvgs.reduce((acc, v) => acc + v, 0) / validSubjAvgs.length) * 100) / 100
          : null;

      return {
        _id: sid,
        nisn: st.nisn || '',
        nis: st.nis || '',
        nama: st.nama,
        jk: st.jk,
        kelas_id: st.kelas_id ? String(st.kelas_id) : '',
        kelasNama: kelasNameMap.get(String(st.kelas_id)) || '-',
        tempat_lahir: st.tempat_lahir || '',
        tanggal_lahir: st.tanggal_lahir || '',
        nomor_ijazah: st.nomor_ijazah || '',
        semesterValues,
        slotValues,
        subjectAverages,
        overallAverage,
        filledSemesterCount: Object.keys(semesterValues).length,
        filledSubjectCount,
        totalSubjects: subjects.length,
      };
    });

    return { kelas9List, subjects, semesters, students: studentRows };
  }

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
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'File Excel (.xlsx/.xls) wajib diunggah.' });
          return;
        }
        const kelas9List = await ClassModel.find({ is_active: true, tingkat: 9 }).select('_id');
        const kelas9Ids = kelas9List.map((k) => k._id);
        const students = await Student.find({ is_active: true, kelas_id: { $in: kelas9Ids } });

        const wb = readWorkbookSafe(req.file.buffer);
        const targetSheet =
          wb.SheetNames.find((n) => n.toLowerCase().includes('ijazah') || n.toLowerCase().includes('data')) ||
          wb.SheetNames.find((n) => !['panduan', 'petunjuk', 'info'].includes(n.toLowerCase())) ||
          wb.SheetNames[0];
        const ws = wb.Sheets[targetSheet];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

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
        schoolName: settings?.nama_sekolah || 'SMP IBNU AQIL',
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
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await ensureDefaultTranskripSubjects();
        if (!req.file) {
          res.status(400).json({ error: 'File Excel leger (.xlsx/.xls) wajib diunggah.' });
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

        const inspection = inspectTranskripLegerWorkbook({
          buffer: req.file.buffer,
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
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await ensureDefaultTranskripSubjects();
        if (!req.file) {
          res.status(400).json({ error: 'File Excel leger (.xlsx/.xls) wajib diunggah.' });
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
        const parsed = parseTranskripLegerWorkbook({
          buffer: req.file.buffer,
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

      const schoolName = settings?.nama_sekolah || 'SMP IBNU AQIL';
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

  // =========================================================================
  // LEGER eRAPOR & REKAP SEMESTER KHUSUS KELAS PERWALIAN (Wali Kelas / Admin / Kurikulum)
  // =========================================================================
  async function computeClassSemesterRecapData(kelasId: string, opts: { studentId?: string } = {}) {
    await ensureDefaultTranskripSubjects();
    const kelas = await ClassModel.findOne({ _id: kelasId, is_active: true });
    if (!kelas) {
      throw new Error('Kelas perwalian tidak ditemukan.');
    }

    const studentQuery: Record<string, unknown> = { is_active: true, kelas_id: kelas._id };
    if (opts.studentId) {
      if (!mongoose.isValidObjectId(opts.studentId)) {
        throw new Error('ID murid tidak valid.');
      }
      studentQuery._id = opts.studentId;
    }

    const [activePeriod, students, allActiveSubjects] = await Promise.all([
      Period.findOne({ is_active: true }),
      Student.find(studentQuery).sort({ nama: 1 }),
      TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
    ]);

    const studentIds = students.map((s) => s._id);
    const grades =
      studentIds.length > 0
        ? await TranskripSemesterGrade.find({ student_id: { $in: studentIds } })
        : [];

    const gradeSubjectIds = new Set(grades.map((g) => String(g.transkrip_subject_id)));
    const subjects = allActiveSubjects.filter(
      (ts) =>
        gradeSubjectIds.has(String(ts._id)) ||
        !Array.isArray(ts.tingkat) ||
        ts.tingkat.length === 0 ||
        ts.tingkat.includes(kelas.tingkat)
    );

    const semMetaMap = new Map<
      string,
      { key: string; tahun_ajaran: string; semester: string; tingkatCounts: Map<number, number> }
    >();
    const gradesByStudent = new Map<string, typeof grades>();

    for (const g of grades) {
      const sid = String(g.student_id);
      if (!gradesByStudent.has(sid)) gradesByStudent.set(sid, []);
      gradesByStudent.get(sid)!.push(g);

      const semKey = `${g.tahun_ajaran}__${g.semester}`;
      if (!semMetaMap.has(semKey)) {
        semMetaMap.set(semKey, {
          key: semKey,
          tahun_ajaran: g.tahun_ajaran,
          semester: g.semester,
          tingkatCounts: new Map<number, number>(),
        });
      }
      const meta = semMetaMap.get(semKey)!;
      meta.tingkatCounts.set(g.tingkat, (meta.tingkatCounts.get(g.tingkat) || 0) + 1);
    }

    const semesters = Array.from(semMetaMap.values())
      .map((m) => {
        let bestTingkat = kelas.tingkat;
        let bestCount = -1;
        for (const [t, c] of m.tingkatCounts.entries()) {
          if (c > bestCount) {
            bestCount = c;
            bestTingkat = t;
          }
        }
        return {
          key: m.key,
          tahun_ajaran: m.tahun_ajaran,
          semester: m.semester,
          tingkat: bestTingkat,
          label: `Kls ${bestTingkat} · ${m.tahun_ajaran} ${m.semester}`,
        };
      })
      .sort((a, b) => {
        if (a.tahun_ajaran !== b.tahun_ajaran) return a.tahun_ajaran.localeCompare(b.tahun_ajaran);
        return a.semester === b.semester ? 0 : a.semester === 'Ganjil' ? -1 : 1;
      });

    const studentRows = students.map((st) => {
      const sid = String(st._id);
      const stGrades = gradesByStudent.get(sid) || [];
      const semesterValues: Record<string, Record<string, number>> = {};
      const subjectBuckets = new Map<string, number[]>();

      for (const g of stGrades) {
        const semKey = `${g.tahun_ajaran}__${g.semester}`;
        const subId = String(g.transkrip_subject_id);
        if (!semesterValues[semKey]) semesterValues[semKey] = {};
        semesterValues[semKey][subId] = g.nilai;
        if (!subjectBuckets.has(subId)) subjectBuckets.set(subId, []);
        subjectBuckets.get(subId)!.push(g.nilai);
      }

      const subjectAverages: Record<string, number | null> = {};
      const validSubjAvgs: number[] = [];
      let filledSubjectCount = 0;

      for (const subj of subjects) {
        const subId = String(subj._id);
        const vals = subjectBuckets.get(subId) || [];
        if (vals.length === 0) {
          subjectAverages[subId] = null;
        } else {
          const rounded = Math.round((vals.reduce((acc, v) => acc + v, 0) / vals.length) * 100) / 100;
          subjectAverages[subId] = rounded;
          validSubjAvgs.push(rounded);
          filledSubjectCount++;
        }
      }

      const overallAverage =
        validSubjAvgs.length > 0
          ? Math.round((validSubjAvgs.reduce((acc, v) => acc + v, 0) / validSubjAvgs.length) * 100) / 100
          : null;

      return {
        _id: sid,
        nisn: st.nisn || '',
        nis: st.nis || '',
        nama: st.nama,
        jk: st.jk,
        kelas_id: String(kelas._id),
        kelasNama: kelas.nama_kelas,
        semesterValues,
        subjectAverages,
        overallAverage,
        filledSemesterCount: Object.keys(semesterValues).length,
        filledSubjectCount,
        totalSubjects: subjects.length,
      };
    });

    return {
      kelas: {
        _id: String(kelas._id),
        nama_kelas: kelas.nama_kelas,
        tingkat: kelas.tingkat,
      },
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
        urutan: s.urutan,
      })),
      semesters,
      students: studentRows,
    };
  }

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
    async (req: AuthenticatedRequest, res: Response) => {
      try {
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
          res.status(400).json({ error: 'File Excel leger eRapor (.xlsx/.xls) wajib diunggah.' });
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
          res.status(400).json({ error: 'Belum ada periode akademik aktif. Hubungi Kurikulum/Admin.' });
          return;
        }

        const preferredSheetName = String(req.body?.sheet_name || '').trim() || undefined;
        const inspection = inspectTranskripLegerWorkbook({
          buffer: req.file.buffer,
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
    async (req: AuthenticatedRequest, res: Response) => {
      try {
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
          res.status(400).json({ error: 'File Excel leger eRapor (.xlsx/.xls) wajib diunggah.' });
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
          res.status(400).json({ error: 'Belum ada periode akademik aktif. Hubungi Kurikulum/Admin.' });
          return;
        }

        const preferredSheetName = String(req.body?.sheet_name || '').trim() || undefined;
        const parsed = parseTranskripLegerWorkbook({
          buffer: req.file.buffer,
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

      const schoolName = settings?.nama_sekolah || 'SMP IBNU AQIL';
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
      schoolName: settings?.nama_sekolah || 'SMP IBNU AQIL',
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

  return router;
}
