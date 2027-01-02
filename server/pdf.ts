import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import JSZip from 'jszip';
import puppeteer, { type Page } from 'puppeteer-core';
import {
  Attendance,
  ClassModel,
  Extracurricular,
  Grade,
  HomeroomNote,
  Period,
  ReportMapping,
  Setting,
  Student,
  Subject,
  SubSubjectWeight,
  TeacherSubject,
  ISubSubject,
} from './models.js';
import {
  angkaKeTerbilang,
  capaianKurikulumMerdeka,
  clampAndRoundUpGrade,
  ekskulPredicateLabel,
  escapeHtml,
  filterActiveSubMapelForTingkat,
  formatNamaDenganGelar,
  formatNipOrNuptk,
  hitungPredikat,
  roundUpScore,
} from './utils.js';

export const TEMP_PDF_DIR = path.resolve(process.cwd(), 'temp_pdf');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

export function ensureDirectories(): void {
  fs.mkdirSync(TEMP_PDF_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function findChromeExecutable(): string | undefined {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function imageToDataUri(filePath?: string): string {
  if (!filePath) return '';
  const cleanName = path.basename(filePath);
  const fullPath = path.resolve(UPLOADS_DIR, cleanName);
  if (!fullPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(fullPath)) {
    return '';
  }
  const ext = path.extname(cleanName).toLowerCase();
  const mime =
    ext === '.png'
      ? 'image/png'
      : ext === '.webp'
      ? 'image/webp'
      : ext === '.svg'
      ? 'image/svg+xml'
      : 'image/jpeg';
  const buf = fs.readFileSync(fullPath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function defaultPublicLogoDataUri(): string {
  const defaultPath = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'Logo_SMP_19759808.png');
  if (!fs.existsSync(defaultPath)) return '';
  const buf = fs.readFileSync(defaultPath);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function imageToFileUrl(filePath?: string): string {
  if (!filePath) return '';
  const cleanName = path.basename(filePath);
  const fullPath = path.resolve(UPLOADS_DIR, cleanName);
  if (!fullPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(fullPath)) {
    return '';
  }
  return pathToFileURL(fullPath).href;
}

function defaultPublicLogoFileUrl(): string {
  const defaultPath = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'Logo_SMP_19759808.png');
  if (!fs.existsSync(defaultPath)) return '';
  return pathToFileURL(defaultPath).href;
}

export async function cleanupOldTempPdfs(maxAgeMinutes = 30): Promise<number> {
  ensureDirectories();
  const now = Date.now();
  const maxAgeMs = maxAgeMinutes * 60 * 1000;
  let deleted = 0;

  const files = fs.readdirSync(TEMP_PDF_DIR);
  for (const file of files) {
    if (!file.endsWith('.pdf') && !file.endsWith('.zip') && !file.startsWith('tmp_transkrip_')) continue;
    const fullPath = path.resolve(TEMP_PDF_DIR, file);
    try {
      const stat = fs.statSync(fullPath);
      if (now - stat.mtimeMs >= maxAgeMs) {
        fs.unlinkSync(fullPath);
        deleted++;
      }
    } catch {
      // Ignore already deleted file
    }
  }
  return deleted;
}

export function listTempPdfFiles(): Array<{ name: string; sizeBytes: number; createdAt: string; ageMinutes: number }> {
  ensureDirectories();
  const now = Date.now();
  const files = fs.readdirSync(TEMP_PDF_DIR);
  return files
    .filter((f) => f.endsWith('.pdf'))
    .map((name) => {
      const stat = fs.statSync(path.resolve(TEMP_PDF_DIR, name));
      return {
        name,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        ageMinutes: Math.round((now - stat.mtimeMs) / 60000),
      };
    });
}

export interface PdfMargins {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export type PdfPaperSize = 'A4' | 'F4' | 'Letter' | 'Legal';
export type KepsekTtdPosition = 'dibawah' | 'sejajar';

export const PAPER_SIZE_MAP: Record<PdfPaperSize, { key: PdfPaperSize; widthMm: number; heightMm: number; label: string }> = {
  A4: { key: 'A4', widthMm: 210, heightMm: 297, label: 'A4 (210 × 297 mm)' },
  F4: { key: 'F4', widthMm: 215, heightMm: 330, label: 'F4 / Folio (215 × 330 mm)' },
  Letter: { key: 'Letter', widthMm: 215.9, heightMm: 279.4, label: 'Letter (215,9 × 279,4 mm)' },
  Legal: { key: 'Legal', widthMm: 215.9, heightMm: 355.6, label: 'Legal (215,9 × 355,6 mm)' },
};

function resolvePaperSize(raw: unknown): { key: PdfPaperSize; widthMm: number; heightMm: number; label: string } {
  const key = String(raw || 'A4') as PdfPaperSize;
  return PAPER_SIZE_MAP[key] || PAPER_SIZE_MAP.A4;
}

interface ReportRenderOptions {
  periodId: string;
  classId: string;
  studentId?: string;
  templateType: 'STS' | 'MULOK';
  margins?: PdfMargins;
  showSubmapel?: boolean;
  showSubmapelSts?: boolean;
  showSubmapelMulok?: boolean;
  paperSize?: PdfPaperSize;
  kepsekTtdPosition?: KepsekTtdPosition;
  forPreview?: boolean;
}

function normalizeMarginValue(val: unknown, fallback = 8): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(40, Math.round(num)));
}

export async function buildReportHtml(options: ReportRenderOptions): Promise<{
  html: string;
  filename: string;
  resolvedMargins: { top: number; right: number; bottom: number; left: number };
  resolvedPaper: { key: PdfPaperSize; widthMm: number; heightMm: number; label: string };
  resolvedShowSubmapel: boolean;
  resolvedShowSubmapelSts: boolean;
  resolvedShowSubmapelMulok: boolean;
  resolvedKepsekPos: KepsekTtdPosition;
}> {
  const [settings, period, kelas] = await Promise.all([
    Setting.findOne(),
    Period.findById(options.periodId),
    ClassModel.findById(options.classId).populate('wali_kelas_id', 'nama_lengkap nip nuptk gelar ttd_path'),
  ]);

  const resolvedMargins = {
    top: normalizeMarginValue(options.margins?.top ?? settings?.pdf_margin_top, 8),
    right: normalizeMarginValue(options.margins?.right ?? settings?.pdf_margin_right, 8),
    bottom: normalizeMarginValue(options.margins?.bottom ?? settings?.pdf_margin_bottom, 8),
    left: normalizeMarginValue(options.margins?.left ?? settings?.pdf_margin_left, 8),
  };
  const resolvedPaper = resolvePaperSize(options.paperSize ?? settings?.pdf_paper_size);
  const resolvedKepsekPos: KepsekTtdPosition =
    (options.kepsekTtdPosition ?? settings?.pdf_kepsek_ttd_position) === 'sejajar' ? 'sejajar' : 'dibawah';
  const legacyShowSubmapel = settings?.pdf_show_submapel !== false;
  const resolvedShowSubmapelSts =
    typeof options.showSubmapelSts === 'boolean'
      ? options.showSubmapelSts
      : typeof options.showSubmapel === 'boolean'
        ? options.showSubmapel
        : typeof settings?.pdf_show_submapel_sts === 'boolean'
          ? settings.pdf_show_submapel_sts
          : legacyShowSubmapel;
  const resolvedShowSubmapelMulok =
    typeof options.showSubmapelMulok === 'boolean'
      ? options.showSubmapelMulok
      : typeof options.showSubmapel === 'boolean'
        ? options.showSubmapel
        : typeof settings?.pdf_show_submapel_mulok === 'boolean'
          ? settings.pdf_show_submapel_mulok
          : legacyShowSubmapel;
  const resolvedShowSubmapel =
    options.templateType === 'MULOK' ? resolvedShowSubmapelMulok : resolvedShowSubmapelSts;

  if (!period) throw new Error('Periode rapor tidak ditemukan.');
  if (!kelas) throw new Error('Kelas tidak ditemukan.');

  const studentQuery: Record<string, unknown> = { kelas_id: kelas._id, is_active: true };
  if (options.studentId) {
    studentQuery._id = options.studentId;
  }
  const students = await Student.find(studentQuery).sort({ nama: 1 });
  if (students.length === 0) {
    throw new Error('Tidak ada murid aktif pada kelas yang dipilih.');
  }

  const baseSubjects = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
  const mappingDoc = await ReportMapping.findOne({ tingkat: kelas.tingkat }).lean();
  const mappingOverride = new Map<string, { urutan: number; kelompok: string }>();
  if (mappingDoc && Array.isArray(mappingDoc.items)) {
    for (const it of mappingDoc.items) {
      mappingOverride.set(String(it.subject_id), {
        urutan: Number(it.urutan ?? 99),
        kelompok: typeof it.kelompok === 'string' ? it.kelompok : '',
      });
    }
  }
  const subjects = [...baseSubjects]
    .map((s) => {
      const ov = mappingOverride.get(String(s._id));
      if (ov) {
        s.urutan = ov.urutan;
        s.kelompok = ov.kelompok as typeof s.kelompok;
        s.is_mulok = ov.kelompok === 'Mulok';
      }
      return s;
    })
    .sort((a, b) => {
      const ua = Number(a.urutan ?? 99);
      const ub = Number(b.urutan ?? 99);
      if (ua !== ub) return ua - ub;
      return String(a.nama_mapel || '').localeCompare(String(b.nama_mapel || ''), 'id');
    });
  const studentIds = students.map((s) => s._id);

  const [grades, attendances, ekskuls, notes, subWeights, classAssignments] = await Promise.all([
    Grade.find({ period_id: period._id, student_id: { $in: studentIds } }),
    Attendance.find({ period_id: period._id, student_id: { $in: studentIds } }),
    Extracurricular.find({ period_id: period._id, student_id: { $in: studentIds } }),
    HomeroomNote.find({ period_id: period._id, student_id: { $in: studentIds } }),
    SubSubjectWeight.find({ period_id: period._id, kelas_id: kelas._id }),
    TeacherSubject.find({ kelas_id: kelas._id }).select('mapel_id'),
  ]);

  const assignedSubjectIds = new Set(classAssignments.map((a) => String(a.mapel_id)));
  const hasStudentGradeForSubject = (studentGrades: typeof grades, subjectId: unknown) =>
    studentGrades.some(
      (g) =>
        String(g.subject_id) === String(subjectId) &&
        ((g.nilai_angka !== null && g.nilai_angka !== undefined) || Boolean(g.nilai_huruf && g.nilai_huruf.trim()))
    );

  const logoUri = imageToDataUri(settings?.logo_path) || defaultPublicLogoDataUri();
  const kopUri = imageToDataUri(settings?.kop_path);
  const ttdKepsekUri = imageToDataUri(settings?.ttd_kepsek_path);

  const waliObj = kelas.wali_kelas_id as unknown as {
    nama_lengkap?: string;
    nip?: string;
    nuptk?: string;
    gelar?: string;
    ttd_path?: string;
  } | null;

  const ttdWaliUri = imageToDataUri(waliObj?.ttd_path);
  const waliDisplay = formatNamaDenganGelar(waliObj?.nama_lengkap || 'Belum Ditentukan', waliObj?.gelar);
  const kepsekDisplay = formatNamaDenganGelar(settings?.nama_kepsek || 'Kepala Sekolah', settings?.gelar_kepsek);
  const waliNipLine = formatNipOrNuptk(waliObj?.nip, waliObj?.nuptk);
  const kepsekNipLine = formatNipOrNuptk(settings?.nip_kepsek, settings?.nuptk_kepsek);
  const tempatCetak = settings?.tempat_cetak || 'BOGOR';
  const titimangsa = period.titimangsa || settings?.titimangsa || '20 Oktober 2025';
  const akreditasi = settings?.status_akreditasi?.trim() || '';

  const renderKop = () => {
    if (kopUri) {
      return `<div class="kop-banner"><img src="${kopUri}" alt="Kop Sekolah" /></div>`;
    }
    return `
      <div class="kop-header">
        ${logoUri ? `<img src="${logoUri}" class="kop-logo" alt="Logo" />` : `<div class="kop-logo-box">LOGO</div>`}
        <div class="kop-text">
          <div class="kop-school">${escapeHtml(settings?.nama_sekolah || 'Sekolah')}</div>
          <div class="kop-meta">NPSN: ${escapeHtml(settings?.npsn || '-')}${akreditasi ? ` &middot; Status: <strong>${escapeHtml(akreditasi)}</strong>` : ''}</div>
          <div class="kop-addr">${escapeHtml(settings?.alamat || '')}</div>
          ${settings?.kontak ? `<div class="kop-addr">${escapeHtml(settings.kontak)}</div>` : ''}
        </div>
      </div>
    `;
  };

  const renderIdentitas = (student: typeof students[0]) => `
    <table class="meta-table">
      <tr>
        <td class="lbl">Nama Murid</td><td class="sep">:</td><td class="val"><strong>${escapeHtml(student.nama)}</strong></td>
        <td class="lbl">Kelas</td><td class="sep">:</td><td class="val">${escapeHtml(kelas.nama_kelas)}</td>
      </tr>
      <tr>
        <td class="lbl">NIS / NISN</td><td class="sep">:</td><td class="val">${escapeHtml(student.nis || '-')} / ${escapeHtml(student.nisn || '-')}</td>
        <td class="lbl">Semester</td><td class="sep">:</td><td class="val">${escapeHtml(period.semester)}</td>
      </tr>
      <tr>
        <td class="lbl">Sekolah</td><td class="sep">:</td><td class="val">${escapeHtml(settings?.nama_sekolah || '-')}</td>
        <td class="lbl">Tahun Ajaran</td><td class="sep">:</td><td class="val">${escapeHtml(period.tahun_ajaran)}</td>
      </tr>
    </table>
  `;

  const renderThreeColumnSignature = (compactMulok: boolean) => `
    <div class="ttd-wrapper ${compactMulok ? 'ttd-wrapper-mulok' : ''}">
      <table class="ttd-three-table">
        <tr>
          <td class="ttd-col-3">
            <div>Mengetahui</div>
            <div>Orang Tua/Wali,</div>
            <div class="${compactMulok ? 'ttd-space-mulok' : 'ttd-space ttd-space-kepsek'}"></div>
            <div class="ttd-dots">.......................</div>
          </td>
          <td class="ttd-col-3 ttd-col-center">
            <div>Mengetahui</div>
            <div>Kepala Sekolah,</div>
            <div class="${compactMulok ? 'ttd-space-mulok' : 'ttd-space ttd-space-kepsek'}">
              ${ttdKepsekUri ? `<img src="${ttdKepsekUri}" class="${compactMulok ? 'ttd-img-mulok' : 'ttd-img'}" alt="TTD Kepsek" />` : ''}
            </div>
            <div class="ttd-name underline">${escapeHtml(kepsekDisplay)}</div>
            <div class="ttd-nip">${escapeHtml(kepsekNipLine)}</div>
          </td>
          <td class="ttd-col-3">
            <div>${escapeHtml(tempatCetak)}, ${escapeHtml(titimangsa)}</div>
            <div>Wali Kelas,</div>
            <div class="${compactMulok ? 'ttd-space-mulok' : 'ttd-space ttd-space-kepsek'}">
              ${ttdWaliUri ? `<img src="${ttdWaliUri}" class="${compactMulok ? 'ttd-img-mulok' : 'ttd-img'}" alt="TTD Wali" />` : ''}
            </div>
            <div class="ttd-name underline">${escapeHtml(waliDisplay)}</div>
            <div class="ttd-nip">${escapeHtml(waliNipLine)}</div>
          </td>
        </tr>
      </table>
    </div>
  `;

  const renderStackedSignature = (compactMulok: boolean) => `
    <div class="ttd-wrapper ${compactMulok ? 'ttd-wrapper-mulok' : ''}">
      <table class="ttd-top-table">
        <tr>
          <td class="ttd-left-col">
            <div>Mengetahui</div>
            <div>Orang Tua/Wali,</div>
            <div class="${compactMulok ? 'ttd-space-mulok ttd-space-left' : 'ttd-space'}"></div>
            <div class="ttd-dots">...........................</div>
          </td>
          <td class="ttd-right-col">
            <div>${escapeHtml(tempatCetak)}, ${escapeHtml(titimangsa)}</div>
            <div>Wali Kelas,</div>
            <div class="${compactMulok ? 'ttd-space-mulok ttd-space-left' : 'ttd-space'}">
              ${ttdWaliUri ? `<img src="${ttdWaliUri}" class="${compactMulok ? 'ttd-img-mulok ttd-img-left' : 'ttd-img'}" alt="TTD Wali" />` : ''}
            </div>
            <div class="ttd-name underline">${escapeHtml(waliDisplay)}</div>
            <div class="ttd-nip">${escapeHtml(waliNipLine)}</div>
          </td>
        </tr>
      </table>
      <div class="ttd-center-kepsek">
        <div>Mengetahui</div>
        <div>Kepala Sekolah</div>
        <div class="${compactMulok ? 'ttd-space-mulok' : 'ttd-space ttd-space-kepsek'}">
          ${ttdKepsekUri ? `<img src="${ttdKepsekUri}" class="${compactMulok ? 'ttd-img-mulok' : 'ttd-img'}" alt="TTD Kepsek" />` : ''}
        </div>
        <div class="ttd-name underline">${escapeHtml(kepsekDisplay)}</div>
        <div class="ttd-nip">${escapeHtml(kepsekNipLine)}</div>
      </div>
    </div>
  `;

  const renderSignatureBlock = () =>
    resolvedKepsekPos === 'sejajar' ? renderThreeColumnSignature(false) : renderStackedSignature(false);

  const renderMulokSignatureBlock = () =>
    resolvedKepsekPos === 'sejajar' ? renderThreeColumnSignature(true) : renderStackedSignature(true);

  const extractPredikatLetter = (pred: string, format: string): string => {
    if (format === 'level' || format === 'huruf') {
      return '';
    }
    const clean = (pred || '').trim();
    if (!clean || clean === '-') return '-';
    const match = clean.match(/^([A-E])\b/i);
    if (match) return match[1].toUpperCase();
    return clean.charAt(0).toUpperCase();
  };

  const renderFooter = (pageNum: number, totalPages: number) => {
    const labelJenis = options.templateType === 'MULOK' ? 'Mulok' : 'STS';
    const pageNumHtml = totalPages > 1 ? `<div class="footer-right">Hal. ${pageNum}/${totalPages}</div>` : '';
    return (student: typeof students[0]) => `
      <div class="page-footer">
        <div class="footer-left">Rapor ${labelJenis} TA.${escapeHtml(period.tahun_ajaran)} - ${escapeHtml(student.nama)} - ${escapeHtml(student.nis || '-')} / ${escapeHtml(student.nisn || '-')}</div>
        ${pageNumHtml}
      </div>
    `;
  };

  let bodyPages = '';

  const capaianRanges = settings?.capaian_ranges;
  const colTerbilangPct = Math.max(10, Math.min(50, Math.round(Number(settings?.pdf_col_terbilang_pct ?? 31))));
  const rawCapaianPct = Math.max(10, Math.min(50, Math.round(Number(settings?.pdf_col_capaian_pct ?? 26))));
  const colCapaianPct = Math.min(rawCapaianPct, 69 - colTerbilangPct);
  const colMapelPct = 100 - 5 - 11 - colTerbilangPct - colCapaianPct;
  const showSubmapel = resolvedShowSubmapel;

  for (const [sIndex, student] of students.entries()) {
    const sGrades = grades.filter((g) => String(g.student_id) === String(student._id));
    const sAtt = attendances.find((a) => String(a.student_id) === String(student._id));
    const sEkskuls = ekskuls.filter((e) => String(e.student_id) === String(student._id));
    const sNote = notes.find((n) => String(n.student_id) === String(student._id));
    const isLast = sIndex === students.length - 1;

    if (options.templateType === 'STS') {
      const groups: Array<{ key: string; title: string }> = [
        { key: '', title: '' },
        { key: 'A', title: 'Kelompok A (Umum)' },
        { key: 'B', title: 'Kelompok B (Keterampilan & Jasmani)' },
        { key: 'C', title: 'Kelompok C (Peminatan / Bahasa)' },
        { key: 'Mulok', title: 'Muatan Lokal' },
      ];

      let gradeRowsHtml = '';
      let ungroupedNum = 1;
      for (const grp of groups) {
        const grpSubjects = subjects.filter(
          (sub) =>
            (sub.kelompok || '') === grp.key &&
            (assignedSubjectIds.has(String(sub._id)) || hasStudentGradeForSubject(sGrades, sub._id))
        );
        if (grpSubjects.length === 0) continue;
        if (grp.title) {
          gradeRowsHtml += `
          <tr class="group-row">
            <td colspan="5"><strong>${escapeHtml(grp.title)}</strong></td>
          </tr>
        `;
        }
        grpSubjects.forEach((subj, idx) => {
          const g = sGrades.find((item) => String(item.subject_id) === String(subj._id) && !item.sub_subject_id);
          const subGrades = sGrades.filter((item) => String(item.subject_id) === String(subj._id) && item.sub_subject_id);

          let nilaiText = '-';
          let terbilangText = '-';
          let capaianText = '-';

          const activeSubMapel = filterActiveSubMapelForTingkat<ISubSubject>(subj.sub_mapel, kelas.tingkat);
          if (activeSubMapel.length > 0 && subGrades.length > 0) {
            const weightDoc = subWeights.find((w) => String(w.subject_id) === String(subj._id));
            const weightMap = new Map<string, number>();
            if (weightDoc && Array.isArray(weightDoc.weights)) {
              for (const wItem of weightDoc.weights) {
                weightMap.set(String(wItem.sub_subject_id), Number(wItem.bobot) || 0);
              }
            }
            const defaultWeight = 100 / activeSubMapel.length;
            let weightedSum = 0;
            let totalUsedWeight = 0;

            for (const sub of activeSubMapel) {
              const sg = subGrades.find((item) => String(item.sub_subject_id) === String(sub._id));
              if (sg && sg.nilai_angka !== null && sg.nilai_angka !== undefined) {
                const bobot = weightMap.has(String(sub._id)) ? (weightMap.get(String(sub._id)) as number) : defaultWeight;
                weightedSum += Number(sg.nilai_angka) * bobot;
                totalUsedWeight += bobot;
              }
            }

            if (totalUsedWeight > 0) {
              const finalScore = clampAndRoundUpGrade(weightedSum / totalUsedWeight);
              nilaiText = String(finalScore);
              terbilangText = angkaKeTerbilang(finalScore);
              capaianText = capaianKurikulumMerdeka(finalScore, '', 'angka', capaianRanges);
            }
          } else if (g) {
            if (subj.format_nilai === 'angka' && g.nilai_angka !== null && g.nilai_angka !== undefined) {
              const roundedVal = clampAndRoundUpGrade(Number(g.nilai_angka));
              nilaiText = String(roundedVal);
              terbilangText = angkaKeTerbilang(roundedVal);
              capaianText = capaianKurikulumMerdeka(roundedVal, '', 'angka', capaianRanges);
            } else {
              nilaiText = g.nilai_huruf || '-';
              terbilangText = g.terbilang || g.nilai_huruf || '-';
              capaianText = capaianKurikulumMerdeka(null, g.nilai_huruf, subj.format_nilai, capaianRanges);
            }
          }

          gradeRowsHtml += `
            <tr>
              <td class="center">${grp.title ? idx + 1 : ungroupedNum++}</td>
              <td><strong>${escapeHtml(subj.nama_mapel)}</strong></td>
              <td class="center num"><strong>${escapeHtml(nilaiText)}</strong></td>
              <td>${escapeHtml(terbilangText)}</td>
              <td class="desc">${escapeHtml(capaianText)}</td>
            </tr>
          `;

          if (showSubmapel && activeSubMapel.length > 0) {
            activeSubMapel.forEach((sub: ISubSubject, sIdx: number) => {
              const sg = subGrades.find((item) => String(item.sub_subject_id) === String(sub._id));
              let subNilai = '-';
              let subTerbilang = '-';
              let subCapaian = '-';
              if (sg) {
                if (sub.format_nilai === 'angka' && sg.nilai_angka !== null && sg.nilai_angka !== undefined) {
                  const roundedSub = clampAndRoundUpGrade(Number(sg.nilai_angka));
                  subNilai = String(roundedSub);
                  subTerbilang = angkaKeTerbilang(roundedSub);
                  subCapaian = capaianKurikulumMerdeka(roundedSub, '', 'angka', capaianRanges);
                } else {
                  subNilai = sg.nilai_huruf || '-';
                  subTerbilang = sg.terbilang || sg.nilai_huruf || '-';
                  subCapaian = capaianKurikulumMerdeka(null, sg.nilai_huruf, sub.format_nilai, capaianRanges);
                }
              }
              gradeRowsHtml += `
                <tr>
                  <td></td>
                  <td style="padding-left: 16px;">${String.fromCharCode(97 + sIdx)}. ${escapeHtml(sub.nama_sub)}</td>
                  <td class="center num"><strong>${escapeHtml(subNilai)}</strong></td>
                  <td>${escapeHtml(subTerbilang)}</td>
                  <td class="desc">${escapeHtml(subCapaian)}</td>
                </tr>
              `;
            });
          }
        });
      }

      // HALAMAN 1 STS
      bodyPages += `
        <div class="page page-break">
          <div class="page-body">
            ${renderKop()}
            <div class="report-title">LAPORAN HASIL BELAJAR TENGAH SEMESTER (STS)</div>
            ${renderIdentitas(student)}
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 5%;">No</th>
                  <th style="width: ${colMapelPct}%;">Mata Pelajaran</th>
                  <th style="width: 11%;">Nilai Akhir</th>
                  <th style="width: ${colTerbilangPct}%;">Terbilang</th>
                  <th style="width: ${colCapaianPct}%;">Capaian Kompetensi</th>
                </tr>
              </thead>
              <tbody>
                ${gradeRowsHtml}
              </tbody>
            </table>
          </div>
          ${renderFooter(1, 2)(student)}
        </div>
      `;

      // HALAMAN 2 STS
      bodyPages += `
        <div class="page ${isLast ? '' : 'page-break'}">
          <div class="page-body">
            ${renderKop()}
            <div class="report-title">LAPORAN HASIL BELAJAR TENGAH SEMESTER (STS)</div>
            ${renderIdentitas(student)}

            <div class="section-heading">A. Catatan Wali Kelas</div>
            <div class="note-box">${escapeHtml(sNote?.catatan || 'Belum ada catatan dari Wali Kelas.')}</div>

            <div class="section-heading">B. Ketidakhadiran</div>
            <table class="att-table">
              <tr>
                <td style="width: 200px;">Sakit</td>
                <td style="width: 20px;" class="center">:</td>
                <td class="num">${sAtt?.sakit ?? 0} hari</td>
              </tr>
              <tr>
                <td>Izin</td>
                <td class="center">:</td>
                <td class="num">${sAtt?.izin ?? 0} hari</td>
              </tr>
              <tr>
                <td>Tanpa Keterangan</td>
                <td class="center">:</td>
                <td class="num">${sAtt?.tanpa_keterangan ?? 0} hari</td>
              </tr>
            </table>

            ${renderSignatureBlock()}
          </div>
          ${renderFooter(2, 2)(student)}
        </div>
      `;
    } else {
      // RAPOR MULOK (ASAS) — 1 HALAMAN
      const mulokSubjects = subjects.filter(
        (s) =>
          (s.is_mulok || s.kelompok === 'Mulok') &&
          (assignedSubjectIds.has(String(s._id)) || hasStudentGradeForSubject(sGrades, s._id))
      );
      let mulokRowsHtml = '';
      let rowNum = 1;

      for (const subj of mulokSubjects) {
        const activeSubMapel = filterActiveSubMapelForTingkat<ISubSubject>(subj.sub_mapel, kelas.tingkat);
        if (activeSubMapel.length > 0 && showSubmapel) {
          mulokRowsHtml += `
            <tr class="group-row">
              <td class="center">${rowNum++}</td>
              <td colspan="4"><strong>${escapeHtml(subj.nama_mapel)}</strong></td>
            </tr>
          `;
          activeSubMapel.forEach((sub: ISubSubject, sIdx: number) => {
            const g = sGrades.find(
              (item) => String(item.subject_id) === String(subj._id) && String(item.sub_subject_id) === String(sub._id)
            );
            const roundedNum =
              sub.format_nilai === 'angka' && g?.nilai_angka !== null && g?.nilai_angka !== undefined
                ? clampAndRoundUpGrade(Number(g.nilai_angka))
                : null;
            const nilaiVal =
              sub.format_nilai === 'angka'
                ? roundedNum ?? '-'
                : g?.nilai_huruf || '-';
            const skipPredikat = sub.format_nilai === 'level' || sub.format_nilai === 'huruf';
            const rawPred = skipPredikat
              ? ''
              : hitungPredikat(roundedNum ?? g?.nilai_angka, g?.nilai_huruf, sub.kkm, sub.format_nilai);
            const predLetter = skipPredikat ? '' : extractPredikatLetter(rawPred, sub.format_nilai);
            const kkmDisplay = sub.format_nilai === 'angka' && sub.kkm ? String(sub.kkm) : '-';
            mulokRowsHtml += `
              <tr>
                <td></td>
                <td style="padding-left: 16px;">${String.fromCharCode(97 + sIdx)}. ${escapeHtml(sub.nama_sub)}</td>
                <td class="center num">${escapeHtml(kkmDisplay)}</td>
                <td class="center num"><strong>${escapeHtml(String(nilaiVal))}</strong></td>
                <td class="center"><strong>${escapeHtml(predLetter)}</strong></td>
              </tr>
            `;
          });
        } else if (activeSubMapel.length > 0 && !showSubmapel) {
          const subGrades = sGrades.filter(
            (item) => String(item.subject_id) === String(subj._id) && item.sub_subject_id
          );
          const weightDoc = subWeights.find((w) => String(w.subject_id) === String(subj._id));
          const weightMap = new Map<string, number>();
          if (weightDoc && Array.isArray(weightDoc.weights)) {
            for (const wItem of weightDoc.weights) {
              weightMap.set(String(wItem.sub_subject_id), Number(wItem.bobot) || 0);
            }
          }
          const defaultWeight = 100 / activeSubMapel.length;
          let weightedSum = 0;
          let totalUsedWeight = 0;
          for (const sub of activeSubMapel) {
            const sg = subGrades.find((item) => String(item.sub_subject_id) === String(sub._id));
            if (sg && sg.nilai_angka !== null && sg.nilai_angka !== undefined) {
              const bobot = weightMap.has(String(sub._id)) ? (weightMap.get(String(sub._id)) as number) : defaultWeight;
              weightedSum += Number(sg.nilai_angka) * bobot;
              totalUsedWeight += bobot;
            }
          }
          const roundedNum = totalUsedWeight > 0 ? clampAndRoundUpGrade(weightedSum / totalUsedWeight) : null;
          const nilaiVal = roundedNum ?? '-';
          const rawPred = roundedNum !== null ? hitungPredikat(roundedNum, '', subj.kkm, 'angka') : '';
          const predLetter = roundedNum !== null ? extractPredikatLetter(rawPred, 'angka') : '';
          const kkmDisplay = subj.kkm ? String(subj.kkm) : '-';
          mulokRowsHtml += `
            <tr>
              <td class="center">${rowNum++}</td>
              <td><strong>${escapeHtml(subj.nama_mapel)}</strong></td>
              <td class="center num">${escapeHtml(kkmDisplay)}</td>
              <td class="center num"><strong>${escapeHtml(String(nilaiVal))}</strong></td>
              <td class="center"><strong>${escapeHtml(predLetter)}</strong></td>
            </tr>
          `;
        } else {
          const g = sGrades.find((item) => String(item.subject_id) === String(subj._id) && !item.sub_subject_id);
          const roundedNum =
            subj.format_nilai === 'angka' && g?.nilai_angka !== null && g?.nilai_angka !== undefined
              ? clampAndRoundUpGrade(Number(g.nilai_angka))
              : null;
          const nilaiVal =
            subj.format_nilai === 'angka'
              ? roundedNum ?? '-'
              : g?.nilai_huruf || '-';
          const skipPredikat = subj.format_nilai === 'level' || subj.format_nilai === 'huruf';
          const rawPred = skipPredikat
            ? ''
            : hitungPredikat(roundedNum ?? g?.nilai_angka, g?.nilai_huruf, subj.kkm, subj.format_nilai);
          const predLetter = skipPredikat ? '' : extractPredikatLetter(rawPred, subj.format_nilai);
          const kkmDisplay = subj.format_nilai === 'angka' && subj.kkm ? String(subj.kkm) : '-';
          mulokRowsHtml += `
            <tr>
              <td class="center">${rowNum++}</td>
              <td><strong>${escapeHtml(subj.nama_mapel)}</strong></td>
              <td class="center num">${escapeHtml(kkmDisplay)}</td>
              <td class="center num"><strong>${escapeHtml(String(nilaiVal))}</strong></td>
              <td class="center"><strong>${escapeHtml(predLetter)}</strong></td>
            </tr>
          `;
        }
      }

      const ekskulRows =
        sEkskuls.length > 0
          ? sEkskuls
              .map(
                (ex, idx) => `
              <tr>
                <td class="center">${idx + 1}</td>
                <td>${escapeHtml(ex.nama_ekskul)}</td>
                <td class="center"><strong>${escapeHtml(ex.nilai?.trim() || '-')}</strong></td>
                <td>${escapeHtml(ex.keterangan?.trim() || ekskulPredicateLabel(ex.nilai))}</td>
              </tr>`
              )
              .join('')
          : `<tr><td colspan="4" class="center">Belum ada kegiatan ekstrakurikuler yang tercatat.</td></tr>`;

      bodyPages += `
        <div class="page compact-mulok ${isLast ? '' : 'page-break'}">
          <div class="page-body">
            ${renderKop()}
            <div class="report-title">LAPORAN HASIL BELAJAR MUATAN LOKAL (MULOK)</div>
            ${renderIdentitas(student)}

            <table class="data-table mulok-table">
              <thead>
                <tr>
                  <th style="width: 34px;">No</th>
                  <th>Mata Pelajaran / Materi Muatan Lokal</th>
                  <th style="width: 52px;">KKM</th>
                  <th style="width: 118px;">Nilai / Level</th>
                  <th style="width: 78px;">Predikat</th>
                </tr>
              </thead>
              <tbody>
                ${mulokRowsHtml || '<tr><td colspan="5" class="center">Belum ada mata pelajaran Muatan Lokal.</td></tr>'}
              </tbody>
            </table>

            <div class="mulok-ekskul-wrap">
              <div class="section-heading">Ekstrakurikuler</div>
              <table class="data-table mulok-ekskul-table">
                <thead>
                  <tr>
                    <th style="width: 38px;">No.</th>
                    <th style="width: 30%;">Kegiatan Ekstrakurikuler</th>
                    <th style="width: 64px;">Nilai</th>
                    <th>Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  ${ekskulRows}
                </tbody>
              </table>
            </div>

            <div class="two-col-summary">
              <div class="col-note">
                <div class="section-heading">Catatan Wali Kelas</div>
                <div class="note-box small">${escapeHtml(sNote?.catatan || 'Belum ada catatan dari Wali Kelas.')}</div>
              </div>
              <div class="col-att">
                <div class="section-heading">Ketidakhadiran</div>
                <table class="att-table">
                  <tr><td>Sakit</td><td class="center">:</td><td class="num">${sAtt?.sakit ?? 0} hari</td></tr>
                  <tr><td>Izin</td><td class="center">:</td><td class="num">${sAtt?.izin ?? 0} hari</td></tr>
                  <tr><td>Tanpa Ket.</td><td class="center">:</td><td class="num">${sAtt?.tanpa_keterangan ?? 0} hari</td></tr>
                </table>
              </div>
            </div>

            ${renderMulokSignatureBlock()}
          </div>
          ${renderFooter(1, 1)(student)}
        </div>
      `;
    }
  }

  const previewCss = options.forPreview
    ? `
    @media screen {
      html, body {
        background: #cbd5e1;
        padding: 16px 0 28px;
      }
      .page {
        width: ${resolvedPaper.widthMm}mm;
        min-height: ${resolvedPaper.heightMm}mm;
        padding: ${resolvedMargins.top}mm ${resolvedMargins.right}mm ${resolvedMargins.bottom}mm ${resolvedMargins.left}mm;
        margin: 0 auto 20px;
        background: #ffffff;
        box-shadow: 0 6px 24px rgba(15, 23, 42, 0.22);
        border: 1px solid #94a3b8;
        border-radius: 2px;
      }
      .page:last-of-type {
        margin-bottom: 0;
      }
    }
    @media print {
      html, body {
        background: #ffffff;
        padding: 0;
      }
      .page {
        width: 100%;
        min-height: ${Math.max(180, resolvedPaper.heightMm - resolvedMargins.top - resolvedMargins.bottom - 4)}mm;
        padding: 0;
        margin: 0;
        box-shadow: none;
        border: none;
      }
    }`
    : '';

  const fullHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Rapor ${escapeHtml(options.templateType)} - ${escapeHtml(kelas.nama_kelas)}</title>
  <style>
    @page { size: ${resolvedPaper.widthMm}mm ${resolvedPaper.heightMm}mm; margin: ${resolvedMargins.top}mm ${resolvedMargins.right}mm ${resolvedMargins.bottom}mm ${resolvedMargins.left}mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Tahoma, Geneva, Verdana, sans-serif;
      font-size: 10pt;
      line-height: 1.35;
      color: #0f172a;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .page {
      width: 100%;
      min-height: ${Math.max(180, resolvedPaper.heightMm - resolvedMargins.top - resolvedMargins.bottom - 4)}mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    ${previewCss}
    .page-body { flex: 1 0 auto; }
    .page-footer {
      margin-top: 10px;
      padding-top: 5px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 8.5pt;
      color: #475569;
      gap: 12px;
    }
    .footer-left { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .footer-right { white-space: nowrap; font-weight: 600; flex-shrink: 0; }
    .page-break { page-break-after: always; break-after: page; }
    .kop-banner {
      width: 20cm;
      max-width: 100%;
      height: 3cm;
      margin: 0 0 8px 0;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 4px;
      text-align: left;
    }
    .kop-banner img {
      width: 20cm;
      max-width: 100%;
      height: 2.85cm;
      object-fit: fill;
      display: block;
      margin: 0;
    }
    .kop-header {
      width: 20cm;
      max-width: 100%;
      height: 3cm;
      margin: 0 0 8px 0;
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: 12px;
      border-bottom: 2.5px solid #0f172a;
      padding: 4px 4px 6px 0;
    }
    .kop-logo { width: 2.2cm; height: 2.2cm; object-fit: contain; flex-shrink: 0; }
    .kop-logo-box { width: 2.2cm; height: 2.2cm; border: 1.5px solid #065f46; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 9pt; color: #065f46; flex-shrink: 0; }
    .kop-text { flex: 1; text-align: left; }
    .kop-school { font-size: 14pt; font-weight: 700; letter-spacing: 0.3px; color: #0f172a; text-transform: uppercase; }
    .kop-meta { font-size: 9.5pt; color: #1e293b; margin-top: 2px; }
    .kop-addr { font-size: 9pt; color: #334155; margin-top: 1px; }
    .report-title { text-align: center; font-size: 12pt; font-weight: 700; letter-spacing: 0.3px; margin: 6px 0 8px; color: #0f172a; }
    .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 11pt; }
    .meta-table td { padding: 2px 3px; vertical-align: middle; white-space: nowrap; }
    .meta-table .lbl { width: 88px; color: #1e293b; white-space: nowrap; }
    .meta-table .sep { width: 8px; text-align: center; white-space: nowrap; }
    .meta-table .val { white-space: nowrap; }
    .data-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 10pt; }
    .data-table th, .data-table td { border: 1px solid #334155; padding: 4px 6px; vertical-align: top; }
    .data-table th { background: #ecfdf5; color: #0f172a; font-size: 11pt; font-weight: 700; text-align: center; }
    .data-table td { font-size: 10pt; }
    .data-table tr.group-row td { background: #f8fafc; font-weight: 700; font-size: 10pt; }
    .data-table tr { break-inside: avoid; page-break-inside: avoid; }
    .data-table thead { display: table-header-group; }
    .center { text-align: center; }
    .num { font-variant-numeric: tabular-nums; }
    .desc { font-size: 10pt; line-height: 1.3; }
    .section-heading { font-size: 11pt; font-weight: 700; margin: 8px 0 4px; color: #0f172a; break-after: avoid; page-break-after: avoid; }
    .note-box { border: 1px solid #334155; padding: 7px 9px; min-height: 54px; font-size: 10pt; background: #ffffff; text-align: justify; line-height: 1.4; }
    .note-box.small { min-height: 44px; }
    .att-table { border-collapse: collapse; font-size: 10pt; border: 1px solid #334155; width: 100%; max-width: 310px; }
    .att-table td { padding: 4px 8px; border-bottom: 1px solid #cbd5e1; font-size: 10pt; }
    .two-col-summary { display: flex; gap: 14px; align-items: flex-start; margin-top: 6px; break-inside: avoid; page-break-inside: avoid; }
    .col-note { flex: 1.6; }
    .col-att { flex: 1; }
    .ttd-wrapper { margin-top: 12px; font-size: 10pt; break-inside: avoid; page-break-inside: avoid; }
    .ttd-top-table { width: 100%; border-collapse: collapse; }
    .ttd-left-col { width: 62%; vertical-align: top; text-align: left; }
    .ttd-right-col { width: 38%; vertical-align: top; text-align: left; }
    .ttd-space { height: 2.5cm; min-height: 2.5cm; display: flex; align-items: center; justify-content: flex-start; position: relative; }
    .ttd-space-kepsek { justify-content: center; height: 2.5cm; min-height: 2.5cm; }
    .ttd-img { height: 2.5cm; width: auto; object-fit: contain; display: block; }
    .ttd-space-kepsek .ttd-img { margin: 0 auto; }
    .ttd-dots { letter-spacing: 1px; color: #0f172a; }
    .ttd-name { font-weight: 700; font-size: 10pt; }
    .underline { text-decoration: underline; }
    .ttd-nip { font-size: 9.5pt; color: #0f172a; }
    .ttd-center-kepsek { margin-top: 6px; text-align: center; }
    .compact-mulok .ttd-wrapper { margin-top: 8px; }
    .compact-mulok .section-heading { margin: 5px 0 3px; }
    .compact-mulok .data-table td, .compact-mulok .data-table th { padding: 3px 5px; font-size: 9.5pt; }
    .compact-mulok .data-table { margin-bottom: 6px; }
    .compact-mulok .data-table tr.group-row td { font-weight: 700; }
    .mulok-ekskul-wrap { break-inside: avoid; page-break-inside: avoid; }
    .ttd-three-table { width: 100%; border-collapse: collapse; margin-top: 4px; table-layout: fixed; }
    .ttd-col-3 { width: 33.33%; vertical-align: top; text-align: center; padding: 0 6px; font-size: 9.5pt; }
    .ttd-col-center { text-align: center; }
    .ttd-space-mulok { height: 2.1cm; min-height: 2.1cm; display: flex; align-items: center; justify-content: center; }
    .ttd-space-left { justify-content: flex-start; }
    .ttd-img-mulok { height: 2.0cm; max-width: 100%; width: auto; object-fit: contain; display: block; margin: 0 auto; }
    .ttd-img-left { margin: 0; }
  </style>
</head>
<body>
  ${bodyPages}
</body>
</html>`;

  const slugKelas = kelas.nama_kelas.replace(/[^a-zA-Z0-9_-]/g, '_');
  const slugTarget = options.studentId
    ? students[0].nama.replace(/[^a-zA-Z0-9_-]/g, '_')
    : `Massal_${slugKelas}`;
  const filename = `Rapor_${options.templateType}_${slugTarget}_${period.semester}_${period.tahun_ajaran.replace('/', '-')}.pdf`;

  return {
    html: fullHtml,
    filename,
    resolvedMargins,
    resolvedPaper,
    resolvedShowSubmapel,
    resolvedShowSubmapelSts,
    resolvedShowSubmapelMulok,
    resolvedKepsekPos,
  };
}

export async function paginateMulokDocument(
  page: Page,
  margins: { top: number; right: number; bottom: number; left: number },
  paper: { widthMm: number; heightMm: number } = PAPER_SIZE_MAP.A4
): Promise<void> {
  const pxPerMm = 96 / 25.4;
  const contentWidthPx = Math.max(300, (paper.widthMm - margins.left - margins.right) * pxPerMm);
  const pageHeightPx = Math.max(300, (paper.heightMm - margins.top - margins.bottom) * pxPerMm - 6);

  await page.emulateMediaType('print');
  await page.setViewport({
    width: Math.max(300, Math.floor(contentWidthPx)),
    height: Math.max(300, Math.floor(pageHeightPx)),
  });

  await page.evaluate(
    async ({ maxPagePx, widthPx }) => {
      try {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
      } catch {
        // Ignore font readiness errors
      }
      const imgs = Array.from(document.querySelectorAll('img'));
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
                setTimeout(() => resolve(), 2000);
              })
        )
      );

      document.body.style.width = `${Math.floor(widthPx)}px`;

      const studentPages = Array.from(document.querySelectorAll<HTMLElement>('.page.compact-mulok'));
      if (studentPages.length === 0) {
        document.body.style.width = '';
        return;
      }

      const buildFooter = (leftText: string, pageNum: number, totalPages: number): HTMLElement => {
        const footer = document.createElement('div');
        footer.className = 'page-footer';
        const left = document.createElement('div');
        left.className = 'footer-left';
        left.textContent = leftText;
        footer.appendChild(left);
        if (totalPages > 1) {
          const right = document.createElement('div');
          right.className = 'footer-right';
          right.textContent = `Hal. ${pageNum}/${totalPages}`;
          footer.appendChild(right);
        }
        return footer;
      };

      const cloneTableShell = (sourceTable: HTMLTableElement): { table: HTMLTableElement; tbody: HTMLTableSectionElement } => {
        const table = document.createElement('table');
        table.className = sourceTable.className;
        if (sourceTable.getAttribute('style')) {
          table.setAttribute('style', sourceTable.getAttribute('style') || '');
        }
        const thead = sourceTable.querySelector('thead');
        if (thead) {
          table.appendChild(thead.cloneNode(true));
        }
        const tbody = document.createElement('tbody');
        table.appendChild(tbody);
        return { table, tbody };
      };

      const groupTableRows = (rows: HTMLTableRowElement[]): HTMLTableRowElement[][] => {
        const groups: HTMLTableRowElement[][] = [];
        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i];
          if (row.classList.contains('group-row') && i + 1 < rows.length && !rows[i + 1].classList.contains('group-row')) {
            // Keep parent mapel row paired with its first sub-mapel row so it is never orphaned.
            groups.push([row, rows[i + 1]]);
            i += 1;
          } else {
            groups.push([row]);
          }
        }
        return groups;
      };

      const allOutputPages: HTMLElement[] = [];

      for (const origPage of studentPages) {
        const origBody = origPage.querySelector<HTMLElement>('.page-body');
        const origFooter = origPage.querySelector<HTMLElement>('.page-footer');
        const leftText = origFooter?.querySelector('.footer-left')?.textContent || '';

        if (!origBody) {
          allOutputPages.push(origPage);
          continue;
        }

        // Temporarily disable flex-grow & min-height so scrollHeight reflects true content height only.
        const prevOrigMinH = origPage.style.minHeight;
        const prevOrigBodyFlex = origBody.style.flex;
        origPage.style.minHeight = '0px';
        origBody.style.flex = '0 0 auto';

        const footerHeight = origFooter ? origFooter.getBoundingClientRect().height + 12 : 28;
        const maxBodyPx = Math.max(200, maxPagePx - footerHeight);
        const origContentHeight = origBody.scrollHeight;

        origPage.style.minHeight = prevOrigMinH;
        origBody.style.flex = prevOrigBodyFlex;

        if (origContentHeight <= maxBodyPx) {
          // Fits comfortably on 1 page — ensure left footer stays and no Hal. 1/1 is shown.
          if (origFooter) {
            origFooter.replaceWith(buildFooter(leftText, 1, 1));
          } else {
            origPage.appendChild(buildFooter(leftText, 1, 1));
          }
          allOutputPages.push(origPage);
          continue;
        }

        // Overflows 1 page — rebuild into properly broken pages with repeated headers and per-page footers.
        const children = Array.from(origBody.children) as HTMLElement[];
        const generated: Array<{ pageDiv: HTMLElement; bodyDiv: HTMLElement }> = [];

        const stage = document.createElement('div');
        stage.style.width = `${Math.floor(widthPx)}px`;
        origPage.insertAdjacentElement('beforebegin', stage);

        const pushNewPage = () => {
          const pageDiv = document.createElement('div');
          pageDiv.className = 'page compact-mulok';
          pageDiv.style.minHeight = '0px';
          const bodyDiv = document.createElement('div');
          bodyDiv.className = 'page-body';
          bodyDiv.style.flex = '0 0 auto';
          pageDiv.appendChild(bodyDiv);
          stage.appendChild(pageDiv);
          const entry = { pageDiv, bodyDiv };
          generated.push(entry);
          return entry;
        };

        let current = pushNewPage();

        const appendTableWithSplit = (
          sourceTable: HTMLTableElement,
          headingToKeep?: HTMLElement | null
        ) => {
          const rawRows = Array.from(sourceTable.querySelectorAll('tbody > tr')) as HTMLTableRowElement[];
          const rowGroups = groupTableRows(rawRows);
          let { table: activeTable, tbody: activeTbody } = cloneTableShell(sourceTable);
          let headingClone: HTMLElement | null = headingToKeep ? (headingToKeep.cloneNode(true) as HTMLElement) : null;

          if (headingClone) {
            current.bodyDiv.appendChild(headingClone);
          }
          current.bodyDiv.appendChild(activeTable);

          const startFreshPageWithTable = (includeHeading: boolean) => {
            if (activeTbody.children.length === 0) {
              activeTable.remove();
              if (headingClone && includeHeading) {
                headingClone.remove();
              }
            }
            current = pushNewPage();
            const shell = cloneTableShell(sourceTable);
            activeTable = shell.table;
            activeTbody = shell.tbody;
            if (includeHeading && headingToKeep) {
              headingClone = headingToKeep.cloneNode(true) as HTMLElement;
              current.bodyDiv.appendChild(headingClone);
            } else {
              headingClone = null;
            }
            current.bodyDiv.appendChild(activeTable);
          };

          for (let gIdx = 0; gIdx < rowGroups.length; gIdx += 1) {
            const grp = rowGroups[gIdx];
            for (const r of grp) {
              activeTbody.appendChild(r.cloneNode(true));
            }
            const hasContentBefore = current.bodyDiv.children.length > (headingClone ? 2 : 1) || activeTbody.children.length > grp.length;
            if (current.bodyDiv.scrollHeight > maxBodyPx && hasContentBefore) {
              for (let k = 0; k < grp.length; k += 1) {
                activeTbody.lastElementChild?.remove();
              }
              const moveHeading = gIdx === 0 && Boolean(headingToKeep);
              startFreshPageWithTable(moveHeading);
              for (const r of grp) {
                activeTbody.appendChild(r.cloneNode(true));
              }
            }
          }
        };

        for (const child of children) {
          if (child.tagName === 'TABLE' && child.classList.contains('mulok-table')) {
            appendTableWithSplit(child as HTMLTableElement);
            continue;
          }

          if (child.classList.contains('mulok-ekskul-wrap')) {
            const clone = child.cloneNode(true) as HTMLElement;
            current.bodyDiv.appendChild(clone);
            if (current.bodyDiv.scrollHeight > maxBodyPx && current.bodyDiv.children.length > 1) {
              clone.remove();
              current = pushNewPage();
              current.bodyDiv.appendChild(clone);
              if (current.bodyDiv.scrollHeight > maxBodyPx) {
                clone.remove();
                const heading = child.querySelector<HTMLElement>('.section-heading');
                const tbl = child.querySelector<HTMLTableElement>('table');
                if (tbl) {
                  appendTableWithSplit(tbl, heading);
                } else {
                  current.bodyDiv.appendChild(clone);
                }
              }
            }
            continue;
          }

          const clone = child.cloneNode(true) as HTMLElement;
          current.bodyDiv.appendChild(clone);
          if (current.bodyDiv.scrollHeight > maxBodyPx && current.bodyDiv.children.length > 1) {
            clone.remove();
            current = pushNewPage();
            current.bodyDiv.appendChild(clone);
          }
        }

        const nonEmpty = generated.filter((g) => g.bodyDiv.children.length > 0);
        const total = nonEmpty.length;
        const finalMinH = `${Math.max(180, Math.floor(maxPagePx) - 2)}px`;
        nonEmpty.forEach((entry, idx) => {
          entry.pageDiv.style.minHeight = finalMinH;
          entry.bodyDiv.style.flex = '';
          entry.pageDiv.appendChild(buildFooter(leftText, idx + 1, total));
          allOutputPages.push(entry.pageDiv);
        });

        origPage.remove();
        stage.replaceWith(...nonEmpty.map((g) => g.pageDiv));
      }

      allOutputPages.forEach((pg, idx) => {
        if (idx < allOutputPages.length - 1) {
          pg.classList.add('page-break');
        } else {
          pg.classList.remove('page-break');
        }
      });

      document.body.style.width = '';
    },
    { maxPagePx: pageHeightPx, widthPx: contentWidthPx }
  );
}

export async function generatePdfFile(options: ReportRenderOptions): Promise<{ fileId: string; filename: string; filePath: string }> {
  ensureDirectories();
  const { html, filename, resolvedMargins, resolvedPaper } = await buildReportHtml(options);

  const executablePath = findChromeExecutable();
  if (!executablePath) {
    throw new Error(
      'Executable Chromium/Chrome tidak ditemukan. Set PUPPETEER_EXECUTABLE_PATH di .env atau instal Chromium.'
    );
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    if (options.templateType === 'MULOK') {
      await paginateMulokDocument(page, resolvedMargins, resolvedPaper);
    }
    const fileId = `rapor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`;
    const filePath = path.resolve(TEMP_PDF_DIR, fileId);
    await page.pdf({
      path: filePath,
      width: `${resolvedPaper.widthMm}mm`,
      height: `${resolvedPaper.heightMm}mm`,
      printBackground: true,
      margin: {
        top: `${resolvedMargins.top}mm`,
        right: `${resolvedMargins.right}mm`,
        bottom: `${resolvedMargins.bottom}mm`,
        left: `${resolvedMargins.left}mm`,
      },
    });
    return { fileId, filename, filePath };
  } finally {
    await browser.close();
  }
}

export async function generateClassPerStudentPdfFiles(options: {
  periodId: string;
  classId: string;
  templateType: 'STS' | 'MULOK';
  margins?: PdfMargins;
  showSubmapel?: boolean;
  showSubmapelSts?: boolean;
  showSubmapelMulok?: boolean;
  paperSize?: PdfPaperSize;
  kepsekTtdPosition?: KepsekTtdPosition;
}): Promise<Array<{ studentId: string; fileId: string; filename: string; filePath: string }>> {
  ensureDirectories();
  const students = await Student.find({ kelas_id: options.classId, is_active: true }).sort({ nama: 1 });
  if (students.length === 0) {
    throw new Error('Tidak ada murid aktif pada kelas yang dipilih.');
  }

  const executablePath = findChromeExecutable();
  if (!executablePath) {
    throw new Error(
      'Executable Chromium/Chrome tidak ditemukan. Set PUPPETEER_EXECUTABLE_PATH di .env atau instal Chromium.'
    );
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  const results: Array<{ studentId: string; fileId: string; filename: string; filePath: string }> = [];
  try {
    const page = await browser.newPage();
    for (const student of students) {
      const { html, filename, resolvedMargins, resolvedPaper } = await buildReportHtml({
        periodId: options.periodId,
        classId: options.classId,
        studentId: String(student._id),
        templateType: options.templateType,
        margins: options.margins,
        showSubmapel: options.showSubmapel,
        showSubmapelSts: options.showSubmapelSts,
        showSubmapelMulok: options.showSubmapelMulok,
        paperSize: options.paperSize,
        kepsekTtdPosition: options.kepsekTtdPosition,
      });
      await page.setContent(html, { waitUntil: 'load' });
      if (options.templateType === 'MULOK') {
        await paginateMulokDocument(page, resolvedMargins, resolvedPaper);
      }
      const fileId = `rapor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`;
      const filePath = path.resolve(TEMP_PDF_DIR, fileId);
      await page.pdf({
        path: filePath,
        width: `${resolvedPaper.widthMm}mm`,
        height: `${resolvedPaper.heightMm}mm`,
        printBackground: true,
        margin: {
          top: `${resolvedMargins.top}mm`,
          right: `${resolvedMargins.right}mm`,
          bottom: `${resolvedMargins.bottom}mm`,
          left: `${resolvedMargins.left}mm`,
        },
      });
      results.push({
        studentId: String(student._id),
        fileId,
        filename,
        filePath,
      });
    }
    return results;
  } finally {
    await browser.close();
  }
}

export interface LegerPdfPayload {
  title: string;
  subtitle: string;
  schoolName: string;
  schoolAddr: string;
  kelasName: string;
  waliName: string;
  waliNipLine: string;
  kepsekName: string;
  kepsekNipLine: string;
  tempatCetak: string;
  titimangsa: string;
  mode: 'mulok' | 'sts' | 'gabungan';
  mulokWeightPct?: number;
  nasionalWeightPct?: number;
  mulokColumns: Array<{ key: string; label: string; kkm?: number }>;
  nasionalColumns: Array<{ key: string; label: string }>;
  rows: Array<{
    no: number;
    nis?: string;
    nisn?: string;
    nisNisn?: string;
    nama: string;
    mulokValues: Record<string, string | number>;
    nasionalValues: Record<string, string | number>;
    rataMulok: number | null;
    rataNasional: number | null;
    jumlah: number;
    rataRata: number | null;
    rank: number;
  }>;
}

export async function generateLegerPdfFile(payload: LegerPdfPayload): Promise<{
  fileId: string;
  filename: string;
  filePath: string;
}> {
  ensureDirectories();
  const isGabungan = payload.mode === 'gabungan' && payload.nasionalColumns.length > 0;
  const mulokPct = payload.mulokWeightPct ?? 50;
  const nasPct = payload.nasionalWeightPct ?? 50;

  const totalCols =
    4 +
    payload.mulokColumns.length +
    (isGabungan ? 1 + payload.nasionalColumns.length + 1 : 0) +
    3;

  const groupHeaderHtml = isGabungan
    ? `
      <tr>
        <th rowspan="2" class="hdr-base" style="width:24px;">No</th>
        <th rowspan="2" class="hdr-base" style="width:62px;">NIS</th>
        <th rowspan="2" class="hdr-base" style="width:68px;">NISN</th>
        <th rowspan="2" class="hdr-base" style="min-width:130px;">Nama Murid</th>
        <th colspan="3" class="hdr-rekap">Rekapitulasi Gabungan</th>
        <th colspan="${payload.nasionalColumns.length + 1}" class="hdr-nasional">Muatan Nasional eRapor Resmi (Bobot ${nasPct}%)</th>
        <th colspan="${payload.mulokColumns.length + 1}" class="hdr-mulok">Muatan Lokal (Bobot ${mulokPct}%)</th>
      </tr>
      <tr>
        <th class="hdr-rekap-sub" style="width:38px;">Jumlah</th>
        <th class="hdr-rekap-sub" style="width:42px;">Rata-rata</th>
        <th class="hdr-rekap-sub" style="width:30px;">Rank</th>
        ${payload.nasionalColumns
          .map((c) => `<th class="hdr-nasional-sub th-rotate"><div class="th-rotate-inner">${escapeHtml(c.label)}</div></th>`)
          .join('')}
        <th class="hdr-nasional-sub th-rotate" style="width:28px;"><div class="th-rotate-inner">Rata Nas.</div></th>
        ${payload.mulokColumns
          .map(
            (c) =>
              `<th class="hdr-mulok-sub th-rotate"><div class="th-rotate-inner">${escapeHtml(c.label)}${c.kkm !== undefined ? ` <span class="kkm-sub">(KKM ${c.kkm})</span>` : ''}</div></th>`
          )
          .join('')}
        <th class="hdr-mulok-sub th-rotate" style="width:28px;"><div class="th-rotate-inner">Rata Mulok</div></th>
      </tr>
    `
    : `
      <tr>
        <th class="hdr-base" style="width:24px;">No</th>
        <th class="hdr-base" style="width:66px;">NIS</th>
        <th class="hdr-base" style="width:72px;">NISN</th>
        <th class="hdr-base" style="min-width:140px;">Nama Murid</th>
        ${payload.mulokColumns
          .map(
            (c) =>
              `<th class="hdr-mulok th-rotate"><div class="th-rotate-inner">${escapeHtml(c.label)}${c.kkm !== undefined ? ` <span class="kkm-sub">(KKM ${c.kkm})</span>` : ''}</div></th>`
          )
          .join('')}
        <th class="hdr-rekap" style="width:46px;">Jumlah</th>
        <th class="hdr-rekap" style="width:48px;">Rata-rata</th>
        <th class="hdr-rekap" style="width:34px;">Rank</th>
      </tr>
    `;

  const bodyRowsHtml =
    payload.rows.length === 0
      ? `<tr><td colspan="${totalCols}" class="center">Belum ada data murid pada kelas ini.</td></tr>`
      : payload.rows
          .map((row) => {
            const mulokCells = payload.mulokColumns
              .map((c) => `<td class="center num">${escapeHtml(String(row.mulokValues[c.key] ?? '-'))}</td>`)
              .join('');
            const nisText = row.nis || (row.nisNisn ? row.nisNisn.split('/')[0]?.trim() : '') || '-';
            const nisnText = row.nisn || (row.nisNisn ? row.nisNisn.split('/')[1]?.trim() : '') || '-';
            if (isGabungan) {
              const nasCells = payload.nasionalColumns
                .map((c) => `<td class="center num">${escapeHtml(String(row.nasionalValues[c.key] ?? '-'))}</td>`)
                .join('');
              return `
                <tr>
                  <td class="center num">${row.no}</td>
                  <td class="center num" style="font-size:7.5pt;">${escapeHtml(nisText)}</td>
                  <td class="center num" style="font-size:7.5pt;">${escapeHtml(nisnText)}</td>
                  <td class="left bold">${escapeHtml(row.nama)}</td>
                  <td class="center num bold">${roundUpScore(row.jumlah)}</td>
                  <td class="center num bold">${row.rataRata !== null ? roundUpScore(row.rataRata) : '-'}</td>
                  <td class="center num bold rank-cell">${row.rank}</td>
                  ${nasCells}
                  <td class="center num bold">${row.rataNasional !== null ? roundUpScore(row.rataNasional) : '-'}</td>
                  ${mulokCells}
                  <td class="center num bold">${row.rataMulok !== null ? roundUpScore(row.rataMulok) : '-'}</td>
                </tr>
              `;
            }
            return `
              <tr>
                <td class="center num">${row.no}</td>
                <td class="center num" style="font-size:8pt;">${escapeHtml(nisText)}</td>
                <td class="center num" style="font-size:8pt;">${escapeHtml(nisnText)}</td>
                <td class="left bold">${escapeHtml(row.nama)}</td>
                ${mulokCells}
                <td class="center num bold">${roundUpScore(row.jumlah)}</td>
                <td class="center num bold">${row.rataRata !== null ? roundUpScore(row.rataRata) : '-'}</td>
                <td class="center num bold rank-cell">${row.rank}</td>
              </tr>
            `;
          })
          .join('');

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(payload.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 8mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Tahoma, Geneva, Verdana, sans-serif;
      font-size: 8.5pt;
      color: #0f172a;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .header-box {
      text-align: center;
      margin-bottom: 10px;
      border-bottom: 2px solid #0c4a36;
      padding-bottom: 6px;
    }
    .school-name { font-size: 12pt; font-weight: 700; color: #0c4a36; text-transform: uppercase; }
    .school-addr { font-size: 8pt; color: #475569; margin-top: 1px; }
    .leger-title { font-size: 11pt; font-weight: 700; color: #0f172a; margin-top: 5px; }
    .leger-sub { font-size: 9pt; font-weight: 600; color: #334155; margin-top: 2px; }
    table.leger { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 8pt; }
    table.leger th, table.leger td { border: 1px solid #334155; padding: 4px 5px; }
    table.leger th {
      font-weight: 700;
      text-align: center;
      vertical-align: middle;
      color: #ffffff;
    }
    .hdr-base { background-color: #0c4a36; color: #ffffff; }
    .hdr-mulok { background-color: #065f46; color: #ffffff; }
    .hdr-mulok-sub { background-color: #047857; color: #ffffff; }
    .hdr-nasional { background-color: #1e3a8a; color: #ffffff; }
    .hdr-nasional-sub { background-color: #1d4ed8; color: #ffffff; }
    .hdr-rekap { background-color: #b45309; color: #ffffff; }
    .hdr-rekap-sub { background-color: #d97706; color: #ffffff; }
    .kkm-sub { font-size: 6.5pt; font-weight: 400; color: #fef08a; }
    table.leger th.th-rotate {
      padding: 6px 2px;
      vertical-align: bottom;
      width: 26px;
      height: 112px;
    }
    .th-rotate-inner {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      white-space: nowrap;
      margin: 0 auto;
      font-size: 7pt;
      line-height: 1.1;
      text-align: left;
      max-height: 116px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    table.leger tbody tr:nth-child(even) td { background-color: #f8fafc; }
    .center { text-align: center; }
    .left { text-align: left; }
    .num { font-variant-numeric: tabular-nums; }
    .bold { font-weight: 700; }
    .rank-cell { background-color: #fef3c7 !important; color: #92400e; }
    .ttd-grid {
      margin-top: 14px;
      width: 100%;
      display: flex;
      justify-content: space-between;
      font-size: 8.5pt;
    }
    .ttd-col { width: 32%; }
    .ttd-space { height: 48px; }
    .ttd-name { font-weight: 700; text-decoration: underline; }
  </style>
</head>
<body>
  <div class="header-box">
    <div class="school-name">${escapeHtml(payload.schoolName)}</div>
    <div class="school-addr">${escapeHtml(payload.schoolAddr)}</div>
    <div class="leger-title">${escapeHtml(payload.title)}</div>
    <div class="leger-sub">${escapeHtml(payload.subtitle)}</div>
  </div>
  <table class="leger">
    <thead>${groupHeaderHtml}</thead>
    <tbody>${bodyRowsHtml}</tbody>
  </table>
  <div class="ttd-grid">
    <div class="ttd-col">
      <div>Mengetahui,</div>
      <div>Kepala Sekolah</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(payload.kepsekName)}</div>
      <div>${escapeHtml(payload.kepsekNipLine)}</div>
    </div>
    <div class="ttd-col" style="text-align:right;">
      <div>${escapeHtml(payload.tempatCetak)}, ${escapeHtml(payload.titimangsa)}</div>
      <div>Wali Kelas ${escapeHtml(payload.kelasName)},</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(payload.waliName)}</div>
      <div>${escapeHtml(payload.waliNipLine)}</div>
    </div>
  </div>
</body>
</html>`;

  const executablePath = findChromeExecutable();
  if (!executablePath) {
    throw new Error(
      'Executable Chromium/Chrome tidak ditemukan. Set PUPPETEER_EXECUTABLE_PATH di .env atau instal Chromium.'
    );
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const fileId = `rapor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`;
    const filePath = path.resolve(TEMP_PDF_DIR, fileId);
    await page.pdf({
      path: filePath,
      format: 'A4',
      landscape: true,
      printBackground: true,
      margin: { top: '8mm', right: '8mm', bottom: '8mm', left: '8mm' },
    });
    const safeClass = payload.kelasName.replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      fileId,
      filename: `Leger_Nilai_${safeClass}.pdf`,
      filePath,
    };
  } finally {
    await browser.close();
  }
}

export interface TranskripStudentEntry {
  nama: string;
  nisn: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  nomor_ijazah: string;
  kelasNama?: string;
  rows: Array<{
    no: number;
    nama_mapel: string;
    nilai: number | null;
    semesterScores?: Array<number | null>;
  }>;
  rataRata: number | null;
}

export interface TranskripRenderPayload {
  schoolName: string;
  npsn: string;
  alamat?: string;
  kontak?: string;
  akreditasi?: string;
  logoPath?: string;
  kopPath?: string;
  ttdKepsekPath?: string;
  kepsekName: string;
  kepsekNip: string;
  nomorSurat: string;
  tanggalKelulusan: string;
  tempatCetak: string;
  tanggalCetak: string;
  students: TranskripStudentEntry[];
  filenameBase?: string;
  layout?: 'summary' | 'detail';
  margins?: {
    top?: number;
    right?: number;
    bottom?: number;
    left?: number;
  };
}

function formatTranskripScore(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '-';
  return Number(val).toFixed(2).replace('.', ',');
}

function formatTranskripSemesterCell(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '-';
  const num = Number(val);
  if (Math.abs(num - Math.round(num)) < 0.005) return String(Math.round(num));
  return num.toFixed(2).replace(/0$/, '').replace('.', ',');
}

function resolveTranskripMargins(margins?: TranskripRenderPayload['margins']) {
  return {
    top: normalizeMarginValue(margins?.top, 10),
    right: normalizeMarginValue(margins?.right, 16),
    bottom: normalizeMarginValue(margins?.bottom, 14),
    left: normalizeMarginValue(margins?.left, 16),
  };
}

export function buildTranskripHtml(
  payload: TranskripRenderPayload,
  options?: { assetMode?: 'datauri' | 'file' }
): string {
  const m = resolveTranskripMargins(payload.margins);
  const useFileUrls = options?.assetMode === 'file';
  const logoUri = useFileUrls
    ? imageToFileUrl(payload.logoPath) || defaultPublicLogoFileUrl()
    : imageToDataUri(payload.logoPath) || defaultPublicLogoDataUri();
  const kopUri = useFileUrls ? imageToFileUrl(payload.kopPath) : imageToDataUri(payload.kopPath);
  const ttdKepsekUri = useFileUrls
    ? imageToFileUrl(payload.ttdKepsekPath)
    : imageToDataUri(payload.ttdKepsekPath);

  const renderKop = () => {
    if (kopUri) {
      return `<div class="kop-banner"><img src="${kopUri}" alt="Kop Sekolah" /></div>`;
    }
    return `
      <div class="kop-header">
        ${logoUri ? `<img src="${logoUri}" class="kop-logo" alt="Logo" />` : `<div class="kop-logo-box">LOGO</div>`}
        <div class="kop-text">
          <div class="kop-school">${escapeHtml(payload.schoolName || 'Sekolah')}</div>
          <div class="kop-meta">NPSN: ${escapeHtml(payload.npsn || '-')}${
            payload.akreditasi ? ` &middot; Status: <strong>${escapeHtml(payload.akreditasi)}</strong>` : ''
          }</div>
          ${payload.alamat ? `<div class="kop-addr">${escapeHtml(payload.alamat)}</div>` : ''}
          ${payload.kontak ? `<div class="kop-addr">${escapeHtml(payload.kontak)}</div>` : ''}
        </div>
      </div>
    `;
  };

  const isDetailLayout = payload.layout === 'detail';
  const nipClean = String(payload.kepsekNip || '').trim();
  const nipLine = nipClean ? `NIP. ${escapeHtml(nipClean)}` : 'NIP.';

  const pagesHtml = payload.students
    .map((st, pageIdx) => {
      const ttlParts = [String(st.tempat_lahir || '').trim(), String(st.tanggal_lahir || '').trim()].filter(Boolean);
      const ttlDisplay = ttlParts.length > 0 ? ttlParts.join(', ').toUpperCase() : '-';

      const tableHtml = isDetailLayout
        ? `
        <table class="grades-table grades-table-detail">
          <thead>
            <tr>
              <th rowspan="2" class="col-no-d">No.</th>
              <th rowspan="2" class="col-mapel-d">Mata Pelajaran</th>
              <th colspan="6" class="col-smt-group">Nilai Semester</th>
              <th rowspan="2" class="col-avg-d">Nilai<br/>Rata-Rata</th>
            </tr>
            <tr>
              <th class="col-smt">I</th>
              <th class="col-smt">II</th>
              <th class="col-smt">III</th>
              <th class="col-smt">IV</th>
              <th class="col-smt">V</th>
              <th class="col-smt">VI</th>
            </tr>
          </thead>
          <tbody>
            ${st.rows
              .map((row) => {
                const slots = row.semesterScores || [null, null, null, null, null, null];
                return `
            <tr>
              <td class="col-no-d">${row.no}.</td>
              <td class="col-mapel-d-body">${escapeHtml(row.nama_mapel)}</td>
              <td class="col-smt-val">${formatTranskripSemesterCell(slots[0])}</td>
              <td class="col-smt-val">${formatTranskripSemesterCell(slots[1])}</td>
              <td class="col-smt-val">${formatTranskripSemesterCell(slots[2])}</td>
              <td class="col-smt-val">${formatTranskripSemesterCell(slots[3])}</td>
              <td class="col-smt-val">${formatTranskripSemesterCell(slots[4])}</td>
              <td class="col-smt-val">${formatTranskripSemesterCell(slots[5])}</td>
              <td class="col-avg-d-val"><strong>${formatTranskripScore(row.nilai)}</strong></td>
            </tr>`;
              })
              .join('')}
            <tr class="avg-row">
              <td colspan="8" class="avg-label">Rata-rata</td>
              <td class="avg-val">${formatTranskripScore(st.rataRata)}</td>
            </tr>
          </tbody>
        </table>`
        : `
        <table class="grades-table">
          <thead>
            <tr>
              <th class="col-no">No.</th>
              <th class="col-mapel-head">Mata Pelajaran</th>
              <th class="col-nilai-head">Nilai</th>
            </tr>
          </thead>
          <tbody>
            ${st.rows
              .map(
                (row) => `
            <tr>
              <td class="col-no">${row.no}.</td>
              <td class="col-mapel">${escapeHtml(row.nama_mapel)}</td>
              <td class="col-nilai">${formatTranskripScore(row.nilai)}</td>
            </tr>`
              )
              .join('')}
            <tr class="avg-row">
              <td colspan="2" class="avg-label">Rata-rata</td>
              <td class="avg-val">${formatTranskripScore(st.rataRata)}</td>
            </tr>
          </tbody>
        </table>`;

      const isLast = pageIdx === payload.students.length - 1;
      return `
      <div class="transkrip-page${isLast ? ' last-page' : ''}">
        ${renderKop()}
        <div class="title-block">
          <div class="doc-title${isDetailLayout ? ' doc-title-detail' : ''}">TRANSKRIP NILAI</div>
          <div class="doc-number">Nomor : ${escapeHtml(payload.nomorSurat || '-')}</div>
        </div>

        <table class="identity-table">
          <tr>
            <td class="id-label">Satuan Pendidikan</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(payload.schoolName || '-')}</td>
          </tr>
          <tr>
            <td class="id-label">Nomor Pokok Sekolah Nasional</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(payload.npsn || '-')}</td>
          </tr>
          <tr>
            <td class="id-label">Nama Lengkap</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml((st.nama || '-').toUpperCase())}</td>
          </tr>
          <tr>
            <td class="id-label">Tempat, Tanggal Lahir</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(ttlDisplay)}</td>
          </tr>
          <tr>
            <td class="id-label">Nomor Induk Siswa Nasional</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(st.nisn || '-')}</td>
          </tr>
          <tr>
            <td class="id-label">Nomor Ijazah</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(st.nomor_ijazah || '-')}</td>
          </tr>
          <tr>
            <td class="id-label">Tanggal Kelulusan</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(payload.tanggalKelulusan || '-')}</td>
          </tr>
        </table>

        ${tableHtml}

        <div class="signature-wrap">
          <div class="signature-box">
            <div class="sig-date">${escapeHtml(payload.tempatCetak || '-')}, ${escapeHtml(payload.tanggalCetak || '-')}</div>
            <div class="sig-role">Kepala,</div>
            <div class="sig-space">
              ${ttdKepsekUri ? `<img src="${ttdKepsekUri}" class="sig-img" alt="TTD Kepala Sekolah" />` : ''}
            </div>
            <div class="sig-name">${escapeHtml(payload.kepsekName || 'Kepala Sekolah')}</div>
            <div class="sig-nip">${nipLine}</div>
          </div>
        </div>
      </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Transkrip Nilai</title>
  <style>
    @page { size: A4 portrait; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Tahoma, Arial, Helvetica, sans-serif;
      font-size: 10.5pt;
      color: #000000;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .transkrip-page {
      width: 100%;
      page-break-after: always;
      padding-bottom: 4mm;
    }
    .transkrip-page.last-page {
      page-break-after: auto;
    }
    .kop-banner {
      width: 100%;
      margin-bottom: 14px;
    }
    .kop-banner img {
      width: 100%;
      height: auto;
      display: block;
    }
    .kop-header {
      display: flex;
      align-items: center;
      gap: 14px;
      border-bottom: 3px double #000000;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .kop-logo {
      width: 72px;
      height: 72px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .kop-logo-box {
      width: 72px;
      height: 72px;
      border: 1px solid #999;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 8pt;
      color: #666;
    }
    .kop-text { flex: 1; text-align: center; }
    .kop-school { font-size: 16pt; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; color: #0c4a36; }
    .kop-meta { font-size: 9pt; margin-top: 2px; color: #111; }
    .kop-addr { font-size: 8.5pt; margin-top: 2px; color: #222; }
    .title-block {
      text-align: center;
      margin: 8px 0 18px 0;
    }
    .doc-title {
      font-size: 14.5pt;
      font-weight: 700;
      text-decoration: underline;
      letter-spacing: 0.4px;
    }
    .doc-title-detail {
      text-decoration: none;
    }
    .doc-number {
      font-size: 10.5pt;
      margin-top: 3px;
    }
    .identity-table {
      width: 100%;
      border-collapse: collapse;
      margin: 0 0 18px 0;
      font-size: 10.5pt;
    }
    .identity-table td {
      padding: 4px 2px;
      vertical-align: top;
      line-height: 1.3;
    }
    .id-label { width: 41%; }
    .id-sep { width: 2.5%; text-align: center; }
    .id-val { width: 56.5%; }
    .grades-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.2pt;
      margin-top: 4px;
    }
    .grades-table th,
    .grades-table td {
      border: 1px solid #000000;
      padding: 6px 8px;
      line-height: 1.28;
    }
    .grades-table th {
      font-weight: 700;
      text-align: center;
      font-size: 10.5pt;
      background: #ffffff;
    }
    .grades-table-detail th,
    .grades-table-detail td {
      padding: 5.5px 5px;
      font-size: 9.8pt;
    }
    .col-no-d {
      width: 6%;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .col-mapel-d {
      width: 34%;
      text-align: center;
    }
    .col-mapel-d-body {
      width: 34%;
      text-align: left;
      padding-left: 7px !important;
    }
    .col-smt-group {
      text-align: center;
    }
    .col-smt,
    .col-smt-val {
      width: 7.5%;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .col-avg-d {
      width: 15%;
      text-align: center;
    }
    .col-avg-d-val {
      width: 15%;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .col-no {
      width: 8%;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .col-mapel-head { width: 76%; text-align: center; }
    .col-nilai-head { width: 16%; text-align: center; }
    .col-mapel { width: 76%; text-align: left; }
    .col-nilai {
      width: 16%;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .avg-row td {
      font-weight: 700;
      padding: 7px 10px;
    }
    .avg-label {
      text-align: right;
      padding-right: 16px !important;
    }
    .avg-val {
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .signature-wrap {
      margin-top: 26px;
      width: 100%;
      display: flex;
      justify-content: flex-end;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .signature-box {
      width: 40%;
      text-align: left;
      font-size: 10.2pt;
      line-height: 1.35;
    }
    .sig-space {
      height: 68px;
      position: relative;
      display: flex;
      align-items: center;
    }
    .sig-img {
      max-height: 66px;
      max-width: 170px;
      object-fit: contain;
      display: block;
    }
    .sig-name {
      font-weight: 700;
      text-decoration: underline;
    }
    @media screen {
      body { background: #e2e8f0; padding: 16px; }
      .transkrip-page {
        background: #ffffff;
        max-width: 210mm;
        min-height: 297mm;
        margin: 0 auto 16px auto;
        padding: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
        box-shadow: 0 2px 10px rgba(15, 23, 42, 0.14);
      }
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .transkrip-page { box-shadow: none; margin: 0; padding: 0; }
    }
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;
}

async function renderHtmlViaTempFile(page: Page, html: string, timeoutMs = 180000): Promise<void> {
  // Use OS temp dir (outside project root) so file watchers (Vite / tsx watch) never trigger reloads
  const tmpHtmlPath = path.join(
    os.tmpdir(),
    `erapor_transkrip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.html`
  );
  await fs.promises.writeFile(tmpHtmlPath, html, 'utf8');
  try {
    await page.goto(pathToFileURL(tmpHtmlPath).href, { waitUntil: 'load', timeout: timeoutMs });
  } finally {
    await fs.promises.unlink(tmpHtmlPath).catch(() => {});
  }
}

const TRANSKRIP_CHROME_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',
];

export async function generateTranskripPdfFile(payload: TranskripRenderPayload): Promise<{
  fileId: string;
  filename: string;
  filePath: string;
}> {
  ensureDirectories();
  const html = buildTranskripHtml(payload, { assetMode: 'file' });
  const executablePath = findChromeExecutable();
  if (!executablePath) {
    throw new Error(
      'Executable Chromium/Chrome tidak ditemukan. Set PUPPETEER_EXECUTABLE_PATH di .env atau instal Chromium.'
    );
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: TRANSKRIP_CHROME_ARGS,
    protocolTimeout: 180000,
  });

  try {
    const page = await browser.newPage();
    page.setDefaultNavigationTimeout(180000);
    page.setDefaultTimeout(180000);
    await renderHtmlViaTempFile(page, html, 180000);
    const fileId = `rapor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`;
    const filePath = path.resolve(TEMP_PDF_DIR, fileId);
    const m = resolveTranskripMargins(payload.margins);
    await page.pdf({
      path: filePath,
      format: 'A4',
      printBackground: true,
      timeout: 180000,
      margin: { top: `${m.top}mm`, right: `${m.right}mm`, bottom: `${m.bottom}mm`, left: `${m.left}mm` },
    });
    const safeBase = (payload.filenameBase || 'Transkrip_Nilai_Kelas_9').replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      fileId,
      filename: `${safeBase}.pdf`,
      filePath,
    };
  } finally {
    await browser.close();
  }
}

export async function generateTranskripZipFile(payload: TranskripRenderPayload): Promise<{
  fileId: string;
  filename: string;
  filePath: string;
  count: number;
}> {
  ensureDirectories();
  const executablePath = findChromeExecutable();
  if (!executablePath) {
    throw new Error(
      'Executable Chromium/Chrome tidak ditemukan. Set PUPPETEER_EXECUTABLE_PATH di .env atau instal Chromium.'
    );
  }

  const distinctClasses = new Set(
    payload.students.map((st) => String(st.kelasNama || '').trim()).filter(Boolean)
  );
  const groupByClass = distinctClasses.size > 1;
  const m = resolveTranskripMargins(payload.margins);
  const zip = new JSZip();

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: TRANSKRIP_CHROME_ARGS,
    protocolTimeout: 180000,
  });

  try {
    let page = await browser.newPage();
    page.setDefaultNavigationTimeout(120000);
    page.setDefaultTimeout(120000);

    const usedPaths = new Set<string>();
    for (let i = 0; i < payload.students.length; i++) {
      // Periodically recycle Chromium page to keep memory usage flat on large batches
      if (i > 0 && i % 25 === 0) {
        await page.close().catch(() => {});
        page = await browser.newPage();
        page.setDefaultNavigationTimeout(120000);
        page.setDefaultTimeout(120000);
      }

      const st = payload.students[i];
      const studentHtml = buildTranskripHtml(
        {
          ...payload,
          students: [st],
        },
        { assetMode: 'file' }
      );
      await renderHtmlViaTempFile(page, studentHtml, 120000);
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        timeout: 120000,
        margin: { top: `${m.top}mm`, right: `${m.right}mm`, bottom: `${m.bottom}mm`, left: `${m.left}mm` },
      });

      const idxStr = String(i + 1).padStart(3, '0');
      const safeNama = String(st.nama || 'Murid')
        .trim()
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60) || 'Murid';
      const safeNisn = String(st.nisn || '').replace(/[^a-zA-Z0-9]/g, '');
      const safeKelas = String(st.kelasNama || 'Kelas_9')
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'Kelas_9';

      const baseFileName = safeNisn ? `${idxStr}_${safeNama}_${safeNisn}.pdf` : `${idxStr}_${safeNama}.pdf`;
      let zipEntryPath = groupByClass ? `${safeKelas}/${baseFileName}` : baseFileName;
      if (usedPaths.has(zipEntryPath)) {
        zipEntryPath = zipEntryPath.replace(/\.pdf$/i, `_${i + 1}.pdf`);
      }
      usedPaths.add(zipEntryPath);
      zip.file(zipEntryPath, Buffer.from(pdfBytes));
    }

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 3 },
    });

    const fileId = `transkrip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.zip`;
    const filePath = path.resolve(TEMP_PDF_DIR, fileId);
    await fs.promises.writeFile(filePath, zipBuffer);
    const safeBase = (payload.filenameBase || 'Transkrip_Nilai_Kelas_9').replace(/[^a-zA-Z0-9_-]/g, '_');

    return {
      fileId,
      filename: `${safeBase}.zip`,
      filePath,
      count: payload.students.length,
    };
  } finally {
    await browser.close();
  }
}

