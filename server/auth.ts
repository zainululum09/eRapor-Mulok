import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { User, ClassModel, EkskulList, TeacherSubject, UserRole, ASSIGNABLE_ADDITIONAL_ROLES } from './models.js';
import { appConfig } from './config.js';

export const AUTH_COOKIE_NAME = 'erapor_session';

function getJwtSecret(): string {
  return appConfig.jwtSecret;
}

function parseDurationToMaxAgeSec(raw: string): number {
  const m = String(raw || '').trim().match(/^(\d+)([smhd])?$/i);
  if (!m) return 7 * 24 * 60 * 60;
  const num = Number(m[1]);
  const unit = (m[2] || 's').toLowerCase();
  if (!Number.isFinite(num) || num <= 0) return 7 * 24 * 60 * 60;
  switch (unit) {
    case 'm':
      return num * 60;
    case 'h':
      return num * 3600;
    case 'd':
      return num * 86400;
    default:
      return num;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function setAuthCookie(res: Response, token: string): void {
  const maxAge = parseDurationToMaxAgeSec(appConfig.jwtExpiresIn);
  const cookieParts = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
  ];
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

export function clearAuthCookie(res: Response): void {
  const cookieParts = [
    `${AUTH_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
  ];
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

function isOriginAllowedForCsrf(req: Request): boolean {
  const xrw = String(req.headers['x-requested-with'] || '').trim();
  if (xrw === 'erapor-spa') return true;

  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const fwdHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
    const host = String(req.headers.host || '').trim().toLowerCase();
    return Boolean(originHost && (originHost === fwdHost || originHost === host));
  } catch {
    return false;
  }
}

export interface AuthPayload {
  id: string;
  username: string;
  role: UserRole;
  nama_lengkap: string;
}

export interface AuthenticatedUser {
  id: string;
  username: string;
  role: UserRole;
  additionalRoles: UserRole[];
  nama_lengkap: string;
  gelar: string;
  nip: string;
  nuptk: string;
  ttd_path: string;
  homeroomClassIds: string[];
  supervisedEkskulIds: string[];
  supervisedEkskulNames: string[];
  hasMulokAssignment: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export function sanitizeAdditionalRoles(raw: unknown, primaryRole: UserRole): UserRole[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(ASSIGNABLE_ADDITIONAL_ROLES);
  const out: UserRole[] = [];
  for (const item of raw) {
    const val = String(item || '').trim() as UserRole;
    if (!allowed.has(val)) continue;
    if (val === primaryRole) continue;
    if (!out.includes(val)) out.push(val);
  }
  return out;
}

export function hasAnyRole(user: AuthenticatedUser | undefined | null, ...roles: UserRole[]): boolean {
  if (!user) return false;
  const effective = new Set<UserRole>([user.role, ...(user.additionalRoles || [])]);
  if (user.homeroomClassIds && user.homeroomClassIds.length > 0) {
    effective.add('wali_kelas');
  }
  if (user.supervisedEkskulIds && user.supervisedEkskulIds.length > 0) {
    effective.add('pembina_ekskul');
  }
  return roles.some((r) => effective.has(r));
}

export function signAuthToken(payload: AuthPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: appConfig.jwtExpiresIn as jwt.SignOptions['expiresIn'] });
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    let token = '';
    let viaCookie = false;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies[AUTH_COOKIE_NAME]) {
        token = cookies[AUTH_COOKIE_NAME];
        viaCookie = true;
      }
    }

    if (!token) {
      res.status(401).json({ error: 'Sesi login tidak ditemukan. Silakan masuk terlebih dahulu.' });
      return;
    }

    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
    if (viaCookie && isMutating && !isOriginAllowedForCsrf(req)) {
      res.status(403).json({ error: 'Permintaan tidak valid atau asal permintaan tidak dikenali.' });
      return;
    }

    const decoded = jwt.verify(token, getJwtSecret()) as AuthPayload;

    const user = await User.findById(decoded.id).select('-password');
    if (!user || !user.is_active) {
      if (viaCookie) clearAuthCookie(res);
      res.status(401).json({ error: 'Akun tidak aktif atau tidak ditemukan.' });
      return;
    }

    const [homeroomClasses, teacherAssigns, supervisedEkskuls] = await Promise.all([
      ClassModel.find({ wali_kelas_id: user._id, is_active: true }).select('_id'),
      TeacherSubject.find({ guru_id: user._id }).populate('mapel_id', 'is_mulok kelompok'),
      EkskulList.find({ pembina_id: user._id, is_active: true }).select('_id nama_ekskul'),
    ]);

    const hasMulokAssignment = teacherAssigns.some((a) => {
      const m = a.mapel_id as unknown as { is_mulok?: boolean; kelompok?: string } | null;
      return Boolean(m && (m.is_mulok || m.kelompok === 'Mulok'));
    });

    req.user = {
      id: String(user._id),
      username: user.username,
      role: user.role,
      additionalRoles: sanitizeAdditionalRoles(user.additional_roles, user.role),
      nama_lengkap: user.nama_lengkap,
      gelar: user.gelar || '',
      nip: user.nip || '',
      nuptk: user.nuptk || '',
      ttd_path: user.ttd_path || '',
      homeroomClassIds: homeroomClasses.map((c) => String(c._id)),
      supervisedEkskulIds: supervisedEkskuls.map((e) => String(e._id)),
      supervisedEkskulNames: supervisedEkskuls.map((e) => e.nama_ekskul),
      hasMulokAssignment,
    };
    next();
  } catch {
    if (parseCookies(req.headers.cookie)[AUTH_COOKIE_NAME] && !req.headers.authorization?.startsWith('Bearer ')) {
      clearAuthCookie(res);
    }
    res.status(401).json({ error: 'Token sesi tidak valid atau sudah kedaluwarsa.' });
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (hasAnyRole(req.user, ...allowedRoles)) {
      next();
      return;
    }
    res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk fitur ini.' });
  };
}
