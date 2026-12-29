import * as XLSX from 'xlsx';
import type { IStudent } from '../models.js';
import { roundUpScore } from '../utils.js';
import { normalizeSheetCompare } from './styles.js';

export function readWorkbookSafe(buffer: Buffer): XLSX.WorkBook {
  return XLSX.read(buffer, {
    type: 'buffer',
    cellFormula: false,
    cellHTML: false,
  });
}

export function matchStudentInList<T extends { _id: unknown; nisn?: string; nis?: string; nama: string }>(
  row: Record<string, unknown>,
  students: T[]
): T | undefined {
  const getVal = (candidates: string[]) => {
    for (const key of Object.keys(row)) {
      const k = String(key ?? '').trim().toLowerCase();
      if (candidates.includes(k)) {
        return String(row[key] ?? '').trim();
      }
    }
    return '';
  };

  const nisn = getVal(['nisn']);
  if (nisn) {
    const found = students.find((s) => String(s?.nisn ?? '').trim() === nisn);
    if (found) return found;
  }
  const nis = getVal(['nis']);
  if (nis) {
    const found = students.find((s) => String(s?.nis ?? '').trim() === nis);
    if (found) return found;
  }
  const nama = getVal(['nama murid', 'nama', 'nama siswa', 'nama peserta didik']).toLowerCase();
  if (nama) {
    const found = students.find((s) => String(s?.nama ?? '').trim().toLowerCase() === nama);
    if (found) return found;
  }
  return undefined;
}

function normalizeClassToken(name: string): string {
  return name
    .replace(/[:\\/?*\[\]]/g, ' ')
    .replace(/\bkelas\b/gi, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

export function extractDetectedClassFromSheet(grid: Array<Array<unknown>>, limitRow: number): string {
  for (let r = 0; r < Math.min(limitRow, grid.length); r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cellStr = String(row[c] ?? '').replace(/\s+/g, ' ').trim();
      if (!cellStr) continue;
      if (/^kelas$/i.test(cellStr)) {
        for (let k = c + 1; k < Math.min(c + 4, row.length); k++) {
          const nextVal = String(row[k] ?? '').replace(/^[:\s-]+/, '').trim();
          if (nextVal) return nextVal;
        }
      }
      const inlineMatch = cellStr.match(/^kelas\s*[:\-]\s*(.+)$/i);
      if (inlineMatch && inlineMatch[1].trim()) {
        return inlineMatch[1].trim();
      }
    }
  }
  return '';
}

export function parseOfficialEraporLeger(
  buffer: Buffer,
  students: IStudent[],
  preferredClassName?: string
): {
  sheetName: string;
  detectedClass?: string;
  matchedCount: number;
  totalRows: number;
  nationalSubjects: string[];
  scoresByStudent: Record<string, Record<string, number | null>>;
} {
  const wb = readWorkbookSafe(buffer);
  if (wb.SheetNames.length === 0) {
    throw new Error('File Excel eRapor resmi tidak memiliki sheet.');
  }

  let sheetName = wb.SheetNames[0];
  if (preferredClassName && wb.SheetNames.length > 1) {
    const normPref = normalizeSheetCompare(preferredClassName);
    const tokenPref = normalizeClassToken(preferredClassName);
    const matchedByName = wb.SheetNames.find((s) => {
      const ns = normalizeSheetCompare(s);
      const ts = normalizeClassToken(s);
      return (
        ns.includes(normPref) ||
        normPref.includes(ns) ||
        (tokenPref && ts && (ts === tokenPref || ts.includes(tokenPref) || tokenPref.includes(ts)))
      );
    });
    if (matchedByName) {
      sheetName = matchedByName;
    } else if (tokenPref) {
      // Fallback: check top-row "Kelas : ..." metadata inside each sheet
      for (const candidateName of wb.SheetNames) {
        const candidateGrid = XLSX.utils.sheet_to_json<Array<unknown>>(wb.Sheets[candidateName], {
          header: 1,
          defval: '',
        });
        const detected = extractDetectedClassFromSheet(candidateGrid, 8);
        if (detected && normalizeClassToken(detected) === tokenPref) {
          sheetName = candidateName;
          break;
        }
      }
    }
  }

  const ws = wb.Sheets[sheetName];
  const grid = XLSX.utils.sheet_to_json<Array<unknown>>(ws, { header: 1, defval: '' });

  // Locate main table header row (contains Nama / Nama Siswa / Nama Peserta Didik)
  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(25, grid.length); r++) {
    const rowCells = (grid[r] || []).map((c) => String(c ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase());
    const hasNameCol = rowCells.some(
      (c) =>
        c === 'nama' ||
        c === 'nama murid' ||
        c === 'nama siswa' ||
        c === 'nama peserta didik' ||
        c === 'nama lengkap'
    );
    if (hasNameCol && rowCells.filter(Boolean).length >= 3) {
      headerRowIdx = r;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Header tabel Leger eRapor tidak dikenali. Pastikan file memuat kolom "Nama" / "Nama Siswa" / "NISN" dan kolom nilai mata pelajaran.'
    );
  }

  const detectedClass = extractDetectedClassFromSheet(grid, headerRowIdx);

  // Determine where student data starts (e.g. official eRapor uses multi-row merged headers rows 4-7 and data starts row 8)
  const topHeaderCells = (grid[headerRowIdx] || []).map((c) =>
    String(c ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
  );
  let colIdxNoHint = topHeaderCells.findIndex((c) => ['no', 'no.', 'nomor'].includes(c));
  const colIdxNamaHint = topHeaderCells.findIndex((c) =>
    ['nama', 'nama murid', 'nama siswa', 'nama peserta didik', 'nama lengkap'].includes(c)
  );
  const colIdxNisnHint = topHeaderCells.findIndex((c) => ['nisn', 'nis / nisn', 'nis/nisn'].includes(c));
  const colIdxNisHint = topHeaderCells.findIndex((c) => c === 'nis');

  const headerKeywordSet = new Set([
    'no',
    'no.',
    'nomor',
    'nama',
    'nama murid',
    'nama siswa',
    'nama peserta didik',
    'nama lengkap',
    'nisn',
    'nis',
    'sakit',
    'izin',
    'ijin',
    'alpa',
    'alpha',
    'ketidakhadiran',
    'kehadiran',
    'mata pelajaran',
  ]);

  let dataStartRowIdx = headerRowIdx + 1;
  for (let r = headerRowIdx + 1; r < Math.min(grid.length, headerRowIdx + 12); r++) {
    const row = grid[r] || [];
    const namaCell = colIdxNamaHint >= 0 ? String(row[colIdxNamaHint] ?? '').trim() : '';
    const lowNama = namaCell.toLowerCase();
    const nisnCell = colIdxNisnHint >= 0 ? String(row[colIdxNisnHint] ?? '').trim() : '';
    const nisCell = colIdxNisHint >= 0 ? String(row[colIdxNisHint] ?? '').trim() : '';
    const noCell = colIdxNoHint >= 0 ? String(row[colIdxNoHint] ?? '').trim() : String(row[0] ?? '').trim();

    if (!namaCell || headerKeywordSet.has(lowNama)) {
      continue;
    }

    const numericCells = row.filter((v) => {
      const s = String(v ?? '').replace(',', '.').trim();
      return s !== '' && !Number.isNaN(Number(s));
    }).length;

    const hasNumericNo = /^\d+$/.test(noCell);
    const hasStudentId =
      (nisnCell && !headerKeywordSet.has(nisnCell.toLowerCase())) ||
      (nisCell && !headerKeywordSet.has(nisCell.toLowerCase()));

    if (hasNumericNo || hasStudentId || numericCells >= 2) {
      dataStartRowIdx = r;
      break;
    }
  }

  const headerEndRowIdx = Math.max(headerRowIdx, dataStartRowIdx - 1);

  // Build horizontal-merge lookup so banner cells like "MATA PELAJARAN" (E4:N4) or "Ketidakhadiran" (O4:Q6) are ignored
  const merges: XLSX.Range[] = Array.isArray(ws['!merges']) ? (ws['!merges'] as XLSX.Range[]) : [];
  const isHorizontalBannerCell = (r: number, c: number): boolean =>
    merges.some((m) => r >= m.s.r && r <= m.e.r && c >= m.s.c && c <= m.e.c && m.e.c > m.s.c);

  const bannerSkipSet = new Set([
    'mata pelajaran',
    'muatan pelajaran',
    'mapel',
    'muatan nasional',
    'muatan lokal',
    'mulok',
    'ketidakhadiran',
    'kehadiran',
    'absensi',
    'nilai rapor',
    'nilai',
    'rekapitulasi',
  ]);

  const skipSet = new Set([
    'no',
    'no.',
    'nomor',
    'nis',
    'nisn',
    'nis / nisn',
    'nis/nisn',
    'nama',
    'nama murid',
    'nama siswa',
    'nama peserta didik',
    'nama lengkap',
    'jk',
    'l/p',
    'jenis kelamin',
    'kelas',
    'rombel',
    'jumlah',
    'jumlah nilai',
    'total',
    'jml',
    'rata-rata',
    'rata rata',
    'rata2',
    'rerata',
    'rerata nilai',
    'nilai rata-rata',
    'rank',
    'ranking',
    'peringkat',
    'sakit',
    'izin',
    'ijin',
    'alpa',
    'alpha',
    'tanpa keterangan',
    'absen',
    'absensi',
    'kehadiran',
    'ketidakhadiran',
    'ket',
    'keterangan',
    'predikat',
    'sikap',
    'angka',
    'deskripsi',
  ]);

  let maxCols = 0;
  for (let r = headerRowIdx; r <= headerEndRowIdx; r++) {
    maxCols = Math.max(maxCols, (grid[r] || []).length);
  }

  let colIdxNisn = -1;
  let colIdxNis = -1;
  let colIdxNama = -1;
  const subjectColumns: Array<{ colIndex: number; label: string }> = [];

  for (let colIndex = 0; colIndex < maxCols; colIndex++) {
    let rawLabel = '';
    for (let r = headerEndRowIdx; r >= headerRowIdx; r--) {
      if (isHorizontalBannerCell(r, colIndex)) continue;
      const candidate = String((grid[r] || [])[colIndex] ?? '')
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!candidate) continue;
      if (bannerSkipSet.has(candidate.toLowerCase())) continue;
      rawLabel = candidate;
      break;
    }

    const low = rawLabel.toLowerCase();
    if (!low) continue;
    if (low === 'nisn') {
      colIdxNisn = colIndex;
      continue;
    }
    if (low === 'nis') {
      colIdxNis = colIndex;
      continue;
    }
    if (['nama', 'nama murid', 'nama siswa', 'nama peserta didik', 'nama lengkap'].includes(low)) {
      colIdxNama = colIndex;
      continue;
    }
    if (low === 'nis / nisn' || low === 'nis/nisn') {
      colIdxNisn = colIndex;
      continue;
    }
    if (skipSet.has(low) || low.startsWith('rata') || low.startsWith('jumlah') || low.startsWith('ketidakhadiran')) {
      continue;
    }
    subjectColumns.push({ colIndex, label: rawLabel });
  }

  if (subjectColumns.length === 0) {
    throw new Error('Tidak ditemukan kolom mata pelajaran muatan nasional pada file Leger eRapor yang diunggah.');
  }

  // Deduplicate subject labels if needed
  const seenLabels = new Map<string, number>();
  const nationalSubjects = subjectColumns.map((sc) => {
    const cnt = seenLabels.get(sc.label) || 0;
    seenLabels.set(sc.label, cnt + 1);
    const uniqueLabel = cnt === 0 ? sc.label : `${sc.label} (${cnt + 1})`;
    sc.label = uniqueLabel;
    return uniqueLabel;
  });

  const stripLeadingZeros = (v: string) => v.replace(/^0+/, '');

  const scoresByStudent: Record<string, Record<string, number | null>> = {};
  let matchedCount = 0;
  let totalRows = 0;

  for (let r = dataStartRowIdx; r < grid.length; r++) {
    const row = grid[r] || [];
    const namaRaw = colIdxNama >= 0 ? String(row[colIdxNama] ?? '').replace(/\s+/g, ' ').trim() : '';
    const nisnRaw = colIdxNisn >= 0 ? String(row[colIdxNisn] ?? '').trim() : '';
    const nisRaw = colIdxNis >= 0 ? String(row[colIdxNis] ?? '').trim() : '';

    if (!namaRaw && !nisnRaw && !nisRaw) continue;
    // Skip summary rows at bottom
    const lowName = namaRaw.toLowerCase();
    if (
      [
        'jumlah',
        'jumlah nilai',
        'rata-rata',
        'rata rata',
        'nilai rata-rata',
        'nilai tertinggi',
        'nilai terendah',
        'tertinggi',
        'terendah',
      ].includes(lowName)
    ) {
      continue;
    }

    totalRows++;

    const nisnNoZero = stripLeadingZeros(nisnRaw);
    const nisNoZero = stripLeadingZeros(nisRaw);

    const student =
      (nisnRaw
        ? students.find((s) => {
            const sNisn = (s.nisn || '').trim();
            if (!sNisn) return false;
            return sNisn === nisnRaw || (nisnNoZero.length >= 6 && stripLeadingZeros(sNisn) === nisnNoZero);
          })
        : undefined) ||
      (nisRaw
        ? students.find((s) => {
            const sNis = (s.nis || '').trim();
            if (!sNis) return false;
            return sNis === nisRaw || (nisNoZero.length >= 4 && stripLeadingZeros(sNis) === nisNoZero);
          })
        : undefined) ||
      (namaRaw
        ? students.find((s) => String(s?.nama ?? '').trim().replace(/\s+/g, ' ').toLowerCase() === lowName)
        : undefined);

    if (!student) continue;
    matchedCount++;

    const scoreMap: Record<string, number | null> = {};
    for (const sc of subjectColumns) {
      const rawVal = row[sc.colIndex];
      if (rawVal === '' || rawVal === null || rawVal === undefined || rawVal === '-') {
        scoreMap[sc.label] = null;
      } else {
        const cleaned = String(rawVal).replace(',', '.').trim();
        const num = Number(cleaned);
        scoreMap[sc.label] = Number.isFinite(num) ? roundUpScore(num) : null;
      }
    }
    scoresByStudent[String(student._id)] = scoreMap;
  }

  return {
    sheetName,
    ...(detectedClass ? { detectedClass } : {}),
    matchedCount,
    totalRows,
    nationalSubjects,
    scoresByStudent,
  };
}

// --- TRANSKRIP NILAI EXCEL HELPERS ---

