import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { IAttendance, IClass, IExtracurricular, IGrade, IStudent, ISubject, ITranskripSubject } from './models.js';
import { LegerPdfPayload } from './pdf.js';
import { filterActiveSubMapelForTingkat, roundUpScore } from './utils.js';

const FONT_TAHOMA: Partial<ExcelJS.Font> = { name: 'Tahoma', size: 10 };
const FONT_HEADER: Partial<ExcelJS.Font> = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
const FILL_EMERALD: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0C4A36' } };
const FILL_EMERALD_MID: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
const FILL_EMERALD_SUB: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } };
const FILL_BLUE: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
const FILL_BLUE_SUB: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
const FILL_AMBER: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } };
const FILL_AMBER_SUB: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD97706' } };
const FILL_STRIPE: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
const FILL_RANK: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const DARK_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF334155' } },
  left: { style: 'thin', color: { argb: 'FF334155' } },
  bottom: { style: 'thin', color: { argb: 'FF334155' } },
  right: { style: 'thin', color: { argb: 'FF334155' } },
};

export function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = String(raw ?? '').replace(/[:\\/?*\[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Kelas';
  const base = cleaned.slice(0, 31).trim();
  if (!usedNames.has(base.toLowerCase())) {
    usedNames.add(base.toLowerCase());
    return base;
  }
  let idx = 2;
  while (idx < 100) {
    const suffix = ` (${idx})`;
    const candidate = `${base.slice(0, 31 - suffix.length).trim()}${suffix}`;
    if (!usedNames.has(candidate.toLowerCase())) {
      usedNames.add(candidate.toLowerCase());
      return candidate;
    }
    idx++;
  }
  return base;
}

export function normalizeSheetCompare(name: string): string {
  return String(name ?? '').replace(/[:\\/?*\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31).toLowerCase();
}

function addInstructionSheet(
  wb: ExcelJS.Workbook,
  title: string,
  rows: Array<[string, string]>
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet('Petunjuk Pengisian');
  ws.getColumn(1).width = 28;
  ws.getColumn(2).width = 78;

  const titleRow = ws.addRow([title, '']);
  ws.mergeCells('A1:B1');
  titleRow.height = 28;
  titleRow.getCell(1).font = { name: 'Tahoma', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  titleRow.getCell(1).fill = FILL_EMERALD;
  titleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const hdr = ws.addRow(['Bagian / Ketentuan', 'Penjelasan & Aturan Pengisian']);
  hdr.height = 22;
  hdr.eachCell((cell) => {
    cell.font = FONT_HEADER;
    cell.fill = FILL_EMERALD_MID;
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = THIN_BORDER;
  });

  rows.forEach(([key, val], idx) => {
    const r = ws.addRow([key, val]);
    r.height = Math.max(20, Math.ceil(val.length / 72) * 16 + 6);
    r.eachCell((cell, colIdx) => {
      cell.font = colIdx === 1 ? { ...FONT_TAHOMA, bold: true } : FONT_TAHOMA;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
      cell.border = THIN_BORDER;
    });
  });

  return ws;
}

export async function buildGradesExcelWorkbook(params: {
  subject: ISubject;
  classes: IClass[];
  studentsByClass: Map<string, IStudent[]>;
  grades: IGrade[];
  mode: 'STS' | 'MULOK';
  hurufOptions?: string[];
  levelOptions?: string[];
}): Promise<Buffer> {
  const { subject, classes, studentsByClass, grades, mode } = params;
  const sanitizeExcelList = (items: string[] | undefined, fallback: string[]): string[] => {
    const cleaned = (Array.isArray(items) ? items : [])
      .map((s) => String(s ?? '').trim().replace(/[,"]/g, ''))
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : fallback;
  };
  const buildFormulaList = (items: string[]): string => {
    const picked: string[] = [];
    let totalLen = 0;
    for (const item of items) {
      const nextLen = totalLen + (picked.length > 0 ? 1 : 0) + item.length;
      if (nextLen > 250) break;
      picked.push(item);
      totalLen = nextLen;
    }
    return `"${picked.join(',')}"`;
  };
  const hurufList = sanitizeExcelList(params.hurufOptions, ['A', 'B', 'C', 'D', 'E']);
  const levelList = sanitizeExcelList(params.levelOptions, [
    'IQRO 1',
    'IQRO 2',
    'IQRO 3',
    'IQRO 4',
    'IQRO 5',
    'IQRO 6',
    "Al-Qur'an",
  ]);
  const hurufFormula = buildFormulaList(hurufList);
  const levelFormula = buildFormulaList(levelList);
  const wb = new ExcelJS.Workbook();
  const usedNames = new Set<string>(['petunjuk pengisian']);

  const formatDesc = (fmt: string) => {
    if (fmt === 'huruf') return `Huruf (Dropdown: ${hurufList.join(', ')})`;
    if (fmt === 'level') return `Level (Dropdown: ${levelList.join(', ')})`;
    return 'Angka (0 sampai 100)';
  };

  const uniqueTingkats = Array.from(new Set(classes.map((c) => Number(c.tingkat)))).sort((a, b) => a - b);
  const formatGuideText = (() => {
    const descByTingkat = uniqueTingkats.map((t) => {
      const subs = filterActiveSubMapelForTingkat(subject.sub_mapel, t);
      const text =
        subs.length > 0
          ? subs.map((s) => `${s.nama_sub}: ${formatDesc(s.format_nilai || subject.format_nilai)}`).join(' | ')
          : formatDesc(subject.format_nilai);
      return { tingkat: t, text };
    });
    const allSame = descByTingkat.every((d) => d.text === descByTingkat[0]?.text);
    if (allSame || descByTingkat.length <= 1) {
      return descByTingkat[0]?.text || formatDesc(subject.format_nilai);
    }
    return descByTingkat.map((d) => `Kelas ${d.tingkat}: ${d.text}`).join(' || ');
  })();

  const guideRows: Array<[string, string]> = [
    ['Mata Pelajaran', `${subject.nama_mapel} (KKM ${subject.kkm})`],
    ['Jenis Input', mode === 'MULOK' ? 'Nilai Muatan Lokal (Mulok)' : 'Nilai Tengah Semester (STS)'],
    ['Daftar Kelas pada File Ini', classes.map((c) => c.nama_kelas).join(', ')],
    ['Format Penilaian', formatGuideText],
    [
      'Aturan Kolom Identitas',
      'JANGAN mengubah isi kolom No, NISN, NIS, Nama Murid, maupun nama tab sheet kelas karena digunakan untuk pencocokan otomatis saat import.',
    ],
    [
      'Pengisian Dropdown Huruf/Level',
      'Untuk mapel/sub-mapel berformat Huruf atau Level, klik sel nilai lalu pilih langsung dari tanda panah dropdown yang muncul di sebelah kanan sel.',
    ],
    [
      'Pengisian Nilai Angka',
      'Isikan angka bulat antara 0 sampai 100. Kosongkan sel apabila murid belum memiliki nilai.',
    ],
    [
      'Cara Import ke Aplikasi',
      'Simpan file Excel ini (.xlsx), lalu klik tombol "Import Excel" pada halaman Input Nilai dan pilih file ini.',
    ],
  ];

  addInstructionSheet(wb, `PETUNJUK PENGISIAN TEMPLATE NILAI — ${subject.nama_mapel.toUpperCase()}`, guideRows);

  for (const cls of classes) {
    const classActiveSubMapel = filterActiveSubMapelForTingkat(subject.sub_mapel, cls.tingkat);
    const hasSubMapel = classActiveSubMapel.length > 0;
    const classStudents = studentsByClass.get(String(cls._id)) || [];
    const sheetName = sanitizeSheetName(cls.nama_kelas, usedNames);
    const ws = wb.addWorksheet(sheetName);

    const headers: string[] = ['No', 'NISN', 'NIS', 'Nama Murid'];
    const colFormats: Array<'meta' | 'angka' | 'huruf' | 'level' | 'note'> = ['meta', 'meta', 'meta', 'meta'];

    if (hasSubMapel) {
      for (const sub of classActiveSubMapel) {
        headers.push(sub.nama_sub);
        colFormats.push(sub.format_nilai || subject.format_nilai);
      }
    } else {
      headers.push('Nilai');
      colFormats.push(subject.format_nilai);
      if (mode === 'MULOK') {
        headers.push('Catatan');
        colFormats.push('note');
      }
    }

    const headerRow = ws.addRow(headers);
    headerRow.height = 26;
    headerRow.eachCell((cell) => {
      cell.font = FONT_HEADER;
      cell.fill = FILL_EMERALD;
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = DARK_BORDER;
    });

    classStudents.forEach((st, idx) => {
      const rowValues: Array<string | number> = [idx + 1, st.nisn || '', st.nis || '', st.nama];
      if (hasSubMapel) {
        for (const sub of classActiveSubMapel) {
          const g = grades.find(
            (item) =>
              String(item.student_id) === String(st._id) &&
              String(item.sub_subject_id || '') === String(sub._id)
          );
          const fmt = sub.format_nilai || subject.format_nilai;
          if (fmt === 'angka') {
            rowValues.push(
              g?.nilai_angka !== null && g?.nilai_angka !== undefined ? roundUpScore(Number(g.nilai_angka)) : ''
            );
          } else {
            rowValues.push(g?.nilai_huruf || '');
          }
        }
      } else {
        const g = grades.find((item) => String(item.student_id) === String(st._id) && !item.sub_subject_id);
        if (subject.format_nilai === 'angka') {
          rowValues.push(
            g?.nilai_angka !== null && g?.nilai_angka !== undefined ? roundUpScore(Number(g.nilai_angka)) : ''
          );
        } else {
          rowValues.push(g?.nilai_huruf || '');
        }
        if (mode === 'MULOK') {
          rowValues.push(g?.capaian_kompetensi || '');
        }
      }

      const row = ws.addRow(rowValues);
      row.height = 20;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const fmt = colFormats[colNumber - 1];
        cell.font = FONT_TAHOMA;
        if (idx % 2 === 1) cell.fill = FILL_STRIPE;
        cell.border = THIN_BORDER;
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 4 || fmt === 'note' ? 'left' : 'center',
        };

        if (fmt === 'huruf') {
          cell.dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [hurufFormula],
            showErrorMessage: true,
            errorTitle: 'Nilai Huruf Tidak Valid',
            error: `Pilih nilai huruf dari dropdown: ${hurufList.join(', ')}.`,
          };
        } else if (fmt === 'level') {
          cell.dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [levelFormula],
            showErrorMessage: true,
            errorTitle: 'Level Tidak Valid',
            error: 'Pilih level dari daftar dropdown.',
          };
        } else if (fmt === 'angka') {
          cell.dataValidation = {
            type: 'decimal',
            operator: 'between',
            allowBlank: true,
            formulae: [0, 100],
            showErrorMessage: true,
            errorTitle: 'Nilai Angka Tidak Valid',
            error: 'Masukkan angka antara 0 hingga 100.',
          };
        }
      });
    });

    ws.columns = headers.map((h, i) => ({
      width: i === 0 ? 6 : i === 1 || i === 2 ? 15 : i === 3 ? 34 : Math.max(18, h.length + 5),
    }));
  }

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildAttendanceExcelWorkbook(params: {
  students: IStudent[];
  attendances: IAttendance[];
}): Promise<Buffer> {
  const { students, attendances } = params;
  const wb = new ExcelJS.Workbook();

  const ws = wb.addWorksheet('Kehadiran');
  const headers = ['No', 'NISN', 'NIS', 'Nama Murid', 'Sakit', 'Izin', 'Tanpa Keterangan'];
  const headerRow = ws.addRow(headers);
  headerRow.height = 25;
  headerRow.eachCell((cell) => {
    cell.font = FONT_HEADER;
    cell.fill = FILL_EMERALD;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = DARK_BORDER;
  });

  students.forEach((st, idx) => {
    const att = attendances.find((a) => String(a.student_id) === String(st._id));
    const row = ws.addRow([
      idx + 1,
      st.nisn || '',
      st.nis || '',
      st.nama,
      att?.sakit ?? 0,
      att?.izin ?? 0,
      att?.tanpa_keterangan ?? 0,
    ]);
    row.height = 20;
    row.eachCell((cell, colIdx) => {
      cell.font = FONT_TAHOMA;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: colIdx === 4 ? 'left' : 'center' };
    });
  });

  ws.columns = [
    { width: 6 },
    { width: 15 },
    { width: 14 },
    { width: 32 },
    { width: 11 },
    { width: 11 },
    { width: 20 },
  ];

  addInstructionSheet(wb, 'PETUNJUK PENGISIAN KEHADIRAN MURID', [
    ['Kolom Identitas', 'Jangan mengubah kolom No, NISN, NIS, dan Nama Murid.'],
    ['Sakit / Izin / Tanpa Keterangan', 'Isikan jumlah hari ketidakhadiran (angka bulat >= 0).'],
  ]);

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildEkskulExcelWorkbook(params: {
  students: Array<IStudent & { kelas_id: { nama_kelas?: string } | unknown }>;
  entries: IExtracurricular[];
}): Promise<Buffer> {
  const { students, entries } = params;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Nilai Ekskul');
  const headers = ['No', 'NISN', 'NIS', 'Nama Murid', 'Kelas', 'Ikut (Ya/Tidak)', 'Predikat (A/B/C/D)', 'Keterangan (Opsional)'];

  const headerRow = ws.addRow(headers);
  headerRow.height = 25;
  headerRow.eachCell((cell) => {
    cell.font = FONT_HEADER;
    cell.fill = FILL_EMERALD;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = DARK_BORDER;
  });

  students.forEach((st, idx) => {
    const existing = entries.find((e) => String(e.student_id) === String(st._id));
    const kelasNama =
      st.kelas_id && typeof st.kelas_id === 'object' && 'nama_kelas' in st.kelas_id
        ? String((st.kelas_id as { nama_kelas?: string }).nama_kelas || '')
        : '';
    const row = ws.addRow([
      idx + 1,
      st.nisn || '',
      st.nis || '',
      st.nama,
      kelasNama,
      existing ? 'Ya' : 'Tidak',
      existing?.nilai || (existing ? 'B' : ''),
      existing?.keterangan || '',
    ]);
    row.height = 20;
    row.eachCell({ includeEmpty: true }, (cell, colIdx) => {
      cell.font = FONT_TAHOMA;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: colIdx === 4 || colIdx === 8 ? 'left' : 'center' };
      if (colIdx === 6) {
        cell.dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: ['"Ya,Tidak"'],
        };
      } else if (colIdx === 7) {
        cell.dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: ['"A,B,C,D"'],
        };
      }
    });
  });

  ws.columns = [
    { width: 6 },
    { width: 15 },
    { width: 14 },
    { width: 30 },
    { width: 12 },
    { width: 17 },
    { width: 19 },
    { width: 42 },
  ];

  addInstructionSheet(wb, 'PETUNJUK PENGISIAN NILAI EKSKUL', [
    ['Kolom Ikut', 'Pilih "Ya" atau "Tidak" dari dropdown.'],
    ['Kolom Predikat', 'Pilih A (Sangat baik), B (Baik), C (Cukup baik), atau D (Kurang baik) dari dropdown.'],
  ]);

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildHomeroomEkskulExcelWorkbook(params: {
  kelasName: string;
  students: IStudent[];
  entries: IExtracurricular[];
  ekskulNames: string[];
}): Promise<Buffer> {
  const { kelasName, students, entries, ekskulNames } = params;
  const wb = new ExcelJS.Workbook();

  const cleanEkskulNames = Array.from(new Set(ekskulNames.map((n) => String(n ?? '').trim()).filter(Boolean)));
  const wsData = wb.addWorksheet('Nilai Ekskul');

  const headers = [
    'No',
    'NISN',
    'NIS',
    'Nama Murid',
    'Ekskul 1',
    'Nilai 1',
    'Ekskul 2',
    'Nilai 2',
    'Ekskul 3',
    'Nilai 3',
  ];

  const headerRow = wsData.addRow(headers);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = FONT_HEADER;
    cell.fill = FILL_EMERALD;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = DARK_BORDER;
  });

  const guideWs = addInstructionSheet(wb, `PETUNJUK PENGISIAN EKSKUL KELAS ${kelasName.toUpperCase()}`, [
    ['Maksimal Ekskul', 'Setiap murid dapat mengikuti maksimal 3 kegiatan ekstrakurikuler (Ekskul 1, Ekskul 2, dan Ekskul 3).'],
    ['Dropdown Nama Ekskul', 'Klik kolom Ekskul 1 / Ekskul 2 / Ekskul 3 untuk memilih nama ekstrakurikuler dari daftar dropdown resmi sekolah.'],
    ['Dropdown Nilai Predikat', 'Klik kolom Nilai 1 / Nilai 2 / Nilai 3 untuk memilih predikat: A (Sangat baik), B (Baik), C (Cukup baik), atau D (Kurang baik).'],
    ['Keterangan Otomatis', 'Keterangan capaian pada rapor diisi otomatis berdasarkan predikat yang dipilih (tanpa perlu menulis deskripsi manual).'],
    ['Kolom Identitas', 'Jangan mengubah kolom No, NISN, NIS, dan Nama Murid.'],
  ]);

  // Simpan daftar master nama ekskul di kolom E sheet Petunjuk Pengisian sebagai sumber dropdown Excel
  guideWs.getColumn(5).width = 28;
  const refHeader = guideWs.getCell('E1');
  refHeader.value = 'Daftar Nama Ekskul (Referensi Dropdown)';
  refHeader.font = FONT_HEADER;
  refHeader.fill = FILL_EMERALD;
  refHeader.alignment = { vertical: 'middle', horizontal: 'center' };
  refHeader.border = DARK_BORDER;

  const listToUse = cleanEkskulNames.length > 0 ? cleanEkskulNames : ['Pramuka'];
  listToUse.forEach((name, idx) => {
    const c = guideWs.getCell(`E${idx + 2}`);
    c.value = name;
    c.font = FONT_TAHOMA;
    c.border = THIN_BORDER;
  });

  const ekskulRangeFormula = `='Petunjuk Pengisian'!$E$2:$E$${listToUse.length + 1}`;

  students.forEach((st, idx) => {
    const studentEntries = entries.filter((e) => String(e.student_id) === String(st._id)).slice(0, 3);
    const e1 = studentEntries[0];
    const e2 = studentEntries[1];
    const e3 = studentEntries[2];

    const row = wsData.addRow([
      idx + 1,
      st.nisn || '',
      st.nis || '',
      st.nama,
      e1?.nama_ekskul || '',
      e1?.nilai || '',
      e2?.nama_ekskul || '',
      e2?.nilai || '',
      e3?.nama_ekskul || '',
      e3?.nilai || '',
    ]);
    row.height = 20;

    row.eachCell({ includeEmpty: true }, (cell, colIdx) => {
      cell.font = FONT_TAHOMA;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: 'middle',
        horizontal: colIdx === 4 ? 'left' : 'center',
      };

      if (colIdx === 5 || colIdx === 7 || colIdx === 9) {
        cell.dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [ekskulRangeFormula],
          showErrorMessage: true,
          errorTitle: 'Nama Ekskul Tidak Valid',
          error: 'Pilih nama ekstrakurikuler dari daftar dropdown.',
        };
      } else if (colIdx === 6 || colIdx === 8 || colIdx === 10) {
        cell.dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: ['"A,B,C,D"'],
          showErrorMessage: true,
          errorTitle: 'Predikat Nilai Tidak Valid',
          error: 'Pilih predikat nilai dari dropdown: A, B, C, atau D.',
        };
      }
    });
  });

  wsData.columns = [
    { width: 6 },
    { width: 15 },
    { width: 14 },
    { width: 32 },
    { width: 22 },
    { width: 10 },
    { width: 22 },
    { width: 10 },
    { width: 22 },
    { width: 10 },
  ];

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildLegerExcelWorkbook(payload: LegerPdfPayload): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Leger Nilai');

  const isGabungan = payload.mode === 'gabungan' && payload.nasionalColumns.length > 0;
  const mulokPct = payload.mulokWeightPct ?? 50;
  const nasPct = payload.nasionalWeightPct ?? 50;

  const totalCols =
    4 +
    payload.mulokColumns.length +
    (isGabungan ? 1 + payload.nasionalColumns.length + 1 : 0) +
    3;

  const lastColLetter = ws.getColumn(totalCols).letter;

  // Title block
  const r1 = ws.addRow([payload.schoolName.toUpperCase()]);
  ws.mergeCells(`A1:${lastColLetter}1`);
  r1.height = 24;
  r1.getCell(1).font = { name: 'Tahoma', size: 13, bold: true, color: { argb: 'FF0C4A36' } };
  r1.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

  const r2 = ws.addRow([payload.title]);
  ws.mergeCells(`A2:${lastColLetter}2`);
  r2.height = 20;
  r2.getCell(1).font = { name: 'Tahoma', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  r2.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

  const r3 = ws.addRow([payload.subtitle]);
  ws.mergeCells(`A3:${lastColLetter}3`);
  r3.height = 18;
  r3.getCell(1).font = { name: 'Tahoma', size: 9.5, color: { argb: 'FF334155' } };
  r3.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

  ws.addRow([]);

  if (isGabungan) {
    const groupHeaderValues: Array<string> = ['No', 'NIS', 'NISN', 'Nama Murid'];
    groupHeaderValues.push('Rekapitulasi Gabungan', '', '');

    const nasSpan = payload.nasionalColumns.length + 1;
    groupHeaderValues.push(`Muatan Nasional eRapor Resmi (Bobot ${nasPct}%)`);
    for (let i = 1; i < nasSpan; i++) groupHeaderValues.push('');

    const mulokSpan = payload.mulokColumns.length + 1;
    groupHeaderValues.push(`Muatan Lokal (Bobot ${mulokPct}%)`);
    for (let i = 1; i < mulokSpan; i++) groupHeaderValues.push('');

    const grpRow = ws.addRow(groupHeaderValues);
    grpRow.height = 24;

    const subHeaderValues: Array<string> = [
      '',
      '',
      '',
      '',
      'Jumlah',
      'Rata-rata',
      'Rank',
      ...payload.nasionalColumns.map((c) => c.label),
      'Rata Nas.',
      ...payload.mulokColumns.map((c) => (c.kkm !== undefined ? `${c.label} (KKM ${c.kkm})` : c.label)),
      'Rata Mulok',
    ];
    const subRow = ws.addRow(subHeaderValues);
    subRow.height = 105;

    // Merges for row 5 & 6
    ws.mergeCells('A5:A6');
    ws.mergeCells('B5:B6');
    ws.mergeCells('C5:C6');
    ws.mergeCells('D5:D6');

    const rekapStartCol = 5;
    const rekapEndCol = 7;
    ws.mergeCells(5, rekapStartCol, 5, rekapEndCol);

    const nasStartCol = rekapEndCol + 1;
    const nasEndCol = nasStartCol + nasSpan - 1;
    if (nasEndCol > nasStartCol) {
      ws.mergeCells(5, nasStartCol, 5, nasEndCol);
    }

    const mulokStartCol = nasEndCol + 1;
    const mulokEndCol = mulokStartCol + mulokSpan - 1;
    if (mulokEndCol > mulokStartCol) {
      ws.mergeCells(5, mulokStartCol, 5, mulokEndCol);
    }

    for (let col = 1; col <= totalCols; col++) {
      const topCell = grpRow.getCell(col);
      const botCell = subRow.getCell(col);
      topCell.font = FONT_HEADER;
      botCell.font = FONT_HEADER;
      topCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      const isRotatedSubHeader = col >= nasStartCol && col <= mulokEndCol;
      botCell.alignment = isRotatedSubHeader
        ? { vertical: 'bottom', horizontal: 'center', textRotation: 90, wrapText: true }
        : { vertical: 'middle', horizontal: 'center', wrapText: true };
      topCell.border = DARK_BORDER;
      botCell.border = DARK_BORDER;

      if (col <= 4) {
        topCell.fill = FILL_EMERALD;
        botCell.fill = FILL_EMERALD;
      } else if (col <= rekapEndCol) {
        topCell.fill = FILL_AMBER;
        botCell.fill = FILL_AMBER_SUB;
      } else if (col <= nasEndCol) {
        topCell.fill = FILL_BLUE;
        botCell.fill = FILL_BLUE_SUB;
      } else {
        topCell.fill = FILL_EMERALD_MID;
        botCell.fill = FILL_EMERALD_SUB;
      }
    }
  } else {
    const hdrValues = [
      'No',
      'NIS',
      'NISN',
      'Nama Murid',
      ...payload.mulokColumns.map((c) => (c.kkm !== undefined ? `${c.label} (KKM ${c.kkm})` : c.label)),
      'Jumlah',
      'Rata-rata',
      'Rank',
    ];
    const hdrRow = ws.addRow(hdrValues);
    hdrRow.height = 105;
    const mulokEndCol = 4 + payload.mulokColumns.length;
    hdrRow.eachCell((cell, col) => {
      cell.font = FONT_HEADER;
      const isRotatedSubject = col > 4 && col <= mulokEndCol;
      cell.alignment = isRotatedSubject
        ? { vertical: 'bottom', horizontal: 'center', textRotation: 90, wrapText: true }
        : { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = DARK_BORDER;
      if (col <= 4) {
        cell.fill = FILL_EMERALD;
      } else if (col <= mulokEndCol) {
        cell.fill = FILL_EMERALD_SUB;
      } else {
        cell.fill = FILL_AMBER;
      }
    });
  }

  // Data rows
  const nasAvgCol = isGabungan ? 7 + payload.nasionalColumns.length + 1 : -1;
  const mulokAvgCol = isGabungan ? totalCols : -1;
  const rankColIdx = isGabungan ? 7 : totalCols;

  payload.rows.forEach((r, idx) => {
    const nisText = r.nis || (r.nisNisn ? r.nisNisn.split('/')[0]?.trim() : '') || '-';
    const nisnText = r.nisn || (r.nisNisn ? r.nisNisn.split('/')[1]?.trim() : '') || '-';
    const vals: Array<string | number> = [r.no, nisText, nisnText, r.nama];
    if (isGabungan) {
      vals.push(roundUpScore(r.jumlah));
      vals.push(r.rataRata !== null ? roundUpScore(r.rataRata) : '-');
      vals.push(r.rank);
      for (const c of payload.nasionalColumns) {
        const v = r.nasionalValues[c.key];
        vals.push(v !== undefined && v !== null && v !== '-' ? v : '-');
      }
      vals.push(r.rataNasional !== null ? roundUpScore(r.rataNasional) : '-');
      for (const c of payload.mulokColumns) {
        const v = r.mulokValues[c.key];
        vals.push(v !== undefined && v !== null && v !== '-' ? v : '-');
      }
      vals.push(r.rataMulok !== null ? roundUpScore(r.rataMulok) : '-');
    } else {
      for (const c of payload.mulokColumns) {
        const v = r.mulokValues[c.key];
        vals.push(v !== undefined && v !== null && v !== '-' ? v : '-');
      }
      vals.push(roundUpScore(r.jumlah));
      vals.push(r.rataRata !== null ? roundUpScore(r.rataRata) : '-');
      vals.push(r.rank);
    }

    const row = ws.addRow(vals);
    row.height = 20;
    // Keep NIS and NISN stored as text so leading zeros stay intact
    row.getCell(2).numFmt = '@';
    row.getCell(3).numFmt = '@';
    row.eachCell((cell, col) => {
      const isBold = isGabungan
        ? col === 4 || (col >= 5 && col <= 7) || col === nasAvgCol || col === mulokAvgCol
        : col === 4 || col >= totalCols - 2;
      cell.font = { ...FONT_TAHOMA, bold: isBold };
      if (col === rankColIdx) {
        cell.fill = FILL_RANK;
      } else if (idx % 2 === 1) {
        cell.fill = FILL_STRIPE;
      }
      cell.border = DARK_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: col === 4 ? 'left' : 'center' };
    });
  });

  // Auto widths
  for (let col = 1; col <= totalCols; col++) {
    if (col === 1) ws.getColumn(col).width = 5;
    else if (col === 2) ws.getColumn(col).width = 13;
    else if (col === 3) ws.getColumn(col).width = 15;
    else if (col === 4) ws.getColumn(col).width = 28;
    else if (isGabungan) {
      if (col === 5 || col === 6) ws.getColumn(col).width = 10;
      else if (col === 7) ws.getColumn(col).width = 7;
      else if (col === nasAvgCol || col === mulokAvgCol) ws.getColumn(col).width = 9;
      else ws.getColumn(col).width = 6;
    } else {
      if (col === totalCols - 2 || col === totalCols - 1) ws.getColumn(col).width = 10;
      else if (col === totalCols) ws.getColumn(col).width = 7;
      else ws.getColumn(col).width = 6;
    }
  }

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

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

function extractDetectedClassFromSheet(grid: Array<Array<unknown>>, limitRow: number): string {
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

export async function buildTranskripNomorIjazahTemplate(
  students: Array<{
    nisn: string;
    nis: string;
    nama: string;
    kelasNama: string;
    tempat_lahir?: string;
    tanggal_lahir?: string;
    nomor_ijazah?: string;
  }>
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'e-Rapor Transkrip Nilai';

  addInstructionSheet(wb, 'Panduan Import Nomor Ijazah & Tempat Tanggal Lahir (TTL)', [
    ['1. Sheet Data', 'Isi kolom Nomor Ijazah (serta Tempat Lahir / Tanggal Lahir bila masih kosong) pada sheet "Data_Ijazah".'],
    ['2. Pencocokan Murid', 'Sistem mencocokkan murid berdasarkan NISN, lalu NIS, lalu Nama Murid. Jangan ubah kolom NISN/NIS.'],
    ['3. Perlindungan TTL', 'Jika Tempat Lahir atau Tanggal Lahir sudah terisi di database, proses import Excel TIDAK akan menimpa data di database.'],
    ['4. Format Tanggal Lahir', 'Jika mengisi TTL yang kosong, tulis teks persis seperti yang ingin dicetak, contoh: 30 MARET 2011.'],
    ['5. Nomor Ijazah', 'Format sebagai teks (contoh: 121202658276560) agar digit panjang tidak berubah menjadi notasi ilmiah.'],
  ]);

  const ws = wb.addWorksheet('Data_Ijazah');
  const headers = ['No', 'NISN', 'NIS', 'Nama Murid', 'Kelas', 'Tempat Lahir', 'Tanggal Lahir', 'Nomor Ijazah'];
  ws.getRow(1).values = headers;
  ws.getRow(1).height = 26;
  headers.forEach((_, idx) => {
    const cell = ws.getRow(1).getCell(idx + 1);
    cell.font = FONT_HEADER;
    cell.fill = FILL_EMERALD;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = DARK_BORDER;
  });

  students.forEach((st, idx) => {
    const r = idx + 2;
    const row = ws.getRow(r);
    row.values = [
      idx + 1,
      st.nisn || '',
      st.nis || '',
      st.nama || '',
      st.kelasNama || '',
      st.tempat_lahir || '',
      st.tanggal_lahir || '',
      st.nomor_ijazah || '',
    ];
    row.height = 20;
    for (let c = 1; c <= headers.length; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_TAHOMA;
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 5 ? 'center' : 'left',
      };
      if (c === 2 || c === 3 || c === 7 || c === 8) {
        cell.numFmt = '@';
      }
    }
  });

  ws.columns = [
    { width: 6 },
    { width: 15 },
    { width: 12 },
    { width: 32 },
    { width: 10 },
    { width: 18 },
    { width: 20 },
    { width: 24 },
  ];

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildTranskripLegerTemplate(params: {
  tahunAjaran: string;
  semester: string;
  tingkat: number;
  kelasLabel?: string;
  students: Array<{ nisn: string; nis: string; nama: string; kelasNama: string }>;
  subjects: Array<{ nama_mapel: string; kategori: 'nasional' | 'mulok' }>;
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'e-Rapor Transkrip Nilai';

  addInstructionSheet(wb, 'Panduan Upload Leger Semester untuk Transkrip Kelas 9', [
    ['1. Informasi Semester', `TA ${params.tahunAjaran} · Semester ${params.semester} · Tingkat Kelas ${params.tingkat}${params.kelasLabel ? ` · Kelas ${params.kelasLabel}` : ''}`],
    ['2. Leger TA Sebelumnya', 'Anda dapat mengunggah template ini ATAU langsung mengunggah file Leger eRapor resmi dari TA sebelumnya (Kelas 7/8/9).'],
    ['3. Pencocokan Murid', 'Sistem otomatis mencocokkan murid aktif Kelas 9 berdasarkan NISN, NIS, atau Nama Murid, meskipun kelas saat naik kelas berubah.'],
    ['4. Format Nilai', 'Gunakan angka 0–100 (boleh desimal hingga 2 angka, contoh: 78,45 atau 78.45). Nilai kosong akan dilewati.'],
    ['5. Multi-Sheet', 'Jika file memiliki beberapa sheet kelas sekaligus, sistem otomatis membaca seluruh sheet data.'],
  ]);

  const sheetTitle = params.kelasLabel
    ? sanitizeSheetName(`Kelas ${params.kelasLabel}`, new Set(['panduan']))
    : sanitizeSheetName(`TA_${params.tahunAjaran.replace('/', '-')}_${params.semester}`, new Set(['panduan']));
  const ws = wb.addWorksheet(sheetTitle);

  ws.mergeCells(1, 1, 1, Math.max(5, 5 + params.subjects.length));
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `LEGER NILAI TRANSKRIP — TA ${params.tahunAjaran} SEMESTER ${params.semester.toUpperCase()} (KELAS ${params.tingkat}${params.kelasLabel ? ` / ${params.kelasLabel}` : ''})`;
  titleCell.font = { name: 'Tahoma', size: 11, bold: true, color: { argb: 'FF0C4A36' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getRow(1).height = 24;

  const headers = ['No', 'NISN', 'NIS', 'Nama Murid', 'Kelas Saat Ini', ...params.subjects.map((s) => s.nama_mapel)];
  const hdrRow = ws.getRow(3);
  hdrRow.values = headers;
  hdrRow.height = 46;
  headers.forEach((_, idx) => {
    const cell = hdrRow.getCell(idx + 1);
    const subj = idx >= 5 ? params.subjects[idx - 5] : null;
    cell.font = FONT_HEADER;
    cell.fill = subj ? (subj.kategori === 'mulok' ? FILL_EMERALD_MID : FILL_BLUE) : FILL_EMERALD;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = DARK_BORDER;
  });

  params.students.forEach((st, idx) => {
    const r = idx + 4;
    const row = ws.getRow(r);
    row.values = [idx + 1, st.nisn || '', st.nis || '', st.nama || '', st.kelasNama || ''];
    row.height = 20;
    for (let c = 1; c <= headers.length; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_TAHOMA;
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 5 || c >= 6 ? 'center' : 'left',
      };
      if (c === 2 || c === 3) cell.numFmt = '@';
      if (c >= 6) cell.numFmt = '0.00';
    }
  });

  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 14;
  ws.getColumn(3).width = 12;
  ws.getColumn(4).width = 32;
  ws.getColumn(5).width = 14;
  params.subjects.forEach((_, idx) => {
    ws.getColumn(6 + idx).width = 16;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildTranskripAllSemestersTemplate(params: {
  schoolName: string;
  baseTaKelas9: string;
  kelasLabel?: string;
  students: Array<{
    _id: string;
    nisn: string;
    nis: string;
    nama: string;
    kelasNama: string;
  }>;
  subjects: Array<{
    _id: string;
    nama_mapel: string;
    kategori: 'nasional' | 'mulok';
  }>;
  existingSlotValues?: Record<string, Record<string, Array<number | null>>>;
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'e-Rapor Transkrip Nilai';

  const taMatch = String(params.baseTaKelas9 || '').match(/\b(20\d{2})\b/);
  const y9 = taMatch ? Number(taMatch[1]) : 2026;

  addInstructionSheet(wb, 'Panduan Upload Leger Semua Semester (Smt 1 s.d. 6)', [
    ['1. Struktur Format', 'Setiap mata pelajaran memiliki 6 kolom nilai semester (Smt1 s.d. Smt6) dan 1 kolom rerata otomatis.'],
    ['2. Pemetaan Semester', `Smt1 = Kls 7 Ganjil (${y9 - 2}/${y9 - 1}), Smt2 = Kls 7 Genap (${y9 - 2}/${y9 - 1}), Smt3 = Kls 8 Ganjil (${y9 - 1}/${y9}), Smt4 = Kls 8 Genap (${y9 - 1}/${y9}), Smt5 = Kls 9 Ganjil (${y9}/${y9 + 1}), Smt6 = Kls 9 Genap (${y9}/${y9 + 1}).`],
    ['3. Kolom Rerata', 'Kolom rerata menggunakan rumus Excel otomatis dan AKAN DILEWATI saat upload (rata-rata dihitung ulang oleh sistem).'],
    ['4. Pengisian Bertahap', 'Sel kosong akan dilewati sehingga aman digunakan meskipun baru terisi sebagian semester (misalnya Smt3–Smt5 saja).'],
    ['5. Pencocokan Murid', 'Jangan mengubah kolom NISN/NIS/Nama Murid agar pencocokan data ke database tetap akurat.'],
  ]);

  const sheetTitle = params.kelasLabel
    ? sanitizeSheetName(`Kelas ${params.kelasLabel}`, new Set(['panduan']))
    : sanitizeSheetName('Semua Semester', new Set(['panduan']));
  const ws = wb.addWorksheet(sheetTitle, {
    views: [{ state: 'frozen', xSplit: 4, ySplit: 6 }],
  });

  const totalCols = Math.max(4, 4 + params.subjects.length * 7);

  // Row 1: Main title (auto-detected by parser as all_semesters)
  ws.mergeCells(1, 1, 1, totalCols);
  const r1 = ws.getCell(1, 1);
  r1.value = 'LEGER NILAI RAPOR SISWA SEMESTER 1 S.D 6';
  r1.font = { name: 'Tahoma', size: 12, bold: true, color: { argb: 'FF000000' } };
  r1.alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getRow(1).height = 24;

  // Row 2: SEKOLAH
  ws.getCell(2, 1).value = 'SEKOLAH';
  ws.getCell(2, 1).font = { name: 'Tahoma', size: 10, bold: true };
  ws.getCell(2, 3).value = `: ${params.schoolName || 'SMP IBNU AQIL'}`;
  ws.getCell(2, 3).font = { name: 'Tahoma', size: 10 };
  ws.getRow(2).height = 18;

  // Row 3: Kelas
  ws.getCell(3, 1).value = 'Kelas';
  ws.getCell(3, 1).font = { name: 'Tahoma', size: 10, bold: true };
  ws.getCell(3, 3).value = `: ${params.kelasLabel || 'Semua Kelas 9'}`;
  ws.getCell(3, 3).font = { name: 'Tahoma', size: 10 };
  ws.getRow(3).height = 18;

  // Identity header merges (Rows 4-6)
  const idHeaders = [
    { col: 1, label: 'NO' },
    { col: 2, label: 'NAMA SISWA' },
    { col: 3, label: 'NISN' },
    { col: 4, label: 'NIS' },
  ];
  for (const ih of idHeaders) {
    ws.mergeCells(4, ih.col, 6, ih.col);
    const cell = ws.getCell(4, ih.col);
    cell.value = ih.label;
    cell.font = FONT_HEADER;
    cell.fill = FILL_BLUE;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    for (let rr = 4; rr <= 6; rr++) {
      ws.getCell(rr, ih.col).border = DARK_BORDER;
    }
  }

  // Row 4: MATA PELAJARAN banner across all subject columns
  if (params.subjects.length > 0) {
    ws.mergeCells(4, 5, 4, totalCols);
    const bannerCell = ws.getCell(4, 5);
    bannerCell.value = 'MATA PELAJARAN';
    bannerCell.font = FONT_HEADER;
    bannerCell.fill = FILL_BLUE;
    bannerCell.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let cc = 5; cc <= totalCols; cc++) {
      ws.getCell(4, cc).border = DARK_BORDER;
      ws.getCell(4, cc).fill = FILL_BLUE;
    }
  }

  // Rows 5-6: Subject group header (7 cols: Smt1..Smt6 + rerata)
  params.subjects.forEach((subj, sIdx) => {
    const startCol = 5 + sIdx * 7;
    const endCol = startCol + 6;
    const groupFill = subj.kategori === 'mulok' ? FILL_EMERALD_MID : FILL_BLUE;

    ws.mergeCells(5, startCol, 5, endCol);
    const subjCell = ws.getCell(5, startCol);
    subjCell.value = subj.nama_mapel;
    subjCell.font = FONT_HEADER;
    subjCell.fill = groupFill;
    subjCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    for (let cc = startCol; cc <= endCol; cc++) {
      ws.getCell(5, cc).border = DARK_BORDER;
      ws.getCell(5, cc).fill = groupFill;
    }

    const subLabels = ['Smt1', 'Smt2', 'Smt3', 'Smt4', 'Smt5', 'Smt6', 'rerata'];
    subLabels.forEach((lbl, offset) => {
      const col = startCol + offset;
      const cell = ws.getCell(6, col);
      cell.value = lbl;
      cell.font = { name: 'Tahoma', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = offset === 6 ? FILL_EMERALD : groupFill;
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = DARK_BORDER;
      ws.getColumn(col).width = offset === 6 ? 8 : 6.5;
    });
  });

  ws.getRow(4).height = 20;
  ws.getRow(5).height = 36;
  ws.getRow(6).height = 22;

  const colLetter = (colNum: number): string => {
    let n = colNum;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  };

  // Student rows starting at row 7
  params.students.forEach((st, idx) => {
    const r = 7 + idx;
    const row = ws.getRow(r);
    row.height = 19;

    const cNo = row.getCell(1);
    cNo.value = idx + 1;
    cNo.alignment = { vertical: 'middle', horizontal: 'center' };

    const cNama = row.getCell(2);
    cNama.value = st.nama || '';
    cNama.alignment = { vertical: 'middle', horizontal: 'left' };

    const cNisn = row.getCell(3);
    cNisn.value = st.nisn || '';
    cNisn.numFmt = '@';
    cNisn.alignment = { vertical: 'middle', horizontal: 'center' };

    const cNis = row.getCell(4);
    cNis.value = st.nis || '';
    cNis.numFmt = '@';
    cNis.alignment = { vertical: 'middle', horizontal: 'center' };

    for (let cc = 1; cc <= 4; cc++) {
      const cell = row.getCell(cc);
      cell.font = FONT_TAHOMA;
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
    }

    const stSlots = params.existingSlotValues?.[st._id] || {};
    params.subjects.forEach((subj, sIdx) => {
      const startCol = 5 + sIdx * 7;
      const vals = stSlots[subj._id] || [null, null, null, null, null, null];
      for (let smtIdx = 0; smtIdx < 6; smtIdx++) {
        const col = startCol + smtIdx;
        const cell = row.getCell(col);
        const v = vals[smtIdx];
        if (v !== null && v !== undefined && Number.isFinite(Number(v))) {
          cell.value = Number(v);
        }
        cell.font = FONT_TAHOMA;
        cell.numFmt = '0.##';
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = THIN_BORDER;
        if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      }
      const avgCol = startCol + 6;
      const avgCell = row.getCell(avgCol);
      const startRef = `${colLetter(startCol)}${r}`;
      const endRef = `${colLetter(startCol + 5)}${r}`;
      avgCell.value = { formula: `IF(COUNT(${startRef}:${endRef})>0,ROUND(AVERAGE(${startRef}:${endRef}),2),"")` };
      avgCell.font = { name: 'Tahoma', size: 9.5, bold: true, color: { argb: 'FF0C4A36' } };
      avgCell.numFmt = '0.##';
      avgCell.alignment = { vertical: 'middle', horizontal: 'center' };
      avgCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      avgCell.border = THIN_BORDER;
    });
  });

  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 32;
  ws.getColumn(3).width = 14;
  ws.getColumn(4).width = 12;

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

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

function analyzeTranskripLegerWorkbook(params: {
  buffer: Buffer;
  students: IStudent[];
  subjects: ITranskripSubject[];
  preferredSheetName?: string;
  uploadMode?: 'auto' | TranskripUploadMode;
  baseTaKelas9?: string;
  columnMappings?: Record<string, string>;
  collectEntries: boolean;
}): {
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
} {
  const wb = readWorkbookSafe(params.buffer);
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
    const grid = XLSX.utils.sheet_to_json<Array<unknown>>(ws, { header: 1, defval: '' });
    if (grid.length < 2) continue;

    const merges: XLSX.Range[] = Array.isArray(ws['!merges']) ? (ws['!merges'] as XLSX.Range[]) : [];
    const findMergeAt = (r: number, c: number): XLSX.Range | undefined =>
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

export function inspectTranskripLegerWorkbook(params: {
  buffer: Buffer;
  students: IStudent[];
  subjects: ITranskripSubject[];
  preferredSheetName?: string;
  uploadMode?: 'auto' | TranskripUploadMode;
}) {
  const res = analyzeTranskripLegerWorkbook({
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

export function parseTranskripLegerWorkbook(params: {
  buffer: Buffer;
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

export interface TranskripRecapExcelSubject {
  _id: string;
  nama_mapel: string;
  kategori: 'nasional' | 'mulok' | string;
}

export interface TranskripRecapExcelSemester {
  key: string;
  tahun_ajaran: string;
  semester: string;
  tingkat: number;
  label: string;
}

export interface TranskripRecapExcelStudent {
  _id: string;
  nisn: string;
  nis: string;
  nama: string;
  kelasNama: string;
  semesterValues: Record<string, Record<string, number>>;
  subjectAverages: Record<string, number | null>;
  overallAverage: number | null;
  filledSemesterCount: number;
}

function writeRecapHeaderBlock(
  ws: ExcelJS.Worksheet,
  totalCols: number,
  schoolName: string,
  title: string,
  subtitle: string
): number {
  const lastColLetter = ws.getColumn(Math.max(1, totalCols)).letter;

  const r1 = ws.addRow([schoolName.toUpperCase()]);
  ws.mergeCells(`A1:${lastColLetter}1`);
  r1.height = 24;
  r1.getCell(1).font = { name: 'Tahoma', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  r1.getCell(1).fill = FILL_EMERALD;
  r1.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const r2 = ws.addRow([title]);
  ws.mergeCells(`A2:${lastColLetter}2`);
  r2.height = 20;
  r2.getCell(1).font = { name: 'Tahoma', size: 11, bold: true, color: { argb: 'FF0C4A36' } };
  r2.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  r2.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const r3 = ws.addRow([subtitle]);
  ws.mergeCells(`A3:${lastColLetter}3`);
  r3.height = 18;
  r3.getCell(1).font = { name: 'Tahoma', size: 9, italic: true, color: { argb: 'FF475569' } };
  r3.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  r3.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  ws.addRow([]);
  return 5;
}

function addMatrixSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  schoolName: string,
  title: string,
  subtitle: string,
  subjects: TranskripRecapExcelSubject[],
  students: TranskripRecapExcelStudent[]
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: 'frozen', xSplit: 4, ySplit: 5 }],
  });
  const totalCols = 5 + subjects.length + 1;
  writeRecapHeaderBlock(ws, totalCols, schoolName, title, subtitle);

  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 30;
  ws.getColumn(3).width = 15;
  ws.getColumn(4).width = 11;
  ws.getColumn(5).width = 9;
  subjects.forEach((_, idx) => {
    ws.getColumn(6 + idx).width = 12;
  });
  ws.getColumn(totalCols).width = 13;

  const headerValues = [
    'No',
    'Nama Murid',
    'NISN',
    'Kelas',
    'Jml Smt',
    ...subjects.map((s) => s.nama_mapel),
    'Rata-rata Akhir',
  ];
  const hdrRow = ws.addRow(headerValues);
  hdrRow.height = 42;
  hdrRow.eachCell((cell, colIdx) => {
    cell.font = { ...FONT_HEADER, size: 9 };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = DARK_BORDER;
    if (colIdx === totalCols) {
      cell.fill = FILL_AMBER;
    } else if (colIdx >= 6 && colIdx < totalCols) {
      const subj = subjects[colIdx - 6];
      cell.fill = subj?.kategori === 'mulok' ? FILL_EMERALD_SUB : FILL_BLUE;
    } else {
      cell.fill = FILL_EMERALD_MID;
    }
  });

  const colSums = new Array<number>(subjects.length).fill(0);
  const colCounts = new Array<number>(subjects.length).fill(0);
  let overallSum = 0;
  let overallCount = 0;

  students.forEach((st, idx) => {
    const rowVals: Array<string | number | null> = [
      idx + 1,
      st.nama,
      st.nisn || st.nis || '-',
      st.kelasNama,
      st.filledSemesterCount,
      ...subjects.map((subj, sIdx) => {
        const val = st.subjectAverages[subj._id];
        if (typeof val === 'number' && Number.isFinite(val)) {
          colSums[sIdx] += val;
          colCounts[sIdx] += 1;
          return val;
        }
        return null;
      }),
      typeof st.overallAverage === 'number' && Number.isFinite(st.overallAverage)
        ? (() => {
            overallSum += st.overallAverage!;
            overallCount += 1;
            return st.overallAverage;
          })()
        : null,
    ];
    const r = ws.addRow(rowVals);
    r.height = 20;
    const isEven = idx % 2 === 1;
    r.eachCell({ includeEmpty: true }, (cell, colIdx) => {
      cell.font = colIdx === totalCols ? { ...FONT_TAHOMA, bold: true, color: { argb: 'FF92400E' } } : FONT_TAHOMA;
      cell.border = THIN_BORDER;
      if (colIdx === totalCols) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
      } else if (isEven) {
        cell.fill = FILL_STRIPE;
      }
      if (colIdx === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
      if (colIdx >= 6 && typeof cell.value === 'number') {
        cell.numFmt = '0.00';
      }
    });
  });

  if (students.length > 0) {
    const avgRowVals: Array<string | number | null> = [
      '',
      'Rata-rata Kelas',
      '',
      '',
      '',
      ...subjects.map((_, sIdx) =>
        colCounts[sIdx] > 0 ? Math.round((colSums[sIdx] / colCounts[sIdx]) * 100) / 100 : null
      ),
      overallCount > 0 ? Math.round((overallSum / overallCount) * 100) / 100 : null,
    ];
    const avgRow = ws.addRow(avgRowVals);
    avgRow.height = 22;
    ws.mergeCells(`A${avgRow.number}:E${avgRow.number}`);
    avgRow.getCell(1).value = 'Rata-rata Keseluruhan';
    avgRow.eachCell({ includeEmpty: true }, (cell, colIdx) => {
      cell.font = { ...FONT_TAHOMA, bold: true, color: { argb: 'FF0C4A36' } };
      cell.fill = colIdx === totalCols ? FILL_RANK : { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      cell.border = DARK_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: colIdx <= 5 ? 'right' : 'center' };
      if (colIdx >= 6 && typeof cell.value === 'number') {
        cell.numFmt = '0.00';
      }
    });
  } else {
    const emptyRow = ws.addRow(['Belum ada data murid untuk ditampilkan.']);
    ws.mergeCells(`A${emptyRow.number}:${ws.getColumn(totalCols).letter}${emptyRow.number}`);
    emptyRow.getCell(1).font = { ...FONT_TAHOMA, italic: true, color: { argb: 'FF64748B' } };
    emptyRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    emptyRow.height = 26;
  }

  return ws;
}

export async function buildTranskripRecapMatrixExcel(params: {
  schoolName: string;
  title: string;
  subtitle: string;
  subjects: TranskripRecapExcelSubject[];
  semesters: TranskripRecapExcelSemester[];
  students: TranskripRecapExcelStudent[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'e-Rapor STS & Mulok';
  wb.created = new Date();

  addMatrixSheet(
    wb,
    'Rekap Rata-rata',
    params.schoolName,
    params.title,
    params.subtitle,
    params.subjects,
    params.students
  );

  // Sheet 2: Ringkasan rata-rata per semester
  if (params.semesters.length > 0) {
    const ws = wb.addWorksheet('Ringkasan Per Semester', {
      views: [{ state: 'frozen', xSplit: 4, ySplit: 5 }],
    });
    const totalCols = 4 + params.semesters.length + 1;
    writeRecapHeaderBlock(
      ws,
      totalCols,
      params.schoolName,
      `${params.title} — Rata-rata Per Semester`,
      params.subtitle
    );

    ws.getColumn(1).width = 5;
    ws.getColumn(2).width = 30;
    ws.getColumn(3).width = 15;
    ws.getColumn(4).width = 11;
    params.semesters.forEach((_, idx) => {
      ws.getColumn(5 + idx).width = 18;
    });
    ws.getColumn(totalCols).width = 14;

    const hdrRow = ws.addRow([
      'No',
      'Nama Murid',
      'NISN',
      'Kelas',
      ...params.semesters.map((s) => `Kls ${s.tingkat} ${s.semester}\n${s.tahun_ajaran}`),
      'Rata-rata Akhir',
    ]);
    hdrRow.height = 34;
    hdrRow.eachCell((cell, colIdx) => {
      cell.font = { ...FONT_HEADER, size: 9 };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.fill = colIdx === totalCols ? FILL_AMBER : FILL_EMERALD_MID;
      cell.border = DARK_BORDER;
    });

    params.students.forEach((st, idx) => {
      const vals: Array<string | number | null> = [
        idx + 1,
        st.nama,
        st.nisn || st.nis || '-',
        st.kelasNama,
        ...params.semesters.map((sem) => {
          const map = st.semesterValues[sem.key] || {};
          const nums = params.subjects
            .map((subj) => map[subj._id])
            .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
          if (nums.length === 0) return null;
          return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
        }),
        typeof st.overallAverage === 'number' && Number.isFinite(st.overallAverage)
          ? st.overallAverage
          : null,
      ];
      const r = ws.addRow(vals);
      r.height = 20;
      const isEven = idx % 2 === 1;
      r.eachCell({ includeEmpty: true }, (cell, colIdx) => {
        cell.font = colIdx === totalCols ? { ...FONT_TAHOMA, bold: true, color: { argb: 'FF92400E' } } : FONT_TAHOMA;
        cell.border = THIN_BORDER;
        if (colIdx === totalCols) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
        } else if (isEven) {
          cell.fill = FILL_STRIPE;
        }
        cell.alignment = { vertical: 'middle', horizontal: colIdx === 2 ? 'left' : 'center' };
        if (colIdx >= 5 && typeof cell.value === 'number') {
          cell.numFmt = '0.00';
        }
      });
    });
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

export async function buildTranskripRecapDetailExcel(params: {
  schoolName: string;
  title: string;
  subtitle: string;
  subjects: TranskripRecapExcelSubject[];
  semesters: TranskripRecapExcelSemester[];
  students: TranskripRecapExcelStudent[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'e-Rapor STS & Mulok';
  wb.created = new Date();
  const usedNames = new Set<string>();

  const totalCols = 3 + params.semesters.length + 1;
  const isSingle = params.students.length === 1;
  const sheetName = isSingle
    ? sanitizeSheetName(params.students[0].nama, usedNames)
    : sanitizeSheetName('Rincian Per Murid', usedNames);

  const ws = wb.addWorksheet(sheetName, {
    views: isSingle ? [{ state: 'frozen', xSplit: 2, ySplit: 8 }] : undefined,
  });

  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 32;
  ws.getColumn(3).width = 13;
  params.semesters.forEach((_, idx) => {
    ws.getColumn(4 + idx).width = 16;
  });
  ws.getColumn(totalCols).width = 15;

  writeRecapHeaderBlock(ws, totalCols, params.schoolName, params.title, params.subtitle);
  const lastLetter = ws.getColumn(totalCols).letter;

  if (params.students.length === 0) {
    const emptyRow = ws.addRow(['Belum ada data murid untuk ditampilkan.']);
    ws.mergeCells(`A${emptyRow.number}:${lastLetter}${emptyRow.number}`);
    emptyRow.getCell(1).font = { ...FONT_TAHOMA, italic: true, color: { argb: 'FF64748B' } };
    emptyRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  } else {
    params.students.forEach((st, stIdx) => {
      const infoRow = ws.addRow([
        `${stIdx + 1}. ${st.nama}   |   NISN: ${st.nisn || st.nis || '-'}   |   Kelas: ${st.kelasNama}`,
      ]);
      ws.mergeCells(`A${infoRow.number}:${lastLetter}${infoRow.number}`);
      infoRow.height = 22;
      infoRow.getCell(1).font = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      infoRow.getCell(1).fill = FILL_EMERALD;
      infoRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      const hdrRow = ws.addRow([
        'No',
        'Mata Pelajaran',
        'Kategori',
        ...params.semesters.map((s) => `Kls ${s.tingkat} ${s.semester}\n${s.tahun_ajaran}`),
        'Rata-rata Akhir',
      ]);
      hdrRow.height = 30;
      hdrRow.eachCell((cell, colIdx) => {
        cell.font = { ...FONT_HEADER, size: 9 };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.fill = colIdx === totalCols ? FILL_AMBER : FILL_EMERALD_MID;
        cell.border = DARK_BORDER;
      });

      params.subjects.forEach((subj, idx) => {
        const vals: Array<string | number | null> = [
          idx + 1,
          subj.nama_mapel,
          subj.kategori === 'mulok' ? 'Mulok' : 'Nasional',
          ...params.semesters.map((sem) => {
            const v = st.semesterValues[sem.key]?.[subj._id];
            return typeof v === 'number' && Number.isFinite(v) ? v : null;
          }),
          typeof st.subjectAverages[subj._id] === 'number' && Number.isFinite(st.subjectAverages[subj._id]!)
            ? st.subjectAverages[subj._id]
            : null,
        ];
        const r = ws.addRow(vals);
        r.height = 19;
        const isEven = idx % 2 === 1;
        r.eachCell({ includeEmpty: true }, (cell, colIdx) => {
          cell.font = colIdx === totalCols ? { ...FONT_TAHOMA, bold: true, color: { argb: 'FF92400E' } } : FONT_TAHOMA;
          cell.border = THIN_BORDER;
          if (colIdx === totalCols) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
          } else if (isEven) {
            cell.fill = FILL_STRIPE;
          }
          cell.alignment = { vertical: 'middle', horizontal: colIdx === 2 ? 'left' : 'center' };
          if (colIdx >= 4 && typeof cell.value === 'number') {
            cell.numFmt = '0.00';
          }
        });
      });

      const semAvgs = params.semesters.map((sem) => {
        const map = st.semesterValues[sem.key] || {};
        const nums = params.subjects
          .map((subj) => map[subj._id])
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        if (nums.length === 0) return null;
        return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
      });

      const totalRow = ws.addRow([
        '',
        'Rata-rata Keseluruhan',
        '',
        ...semAvgs,
        typeof st.overallAverage === 'number' && Number.isFinite(st.overallAverage)
          ? st.overallAverage
          : null,
      ]);
      totalRow.height = 21;
      ws.mergeCells(`A${totalRow.number}:C${totalRow.number}`);
      totalRow.getCell(1).value = 'Rata-rata Keseluruhan';
      totalRow.eachCell({ includeEmpty: true }, (cell, colIdx) => {
        cell.font = { ...FONT_TAHOMA, bold: true, color: { argb: 'FF0C4A36' } };
        cell.fill =
          colIdx === totalCols
            ? FILL_RANK
            : { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
        cell.border = DARK_BORDER;
        cell.alignment = { vertical: 'middle', horizontal: colIdx <= 3 ? 'right' : 'center' };
        if (colIdx >= 4 && typeof cell.value === 'number') {
          cell.numFmt = '0.00';
        }
      });

      if (!isSingle && stIdx < params.students.length - 1) {
        ws.addRow([]);
      }
    });
  }

  if (!isSingle) {
    addMatrixSheet(
      wb,
      sanitizeSheetName('Rekap Rata-rata', usedNames),
      params.schoolName,
      `${params.title} — Ringkasan Rata-rata`,
      params.subtitle,
      params.subjects,
      params.students
    );
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}


