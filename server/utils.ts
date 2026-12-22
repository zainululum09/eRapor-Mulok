import path from 'path';
import { GradeFormat } from './models.js';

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
  if (num < 1000) {
    const ratus = Math.floor(num / 100);
    const sisa = num % 100;
    return `${SATUAN[ratus]} Ratus${sisa > 0 ? ' ' + terbilangBulat(sisa) : ''}`;
  }
  return String(num);
}

export function angkaKeTerbilang(nilai?: number | null): string {
  if (nilai === null || nilai === undefined || Number.isNaN(Number(nilai))) {
    return '-';
  }
  const num = Number(nilai);
  const parts = String(num).split('.');
  const bulat = terbilangBulat(Number(parts[0]));
  if (parts.length > 1 && Number(parts[1]) > 0) {
    const desimal = parts[1]
      .split('')
      .map((d) => (d === '0' ? 'Nol' : SATUAN[Number(d)]))
      .join(' ');
    return `${bulat} Koma ${desimal}`;
  }
  return bulat;
}

export function hitungPredikat(
  nilaiAngka: number | null | undefined,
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
  if (nilaiAngka === null || nilaiAngka === undefined || Number.isNaN(Number(nilaiAngka))) {
    return '-';
  }
  const val = Number(nilaiAngka);
  const safeKkm = Math.max(0, Math.min(95, Number(kkm) || 75));
  const interval = (100 - safeKkm) / 3;
  if (val >= 100 - interval) return 'A (Sangat Baik)';
  if (val >= 100 - 2 * interval) return 'B (Baik)';
  if (val >= safeKkm) return 'C (Cukup)';
  return 'D (Perlu Bimbingan)';
}

export function generateUsername(namaLengkap: string): string {
  return String(namaLengkap ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function formatNamaDenganGelar(nama?: string, gelar?: string): string {
  const cleanNama = (nama || '').trim();
  const cleanGelar = (gelar || '').trim();
  if (!cleanNama) return '-';
  if (!cleanGelar) return cleanNama;
  return `${cleanNama}, ${cleanGelar}`;
}

export function escapeHtml(str: string | number | undefined | null): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeResolveInside(baseDir: string, targetName: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, targetName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

export interface CapaianRangeItem {
  label: string;
  min: number;
  max: number;
}

export const DEFAULT_CAPAIAN_RANGES_UTILS: CapaianRangeItem[] = [
  { label: 'Sangat Berkembang', min: 86, max: 100 },
  { label: 'Berkembang Sesuai Harapan', min: 76, max: 85 },
  { label: 'Sedang Berkembang', min: 66, max: 75 },
  { label: 'Mulai Berkembang', min: 56, max: 65 },
  { label: 'Perlu Bimbingan', min: 0, max: 55 },
];

export function capaianKurikulumMerdeka(
  nilaiAngka: number | null | undefined,
  nilaiHuruf: string | undefined,
  format: GradeFormat,
  ranges?: CapaianRangeItem[] | null
): string {
  const rules =
    Array.isArray(ranges) && ranges.length > 0
      ? [...ranges].sort((a, b) => Number(b.min) - Number(a.min))
      : DEFAULT_CAPAIAN_RANGES_UTILS;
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
  if (nilaiAngka === null || nilaiAngka === undefined || Number.isNaN(Number(nilaiAngka))) {
    return '-';
  }
  const val = Number(nilaiAngka);
  for (const r of rules) {
    if (val >= Number(r.min)) {
      return r.label;
    }
  }
  return rules[rules.length - 1]?.label || 'Perlu Bimbingan';
}

export function formatNipOrNuptk(nip?: string, nuptk?: string): string {
  const cleanNip = (nip || '').replace(/^NIP\.?\s*/i, '').trim();
  if (cleanNip) return `NIP. ${cleanNip}`;
  const cleanNuptk = (nuptk || '').replace(/^NUPTK\.?\s*/i, '').trim();
  if (cleanNuptk) return `NUPTK. ${cleanNuptk}`;
  return 'NIP. -';
}

export function trimTextMax(text: string, maxLen: number): string {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen).trim();
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > Math.floor(maxLen * 0.7)) {
    return sliced.slice(0, lastSpace).replace(/[,;:\-]+$/, '').trim();
  }
  return sliced;
}

export function ekskulPredicateLabel(nilai?: string | null): string {
  const clean = (nilai || '').trim().toUpperCase();
  if (clean === 'A') return 'Sangat Baik';
  if (clean === 'B') return 'Baik';
  if (clean === 'C') return 'Cukup Baik';
  if (clean === 'D') return 'Kurang Baik';
  return clean ? clean : 'Baik';
}

export function roundUpScore(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.ceil(Number(val.toFixed(6)));
}

export function clampAndRoundUpGrade(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, roundUpScore(val)));
}

export function sanitizeTingkatList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const item of raw) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 1 && n <= 12) {
      seen.add(n);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function filterActiveSubMapelForTingkat<T extends { is_active?: boolean; tingkat?: number[] }>(
  subMapel: T[] | undefined | null,
  tingkat?: number | null
): T[] {
  if (!Array.isArray(subMapel)) return [];
  const target = tingkat !== undefined && tingkat !== null && Number.isFinite(Number(tingkat)) ? Number(tingkat) : null;
  return subMapel.filter((sm) => {
    if (sm.is_active === false) return false;
    if (!Array.isArray(sm.tingkat) || sm.tingkat.length === 0) return true;
    if (target === null) return true;
    return sm.tingkat.map(Number).includes(target);
  });
}
