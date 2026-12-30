import type { IStudent, ITranskripSubject } from '../models.js';
import { normalizeSheetCompare } from './styles.js';
import {
  type CellMergeRange,
  extractDetectedClassFromSheet,
  matchStudentInList,
  readWorkbookSafe,
  sheetToGrid,
} from './parsers.js';

function normalizeMapelKey(raw: string): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/\([^)]*\)/g, (m) => ` ${m.slice(1, -1)} `)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type TranskripUploadMode = 'per_semester' | 'all_semesters';

export type TranskripMatchType = 'exact' | 'alias' | 'partial' | 'manual' | 'unmatched' | 'skipped';

export interface TranskripColumnMatchInfo {
  rawLabel: string;
  matchedSubjectId: string | null;
  matchedNamaMapel: string | null;
  matchType: TranskripMatchType;
  semestersFound?: number[];
}

function normalizeHeaderCellText(v: unknown): string {
  return String(v ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveSemesterSlot(
  smtNum: number,
  baseTaKelas9: string
): { tahun_ajaran: string; tingkat: 7 | 8 | 9; semester: 'Ganjil' | 'Genap' } {
  const m = String(baseTaKelas9 || '').match(/\b(20\d{2})\b/);
  if (!m) {
    throw new Error('Tahun Ajaran acuan Kelas 9 tidak valid (contoh: 2026/2027).');
  }
  const startYear = Number(m[1]);
  const offset = smtNum <= 2 ? -2 : smtNum <= 4 ? -1 : 0;
  const y = startYear + offset;
  return {
    tahun_ajaran: `${y}/${y + 1}`,
    tingkat: smtNum <= 2 ? 7 : smtNum <= 4 ? 8 : 9,
    semester: smtNum % 2 === 1 ? 'Ganjil' : 'Genap',
  };
}

function deriveTingkatFromKelasLabel(kelasLabel: string): 7 | 8 | 9 | null {
  const s = String(kelasLabel || '').trim();
  if (!s) return null;
  const digit = s.match(/(?:^|\s|kelas\s*)(7|8|9)(?:\b|[a-zA-Z])/i);
  if (digit) return Number(digit[1]) as 7 | 8 | 9;
  if (/\bIX\b/i.test(s) || /^IX[A-Z0-9\-\s]*$/i.test(s)) return 9;
  if (/\bVIII\b/i.test(s) || /^VIII[A-Z0-9\-\s]*$/i.test(s)) return 8;
  if (/\bVII\b/i.test(s) || /^VII[A-Z0-9\-\s]*$/i.test(s)) return 7;
  return null;
}

function extractAcademicPeriodFromSheet(
  grid: Array<Array<unknown>>,
  limitRow: number
): {
  tahunAjaran: string;
  semester: 'Ganjil' | 'Genap' | '';
  kelasLabel: string;
  tingkat: 7 | 8 | 9 | null;
} {
  let tahunAjaran = '';
  let semester: 'Ganjil' | 'Genap' | '' = '';
  const maxR = Math.min(Math.max(limitRow + 1, 6), grid.length);
  for (let r = 0; r < maxR; r++) {
    const row = grid[r] || [];
    const lineText = row.map((c) => normalizeHeaderCellText(c)).filter(Boolean).join(' ');
    if (!lineText) continue;
    if (!tahunAjaran) {
      const taMatch = lineText.match(/\b(20\d{2})\s*[\/\-]\s*(20\d{2})\b/);
      if (taMatch) {
        tahunAjaran = `${taMatch[1]}/${taMatch[2]}`;
      }
    }
    if (!semester) {
      const smtMatch = lineText.match(/\b(ganjil|genap)\b/i);
      if (smtMatch) {
        semester = smtMatch[1].toLowerCase() === 'genap' ? 'Genap' : 'Ganjil';
      }
    }
  }
  const kelasLabel = extractDetectedClassFromSheet(grid, Math.max(limitRow, 6));
  const tingkat = deriveTingkatFromKelasLabel(kelasLabel);
  return { tahunAjaran, semester, kelasLabel, tingkat };
}

function parseSmtSubHeader(raw: string): number | null {
  const s = normalizeHeaderCellText(raw);
  if (!s) return null;
  const m = s.match(/^(?:smt|semester)\s*\.?\s*([1-6])$/i);
  if (!m) return null;
  return Number(m[1]);
}

function matchColumnToTranskripSubjectDetailed(
  rawHeader: string,
  subjects: Array<Pick<ITranskripSubject, '_id' | 'nama_mapel' | 'aliases' | 'kategori'>>
): { subj: Pick<ITranskripSubject, '_id' | 'nama_mapel' | 'aliases' | 'kategori'>; matchType: 'exact' | 'alias' | 'partial' } | undefined {
  const normHeader = normalizeMapelKey(rawHeader);
  if (!normHeader) return undefined;
  const headerCompact = normHeader.replace(/\s+/g, '');

  const stripMulokPrefix = (s: string) => s.replace(/^(muatan lokal|mulok)\s+/i, '').trim();
  const normHeaderStripped = stripMulokPrefix(normHeader);

  // 1a. Exact match on nama_mapel
  for (const subj of subjects) {
    const nc = normalizeMapelKey(subj.nama_mapel);
    if (!nc) continue;
    if (nc === normHeader || nc.replace(/\s+/g, '') === headerCompact) {
      return { subj, matchType: 'exact' };
    }
    if (stripMulokPrefix(nc) === normHeaderStripped && normHeaderStripped.length >= 3) {
      return { subj, matchType: 'exact' };
    }
  }

  // 1b. Exact match on aliases
  for (const subj of subjects) {
    const aliases = Array.isArray(subj.aliases) ? subj.aliases : [];
    for (const alias of aliases) {
      const nc = normalizeMapelKey(alias);
      if (!nc) continue;
      if (nc === normHeader || nc.replace(/\s+/g, '') === headerCompact) {
        return { subj, matchType: 'alias' };
      }
      if (stripMulokPrefix(nc) === normHeaderStripped && normHeaderStripped.length >= 3) {
        return { subj, matchType: 'alias' };
      }
    }
  }

  // 2. Partial match ONLY for distinctive phrases (>= 5-6 chars)
  let bestMatch: { subj: Pick<ITranskripSubject, '_id' | 'nama_mapel' | 'aliases' | 'kategori'>; score: number } | undefined;
  for (const subj of subjects) {
    const candidates = [subj.nama_mapel, ...(Array.isArray(subj.aliases) ? subj.aliases : [])];
    for (const cand of candidates) {
      const nc = stripMulokPrefix(normalizeMapelKey(cand));
      if (nc.length < 5) continue;
      if (normHeaderStripped.includes(nc) || (normHeaderStripped.length >= 6 && nc.includes(normHeaderStripped))) {
        const score = Math.min(nc.length, normHeaderStripped.length);
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = { subj, score };
        }
      }
    }
  }

  if (bestMatch) {
    return { subj: bestMatch.subj, matchType: 'partial' };
  }
  return undefined;
}

async function analyzeTranskripLegerWorkbook(params: {
  buffer: Buffer;
  filename?: string;
  students: IStudent[];
  subjects: ITranskripSubject[];
  preferredSheetName?: string;
  uploadMode?: 'auto' | TranskripUploadMode;
  baseTaKelas9?: string;
  columnMappings?: Record<string, string>;
  collectEntries: boolean;
}): Promise<{
  detectedMode: TranskripUploadMode;
  detectedTahunAjaran: string;
  detectedSemester: 'Ganjil' | 'Genap' | '';
  detectedKelasLabel: string;
  detectedTingkat: 7 | 8 | 9 | null;
  detectedSemestersPresent: number[];
  sheetNamesProcessed: string[];
  matchedStudents: number;
  totalRows: number;
  columns: TranskripColumnMatchInfo[];
  hasUnmatched: boolean;
  matchedSubjectLabels: Array<{ column: string; transkripSubjectId: string; namaMapel: string }>;
  unmatchedColumns: string[];
  unmatchedStudentSamples: string[];
  entries: Array<{
    student_id: string;
    nisn: string;
    nama: string;
    tahun_ajaran: string;
    semester: 'Ganjil' | 'Genap';
    tingkat: number;
    kelas_label: string;
    transkrip_subject_id: string;
    nilai: number;
  }>;
}> {
  const wb = await readWorkbookSafe(params.buffer, params.filename);
  if (wb.SheetNames.length === 0) {
    throw new Error('File Excel Leger tidak memiliki sheet.');
  }

  const ignoreSheetNames = new Set(['panduan', 'petunjuk', 'info', 'readme', 'petunjuk pengisian']);
  let targetSheets = wb.SheetNames.filter((name) => !ignoreSheetNames.has(name.trim().toLowerCase()));
  if (params.preferredSheetName) {
    const normPref = normalizeSheetCompare(params.preferredSheetName);
    const filtered = targetSheets.filter((name) => normalizeSheetCompare(name).includes(normPref));
    if (filtered.length > 0) targetSheets = filtered;
  }
  if (targetSheets.length === 0) {
    targetSheets = [wb.SheetNames[0]];
  }

  const stripLeadingZeros = (v: string) => v.replace(/^0+/, '');
  const subjectById = new Map<string, ITranskripSubject>(params.subjects.map((s) => [String(s._id), s]));
  const overrides = params.columnMappings || {};

  const matchedStudentIds = new Set<string>();
  const matchedColMap = new Map<string, { column: string; transkripSubjectId: string; namaMapel: string }>();
  const columnInfoMap = new Map<string, TranskripColumnMatchInfo>();
  const unmatchedColSet = new Set<string>();
  const unmatchedStudentSamples: string[] = [];
  const semestersPresentSet = new Set<number>();
  const entryBuckets = new Map<
    string,
    {
      student_id: string;
      nisn: string;
      nama: string;
      tahun_ajaran: string;
      semester: 'Ganjil' | 'Genap';
      tingkat: number;
      kelas_label: string;
      transkrip_subject_id: string;
      values: number[];
    }
  >();

  let totalRows = 0;
  const sheetNamesProcessed: string[] = [];
  let detectedMode: TranskripUploadMode =
    params.uploadMode === 'all_semesters' ? 'all_semesters' : 'per_semester';
  let modeLocked = params.uploadMode === 'per_semester' || params.uploadMode === 'all_semesters';
  let detectedTahunAjaran = '';
  let detectedSemester: 'Ganjil' | 'Genap' | '' = '';
  let detectedKelasLabel = '';
  let detectedTingkat: 7 | 8 | 9 | null = null;

  const headerKeywordSet = new Set([
    'no', 'no.', 'nomor', 'nama', 'nama murid', 'nama siswa', 'nama peserta didik', 'nama lengkap',
    'nisn', 'nis', 'sakit', 'izin', 'ijin', 'alpa', 'alpha', 'ketidakhadiran', 'kehadiran', 'mata pelajaran',
  ]);
  const bannerSkipSet = new Set([
    'mata pelajaran', 'muatan pelajaran', 'mapel', 'muatan nasional', 'muatan lokal', 'mulok',
    'ketidakhadiran', 'kehadiran', 'absensi', 'nilai rapor', 'nilai', 'rekapitulasi',
  ]);
  const skipSet = new Set([
    'no', 'no.', 'nomor', 'nis', 'nisn', 'nis / nisn', 'nis/nisn', 'nama', 'nama murid', 'nama siswa',
    'nama peserta didik', 'nama lengkap', 'jk', 'l/p', 'jenis kelamin', 'kelas', 'kelas saat ini', 'rombel',
    'jumlah', 'jumlah nilai', 'total', 'jml', 'rata-rata', 'rata rata', 'rata2', 'rerata', 'rerat a', 'rerata nilai',
    'nilai rata-rata', 'rank', 'ranking', 'peringkat', 'sakit', 'izin', 'ijin', 'alpa', 'alpha',
    'tanpa keterangan', 'absen', 'absensi', 'kehadiran', 'ketidakhadiran', 'ket', 'keterangan', 'predikat',
    'sikap', 'angka', 'deskripsi', 'catatan', 'ranking kelas',
  ]);

  const resolveColumnMapping = (
    rawLabel: string
  ): { subject?: ITranskripSubject; matchType: TranskripMatchType } => {
    if (Object.prototype.hasOwnProperty.call(overrides, rawLabel)) {
      const ov = String(overrides[rawLabel] ?? '').trim();
      if (ov === '__SKIP__') {
        return { matchType: 'skipped' };
      }
      const subj = subjectById.get(ov);
      if (subj) {
        return { subject: subj, matchType: 'manual' };
      }
    }
    const auto = matchColumnToTranskripSubjectDetailed(rawLabel, params.subjects);
    if (auto) {
      const subjDoc = subjectById.get(String(auto.subj._id));
      if (subjDoc) {
        return { subject: subjDoc, matchType: auto.matchType };
      }
    }
    return { matchType: 'unmatched' };
  };

  for (const sheetName of targetSheets) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const grid = sheetToGrid(ws);
    if (grid.length < 2) continue;

    const merges: CellMergeRange[] = ws.merges || [];
    const findMergeAt = (r: number, c: number): CellMergeRange | undefined =>
      merges.find((m) => r >= m.s.r && r <= m.e.r && c >= m.s.c && c <= m.e.c);
    const mergedTextAt = (r: number, c: number): string => {
      const m = findMergeAt(r, c);
      if (m) {
        return normalizeHeaderCellText((grid[m.s.r] || [])[m.s.c]);
      }
      return normalizeHeaderCellText((grid[r] || [])[c]);
    };
    const isWideHorizontalMerge = (r: number, c: number, maxSpan: number): boolean => {
      const m = findMergeAt(r, c);
      if (!m) return false;
      return m.e.c - m.s.c + 1 > maxSpan;
    };

    let headerRowIdx = -1;
    for (let r = 0; r < Math.min(25, grid.length); r++) {
      const rowCells = (grid[r] || []).map((c) => normalizeHeaderCellText(c).toLowerCase());
      const hasNameCol = rowCells.some((c) =>
        ['nama', 'nama murid', 'nama siswa', 'nama peserta didik', 'nama lengkap'].includes(c)
      );
      if (hasNameCol && rowCells.filter(Boolean).length >= 3) {
        headerRowIdx = r;
        break;
      }
    }
    if (headerRowIdx === -1) continue;

    // Expand headerRowIdx upwards if NAMA/NO is vertically merged starting earlier
    const topNameCol = (grid[headerRowIdx] || []).findIndex((c) =>
      ['nama', 'nama murid', 'nama siswa', 'nama peserta didik', 'nama lengkap'].includes(
        normalizeHeaderCellText(c).toLowerCase()
      )
    );
    const nameMerge = topNameCol >= 0 ? findMergeAt(headerRowIdx, topNameCol) : undefined;
    if (nameMerge && nameMerge.s.r < headerRowIdx) {
      headerRowIdx = nameMerge.s.r;
    }

    const topHeaderCells = Array.from({ length: (grid[headerRowIdx] || []).length }, (_, c) =>
      mergedTextAt(headerRowIdx, c).toLowerCase()
    );
    const colIdxNoHint = topHeaderCells.findIndex((c) => ['no', 'no.', 'nomor'].includes(c));
    const colIdxNamaHint = topHeaderCells.findIndex((c) =>
      ['nama', 'nama murid', 'nama siswa', 'nama peserta didik', 'nama lengkap'].includes(c)
    );
    const colIdxNisnHint = topHeaderCells.findIndex((c) => ['nisn', 'nis / nisn', 'nis/nisn'].includes(c));
    const colIdxNisHint = topHeaderCells.findIndex((c) => c === 'nis');

    let dataStartRowIdx = headerRowIdx + 1;
    for (let r = headerRowIdx + 1; r < Math.min(grid.length, headerRowIdx + 12); r++) {
      const row = grid[r] || [];
      const namaCell = colIdxNamaHint >= 0 ? normalizeHeaderCellText(row[colIdxNamaHint]) : '';
      const lowNama = namaCell.toLowerCase();
      const nisnCell = colIdxNisnHint >= 0 ? normalizeHeaderCellText(row[colIdxNisnHint]) : '';
      const nisCell = colIdxNisHint >= 0 ? normalizeHeaderCellText(row[colIdxNisHint]) : '';
      const noCell = colIdxNoHint >= 0 ? normalizeHeaderCellText(row[colIdxNoHint]) : normalizeHeaderCellText(row[0]);
      if (!namaCell || headerKeywordSet.has(lowNama) || parseSmtSubHeader(namaCell) !== null) continue;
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

    // Detect mode from sheet if auto
    let sheetHasSmtCols = false;
    for (let r = headerRowIdx; r <= headerEndRowIdx; r++) {
      let smtCount = 0;
      const rowLen = (grid[r] || []).length;
      for (let c = 0; c < rowLen; c++) {
        if (parseSmtSubHeader(mergedTextAt(r, c)) !== null) smtCount++;
      }
      if (smtCount >= 2) {
        sheetHasSmtCols = true;
        break;
      }
    }
    const topBannerText = grid
      .slice(0, Math.min(headerRowIdx + 1, 5))
      .map((row) => (row || []).map((c) => normalizeHeaderCellText(c)).join(' '))
      .join(' ');
    const titleLooksAllSemesters = /semester\s*1\s*(?:s\.?\s*d\.?|sampai|\-|–)\s*6/i.test(topBannerText);
    if (!modeLocked && (sheetHasSmtCols || titleLooksAllSemesters)) {
      detectedMode = 'all_semesters';
      modeLocked = true;
    }

    const isSheetAllSemesters =
      params.uploadMode === 'all_semesters' || (params.uploadMode !== 'per_semester' && (sheetHasSmtCols || titleLooksAllSemesters));

    const periodInfo = extractAcademicPeriodFromSheet(grid, headerRowIdx);
    if (!detectedTahunAjaran && periodInfo.tahunAjaran) detectedTahunAjaran = periodInfo.tahunAjaran;
    if (!detectedSemester && periodInfo.semester) detectedSemester = periodInfo.semester;
    if (!detectedKelasLabel && periodInfo.kelasLabel) detectedKelasLabel = periodInfo.kelasLabel;
    if (!detectedTingkat && periodInfo.tingkat) detectedTingkat = periodInfo.tingkat;

    const sheetKelasLabel = periodInfo.kelasLabel || sheetName;
    sheetNamesProcessed.push(sheetName);

    let maxCols = 0;
    for (let r = headerRowIdx; r <= headerEndRowIdx; r++) {
      maxCols = Math.max(maxCols, (grid[r] || []).length);
    }
    for (const m of merges) {
      if (m.s.r >= headerRowIdx && m.s.r <= headerEndRowIdx) {
        maxCols = Math.max(maxCols, m.e.c + 1);
      }
    }

    let colIdxNisn = -1;
    let colIdxNis = -1;
    let colIdxNama = -1;
    const mappedColumns: Array<{ colIndex: number; label: string; subject: ITranskripSubject; smtNum?: number }> = [];

    if (isSheetAllSemesters) {
      // Find identity columns first
      for (let colIndex = 0; colIndex < maxCols; colIndex++) {
        let idLabel = '';
        for (let r = headerEndRowIdx; r >= headerRowIdx; r--) {
          const t = mergedTextAt(r, colIndex);
          if (t) {
            idLabel = t.toLowerCase();
            break;
          }
        }
        if (colIdxNisn === -1 && (idLabel === 'nisn' || idLabel === 'nis / nisn' || idLabel === 'nis/nisn')) {
          colIdxNisn = colIndex;
        } else if (colIdxNis === -1 && idLabel === 'nis') {
          colIdxNis = colIndex;
        } else if (
          colIdxNama === -1 &&
          ['nama', 'nama murid', 'nama siswa', 'nama peserta didik', 'nama lengkap'].includes(idLabel)
        ) {
          colIdxNama = colIndex;
        }
      }

      let lastGroupLabel = '';
      const seenAllSmtCols = new Set<number>();

      for (let colIndex = 0; colIndex < maxCols; colIndex++) {
        if (colIndex === colIdxNisn || colIndex === colIdxNis || colIndex === colIdxNama) continue;
        // Find Smt1..Smt6 sub-header near bottom of header block
        let smtNum: number | null = null;
        let smtRow = -1;
        for (let r = headerEndRowIdx; r >= headerRowIdx; r--) {
          const cellText = mergedTextAt(r, colIndex);
          if (!cellText) continue;
          const low = cellText.toLowerCase();
          if (low.startsWith('rerata') || low.startsWith('rata') || low === 'rerat a') {
            smtNum = -1; // mark as skip (average column)
            break;
          }
          const parsed = parseSmtSubHeader(cellText);
          if (parsed !== null) {
            smtNum = parsed;
            smtRow = r;
            break;
          }
        }
        if (smtNum === null || smtNum === -1) continue;

        // Walk upward to find parent subject group label (ignore giant banner spanning > 10 cols)
        let rawLabel = '';
        for (let r = smtRow - 1; r >= headerRowIdx; r--) {
          if (isWideHorizontalMerge(r, colIndex, 10)) continue;
          const cellText = mergedTextAt(r, colIndex);
          if (!cellText) continue;
          const low = cellText.toLowerCase();
          if (bannerSkipSet.has(low) || parseSmtSubHeader(cellText) !== null) continue;
          rawLabel = cellText;
          break;
        }
        if (!rawLabel && lastGroupLabel && smtNum > 1) {
          rawLabel = lastGroupLabel;
        }
        if (rawLabel) {
          lastGroupLabel = rawLabel;
        } else {
          continue;
        }

        const resolved = resolveColumnMapping(rawLabel);
        const existingInfo = columnInfoMap.get(rawLabel);
        const smtSet = new Set<number>(existingInfo?.semestersFound || []);
        smtSet.add(smtNum);

        if (resolved.subject) {
          columnInfoMap.set(rawLabel, {
            rawLabel,
            matchedSubjectId: String(resolved.subject._id),
            matchedNamaMapel: resolved.subject.nama_mapel,
            matchType: resolved.matchType,
            semestersFound: Array.from(smtSet).sort((a, b) => a - b),
          });
          matchedColMap.set(`${rawLabel}__${String(resolved.subject._id)}`, {
            column: rawLabel,
            transkripSubjectId: String(resolved.subject._id),
            namaMapel: resolved.subject.nama_mapel,
          });
          mappedColumns.push({ colIndex, label: rawLabel, subject: resolved.subject, smtNum });
        } else if (resolved.matchType === 'skipped') {
          columnInfoMap.set(rawLabel, {
            rawLabel,
            matchedSubjectId: null,
            matchedNamaMapel: null,
            matchType: 'skipped',
            semestersFound: Array.from(smtSet).sort((a, b) => a - b),
          });
        } else {
          unmatchedColSet.add(rawLabel);
          columnInfoMap.set(rawLabel, {
            rawLabel,
            matchedSubjectId: null,
            matchedNamaMapel: null,
            matchType: 'unmatched',
            semestersFound: Array.from(smtSet).sort((a, b) => a - b),
          });
        }
        seenAllSmtCols.add(colIndex);
      }

      // Check which semesters actually have numeric values in student rows
      for (let r = dataStartRowIdx; r < grid.length; r++) {
        const row = grid[r] || [];
        const namaRaw = colIdxNama >= 0 ? normalizeHeaderCellText(row[colIdxNama]) : '';
        const nisnRaw = colIdxNisn >= 0 ? normalizeHeaderCellText(row[colIdxNisn]) : '';
        if (!namaRaw && !nisnRaw) continue;
        for (const colIndex of seenAllSmtCols) {
          let smtNum: number | null = null;
          for (let hr = headerEndRowIdx; hr >= headerRowIdx; hr--) {
            const p = parseSmtSubHeader(mergedTextAt(hr, colIndex));
            if (p !== null) {
              smtNum = p;
              break;
            }
          }
          if (smtNum === null) continue;
          const v = row[colIndex];
          if (v === '' || v === null || v === undefined || v === '-') continue;
          const n = Number(String(v).replace(',', '.').trim());
          if (Number.isFinite(n) && n >= 0 && n <= 100) {
            semestersPresentSet.add(smtNum);
          }
        }
      }
    } else {
      // PER SEMESTER mode (Gambar 2)
      for (let colIndex = 0; colIndex < maxCols; colIndex++) {
        let rawLabel = '';
        for (let r = headerEndRowIdx; r >= headerRowIdx; r--) {
          if (isWideHorizontalMerge(r, colIndex, 1)) {
            // Skip horizontal merges across > 1 col (e.g. "MATA PELAJARAN" banner)
            continue;
          }
          const candidate = mergedTextAt(r, colIndex);
          if (!candidate) continue;
          if (bannerSkipSet.has(candidate.toLowerCase())) continue;
          rawLabel = candidate;
          break;
        }
        const low = rawLabel.toLowerCase();
        if (!low) continue;
        if (low === 'nisn' || low === 'nis / nisn' || low === 'nis/nisn') {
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
        if (skipSet.has(low) || low.startsWith('rata') || low.startsWith('rerata') || low.startsWith('jumlah') || low.startsWith('ketidakhadiran')) {
          continue;
        }

        const resolved = resolveColumnMapping(rawLabel);
        if (resolved.subject) {
          mappedColumns.push({ colIndex, label: rawLabel, subject: resolved.subject });
          matchedColMap.set(`${rawLabel}__${String(resolved.subject._id)}`, {
            column: rawLabel,
            transkripSubjectId: String(resolved.subject._id),
            namaMapel: resolved.subject.nama_mapel,
          });
          columnInfoMap.set(rawLabel, {
            rawLabel,
            matchedSubjectId: String(resolved.subject._id),
            matchedNamaMapel: resolved.subject.nama_mapel,
            matchType: resolved.matchType,
          });
        } else if (resolved.matchType === 'skipped') {
          columnInfoMap.set(rawLabel, {
            rawLabel,
            matchedSubjectId: null,
            matchedNamaMapel: null,
            matchType: 'skipped',
          });
        } else {
          unmatchedColSet.add(rawLabel);
          columnInfoMap.set(rawLabel, {
            rawLabel,
            matchedSubjectId: null,
            matchedNamaMapel: null,
            matchType: 'unmatched',
          });
        }
      }
    }

    if (params.collectEntries && mappedColumns.length === 0) continue;

    for (let r = dataStartRowIdx; r < grid.length; r++) {
      const row = grid[r] || [];
      const namaRaw = colIdxNama >= 0 ? normalizeHeaderCellText(row[colIdxNama]) : '';
      const nisnRaw = colIdxNisn >= 0 ? normalizeHeaderCellText(row[colIdxNisn]) : '';
      const nisRaw = colIdxNis >= 0 ? normalizeHeaderCellText(row[colIdxNis]) : '';
      if (!namaRaw && !nisnRaw && !nisRaw) continue;
      const lowName = namaRaw.toLowerCase();
      if (
        ['jumlah', 'jumlah nilai', 'rata-rata', 'rata rata', 'nilai rata-rata', 'nilai tertinggi', 'nilai terendah', 'tertinggi', 'terendah'].includes(lowName)
      ) {
        continue;
      }

      totalRows++;
      const nisnNoZero = stripLeadingZeros(nisnRaw);
      const nisNoZero = stripLeadingZeros(nisRaw);

      const student =
        (nisnRaw
          ? params.students.find((s) => {
              const sNisn = String(s.nisn || '').trim();
              if (!sNisn) return false;
              return sNisn === nisnRaw || (nisnNoZero.length >= 6 && stripLeadingZeros(sNisn) === nisnNoZero);
            })
          : undefined) ||
        (nisRaw
          ? params.students.find((s) => {
              const sNis = String(s.nis || '').trim();
              if (!sNis) return false;
              return sNis === nisRaw || (nisNoZero.length >= 4 && stripLeadingZeros(sNis) === nisNoZero);
            })
          : undefined) ||
        (namaRaw
          ? params.students.find((s) => String(s.nama || '').trim().replace(/\s+/g, ' ').toLowerCase() === lowName)
          : undefined);

      if (!student) {
        if (unmatchedStudentSamples.length < 15 && namaRaw) {
          unmatchedStudentSamples.push(nisnRaw ? `${namaRaw} (${nisnRaw})` : namaRaw);
        }
        continue;
      }
      matchedStudentIds.add(String(student._id));

      if (!params.collectEntries) continue;

      for (const mc of mappedColumns) {
        const rawVal = row[mc.colIndex];
        if (rawVal === '' || rawVal === null || rawVal === undefined || rawVal === '-') continue;
        const cleaned = String(rawVal).replace(',', '.').trim();
        const num = Number(cleaned);
        if (!Number.isFinite(num) || num < 0 || num > 100) continue;
        const rounded = Math.round(num * 100) / 100;

        if (isSheetAllSemesters && mc.smtNum) {
          if (!params.baseTaKelas9) {
            throw new Error('Tahun Ajaran acuan Kelas 9 wajib diisi untuk upload mode Semua Semester.');
          }
          const slot = resolveSemesterSlot(mc.smtNum, params.baseTaKelas9);
          const key = `${String(student._id)}__${slot.tahun_ajaran}__${slot.semester}__${String(mc.subject._id)}`;
          const existing = entryBuckets.get(key);
          if (existing) {
            existing.values.push(rounded);
          } else {
            entryBuckets.set(key, {
              student_id: String(student._id),
              nisn: student.nisn || nisnRaw || '',
              nama: student.nama,
              tahun_ajaran: slot.tahun_ajaran,
              semester: slot.semester,
              tingkat: slot.tingkat,
              kelas_label: sheetKelasLabel,
              transkrip_subject_id: String(mc.subject._id),
              values: [rounded],
            });
          }
        } else {
          const key = `${String(student._id)}__${String(mc.subject._id)}`;
          const existing = entryBuckets.get(key);
          if (existing) {
            existing.values.push(rounded);
          } else {
            entryBuckets.set(key, {
              student_id: String(student._id),
              nisn: student.nisn || nisnRaw || '',
              nama: student.nama,
              tahun_ajaran: '',
              semester: 'Ganjil',
              tingkat: 0,
              kelas_label: sheetKelasLabel,
              transkrip_subject_id: String(mc.subject._id),
              values: [rounded],
            });
          }
        }
      }
    }
  }

  if (sheetNamesProcessed.length === 0) {
    throw new Error('Tidak ditemukan tabel leger yang valid pada file Excel yang diunggah. Pastikan memuat kolom Nama/NISN dan kolom mata pelajaran.');
  }

  const entries = Array.from(entryBuckets.values()).map(({ values, ...rest }) => ({
    ...rest,
    nilai: Math.round((values.reduce((acc, v) => acc + v, 0) / values.length) * 100) / 100,
  }));

  const columns = Array.from(columnInfoMap.values());
  return {
    detectedMode,
    detectedTahunAjaran,
    detectedSemester,
    detectedKelasLabel,
    detectedTingkat,
    detectedSemestersPresent: Array.from(semestersPresentSet).sort((a, b) => a - b),
    sheetNamesProcessed,
    matchedStudents: matchedStudentIds.size,
    totalRows,
    columns,
    hasUnmatched: columns.some((c) => c.matchType === 'unmatched'),
    matchedSubjectLabels: Array.from(matchedColMap.values()),
    unmatchedColumns: Array.from(unmatchedColSet),
    unmatchedStudentSamples,
    entries,
  };
}

export async function inspectTranskripLegerWorkbook(params: {
  buffer: Buffer;
  filename?: string;
  students: IStudent[];
  subjects: ITranskripSubject[];
  preferredSheetName?: string;
  uploadMode?: 'auto' | TranskripUploadMode;
}) {
  const res = await analyzeTranskripLegerWorkbook({
    ...params,
    collectEntries: false,
  });
  return {
    detectedMode: res.detectedMode,
    detectedTahunAjaran: res.detectedTahunAjaran,
    detectedSemester: res.detectedSemester,
    detectedKelasLabel: res.detectedKelasLabel,
    detectedTingkat: res.detectedTingkat,
    detectedSemestersPresent: res.detectedSemestersPresent,
    sheetNamesProcessed: res.sheetNamesProcessed,
    matchedStudents: res.matchedStudents,
    totalRows: res.totalRows,
    columns: res.columns,
    hasUnmatched: res.hasUnmatched,
    unmatchedStudentSamples: res.unmatchedStudentSamples,
  };
}

export async function parseTranskripLegerWorkbook(params: {
  buffer: Buffer;
  filename?: string;
  students: IStudent[];
  subjects: ITranskripSubject[];
  preferredSheetName?: string;
  uploadMode?: 'auto' | TranskripUploadMode;
  baseTaKelas9?: string;
  columnMappings?: Record<string, string>;
}) {
  return analyzeTranskripLegerWorkbook({
    ...params,
    collectEntries: true,
  });
}

