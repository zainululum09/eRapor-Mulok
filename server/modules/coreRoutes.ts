import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import type { Router, Request, Response } from 'express';
import { appConfig } from '../config.js';
import { getDatabaseStatus } from '../db.js';
import { createLoginRateLimiter } from '../middleware/security.js';
import { changePasswordSchema, loginSchema, validateBody } from '../middleware/validate.js';
import {
  AuthenticatedRequest,
  clearAuthCookie,
  requireAuth,
  sanitizeAdditionalRoles,
  setAuthCookie,
  signAuthToken,
} from '../auth.js';
import {
  Attendance,
  ClassModel,
  EkskulList,
  Extracurricular,
  Grade,
  HomeroomNote,
  LoginLog,
  Period,
  Setting,
  Student,
  Subject,
  TeacherSubject,
  User,
} from '../models.js';
import { processSignatureTransparentPng } from '../imageUtils.js';
import { listTempPdfFiles } from '../pdf.js';
import { formatNamaDenganGelar } from '../utils.js';
import { upload, validateImageUpload } from './uploads.js';

export function registerCoreRoutes(router: Router): void {

  // --- PUBLIC & HEALTH ---
  router.get('/health', (_req: Request, res: Response) => {
    const db = getDatabaseStatus();
    res.status(db.label === 'connected' ? 200 : 503).json({
      status: db.label === 'connected' ? 'ok' : 'degraded',
      database: db.label,
      uptimeSeconds: Math.floor(process.uptime()),
      environment: appConfig.nodeEnv,
    });
  });

  router.get('/public/school', async (_req: Request, res: Response) => {
    const [settings, activePeriod] = await Promise.all([
      Setting.findOne(),
      Period.findOne({ is_active: true }),
    ]);
    res.json({
      nama_sekolah: settings?.nama_sekolah || appConfig.defaultSchoolName,
      alamat: settings?.alamat || appConfig.defaultSchoolAddress,
      npsn: settings?.npsn || appConfig.defaultSchoolNpsn,
      logo_path: settings?.logo_path || '',
      activePeriodType: activePeriod?.type || null,
      isProduction: appConfig.isProduction,
    });
  });

  const ROLE_MANUAL_FILES: Record<string, string> = {
    admin: 'Panduan_eRapor_Admin_Teknis.pdf',
    kurikulum: 'Panduan_eRapor_Kurikulum.pdf',
    wali_kelas: 'Panduan_eRapor_Wali_Kelas.pdf',
    guru: 'Panduan_eRapor_Guru_Pengampu.pdf',
    koordinator_ekskul: 'Panduan_eRapor_Koordinator_Ekskul.pdf',
    pembina_ekskul: 'Panduan_eRapor_Koordinator_Ekskul.pdf',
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
  const loginRateLimiter = createLoginRateLimiter({ windowMs: 15 * 60 * 1000, maxAttempts: 25 });
  router.post('/auth/login', loginRateLimiter, validateBody(loginSchema), async (req: Request, res: Response) => {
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

      const [homeroomClasses, teacherAssigns, supervisedEkskuls] = await Promise.all([
        ClassModel.find({ wali_kelas_id: user._id, is_active: true }).select('_id nama_kelas'),
        TeacherSubject.find({ guru_id: user._id }).populate('mapel_id', 'is_mulok kelompok'),
        EkskulList.find({ pembina_id: user._id, is_active: true }).select('_id nama_ekskul'),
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

      setAuthCookie(res, token);
      res.json({
        token,
        user: {
          id: String(user._id),
          username: user.username,
          role: user.role,
          additionalRoles: sanitizeAdditionalRoles(user.additional_roles, user.role),
          nama_lengkap: user.nama_lengkap,
          nip: user.nip || '',
          nuptk: user.nuptk || '',
          gelar: user.gelar || '',
          ttd_path: user.ttd_path || '',
          homeroomClassIds: homeroomClasses.map((c) => String(c._id)),
          supervisedEkskulIds: supervisedEkskuls.map((e) => String(e._id)),
          supervisedEkskulNames: supervisedEkskuls.map((e) => e.nama_ekskul),
          hasMulokAssignment,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memproses login.' });
    }
  });

  router.post('/auth/logout', (_req: Request, res: Response) => {
    clearAuthCookie(res);
    res.json({ message: 'Berhasil keluar dari sesi.' });
  });

  router.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  router.post('/auth/change-password', requireAuth, validateBody(changePasswordSchema), async (req: AuthenticatedRequest, res: Response) => {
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

  router.post('/auth/upload-ttd', requireAuth, upload.single('file'), validateImageUpload, async (req: AuthenticatedRequest, res: Response) => {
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
      User.countDocuments({
        is_active: true,
        role: { $in: ['guru', 'wali_kelas', 'kurikulum', 'koordinator_ekskul', 'pembina_ekskul'] },
      }),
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

}
