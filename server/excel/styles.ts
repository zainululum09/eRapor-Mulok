import ExcelJS from 'exceljs';

export const FONT_TAHOMA: Partial<ExcelJS.Font> = { name: 'Tahoma', size: 10 };
export const FONT_HEADER: Partial<ExcelJS.Font> = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
export const FILL_EMERALD: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0C4A36' } };
export const FILL_EMERALD_MID: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
export const FILL_EMERALD_SUB: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } };
export const FILL_BLUE: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
export const FILL_BLUE_SUB: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
export const FILL_AMBER: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } };
export const FILL_AMBER_SUB: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD97706' } };
export const FILL_STRIPE: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
export const FILL_RANK: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };

export const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

export const DARK_BORDER: Partial<ExcelJS.Borders> = {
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

export function addInstructionSheet(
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

