import ExcelJS from 'exceljs';
import {
  DARK_BORDER,
  FILL_AMBER,
  FILL_BLUE,
  FILL_EMERALD,
  FILL_EMERALD_MID,
  FILL_EMERALD_SUB,
  FILL_RANK,
  FILL_STRIPE,
  FONT_HEADER,
  FONT_TAHOMA,
  THIN_BORDER,
  sanitizeSheetName,
} from './styles.js';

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



