import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import type { Router, Request, Response } from 'express';
import { appConfig } from '../config.js';
import { AuthenticatedRequest, hasAnyRole, requireAuth, requireRoles, sanitizeAdditionalRoles } from '../auth.js';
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
  LoginLog,
  Period,
  Setting,
  Student,
  Subject,
  SubSubjectWeight,
  TeacherSubject,
  User,
  ALL_USER_ROLES,
  type UserRole,
} from '../models.js';
import {
  DapodikModuleId,
  DapodikProgressUpdate,
  DapodikPullMode,
  DapodikSyncResult,
  SIMULATED_DAPODIK_DATA,
  pullFromDapodik,
} from '../dapodik.js';
import { cleanupOldTempPdfs, listTempPdfFiles } from '../pdf.js';
import { processSignatureTransparentPng } from '../imageUtils.js';
import { formatNamaDenganGelar, formatNipOrNuptk, generateUsername } from '../utils.js';
import { sanitizePlainValue } from './helpers.js';
import { clearCategorySchema, factoryResetSchema, validateBody } from '../middleware/validate.js';
import { upload, uploadBackup, validateBackupUpload, validateImageUpload } from './uploads.js';
import { generatedStudentReports } from './pdfRoutes.js';

export function registerAdminRoutes(router: Router): void {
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
      if (typeof obj.pdf_show_submapel !== 'boolean') {
        obj.pdf_show_submapel = true;
      }
      if (typeof obj.pdf_show_submapel_sts !== 'boolean') {
        obj.pdf_show_submapel_sts = obj.pdf_show_submapel;
      }
      if (typeof obj.pdf_show_submapel_mulok !== 'boolean') {
        obj.pdf_show_submapel_mulok = obj.pdf_show_submapel;
      }
      if (!['A4', 'F4', 'Letter', 'Legal'].includes(String(obj.pdf_paper_size))) {
        obj.pdf_paper_size = 'A4';
      }
      if (!['dibawah', 'sejajar'].includes(String(obj.pdf_kepsek_ttd_position))) {
        obj.pdf_kepsek_ttd_position = 'dibawah';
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

          // Pengaturan cetak seragam hanya dapat diubah oleh Admin & Kurikulum
          const reportMarginFields = [
            'pdf_margin_top',
            'pdf_margin_right',
            'pdf_margin_bottom',
            'pdf_margin_left',
          ] as const;
          for (const mf of reportMarginFields) {
            if (body[mf] !== undefined) {
              const num = Number(body[mf]);
              if (Number.isFinite(num)) {
                (settings as unknown as Record<string, unknown>)[mf] = Math.max(0, Math.min(40, Math.round(num)));
              }
            }
          }
          if (typeof body.pdf_show_submapel === 'boolean') {
            settings.pdf_show_submapel = body.pdf_show_submapel;
            if (typeof body.pdf_show_submapel_sts !== 'boolean') {
              settings.pdf_show_submapel_sts = body.pdf_show_submapel;
            }
            if (typeof body.pdf_show_submapel_mulok !== 'boolean') {
              settings.pdf_show_submapel_mulok = body.pdf_show_submapel;
            }
          }
          if (typeof body.pdf_show_submapel_sts === 'boolean') {
            settings.pdf_show_submapel_sts = body.pdf_show_submapel_sts;
          }
          if (typeof body.pdf_show_submapel_mulok === 'boolean') {
            settings.pdf_show_submapel_mulok = body.pdf_show_submapel_mulok;
          }
          if (
            typeof body.pdf_paper_size === 'string' &&
            ['A4', 'F4', 'Letter', 'Legal'].includes(body.pdf_paper_size)
          ) {
            settings.pdf_paper_size = body.pdf_paper_size as 'A4' | 'F4' | 'Letter' | 'Legal';
          }
          if (
            typeof body.pdf_kepsek_ttd_position === 'string' &&
            ['dibawah', 'sejajar'].includes(body.pdf_kepsek_ttd_position)
          ) {
            settings.pdf_kepsek_ttd_position = body.pdf_kepsek_ttd_position as 'dibawah' | 'sejajar';
          }
        }

        if (hasAnyRole(req.user, 'admin', 'kurikulum', 'wali_kelas')) {
          const transkripMarginFields = [
            'transkrip_margin_top',
            'transkrip_margin_right',
            'transkrip_margin_bottom',
            'transkrip_margin_left',
          ] as const;
          for (const mf of transkripMarginFields) {
            if (body[mf] !== undefined) {
              const num = Number(body[mf]);
              if (Number.isFinite(num)) {
                (settings as unknown as Record<string, unknown>)[mf] = Math.max(0, Math.min(40, Math.round(num)));
              }
            }
          }
        }

        if (
          hasAnyRole(req.user, 'admin', 'koordinator_ekskul') &&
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
    validateImageUpload,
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

      const rawRequestedRole = String(req.body?.role || 'guru').trim() as UserRole;
      const requestedRole: UserRole = ALL_USER_ROLES.includes(rawRequestedRole) ? rawRequestedRole : 'guru';
      const isCallerAdmin = hasAnyRole(req.user, 'admin');
      if (!isCallerAdmin && !['guru', 'wali_kelas', 'pembina_ekskul'].includes(requestedRole)) {
        res.status(403).json({
          error: 'Kurikulum hanya dapat menambahkan akun Guru, Wali Kelas, atau Pembina Ekskul.',
        });
        return;
      }

      const rawAdditional = req.body?.additional_roles ?? req.body?.additionalRoles;
      let cleanAdditional = sanitizeAdditionalRoles(rawAdditional, requestedRole);
      if (!isCallerAdmin) {
        cleanAdditional = cleanAdditional.filter((r) => ['wali_kelas', 'pembina_ekskul'].includes(r));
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
        additional_roles: cleanAdditional,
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

      const isCallerAdmin = req.user!.role === 'admin';
      if (!isCallerAdmin && user.role === 'admin') {
        res.status(403).json({ error: 'Hanya Admin yang dapat mengubah akun Administrator.' });
        return;
      }

      if (isCallerAdmin) {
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
        if (req.body?.role && ALL_USER_ROLES.includes(req.body.role)) {
          if (String(user._id) === String(req.user!.id) && req.body.role !== 'admin') {
            res.status(400).json({ error: 'Tidak dapat mengubah peran akun Admin yang sedang Anda gunakan.' });
            return;
          }
          user.role = req.body.role;
        }
        if (req.body?.additional_roles !== undefined || req.body?.additionalRoles !== undefined) {
          user.additional_roles = sanitizeAdditionalRoles(
            req.body?.additional_roles ?? req.body?.additionalRoles,
            user.role
          );
        } else {
          // Bersihkan jika role utama berubah sehingga tidak duplikat di additional_roles
          user.additional_roles = sanitizeAdditionalRoles(user.additional_roles, user.role);
        }
        if (typeof req.body?.is_active === 'boolean') {
          if (String(user._id) === String(req.user!.id) && !req.body.is_active) {
            res.status(400).json({ error: 'Tidak dapat menonaktifkan akun yang sedang Anda gunakan.' });
            return;
          }
          user.is_active = req.body.is_active;
        }
      } else {
        // Kurikulum dapat mengatur tugas tambahan terbatas (wali_kelas / pembina_ekskul)
        if (req.body?.additional_roles !== undefined || req.body?.additionalRoles !== undefined) {
          const existingProtected = (user.additional_roles || []).filter(
            (r: string) => !['wali_kelas', 'pembina_ekskul'].includes(r)
          );
          const requestedSafe = sanitizeAdditionalRoles(
            req.body?.additional_roles ?? req.body?.additionalRoles,
            user.role
          ).filter((r) => ['wali_kelas', 'pembina_ekskul'].includes(r));
          user.additional_roles = sanitizeAdditionalRoles([...existingProtected, ...requestedSafe], user.role);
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
    validateImageUpload,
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
        app: 'e-Rapor STS & Mulok',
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
    validateBackupUpload,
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
  router.post('/admin/data/clear-category', requireAuth, requireRoles('admin'), validateBody(clearCategorySchema), async (req: Request, res: Response) => {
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


  router.post('/admin/data/factory-reset', requireAuth, requireRoles('admin'), validateBody(factoryResetSchema), async (req: AuthenticatedRequest, res: Response) => {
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

}
