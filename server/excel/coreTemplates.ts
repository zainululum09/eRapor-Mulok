import ExcelJS from 'exceljs';
import { IAttendance, IClass, IExtracurricular, IGrade, IStudent, ISubject } from '../models.js';
import { LegerPdfPayload } from '../pdf.js';
import { filterActiveSubMapelForTingkat, roundUpScore } from '../utils.js';
import {
  DARK_BORDER,
  FILL_AMBER,
  FILL_AMBER_SUB,
  FILL_BLUE,
  FILL_BLUE_SUB,
  FILL_EMERALD,
  FILL_EMERALD_MID,
  FILL_EMERALD_SUB,
  FILL_RANK,
  FILL_STRIPE,
  FONT_HEADER,
  FONT_TAHOMA,
  THIN_BORDER,
  addInstructionSheet,
  sanitizeSheetName,
} from './styles.js';

export async function buildGradesExcelWorkbook(params: {
  subject: ISubject;
  classes: IClass[];
  studentsByClass: Map<string, IStudent[]>;
  grades: IGrade[];
  mode: 'STS' | 'MULOK';
  purpose?: 'template' | 'export';
  hurufOptions?: string[];
  levelOptions?: string[];
}): Promise<Buffer> {
  const { subject, classes, studentsByClass, grades, mode } = params;
  const isExport = params.purpose === 'export';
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

  const guideTitle = isExport
    ? `RINGKASAN EXPORT NILAI — ${subject.nama_mapel.toUpperCase()}`
    : `PETUNJUK PENGISIAN TEMPLATE NILAI — ${subject.nama_mapel.toUpperCase()}`;

  const totalStudentsCount = Array.from(studentsByClass.values()).reduce((sum, list) => sum + list.length, 0);
  const exportRows: Array<[string, string]> = isExport
    ? [
        ['Mata Pelajaran', `${subject.nama_mapel} (KKM ${subject.kkm})`],
        ['Jenis Nilai', mode === 'MULOK' ? 'Nilai Muatan Lokal (Mulok)' : 'Nilai Tengah Semester (STS)'],
        ['Daftar Kelas pada File Ini', classes.map((c) => c.nama_kelas).join(', ')],
        ['Total Murid', `${totalStudentsCount} murid`],
        ['Format Penilaian', formatGuideText],
        [
          'Catatan Penggunaan',
          'File ini berisi nilai yang sudah tersimpan di sistem. Anda dapat mengarsipkannya atau mengedit lalu mengunggah kembali lewat tombol "Import Excel".',
        ],
      ]
    : guideRows;

  addInstructionSheet(wb, guideTitle, exportRows);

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

