import fs from 'fs';
import path from 'path';
import multer from 'multer';
import type { Request, Response, NextFunction } from 'express';
import { UPLOADS_DIR } from '../pdf.js';

const ALLOWED_IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

const ALLOWED_EXCEL_EXT = new Set(['.xlsx', '.csv']);
const ALLOWED_EXCEL_MIME = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
  'application/csv',
  'application/octet-stream',
]);

const ALLOWED_BACKUP_EXT = new Set(['.json']);
const ALLOWED_BACKUP_MIME = new Set(['application/json', 'text/plain', 'application/octet-stream']);

function createUploadError(message: string, status = 400): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_IMAGE_EXT.has(ext) ? ext : '.png';
    cb(null, `asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  },
});

export const upload = multer({
  storage: imageStorage,
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_IMAGE_MIME.has(file.mimetype) && ALLOWED_IMAGE_EXT.has(ext)) {
      cb(null, true);
    } else {
      cb(createUploadError('Format file harus PNG, JPG, atau WEBP (maksimal 2MB).', 400));
    }
  },
});

export const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.xls') {
      cb(createUploadError('Format .xls lama (Excel 97–2003) tidak lagi didukung. Buka file di Excel/LibreOffice lalu Simpan Sebagai .xlsx.', 400));
    } else if (ALLOWED_EXCEL_EXT.has(ext) && ALLOWED_EXCEL_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(createUploadError('Format file harus Excel (.xlsx) atau CSV (.csv) maksimal 5MB.', 400));
    }
  },
});

export const uploadBackup = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_BACKUP_EXT.has(ext) && ALLOWED_BACKUP_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(createUploadError('Format file backup harus berupa .json (maksimal 25MB).', 400));
    }
  },
});

function hasPngSignature(buf: Buffer): boolean {
  return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

function hasJpegSignature(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function hasWebpSignature(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

export function validateImageUpload(req: Request, res: Response, next: NextFunction): void {
  if (!req.file?.path) {
    next();
    return;
  }
  try {
    const fd = fs.openSync(req.file.path, 'r');
    const header = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, header, 0, 16, 0);
    fs.closeSync(fd);
    const slice = header.subarray(0, bytesRead);
    if (!hasPngSignature(slice) && !hasJpegSignature(slice) && !hasWebpSignature(slice)) {
      fs.unlink(req.file.path, () => {});
      res.status(400).json({ error: 'Isi file tidak valid. Unggah gambar PNG, JPG, atau WEBP asli.' });
      return;
    }
    next();
  } catch {
    fs.unlink(req.file.path, () => {});
    res.status(400).json({ error: 'Gagal memverifikasi file gambar yang diunggah.' });
  }
}

export function validateExcelUpload(req: Request, res: Response, next: NextFunction): void {
  if (!req.file?.buffer) {
    next();
    return;
  }
  const ext = path.extname(req.file.originalname || '').toLowerCase();
  const buf = req.file.buffer;
  if (buf.length < 4) {
    res.status(400).json({ error: 'File spreadsheet kosong atau rusak.' });
    return;
  }

  if (ext === '.xlsx') {
    const isZip = buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
    if (!isZip) {
      res.status(400).json({ error: 'Isi file bukan workbook Excel (.xlsx) yang valid.' });
      return;
    }
  } else if (ext === '.xls') {
    res.status(400).json({ error: 'Format .xls lama (Excel 97–2003) tidak lagi didukung. Buka file di Excel/LibreOffice lalu Simpan Sebagai .xlsx.' });
    return;
  } else if (ext === '.csv') {
    const sample = buf.subarray(0, Math.min(buf.length, 4096));
    if (sample.includes(0x00)) {
      res.status(400).json({ error: 'Isi file CSV mengandung data biner yang tidak valid.' });
      return;
    }
  }

  next();
}

export function validateBackupUpload(req: Request, res: Response, next: NextFunction): void {
  if (!req.file?.buffer) {
    next();
    return;
  }
  const text = req.file.buffer.toString('utf8').trimStart();
  if (!text.startsWith('{')) {
    res.status(400).json({ error: 'Isi file backup bukan dokumen JSON yang valid.' });
    return;
  }
  next();
}
