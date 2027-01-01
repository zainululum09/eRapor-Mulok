import { AuthUser, CapaianRange, GradeFormat, UserRole } from '../types';

export const DEFAULT_CAPAIAN_RANGES_CLIENT: CapaianRange[] = [
  { label: 'Sangat Berkembang', min: 86, max: 100 },
  { label: 'Berkembang Sesuai Harapan', min: 76, max: 85 },
  { label: 'Sedang Berkembang', min: 66, max: 75 },
  { label: 'Mulai Berkembang', min: 56, max: 65 },
  { label: 'Perlu Bimbingan', min: 0, max: 55 },
];

export const DEFAULT_HURUF_OPTIONS_CLIENT: string[] = ['A', 'B', 'C', 'D', 'E'];

export const DEFAULT_LEVEL_OPTIONS_CLIENT: string[] = [
  'IQRO 1',
  'IQRO 2',
  'IQRO 3',
  'IQRO 4',
  'IQRO 5',
  'IQRO 6',
  "Al-Qur'an",
];

const SATUAN = [
  '',
  'Satu',
  'Dua',
  'Tiga',
  'Empat',
  'Lima',
  'Enam',
  'Tujuh',
  'Delapan',
  'Sembilan',
  'Sepuluh',
  'Sebelas',
];

function terbilangBulat(n: number): string {
  const num = Math.floor(Math.abs(n));
  if (num === 0) return 'Nol';
  if (num < 12) return SATUAN[num];
  if (num < 20) return `${SATUAN[num - 10]} Belas`;
  if (num < 100) {
    const puluh = Math.floor(num / 10);
    const sisa = num % 10;
    return `${SATUAN[puluh]} Puluh${sisa > 0 ? ' ' + SATUAN[sisa] : ''}`;
  }
  if (num < 200) {
    const sisa = num - 100;
    return `Seratus${sisa > 0 ? ' ' + terbilangBulat(sisa) : ''}`;
  }
  return String(num);
}

export function angkaKeTerbilangClient(nilai: number | string | null | undefined): string {
  if (nilai === null || nilai === undefined || nilai === '') return '-';
  const num = Number(nilai);
  if (Number.isNaN(num)) return '-';
  const parts = String(num).split('.');
  const bulat = terbilangBulat(Number(parts[0]));
  if (parts.length > 1 && Number(parts[1]) > 0) {
    const des = parts[1]
      .split('')
      .map((d) => (d === '0' ? 'Nol' : SATUAN[Number(d)]))
      .join(' ');
    return `${bulat} Koma ${des}`;
  }
  return bulat;
}

export function hitungPredikatClient(
  nilaiAngka: number | string | null | undefined,
  nilaiHuruf: string | undefined,
  kkm: number,
  format: GradeFormat
): string {
  if (format === 'huruf') {
    const h = (nilaiHuruf || '').trim().toUpperCase();
    if (h === 'A') return 'A (Sangat Baik)';
    if (h === 'B') return 'B (Baik)';
    if (h === 'C') return 'C (Cukup)';
    if (h === 'D' || h === 'E') return `${h} (Perlu Bimbingan)`;
    return h || '-';
  }
  if (format === 'level') {
    const lvl = (nilaiHuruf || '').trim();
    if (!lvl) return '-';
    if (lvl.toUpperCase().includes('AL-QUR') || lvl.toUpperCase().includes('IQRO 6') || lvl.toUpperCase().includes('IQRO 5')) {
      return 'A (Sangat Baik)';
    }
    if (lvl.toUpperCase().includes('IQRO 3') || lvl.toUpperCase().includes('IQRO 4')) {
      return 'B (Baik)';
    }
    return 'B (Berkembang)';
  }
  if (nilaiAngka === '' || nilaiAngka === null || nilaiAngka === undefined) return '-';
  const val = Number(nilaiAngka);
  if (Number.isNaN(val)) return '-';
  const safeKkm = Math.max(0, Math.min(95, Number(kkm) || 75));
  const interval = (100 - safeKkm) / 3;
  if (val >= 100 - interval) return 'A (Sangat Baik)';
  if (val >= 100 - 2 * interval) return 'B (Baik)';
  if (val >= safeKkm) return 'C (Cukup)';
  return 'D (Perlu Bimbingan)';
}

export function formatNamaGelar(nama?: string, gelar?: string): string {
  const n = (nama || '').trim();
  const g = (gelar || '').trim();
  if (!n) return '-';
  return g ? `${n}, ${g}` : n;
}

export const ASSIGNABLE_ADDITIONAL_ROLES_CLIENT: UserRole[] = [
  'wali_kelas',
  'pembina_ekskul',
  'koordinator_ekskul',
  'kurikulum',
];

export function roleLabel(role: string): string {
  switch (role) {
    case 'admin':
      return 'Administrator Teknis';
    case 'kurikulum':
      return 'Kurikulum / Panitia';
    case 'wali_kelas':
      return 'Wali Kelas';
    case 'guru':
      return 'Guru Pengampu';
    case 'koordinator_ekskul':
      return 'Koordinator Ekskul';
    case 'pembina_ekskul':
      return 'Pembina Ekskul';
    default:
      return role;
  }
}

export function getEffectiveRolesClient(user: AuthUser | null | undefined): UserRole[] {
  if (!user) return [];
  const roles = new Set<UserRole>([user.role, ...(user.additionalRoles || [])]);
  if (user.homeroomClassIds && user.homeroomClassIds.length > 0) roles.add('wali_kelas');
  if (user.supervisedEkskulIds && user.supervisedEkskulIds.length > 0) roles.add('pembina_ekskul');
  return Array.from(roles);
}

export function hasRoleClient(user: AuthUser | null | undefined, ...allowed: UserRole[]): boolean {
  if (!user) return false;
  const effective = getEffectiveRolesClient(user);
  return allowed.some((r) => effective.includes(r));
}

export function formatUserRolesLabel(user: AuthUser | null | undefined): string {
  if (!user) return '-';
  const extras = new Set<UserRole>(user.additionalRoles || []);
  if (user.homeroomClassIds && user.homeroomClassIds.length > 0) extras.add('wali_kelas');
  if (user.supervisedEkskulIds && user.supervisedEkskulIds.length > 0) extras.add('pembina_ekskul');
  extras.delete(user.role);
  const extraArr = Array.from(extras);
  if (extraArr.length === 0) return roleLabel(user.role);
  return `${roleLabel(user.role)} · ${extraArr.map(roleLabel).join(', ')}`;
}

export function capaianKurikulumMerdekaClient(
  nilaiAngka: number | string | null | undefined,
  nilaiHuruf: string | undefined,
  format: GradeFormat,
  ranges?: CapaianRange[] | null
): string {
  const rules =
    Array.isArray(ranges) && ranges.length > 0
      ? [...ranges].sort((a, b) => Number(b.min) - Number(a.min))
      : DEFAULT_CAPAIAN_RANGES_CLIENT;
  const pickTier = (idx: number, fallback: string) =>
    rules[idx]?.label || rules[rules.length - 1]?.label || fallback;

  if (format === 'huruf') {
    const h = (nilaiHuruf || '').trim().toUpperCase();
    if (h === 'A') return pickTier(0, 'Sangat Berkembang');
    if (h === 'B') return pickTier(1, 'Berkembang Sesuai Harapan');
    if (h === 'C') return pickTier(2, 'Sedang Berkembang');
    if (h === 'D') return pickTier(3, 'Mulai Berkembang');
    if (h === 'E') return rules[rules.length - 1]?.label || 'Perlu Bimbingan';
    return '-';
  }
  if (format === 'level') {
    const lvl = (nilaiHuruf || '').trim().toUpperCase();
    if (!lvl) return '-';
    if (lvl.includes('AL-QUR') || lvl.includes('IQRO 6') || lvl.includes('IQRO 5')) {
      return pickTier(0, 'Sangat Berkembang');
    }
    if (lvl.includes('IQRO 3') || lvl.includes('IQRO 4')) {
      return pickTier(1, 'Berkembang Sesuai Harapan');
    }
    return pickTier(2, 'Sedang Berkembang');
  }
  if (nilaiAngka === '' || nilaiAngka === null || nilaiAngka === undefined) return '-';
  const val = Number(nilaiAngka);
  if (Number.isNaN(val)) return '-';
  for (const r of rules) {
    if (val >= Number(r.min)) {
      return r.label;
    }
  }
  return rules[rules.length - 1]?.label || 'Perlu Bimbingan';
}

export function ekskulPredicateLabelClient(nilai?: string | null): string {
  const clean = (nilai || '').trim().toUpperCase();
  if (clean === 'A') return 'Sangat Baik';
  if (clean === 'B') return 'Baik';
  if (clean === 'C') return 'Cukup Baik';
  if (clean === 'D') return 'Kurang Baik';
  return clean || 'Baik';
}

export function roundUpScoreClient(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.ceil(Number(val.toFixed(6)));
}

export function clampAndRoundUpGradeClient(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, roundUpScoreClient(val)));
}

export function filterActiveSubMapelForTingkatClient<T extends { is_active?: boolean; tingkat?: number[] }>(
  subMapel: T[] | undefined | null,
  tingkat?: number | null
): T[] {
  if (!Array.isArray(subMapel)) return [];
  const target =
    tingkat !== undefined && tingkat !== null && Number.isFinite(Number(tingkat)) ? Number(tingkat) : null;
  return subMapel.filter((sm) => {
    if (sm.is_active === false) return false;
    if (!Array.isArray(sm.tingkat) || sm.tingkat.length === 0) return true;
    if (target === null) return true;
    return sm.tingkat.map(Number).includes(target);
  });
}
