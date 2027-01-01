import mongoose from 'mongoose';
import type { Request, Response, NextFunction } from 'express';
import { z, type ZodSchema } from 'zod';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      res.status(400).json({
        error: issues[0]?.message || 'Data permintaan tidak valid.',
        issues,
      });
      return;
    }
    req.body = result.data as unknown;
    next();
  };
}

export const objectIdSchema = z
  .string()
  .trim()
  .refine((v) => mongoose.isValidObjectId(v), { message: 'ID tidak valid.' });

export const optionalObjectIdSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => v === null || mongoose.isValidObjectId(v), { message: 'ID tidak valid.' });

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username wajib diisi.').max(100, 'Username terlalu panjang.'),
  password: z.string().min(1, 'Kata sandi wajib diisi.').max(200, 'Kata sandi terlalu panjang.'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi.'),
  newPassword: z.string().min(6, 'Kata sandi baru minimal 6 karakter.').max(200, 'Kata sandi terlalu panjang.'),
});

export const userRoleSchema = z.enum([
  'admin',
  'kurikulum',
  'wali_kelas',
  'guru',
  'koordinator_ekskul',
  'pembina_ekskul',
]);

export const createPeriodSchema = z
  .object({
    type: z.enum(['STS', 'ASAS'], { message: 'Tipe periode harus STS atau ASAS.' }),
    tahun_ajaran: z.string().trim().min(4, 'Tahun ajaran wajib diisi.').max(20),
    semester: z.enum(['Ganjil', 'Genap'], { message: 'Semester harus Ganjil atau Genap.' }),
    titimangsa: z.string().max(120).optional(),
  })
  .passthrough();

export const createClassSchema = z
  .object({
    nama_kelas: z.string().trim().min(1, 'Nama kelas wajib diisi.').max(60),
    tingkat: z.coerce.number().int().min(1).max(12).optional(),
  })
  .passthrough();

export const createStudentSchema = z
  .object({
    nama: z.string().trim().min(1, 'Nama murid wajib diisi.').max(150),
  })
  .passthrough();

export const createSubjectSchema = z
  .object({
    nama_mapel: z.string().trim().min(1, 'Nama mata pelajaran wajib diisi.').max(120),
  })
  .passthrough();

export const createEkskulSchema = z
  .object({
    nama_ekskul: z.string().trim().min(1, 'Nama ekstrakurikuler wajib diisi.').max(120),
  })
  .passthrough();

export const factoryResetSchema = z
  .object({
    confirmText: z.string().trim().refine((v) => v.toUpperCase() === 'RESET SEMUA', {
      message: 'Konfirmasi tidak sesuai. Ketik persis RESET SEMUA untuk melanjutkan.',
    }),
  })
  .passthrough();

export const clearCategorySchema = z
  .object({
    category: z.string().trim().min(1, 'Kategori penghapusan wajib dipilih.'),
  })
  .passthrough();

export const attendanceBulkSchema = z.object({
  period_id: objectIdSchema,
  kelas_id: objectIdSchema,
  items: z.array(
    z
      .object({
        student_id: objectIdSchema,
        sakit: z.coerce.number().int().min(0).max(365).optional(),
        izin: z.coerce.number().int().min(0).max(365).optional(),
        tanpa_keterangan: z.coerce.number().int().min(0).max(365).optional(),
      })
      .passthrough()
  ),
});

export const notesBulkSchema = z.object({
  period_id: objectIdSchema,
  kelas_id: objectIdSchema,
  items: z.array(
    z
      .object({
        student_id: objectIdSchema,
        catatan: z.string().max(1000).optional().default(''),
      })
      .passthrough()
  ),
});

export const transkripGradesBulkSchema = z
  .object({
    tahun_ajaran: z.string().trim().min(4, 'Tahun ajaran wajib diisi.').max(20),
    semester: z.enum(['Ganjil', 'Genap'], { message: 'Semester harus Ganjil atau Genap.' }),
    entries: z.array(
      z
        .object({
          student_id: objectIdSchema,
          transkrip_subject_id: objectIdSchema,
          nilai: z.union([z.number().min(0).max(100), z.string(), z.null()]).optional(),
        })
        .passthrough()
    ),
  })
  .passthrough();

export const transkripGradesBulk6SemSchema = z
  .object({
    base_ta_kelas_9: z.string().trim().max(20).optional().default(''),
    entries: z.array(
      z
        .object({
          student_id: objectIdSchema,
          transkrip_subject_id: objectIdSchema,
          slot: z.coerce.number().int().min(1).max(6),
          nilai: z.union([z.number().min(0).max(100), z.string(), z.null()]).optional(),
          tahun_ajaran: z.string().trim().max(20).optional(),
        })
        .passthrough()
    ),
  })
  .passthrough();
