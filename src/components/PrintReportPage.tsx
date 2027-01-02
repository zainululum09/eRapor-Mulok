import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, FileText, Printer, X, ZoomIn } from 'lucide-react';
import { apiRequest, downloadAuthenticatedPdf, isUnauthorizedError } from '../api';
import { AuthUser, ClassRecord, PeriodRecord, SchoolSetting, StudentRecord } from '../types';
import { TablePagination } from './TablePagination';
import { reportError, reportSuccess } from '../utils/notify';
import { hasRoleClient } from '../utils/terbilang';

interface PrintReportPageProps {
  user: AuthUser;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface StudentPdfEntry {
  fileId: string;
  filename: string;
  createdAt: string;
}

interface PaperMeta {
  key: 'A4' | 'F4' | 'Letter' | 'Legal';
  widthMm: number;
  heightMm: number;
  label: string;
}

interface PreviewMeta {
  paper: PaperMeta;
  margins: { top: number; right: number; bottom: number; left: number };
  showSubmapel: boolean;
  kepsekTtdPosition: 'dibawah' | 'sejajar';
  filename?: string;
  targetLabel?: string;
}

const PAPER_LABELS: Record<'A4' | 'F4' | 'Letter' | 'Legal', string> = {
  A4: 'A4 (210 × 297 mm)',
  F4: 'F4 / Folio (215 × 330 mm)',
  Letter: 'Letter (215,9 × 279,4 mm)',
  Legal: 'Legal (215,9 × 355,6 mm)',
};

const ZOOM_OPTIONS = [1, 0.85, 0.75, 0.6];

export const PrintReportPage: React.FC<PrintReportPageProps> = ({ user, onNotify }) => {
  const [activePeriod, setActivePeriod] = useState<PeriodRecord | null>(null);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);

  const [selectedClassId, setSelectedClassId] = useState('');
  const [templateType, setTemplateType] = useState<'STS' | 'MULOK'>('STS');

  const [fileMap, setFileMap] = useState<Record<string, StudentPdfEntry>>({});
  const [generatingClassFiles, setGeneratingClassFiles] = useState(false);
  const [printingClassPdf, setPrintingClassPdf] = useState(false);
  const [downloadingStudentId, setDownloadingStudentId] = useState<string | null>(null);

  const [previewHtml, setPreviewHtml] = useState('');
  const [previewMeta, setPreviewMeta] = useState<PreviewMeta | null>(null);
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewingStudentId, setPreviewingStudentId] = useState<string | null>(null);

  const [printSettings, setPrintSettings] = useState<{
    paperSize: 'A4' | 'F4' | 'Letter' | 'Legal';
    margins: { top: number; right: number; bottom: number; left: number };
    showSubmapelSts: boolean;
    showSubmapelMulok: boolean;
    kepsekPos: 'dibawah' | 'sejajar';
  }>({
    paperSize: 'A4',
    margins: { top: 8, right: 8, bottom: 8, left: 8 },
    showSubmapelSts: true,
    showSubmapelMulok: true,
    kepsekPos: 'dibawah',
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);
  const previewSectionRef = useRef<HTMLDivElement | null>(null);

  const selectedPeriodId = activePeriod?._id || '';

  useEffect(() => {
    Promise.all([
      apiRequest<PeriodRecord[]>('/api/periods'),
      apiRequest<ClassRecord[]>('/api/classes'),
      apiRequest<SchoolSetting>('/api/settings'),
    ]).then(([pList, cList, s]) => {
      const active = pList.find((p) => p.is_active) || pList[0] || null;
      setActivePeriod(active);
      if (active) {
        setTemplateType(active.type === 'ASAS' ? 'MULOK' : 'STS');
      }
      setClasses(cList);
      const rawPaper = s.pdf_paper_size;
      setPrintSettings({
        paperSize: rawPaper === 'F4' || rawPaper === 'Letter' || rawPaper === 'Legal' ? rawPaper : 'A4',
        margins: {
          top: s.pdf_margin_top ?? 8,
          right: s.pdf_margin_right ?? 8,
          bottom: s.pdf_margin_bottom ?? 8,
          left: s.pdf_margin_left ?? 8,
        },
        showSubmapelSts:
          typeof s.pdf_show_submapel_sts === 'boolean'
            ? s.pdf_show_submapel_sts
            : s.pdf_show_submapel !== false,
        showSubmapelMulok:
          typeof s.pdf_show_submapel_mulok === 'boolean'
            ? s.pdf_show_submapel_mulok
            : s.pdf_show_submapel !== false,
        kepsekPos: s.pdf_kepsek_ttd_position === 'sejajar' ? 'sejajar' : 'dibawah',
      });
    }).catch((err) => {
      if (!isUnauthorizedError(err)) {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat data cetak rapor.', true);
      }
    });
  }, []);

  const allowedClasses = useMemo(() => {
    if (hasRoleClient(user, 'admin', 'kurikulum')) return classes;
    return classes.filter((c) => user.homeroomClassIds.includes(c._id));
  }, [classes, user]);

  useEffect(() => {
    if (allowedClasses.length > 0 && !allowedClasses.some((c) => c._id === selectedClassId)) {
      setSelectedClassId(allowedClasses[0]._id);
    }
  }, [allowedClasses, selectedClassId]);

  const currentClass = useMemo(
    () => allowedClasses.find((c) => c._id === selectedClassId) || null,
    [allowedClasses, selectedClassId]
  );

  useEffect(() => {
    if (!selectedClassId) return;
    setCurrentPage(1);
    apiRequest<StudentRecord[]>(`/api/students?kelas_id=${encodeURIComponent(selectedClassId)}`)
      .then(setStudents)
      .catch(() => setStudents([]));
  }, [selectedClassId]);

  const totalPages = Math.max(1, Math.ceil(students.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => students.slice((safePage - 1) * pageSize, safePage * pageSize),
    [students, safePage, pageSize]
  );

  useEffect(() => {
    if (!selectedPeriodId || !selectedClassId) return;
    apiRequest<{ files: Record<string, StudentPdfEntry> }>(
      `/api/pdf/class-files?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
        selectedClassId
      )}&template_type=${encodeURIComponent(templateType)}`
    )
      .then((res) => setFileMap(res.files || {}))
      .catch(() => setFileMap({}));
  }, [selectedPeriodId, selectedClassId, templateType]);

  // Generate 1 file PDF per murid pada kelas terpilih
  const handleGenerateClassFiles = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setGeneratingClassFiles(true);
    try {
      const res = await apiRequest<{ count: number; files: Record<string, StudentPdfEntry> }>(
        '/api/pdf/generate-class-files',
        {
          method: 'POST',
          body: JSON.stringify({
            period_id: selectedPeriodId,
            kelas_id: selectedClassId,
            template_type: templateType,
          }),
        }
      );
      setFileMap(res.files || {});
      reportSuccess(
        'Generate PDF Selesai',
        `Berhasil membuat ${res.count} file PDF rapor per murid untuk kelas ${currentClass?.nama_kelas || ''}.`
      );
    } catch (err) {
      reportError('Gagal Generate PDF', err instanceof Error ? err.message : 'Gagal meng-generate rapor kelas.');
    } finally {
      setGeneratingClassFiles(false);
    }
  };

  // Cetak Langsung Raport -> download 1 file PDF gabungan seluruh murid di kelas terpilih
  const handleCetakLangsungKelas = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setPrintingClassPdf(true);
    try {
      const res = await apiRequest<{ fileId: string; filename: string }>('/api/pdf/generate', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
          template_type: templateType,
        }),
      });
      await downloadAuthenticatedPdf(res.fileId, res.filename, false);
      onNotify(`Rapor gabungan 1 kelas (${res.filename}) berhasil diunduh.`);
    } catch (err) {
      reportError('Gagal Mencetak PDF', err instanceof Error ? err.message : 'Gagal mencetak rapor 1 kelas.');
    } finally {
      setPrintingClassPdf(false);
    }
  };

  // Unduh file yang sudah ter-generate (keep=1 agar tetap tersedia di daftar)
  const handleDownloadExistingFile = async (entry: StudentPdfEntry) => {
    try {
      await downloadAuthenticatedPdf(entry.fileId, entry.filename, true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'File belum tersedia, silakan generate ulang.', true);
    }
  };

  // Tombol Download per murid
  const handleDownloadStudent = async (st: StudentRecord) => {
    if (!selectedPeriodId || !selectedClassId) return;
    const cached = fileMap[st._id];
    if (cached) {
      await handleDownloadExistingFile(cached);
      return;
    }

    setDownloadingStudentId(st._id);
    try {
      const res = await apiRequest<{ fileId: string; filename: string }>('/api/pdf/generate', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
          student_id: st._id,
          template_type: templateType,
        }),
      });
      setFileMap((prev) => ({
        ...prev,
        [st._id]: {
          fileId: res.fileId,
          filename: res.filename,
          createdAt: new Date().toISOString(),
        },
      }));
      await downloadAuthenticatedPdf(res.fileId, res.filename, true);
      onNotify(`Rapor ${st.nama} (${res.filename}) berhasil diunduh.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh PDF murid.', true);
    } finally {
      setDownloadingStudentId(null);
    }
  };

  const handlePreview = async (student?: StudentRecord) => {
    if (!selectedPeriodId || !selectedClassId) return;
    setLoadingPreview(true);
    setPreviewingStudentId(student?._id || null);
    try {
      const res = await apiRequest<{
        html: string;
        filename: string;
        paper?: PaperMeta;
        margins?: { top: number; right: number; bottom: number; left: number };
        showSubmapel?: boolean;
        showSubmapelSts?: boolean;
        showSubmapelMulok?: boolean;
        kepsekTtdPosition?: 'dibawah' | 'sejajar';
      }>('/api/pdf/preview', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
          ...(student ? { student_id: student._id } : {}),
          template_type: templateType,
        }),
      });
      const activeShowSubmapel =
        res.showSubmapel !== undefined
          ? res.showSubmapel
          : templateType === 'MULOK'
            ? printSettings.showSubmapelMulok
            : printSettings.showSubmapelSts;
      setPreviewHtml(res.html);
      setPreviewMeta({
        paper: res.paper || {
          key: printSettings.paperSize,
          widthMm: 210,
          heightMm: 297,
          label: PAPER_LABELS[printSettings.paperSize],
        },
        margins: res.margins || printSettings.margins,
        showSubmapel: activeShowSubmapel,
        kepsekTtdPosition: res.kepsekTtdPosition || printSettings.kepsekPos,
        filename: res.filename,
        targetLabel: student ? `${student.nama}` : currentClass ? `Kelas ${currentClass.nama_kelas}` : 'Seluruh Kelas',
      });
      if (res.paper && res.margins) {
        setPrintSettings({
          paperSize: res.paper.key,
          margins: res.margins,
          showSubmapelSts:
            res.showSubmapelSts !== undefined ? res.showSubmapelSts : printSettings.showSubmapelSts,
          showSubmapelMulok:
            res.showSubmapelMulok !== undefined ? res.showSubmapelMulok : printSettings.showSubmapelMulok,
          kepsekPos: res.kepsekTtdPosition || printSettings.kepsekPos,
        });
      }
      setTimeout(() => {
        previewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat pratinjau rapor.', true);
    } finally {
      setLoadingPreview(false);
      setPreviewingStudentId(null);
    }
  };

  const busyOverlayMessage = useMemo(() => {
    if (generatingClassFiles) return 'Sedang meng-generate file PDF rapor per murid...';
    if (printingClassPdf) return 'Sedang menyiapkan file PDF rapor gabungan kelas...';
    if (loadingPreview) {
      if (previewingStudentId) {
        const target = students.find((s) => s._id === previewingStudentId);
        return target ? `Sedang memuat pratinjau rapor ${target.nama}...` : 'Sedang memuat pratinjau rapor murid...';
      }
      return 'Sedang memuat pratinjau rapor kelas...';
    }
    if (downloadingStudentId) {
      const target = students.find((s) => s._id === downloadingStudentId);
      return target ? `Sedang membuat PDF rapor ${target.nama}...` : 'Sedang membuat PDF rapor murid...';
    }
    return '';
  }, [generatingClassFiles, printingClassPdf, loadingPreview, previewingStudentId, downloadingStudentId, students]);

  if (allowedClasses.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Anda tidak memiliki kelas perwalian untuk dicetak.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Full-Screen Spin Loading Overlay untuk Pratinjau & Generate Rapor */}
      {busyOverlayMessage && (
        <div
          className="fixed inset-0 z-[90] bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4 route-overlay-fade"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="bg-white border border-emerald-200 rounded-2xl px-8 py-6 shadow-xl flex flex-col items-center gap-3.5 max-w-sm text-center">
            <div className="w-11 h-11 rounded-full border-4 border-emerald-100 border-t-[#0c4a36] animate-spin" />
            <div className="text-sm font-bold text-[#0c4a36]">{busyOverlayMessage}</div>
            <div className="text-xs text-slate-500">Mohon tunggu, proses sedang berlangsung.</div>
          </div>
        </div>
      )}

      {/* Filter Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-600 mb-1">Periode Rapor (Aktif)</label>
            <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-800 font-medium truncate">
              {activePeriod
                ? `${activePeriod.tahun_ajaran} · ${activePeriod.semester} (${activePeriod.type})`
                : 'Memuat periode aktif...'}
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">Kelas / Rombel</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {allowedClasses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.nama_kelas} ({c.studentCount ?? 0} Murid)
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">Template Rapor</label>
            <select
              value={templateType}
              onChange={(e) => setTemplateType(e.target.value as 'STS' | 'MULOK')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="STS">Rapor Tengah Semester (STS)</option>
              <option value="MULOK">Rapor Muatan Lokal (Mulok)</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => handlePreview()}
              disabled={loadingPreview || !selectedClassId}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-60 text-[#0c4a36] text-sm font-semibold rounded-lg whitespace-nowrap transition-colors"
            >
              <Eye className="w-4 h-4" />
              {loadingPreview && !previewingStudentId ? 'Memuat...' : 'Pratinjau'}
            </button>
          </div>
        </div>

        {/* Ringkasan Pengaturan Cetak Seragam (Read-only dari Kurikulum) */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 bg-emerald-50/45 border border-emerald-100 rounded-lg px-3.5 py-2.5">
          <span className="font-semibold text-[#0c4a36]">Pengaturan Cetak (Seragam dari Kurikulum):</span>
          <span>
            Kertas:{' '}
            <strong className="text-slate-900">{PAPER_LABELS[printSettings.paperSize]}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            Margin:{' '}
            <strong className="font-mono-tabular text-slate-900">
              {printSettings.margins.top}/{printSettings.margins.right}/{printSettings.margins.bottom}/
              {printSettings.margins.left} mm
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            Submapel STS:{' '}
            <strong className={printSettings.showSubmapelSts ? 'text-emerald-700' : 'text-slate-700'}>
              {printSettings.showSubmapelSts ? 'Tampil' : 'Disembunyikan'}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            Submapel Mulok:{' '}
            <strong className={printSettings.showSubmapelMulok ? 'text-emerald-700' : 'text-slate-700'}>
              {printSettings.showSubmapelMulok ? 'Tampil' : 'Disembunyikan'}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            TTD Kepsek:{' '}
            <strong className="text-slate-900">
              {printSettings.kepsekPos === 'sejajar' ? 'Sejajar Wali Kelas' : 'Di Bawah (Tengah)'}
            </strong>
          </span>
        </div>
      </div>

      {/* Main Print Card */}
      <div className="bg-white border border-emerald-200/80 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cetak Rapor {currentClass ? `· ${currentClass.nama_kelas}` : ''}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih Generate Rapor Kelas ini untuk membuat PDF per murid, atau Cetak Langsung Rapor untuk mengunduh 1 kelas sekaligus.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGenerateClassFiles}
              disabled={generatingClassFiles || !selectedClassId || students.length === 0}
              className="px-3.5 py-2 text-xs font-semibold bg-[#059669] hover:bg-[#047857] disabled:bg-emerald-300 text-white rounded-lg transition-colors whitespace-nowrap"
            >
              {generatingClassFiles ? 'Meng-generate PDF...' : 'Generate Rapor Kelas ini'}
            </button>
            <span className="text-slate-300 select-none">|</span>
            <button
              type="button"
              onClick={handleCetakLangsungKelas}
              disabled={printingClassPdf || !selectedClassId || students.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {printingClassPdf ? 'Membuat PDF Kelas...' : 'Cetak Langsung Rapor'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                <th className="px-3 py-3 w-12 text-center border-r border-white/20">No</th>
                <th className="px-4 py-3 text-left border-r border-white/20 min-w-[200px]">Nama Murid</th>
                <th className="px-4 py-3 text-center border-r border-white/20 w-32">NISN</th>
                <th className="px-4 py-3 text-center border-r border-white/20 w-28">NIS</th>
                <th className="px-4 py-3 text-center border-r border-white/20 w-28">Rombel</th>
                <th className="px-4 py-3 text-center border-r border-white/20 min-w-[200px]">
                  File Pdf Rapor yang Tersedia
                </th>
                <th className="px-4 py-3 text-center w-56">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {students.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Belum ada data murid pada rombel ini.
                  </td>
                </tr>
              ) : (
                pagedStudents.map((st, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  const fileEntry = fileMap[st._id];
                  const isDownloading = downloadingStudentId === st._id;
                  const rombelName =
                    typeof st.kelas_id === 'object' && st.kelas_id !== null
                      ? st.kelas_id.nama_kelas
                      : currentClass?.nama_kelas || '-';

                  return (
                    <tr
                      key={st._id}
                      className="odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/75 transition-colors"
                    >
                      <td className="px-3 py-2.5 text-center font-mono-tabular text-slate-600">{rowNum}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{st.nama}</td>
                      <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-700">
                        {st.nisn || '-'}
                      </td>
                      <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-700">
                        {st.nis || '-'}
                      </td>
                      <td className="px-4 py-2.5 text-center text-slate-700">{rombelName}</td>
                      <td className="px-4 py-2.5 text-center">
                        {fileEntry ? (
                          <button
                            type="button"
                            onClick={() => handleDownloadExistingFile(fileEntry)}
                            className="inline-flex items-center gap-1 text-xs font-mono-tabular text-[#0c4a36] font-semibold hover:underline"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span>{fileEntry.filename}</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            disabled={loadingPreview}
                            onClick={() => handlePreview(st)}
                            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 disabled:opacity-60 text-[#0c4a36] text-xs font-semibold rounded-md whitespace-nowrap transition-colors"
                            title={`Pratinjau rapor ${st.nama}`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {loadingPreview && previewingStudentId === st._id ? 'Memuat...' : 'Pratinjau'}
                          </button>
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => handleDownloadStudent(st)}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#059669] hover:bg-[#047857] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-md whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {isDownloading ? 'Membuat...' : 'Download'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          {students.length > 0 && (
            <TablePagination
              totalItems={students.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="murid"
            />
          )}
        </div>
      </div>

      {/* Physical-Paper HTML Preview Frame */}
      {previewHtml && (
        <div
          ref={previewSectionRef}
          className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm scroll-mt-20"
        >
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
              <FileText className="w-4 h-4 text-[#0c4a36]" />
              <span>
                Pratinjau Cetak Rapor ({templateType})
                {previewMeta?.targetLabel ? ` — ${previewMeta.targetLabel}` : ''}
              </span>
              {previewMeta?.paper && (
                <span className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
                  {previewMeta.paper.label}
                </span>
              )}
              {previewMeta?.margins && (
                <span className="text-xs font-mono-tabular font-normal text-slate-600">
                  Margin {previewMeta.margins.top}/{previewMeta.margins.right}/{previewMeta.margins.bottom}/
                  {previewMeta.margins.left} mm
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <ZoomIn className="w-3.5 h-3.5 text-slate-500" />
                <select
                  aria-label="Skala Pratinjau"
                  value={previewZoom}
                  onChange={(e) => setPreviewZoom(Number(e.target.value))}
                  className="px-2 py-1 text-xs font-mono-tabular border border-slate-300 rounded-md bg-white text-slate-800"
                >
                  {ZOOM_OPTIONS.map((z) => (
                    <option key={z} value={z}>
                      {Math.round(z * 100)}%
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewHtml('');
                  setPreviewMeta(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded-md"
              >
                <X className="w-3.5 h-3.5" />
                Tutup Pratinjau
              </button>
            </div>
          </div>

          <div className="bg-[#cbd5e1] overflow-auto">
            <div
              className="relative overflow-hidden mx-auto"
              style={{
                width: '100%',
                minWidth: previewMeta
                  ? `${Math.max(320, Math.round((previewMeta.paper.widthMm * 3.7795 + 48) * previewZoom))}px`
                  : '100%',
                height: '820px',
              }}
            >
              <iframe
                ref={previewFrameRef}
                title="Pratinjau Rapor"
                srcDoc={previewHtml}
                className="border-0 bg-[#cbd5e1] block"
                style={{
                  width: `${(100 / previewZoom).toFixed(2)}%`,
                  height: `${Math.round(820 / previewZoom)}px`,
                  transform: previewZoom === 1 ? undefined : `scale(${previewZoom})`,
                  transformOrigin: 'top left',
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
