import * as XLSX from 'xlsx';
import { IClass, IExtracurricular, IGrade, IStudent, ISubject, IAttendance } from './models.js';

export function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = raw.replace(/[:\\/?*\[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Kelas';
  let base = cleaned.slice(0, 31).trim();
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
  return name.replace(/[:\\/?*\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31).toLowerCase();
}

export function buildGradesExcelWorkbook(params: {
  subject: ISubject;
  classes: IClass[];
  studentsByClass: Map<string, IStudent[]>;
  grades: IGrade[];
  mode: 'STS' | 'MULOK';
}): Buffer {
  const { subject, classes, studentsByClass, grades, mode } = params;
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  const hasSubMapel = subject.sub_mapel && subject.sub_mapel.length > 0;

  for (const cls of classes) {
    const classStudents = studentsByClass.get(String(cls._id)) || [];
    const sheetName = sanitizeSheetName(cls.nama_kelas, usedNames);

    const headers = ['No', 'NISN', 'NIS', 'Nama Murid'];
    if (hasSubMapel) {
      for (const sub of subject.sub_mapel) {
        headers.push(sub.nama_sub);
      }
    } else {
      headers.push('Nilai');
      if (mode === 'MULOK') {
        headers.push('Catatan');
      }
    }

    const aoa: Array<Array<string | number>> = [headers];
    classStudents.forEach((st, idx) => {
      const row: Array<string | number> = [idx + 1, st.nisn || '', st.nis || '', st.nama];
      if (hasSubMapel) {
        for (const sub of subject.sub_mapel) {
          const g = grades.find(
            (item) =>
              String(item.student_id) === String(st._id) &&
              String(item.sub_subject_id || '') === String(sub._id)
          );
          const fmt = sub.format_nilai || subject.format_nilai;
          if (fmt === 'angka') {
            row.push(g?.nilai_angka !== null && g?.nilai_angka !== undefined ? g.nilai_angka : '');
          } else {
            row.push(g?.nilai_huruf || '');
          }
        }
      } else {
        const g = grades.find((item) => String(item.student_id) === String(st._id) && !item.sub_subject_id);
        if (subject.format_nilai === 'angka') {
          row.push(g?.nilai_angka !== null && g?.nilai_angka !== undefined ? g.nilai_angka : '');
        } else {
          row.push(g?.nilai_huruf || '');
        }
        if (mode === 'MULOK') {
          row.push(g?.capaian_kompetensi || '');
        }
      }
      aoa.push(row);
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map((h, i) => ({
      wch: i === 0 ? 5 : i === 1 || i === 2 ? 14 : i === 3 ? 32 : Math.max(16, h.length + 4),
    }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildAttendanceExcelWorkbook(params: {
  students: IStudent[];
  attendances: IAttendance[];
}): Buffer {
  const { students, attendances } = params;
  const wb = XLSX.utils.book_new();
  const headers = ['No', 'NISN', 'NIS', 'Nama Murid', 'Sakit', 'Izin', 'Tanpa Keterangan'];
  const aoa: Array<Array<string | number>> = [headers];

  students.forEach((st, idx) => {
    const att = attendances.find((a) => String(a.student_id) === String(st._id));
    aoa.push([
      idx + 1,
      st.nisn || '',
      st.nis || '',
      st.nama,
      att?.sakit ?? 0,
      att?.izin ?? 0,
      att?.tanpa_keterangan ?? 0,
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 15 },
    { wch: 14 },
    { wch: 32 },
    { wch: 10 },
    { wch: 10 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Kehadiran');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildEkskulExcelWorkbook(params: {
  students: Array<IStudent & { kelas_id: { nama_kelas?: string } | unknown }>;
  entries: IExtracurricular[];
}): Buffer {
  const { students, entries } = params;
  const wb = XLSX.utils.book_new();
  const headers = ['No', 'NISN', 'NIS', 'Nama Murid', 'Kelas', 'Ikut (Ya/Tidak)', 'Predikat (A/B/C/D)', 'Keterangan (Opsional)'];
  const aoa: Array<Array<string | number>> = [headers];

  students.forEach((st, idx) => {
    const existing = entries.find((e) => String(e.student_id) === String(st._id));
    const kelasNama =
      st.kelas_id && typeof st.kelas_id === 'object' && 'nama_kelas' in st.kelas_id
        ? String((st.kelas_id as { nama_kelas?: string }).nama_kelas || '')
        : '';
    aoa.push([
      idx + 1,
      st.nisn || '',
      st.nis || '',
      st.nama,
      kelasNama,
      existing ? 'Ya' : 'Tidak',
      existing?.nilai || (existing ? 'B' : ''),
      existing?.keterangan || '',
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 15 },
    { wch: 14 },
    { wch: 30 },
    { wch: 12 },
    { wch: 16 },
    { wch: 18 },
    { wch: 48 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Nilai Ekskul');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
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
      const k = key.trim().toLowerCase();
      if (candidates.includes(k)) {
        return String(row[key] ?? '').trim();
      }
    }
    return '';
  };

  const nisn = getVal(['nisn']);
  if (nisn) {
    const found = students.find((s) => (s.nisn || '').trim() === nisn);
    if (found) return found;
  }
  const nis = getVal(['nis']);
  if (nis) {
    const found = students.find((s) => (s.nis || '').trim() === nis);
    if (found) return found;
  }
  const nama = getVal(['nama murid', 'nama', 'nama siswa']).toLowerCase();
  if (nama) {
    const found = students.find((s) => s.nama.trim().toLowerCase() === nama);
    if (found) return found;
  }
  return undefined;
}
