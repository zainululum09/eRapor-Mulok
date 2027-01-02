import fs from 'fs';
import path from 'path';
import type { Router, Request, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../auth.js';
import { Student } from '../models.js';
import {
  TEMP_PDF_DIR,
  buildReportHtml,
  generateClassPerStudentPdfFiles,
  generatePdfFile,
} from '../pdf.js';
import { safeResolveInside } from '../utils.js';
import { canManageHomeroomClass } from './helpers.js';

// Catatan file PDF per siswa per (periodId:classId:templateType:studentId)
export const generatedStudentReports = new Map<
  string,
  { fileId: string; filename: string; createdAt: string }
>();

export function registerPdfRoutes(router: Router): void {
  router.post('/pdf/preview', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { period_id, kelas_id, student_id, template_type } = req.body || {};
      if (!period_id || !kelas_id || !['STS', 'MULOK'].includes(template_type)) {
        res.status(400).json({ error: 'Parameter pratinjau rapor tidak valid.' });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: 'Anda tidak memiliki izin mencetak rapor untuk kelas ini.' });
        return;
      }
      const {
        html,
        filename,
        resolvedPaper,
        resolvedMargins,
        resolvedShowSubmapel,
        resolvedShowSubmapelSts,
        resolvedShowSubmapelMulok,
        resolvedKepsekPos,
      } = await buildReportHtml({
        periodId: period_id,
        classId: kelas_id,
        studentId: student_id || undefined,
        templateType: template_type,
        forPreview: true,
      });
      res.json({
        html,
        filename,
        paper: resolvedPaper,
        margins: resolvedMargins,
        showSubmapel: resolvedShowSubmapel,
        showSubmapelSts: resolvedShowSubmapelSts,
        showSubmapelMulok: resolvedShowSubmapelMulok,
        kepsekTtdPosition: resolvedKepsekPos,
      });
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
      const { period_id, kelas_id, template_type } = req.body || {};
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
      const { period_id, kelas_id, student_id, template_type } = req.body || {};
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

}
