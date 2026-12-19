import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, FileText, Printer, Save } from 'lucide-react';
import { apiRequest, downloadAuthenticatedPdf } from '../api';
import { AuthUser, ClassRecord, PeriodRecord, SchoolSetting, StudentRecord } from '../types';
import { TablePagination } from './TablePagination';
import { hideLoading, reportError, reportSuccess, showLoading } from '../utils/notify';

interface PrintReportPageProps {
  user: AuthUser;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface StudentPdfEntry {
  fileId: string;
  filename: string;
  createdAt: string;
}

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
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [margins, setMargins] = useState({ top: 8, right: 8, bottom: 8, left: 8 });
  const [savingMargins, setSavingMargins] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);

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
      setMargins({
        top: s.pdf_margin_top ?? 8,
        right: s.pdf_margin_right ?? 8,
        bottom: s.pdf_margin_bottom ?? 8,
        left: s.pdf_margin_left ?? 8,
      });
    });
  }, []);

  const allowedClasses = useMemo(() => {
    if (user.role === 'admin' || user.role === 'kurikulum') return classes;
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

  const handleSaveDefaultMargins = async () => {
    setSavingMargins(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          pdf_margin_top: margins.top,
          pdf_margin_right: margins.right,
          pdf_margin_bottom: margins.bottom,
          pdf_margin_left: margins.left,
        }),
      });
      onNotify(`Pengaturan default margin PDF (${margins.top}/${margins.right}/${margins.bottom}/${margins.left} mm) disimpan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan margin.', true);
    } finally {
      setSavingMargins(false);
    }
  };

  // Generate 1 file PDF per murid pada kelas terpilih
  const handleGenerateClassFiles = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setGeneratingClassFiles(true);
    showLoading('Membuat file PDF rapor per murid...');
    try {
      const res = await apiRequest<{ count: number; files: Record<string, StudentPdfEntry> }>(
        '/api/pdf/generate-class-files',
        {
          method: 'POST',
          body: JSON.stringify({
            period_id: selectedPeriodId,
            kelas_id: selectedClassId,
            template_type: templateType,
            margins,
          }),
        }
      );
      setFileMap(res.files || {});
      reportSuccess('Generate PDF Selesai', `Berhasil membuat ${res.count} file PDF rapor per murid untuk kelas ${currentClass?.nama_kelas || ''}.`);
    } catch (err) {
      reportError('Gagal Generate PDF', err instanceof Error ? err.message : 'Gagal meng-generate rapor kelas.');
    } finally {
      hideLoading();
      setGeneratingClassFiles(false);
    }
  };

  // Cetak Langsung Raport -> download 1 file PDF gabungan seluruh murid di kelas terpilih
  const handleCetakLangsungKelas = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setPrintingClassPdf(true);
    showLoading('Menyiapkan PDF rapor kelas...');
    try {
      const res = await apiRequest<{ fileId: string; filename: string }>('/api/pdf/generate', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
          template_type: templateType,
          margins,
        }),
      });
      await downloadAuthenticatedPdf(res.fileId, res.filename, false);
      onNotify(`Rapor gabungan 1 kelas (${res.filename}) berhasil diunduh.`);
    } catch (err) {
      reportError('Gagal Mencetak PDF', err instanceof Error ? err.message : 'Gagal mencetak rapor 1 kelas.');
    } finally {
      hideLoading();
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
          margins,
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

  const handlePreview = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setLoadingPreview(true);
    try {
      const res = await apiRequest<{ html: string; filename: string }>('/api/pdf/preview', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
          template_type: templateType,
          margins,
        }),
      });
      setPreviewHtml(res.html);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat pratinjau rapor.', true);
    } finally {
      setLoadingPreview(false);
    }
  };

  if (allowedClasses.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Anda tidak memiliki kelas perwalian untuk dicetak.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Filter Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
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
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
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
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="STS">Rapor Tengah Semester (STS)</option>
              <option value="MULOK">Rapor Muatan Lokal (Mulok)</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={handlePreview}
              disabled={loadingPreview || !selectedClassId}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-[#0c4a36] text-sm font-semibold rounded-lg whitespace-nowrap"
            >
              <Eye className="w-4 h-4" />
              {loadingPreview ? 'Memuat...' : 'Pratinjau'}
            </button>
          </div>
        </div>

        {/* Pengaturan Margin PDF (Default 8 mm semua sisi) */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 max-w-xl">
            {(
              [
                { key: 'top', label: 'Margin Atas (mm)' },
                { key: 'bottom', label: 'Margin Bawah (mm)' },
                { key: 'left', label: 'Margin Kiri (mm)' },
                { key: 'right', label: 'Margin Kanan (mm)' },
              ] as const
            ).map((m) => (
              <div key={m.key}>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">{m.label}</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={margins[m.key]}
                  onChange={(e) => {
                    const val = Math.max(0, Math.min(40, Number(e.target.value || 0)));
                    setMargins((prev) => ({ ...prev, [m.key]: val }));
                  }}
                  className="w-full px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={handleSaveDefaultMargins}
            disabled={savingMargins}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            {savingMargins ? 'Menyimpan...' : 'Simpan Default Margin'}
          </button>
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
                <th className="px-4 py-3 text-center border-r border-white/20 min-w-[220px]">
                  File Pdf Rapor yang Tersedia
                </th>
                <th className="px-4 py-3 text-center w-32">Download</th>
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
                    <tr key={st._id} className="odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/75 transition-colors">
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
                        <button
                          type="button"
                          disabled={isDownloading}
                          onClick={() => handleDownloadStudent(st)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#059669] hover:bg-[#047857] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-md whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {isDownloading ? 'Membuat...' : 'Download'}
                        </button>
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

      {/* Optional HTML Preview Frame */}
      {previewHtml && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <FileText className="w-4 h-4 text-[#0c4a36]" />
              Pratinjau Cetak Rapor ({templateType})
            </div>
            <button
              type="button"
              onClick={() => setPreviewHtml('')}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Tutup Pratinjau
            </button>
          </div>
          <div className="p-4 bg-slate-200/70">
            <iframe
              ref={previewFrameRef}
              title="Pratinjau Rapor"
              srcDoc={previewHtml}
              className="w-full h-[760px] bg-white border border-slate-300 rounded shadow-sm"
            />
          </div>
        </div>
      )}
    </div>
  );
};
