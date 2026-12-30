import { Readable } from 'stream';
import ExcelJS from 'exceljs';
import type { IStudent } from '../models.js';
import { roundUpScore } from '../utils.js';
import { normalizeSheetCompare } from './styles.js';

export interface CellMergeRange {
  s: { r: number; c: number };
  e: { r: number; c: number };
}

export interface ParsedSheet {
  name: string;
  grid: Array<Array<unknown>>;
  merges: CellMergeRange[];
}

export interface ParsedWorkbook {
  SheetNames: string[];
  Sheets: Record<string, ParsedSheet>;
}

const MAX_PARSED_ROWS = 10000;
const MAX_PARSED_COLS = 250;

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.toUpperCase().charCodeAt(i);
    if (code < 65 || code > 90) return -1;
    idx = idx * 26 + (code - 64);
  }
  return idx - 1;
}

function parseA1Ref(ref: string): { r: number; c: number } | null {
  const m = String(ref || '').trim().replace(/\$/g, '').match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return null;
  const c = columnLettersToIndex(m[1]);
  const r = Number(m[2]) - 1;
  if (c < 0 || !Number.isInteger(r) || r < 0) return null;
  return { r, c };
}

function parseA1Range(rangeStr: string): CellMergeRange | null {
  const parts = String(rangeStr || '').split(':');
  if (parts.length !== 2) return null;
  const s = parseA1Ref(parts[0]);
  const e = parseA1Ref(parts[1]);
  if (!s || !e) return null;
  return {
    s: { r: Math.min(s.r, e.r), c: Math.min(s.c, e.c) },
    e: { r: Math.max(s.r, e.r), c: Math.max(s.c, e.c) },
  };
}

function unwrapExcelJsCellValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined || depth > 4) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if ('error' in obj) return '';
    if ('richText' in obj && Array.isArray(obj.richText)) {
      return obj.richText.map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text ?? '') : '')).join('');
    }
    if ('result' in obj) {
      return unwrapExcelJsCellValue(obj.result, depth + 1);
    }
    if ('text' in obj) {
      return unwrapExcelJsCellValue(obj.text, depth + 1);
    }
    if ('formula' in obj || 'sharedFormula' in obj) {
      return '';
    }
  }
  return String(value);
}

function isZipBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07)
  );
}

function isLegacyOle2Buffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0
  );
}

function extractWorksheetData(ws: ExcelJS.Worksheet): ParsedSheet {
  const mergeStrings: string[] = Array.isArray((ws.model as { merges?: unknown })?.merges)
    ? ((ws.model as { merges: string[] }).merges)
    : [];
  const merges: CellMergeRange[] = [];
  for (const ms of mergeStrings) {
    const parsed = parseA1Range(ms);
    if (parsed) merges.push(parsed);
  }

  let maxRow = Math.min(ws.rowCount || 0, MAX_PARSED_ROWS);
  let maxCol = 0;

  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber > MAX_PARSED_ROWS) return;
    if (rowNumber > maxRow) maxRow = rowNumber;
    const cellCount = Math.min(row.cellCount || 0, MAX_PARSED_COLS);
    if (cellCount > maxCol) maxCol = cellCount;
    row.eachCell({ includeEmpty: false }, (_cell, colNumber) => {
      if (colNumber <= MAX_PARSED_COLS && colNumber > maxCol) {
        maxCol = colNumber;
      }
    });
  });

  // Include merge extents so header rows aren't clipped
  for (const m of merges) {
    if (m.e.r + 1 <= MAX_PARSED_ROWS && m.e.r + 1 > maxRow) maxRow = m.e.r + 1;
    if (m.e.c + 1 <= MAX_PARSED_COLS && m.e.c + 1 > maxCol) maxCol = m.e.c + 1;
  }

  const grid: Array<Array<unknown>> = [];
  for (let r = 1; r <= maxRow; r++) {
    const row = ws.getRow(r);
    const outRow: Array<unknown> = new Array(maxCol).fill('');
    for (let c = 1; c <= maxCol; c++) {
      const cell = row.getCell(c);
      // Match SheetJS behavior: only keep merged value on top-left master cell
      if (cell.isMerged && cell.master && cell.master.address !== cell.address) {
        outRow[c - 1] = '';
      } else {
        outRow[c - 1] = unwrapExcelJsCellValue(cell.value);
      }
    }
    grid.push(outRow);
  }

  return { name: ws.name, grid, merges };
}

export function sheetToGrid(sheet: ParsedSheet | undefined): Array<Array<unknown>> {
  return sheet ? sheet.grid : [];
}

export function sheetToRows(sheet: ParsedSheet | undefined): Array<Record<string, unknown>> {
  if (!sheet || sheet.grid.length < 2) return [];
  const headerRow = sheet.grid[0] || [];
  const usedHeaders = new Map<string, number>();
  let emptyCounter = 0;

  const headers = headerRow.map((raw) => {
    const base = String(raw ?? '').trim();
    if (!base) {
      const key = emptyCounter === 0 ? '__EMPTY' : `__EMPTY_${emptyCounter}`;
      emptyCounter += 1;
      return key;
    }
    const count = usedHeaders.get(base) || 0;
    usedHeaders.set(base, count + 1);
    return count === 0 ? base : `${base}_${count}`;
  });

  const rows: Array<Record<string, unknown>> = [];
  for (let r = 1; r < sheet.grid.length; r++) {
    const gridRow = sheet.grid[r] || [];
    let hasValue = false;
    const record: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      const val = c < gridRow.length && gridRow[c] !== null && gridRow[c] !== undefined ? gridRow[c] : '';
      if (val !== '') hasValue = true;
      record[headers[c]] = val;
    }
    if (hasValue) rows.push(record);
  }
  return rows;
}

export async function readWorkbookSafe(buffer: Buffer, filename?: string): Promise<ParsedWorkbook> {
  if (!buffer || buffer.length === 0) {
    throw new Error('File spreadsheet kosong atau tidak dapat dibaca.');
  }
  if (isLegacyOle2Buffer(buffer)) {
    throw new Error('Format .xls lama (Excel 97–2003) tidak lagi didukung. Buka file di Excel/LibreOffice lalu Simpan Sebagai .xlsx.');
  }

  const wb = new ExcelJS.Workbook();
  const ext = String(filename || '').toLowerCase();

  if (isZipBuffer(buffer)) {
    const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
    await wb.xlsx.load(arrayBuffer);
  } else if (ext.endsWith('.csv') || !buffer.subarray(0, Math.min(buffer.length, 4096)).includes(0x00)) {
    // Strip UTF-8 BOM if present so first column header stays clean
    const cleanBuf =
      buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf
        ? buffer.subarray(3)
        : buffer;
    await wb.csv.read(Readable.from([cleanBuf]), {
      map: (value: string) => value,
    });
  } else {
    throw new Error('Format file tidak didukung. Gunakan file Excel (.xlsx) atau CSV (.csv).');
  }

  const SheetNames: string[] = [];
  const Sheets: Record<string, ParsedSheet> = {};
  for (const ws of wb.worksheets) {
    const parsed = extractWorksheetData(ws);
    SheetNames.push(parsed.name);
    Sheets[parsed.name] = parsed;
  }

  return { SheetNames, Sheets };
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

export async function parseOfficialEraporLeger(
  buffer: Buffer,
  students: IStudent[],
  preferredClassName?: string,
  filename?: string
): Promise<{
  sheetName: string;
  detectedClass?: string;
  matchedCount: number;
  totalRows: number;
  nationalSubjects: string[];
  scoresByStudent: Record<string, Record<string, number | null>>;
}> {
  const wb = await readWorkbookSafe(buffer, filename);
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
        const candidateGrid = sheetToGrid(wb.Sheets[candidateName]);
        const detected = extractDetectedClassFromSheet(candidateGrid, 8);
        if (detected && normalizeClassToken(detected) === tokenPref) {
          sheetName = candidateName;
          break;
        }
      }
    }
  }

  const ws = wb.Sheets[sheetName];
  const grid = sheetToGrid(ws);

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
  const merges: CellMergeRange[] = ws.merges || [];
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

