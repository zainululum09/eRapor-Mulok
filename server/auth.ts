import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { User, ClassModel, UserRole } from './models.js';

const RUNTIME_JWT_FALLBACK = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  return process.env.JWT_SECRET?.trim() || RUNTIME_JWT_FALLBACK;
}

export interface AuthPayload {
  id: string;
  username: string;
  role: UserRole;
  nama_lengkap: string;
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: UserRole;
    nama_lengkap: string;
    gelar: string;
    nip: string;
    ttd_path: string;
    homeroomClassIds: string[];
  };
}

export function signAuthToken(payload: AuthPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '12h' });
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sesi login tidak ditemukan. Silakan masuk terlebih dahulu.' });
      return;
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, getJwtSecret()) as AuthPayload;

    const user = await User.findById(decoded.id).select('-password');
    if (!user || !user.is_active) {
      res.status(401).json({ error: 'Akun tidak aktif atau tidak ditemukan.' });
      return;
    }

    const homeroomClasses = await ClassModel.find({ wali_kelas_id: user._id, is_active: true }).select('_id');

    req.user = {
      id: String(user._id),
      username: user.username,
      role: user.role,
      nama_lengkap: user.nama_lengkap,
      gelar: user.gelar || '',
      nip: user.nip || '',
      ttd_path: user.ttd_path || '',
      homeroomClassIds: homeroomClasses.map((c) => String(c._id)),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Token sesi tidak valid atau sudah kedaluwarsa.' });
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const isHomeroomGuru = req.user.role === 'guru' && req.user.homeroomClassIds.length > 0;
    if (allowedRoles.includes(req.user.role) || (allowedRoles.includes('wali_kelas') && isHomeroomGuru)) {
      next();
      return;
    }
    res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk fitur ini.' });
  };
}
