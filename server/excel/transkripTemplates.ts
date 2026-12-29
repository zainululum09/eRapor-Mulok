import ExcelJS from 'exceljs';
import { IStudent, ITranskripSubject } from '../models.js';
import {
  DARK_BORDER,
  FILL_AMBER,
  FILL_BLUE,
  FILL_BLUE_SUB,
  FILL_EMERALD,
  FILL_EMERALD_MID,
  FILL_EMERALD_SUB,
  FILL_STRIPE,
  FONT_HEADER,
  FONT_TAHOMA,
  THIN_BORDER,
  addInstructionSheet,
  sanitizeSheetName,
} from './styles.js';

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
  ws.getCell(2, 3).value = `: ${params.schoolName || 'Sekolah'}`;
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

