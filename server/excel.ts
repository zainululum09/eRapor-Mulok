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

function normalizeMapelKey(raw: string): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/\([^)]*\)/g, (m) => ` ${m.slice(1, -1)} `)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchColumnToTranskripSubject(
  rawHeader: string,
  subjects: Array<Pick<ITranskripSubject, '_id' | 'nama_mapel' | 'aliases' | 'kategori'>>
): Pick<ITranskripSubject, '_id' | 'nama_mapel' | 'aliases' | 'kategori'> | undefined {
  const normHeader = normalizeMapelKey(rawHeader);
  if (!normHeader) return undefined;
  const headerCompact = normHeader.replace(/\s+/g, '');

  // Strip common "muatan lokal" prefix for secondary comparison
  const stripMulokPrefix = (s: string) => s.replace(/^(muatan lokal|mulok)\s+/i, '').trim();
  const normHeaderStripped = stripMulokPrefix(normHeader);

  // 1. Exact match on nama_mapel or alias (including stripped mulok prefix)
  for (const subj of subjects) {
    const candidates = [subj.nama_mapel, ...(Array.isArray(subj.aliases) ? subj.aliases : [])];
    for (const cand of candidates) {
      const nc = normalizeMapelKey(cand);
      if (!nc) continue;
      if (nc === normHeader || nc.replace(/\s+/g, '') === headerCompact) return subj;
      if (stripMulokPrefix(nc) === normHeaderStripped && normHeaderStripped.length >= 3) return subj;
    }
  }

  // 2. Partial match ONLY for distinctive phrases (>= 6 chars, avoiding generic "bahasa" / "pendidikan")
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

  return bestMatch?.subj;
}

export function parseTranskripLegerWorkbook(params: {
  buffer: Buffer;
  students: IStudent[];
  subjects: ITranskripSubject[];
  preferredSheetName?: string;
}): {
  sheetNamesProcessed: string[];
  matchedStudents: number;
  totalRows: number;
  matchedSubjectLabels: Array<{ column: string; transkripSubjectId: string; namaMapel: string }>;
  unmatchedColumns: string[];
  unmatchedStudentSamples: string[];
  entries: Array<{
    student_id: string;
    nisn: string;
    nama: string;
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
  const matchedStudentIds = new Set<string>();
  const matchedColMap = new Map<string, { column: string; transkripSubjectId: string; namaMapel: string }>();
  const unmatchedColSet = new Set<string>();
  const unmatchedStudentSamples: string[] = [];
  const entryMap = new Map<
    string,
    { student_id: string; nisn: string; nama: string; kelas_label: string; transkrip_subject_id: string; nilai: number }
  >();
  let totalRows = 0;
  const sheetNamesProcessed: string[] = [];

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
    'jumlah', 'jumlah nilai', 'total', 'jml', 'rata-rata', 'rata rata', 'rata2', 'rerata', 'rerata nilai',
    'nilai rata-rata', 'rank', 'ranking', 'peringkat', 'sakit', 'izin', 'ijin', 'alpa', 'alpha',
    'tanpa keterangan', 'absen', 'absensi', 'kehadiran', 'ketidakhadiran', 'ket', 'keterangan', 'predikat',
    'sikap', 'angka', 'deskripsi', 'catatan', 'ranking kelas',
  ]);

  for (const sheetName of targetSheets) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const grid = XLSX.utils.sheet_to_json<Array<unknown>>(ws, { header: 1, defval: '' });
    if (grid.length < 2) continue;

    let headerRowIdx = -1;
    for (let r = 0; r < Math.min(25, grid.length); r++) {
      const rowCells = (grid[r] || []).map((c) =>
        String(c ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
      );
      const hasNameCol = rowCells.some((c) =>
        ['nama', 'nama murid', 'nama siswa', 'nama peserta didik', 'nama lengkap'].includes(c)
      );
      if (hasNameCol && rowCells.filter(Boolean).length >= 3) {
        headerRowIdx = r;
        break;
      }
    }
    if (headerRowIdx === -1) continue;
    sheetNamesProcessed.push(sheetName);

    const detectedClass = extractDetectedClassFromSheet(grid, headerRowIdx) || sheetName;
    const topHeaderCells = (grid[headerRowIdx] || []).map((c) =>
      String(c ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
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
      const namaCell = colIdxNamaHint >= 0 ? String(row[colIdxNamaHint] ?? '').trim() : '';
      const lowNama = namaCell.toLowerCase();
      const nisnCell = colIdxNisnHint >= 0 ? String(row[colIdxNisnHint] ?? '').trim() : '';
      const nisCell = colIdxNisHint >= 0 ? String(row[colIdxNisHint] ?? '').trim() : '';
      const noCell = colIdxNoHint >= 0 ? String(row[colIdxNoHint] ?? '').trim() : String(row[0] ?? '').trim();
      if (!namaCell || headerKeywordSet.has(lowNama)) continue;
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
    const merges: XLSX.Range[] = Array.isArray(ws['!merges']) ? (ws['!merges'] as XLSX.Range[]) : [];
    const isHorizontalBannerCell = (r: number, c: number): boolean =>
      merges.some((m) => r >= m.s.r && r <= m.e.r && c >= m.s.c && c <= m.e.c && m.e.c > m.s.c);

    let maxCols = 0;
    for (let r = headerRowIdx; r <= headerEndRowIdx; r++) {
      maxCols = Math.max(maxCols, (grid[r] || []).length);
    }

    let colIdxNisn = -1;
    let colIdxNis = -1;
    let colIdxNama = -1;
    const mappedColumns: Array<{ colIndex: number; label: string; subject: ITranskripSubject }> = [];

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
      if (skipSet.has(low) || low.startsWith('rata') || low.startsWith('jumlah') || low.startsWith('ketidakhadiran')) {
        continue;
      }

      const matched = matchColumnToTranskripSubject(rawLabel, params.subjects);
      if (matched) {
        const subjDoc = params.subjects.find((s) => String(s._id) === String(matched._id));
        if (subjDoc) {
          mappedColumns.push({ colIndex, label: rawLabel, subject: subjDoc });
          matchedColMap.set(`${rawLabel}__${String(subjDoc._id)}`, {
            column: rawLabel,
            transkripSubjectId: String(subjDoc._id),
            namaMapel: subjDoc.nama_mapel,
          });
        }
      } else {
        unmatchedColSet.add(rawLabel);
      }
    }

    if (mappedColumns.length === 0) continue;

    for (let r = dataStartRowIdx; r < grid.length; r++) {
      const row = grid[r] || [];
      const namaRaw = colIdxNama >= 0 ? String(row[colIdxNama] ?? '').replace(/\s+/g, ' ').trim() : '';
      const nisnRaw = colIdxNisn >= 0 ? String(row[colIdxNisn] ?? '').trim() : '';
      const nisRaw = colIdxNis >= 0 ? String(row[colIdxNis] ?? '').trim() : '';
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

      for (const mc of mappedColumns) {
        const rawVal = row[mc.colIndex];
        if (rawVal === '' || rawVal === null || rawVal === undefined || rawVal === '-') continue;
        const cleaned = String(rawVal).replace(',', '.').trim();
        const num = Number(cleaned);
        if (!Number.isFinite(num) || num < 0 || num > 100) continue;
        const rounded = Math.round(num * 100) / 100;
        const key = `${String(student._id)}__${String(mc.subject._id)}`;
        entryMap.set(key, {
          student_id: String(student._id),
          nisn: student.nisn || nisnRaw || '',
          nama: student.nama,
          kelas_label: detectedClass,
          transkrip_subject_id: String(mc.subject._id),
          nilai: rounded,
        });
      }
    }
  }

  if (sheetNamesProcessed.length === 0) {
    throw new Error('Tidak ditemukan tabel leger yang valid pada file Excel yang diunggah. Pastikan memuat kolom Nama/NISN dan kolom mata pelajaran.');
  }

  return {
    sheetNamesProcessed,
    matchedStudents: matchedStudentIds.size,
    totalRows,
    matchedSubjectLabels: Array.from(matchedColMap.values()),
    unmatchedColumns: Array.from(unmatchedColSet),
    unmatchedStudentSamples,
    entries: Array.from(entryMap.values()),
  };
}

