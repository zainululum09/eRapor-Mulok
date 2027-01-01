import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, downloadWithAuth, uploadWithAuth } from '../api';
import { AuthUser, SemesterType } from '../types';
import { hideLoading, reportError, reportSuccess, showLoading } from '../utils/notify';
import { hasRoleClient } from '../utils/terbilang';
import { TablePagination } from './TablePagination';

interface HomeroomClassOption {
  _id: string;
  nama_kelas: string;
  tingkat: number;
}

interface ActivePeriodInfo {
  _id: string;
  tahun_ajaran: string;
  semester: SemesterType;
  type: 'STS' | 'ASAS';
}

interface SubjectOption {
  _id: string;
  nama_mapel: string;
  kategori: 'nasional' | 'mulok' | string;
}

interface RecapStudentRow {
  _id: string;
  nisn: string;
  nis: string;
  nama: string;
  jk: 'L' | 'P';
  kelas_id: string;
  kelasNama: string;
  semesterValues: Record<string, Record<string, number>>;
  subjectAverages: Record<string, number | null>;
  overallAverage: number | null;
  filledSemesterCount: number;
  filledSubjectCount: number;
  totalSubjects: number;
}

interface RecapSemesterInfo {
  key: string;
  tahun_ajaran: string;
  semester: string;
  tingkat: number;
  label: string;
}

interface HomeroomRecapResponse {
  kelas: HomeroomClassOption;
  activePeriod: ActivePeriodInfo | null;
  subjects: SubjectOption[];
  semesters: RecapSemesterInfo[];
  students: RecapStudentRow[];
}

interface InspectColumnInfo {
  rawLabel: string;
  matchedSubjectId: string | null;
  matchedNamaMapel: string | null;
  matchType: 'exact' | 'alias' | 'auto' | 'manual' | 'skipped' | 'unmatched' | string;
}

interface HomeroomInspectResponse {
  sheetNamesProcessed: string[];
  matchedStudents: number;
  totalRows: number;
  classStudentCount: number;
  columns: InspectColumnInfo[];
  hasUnmatched: boolean;
  unmatchedStudentSamples: string[];
  activePeriod: { tahun_ajaran: string; semester: SemesterType; type: string };
  kelas: HomeroomClassOption;
  subjects: SubjectOption[];
}

interface HomeroomSemesterLegerPageProps {
  user: AuthUser;
  onNotify: (msg: string, isError?: boolean) => void;
}

function fmtId(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '-';
  return Number(val).toFixed(2).replace('.', ',');
}

export const HomeroomSemesterLegerPage: React.FC<HomeroomSemesterLegerPageProps> = ({
  user,
  onNotify,
}) => {
  const [classes, setClasses] = useState<HomeroomClassOption[]>([]);
  const [activePeriod, setActivePeriod] = useState<ActivePeriodInfo | null>(null);
  const [selectedKelasId, setSelectedKelasId] = useState<string>('');
  const [loadingInit, setLoadingInit] = useState(true);

  const [recap, setRecap] = useState<HomeroomRecapResponse | null>(null);
  const [loadingRecap, setLoadingRecap] = useState(false);
  const [viewMode, setViewMode] = useState<'matrix' | 'detail'>('matrix');
  const [detailStudentId, setDetailStudentId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Upload & inspection modal state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sheetNameInput, setSheetNameInput] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [inspectResult, setInspectResult] = useState<HomeroomInspectResponse | null>(null);
  const [columnMapDraft, setColumnMapDraft] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [lastUploadInfo, setLastUploadInfo] = useState<{
    message: string;
    unmatchedColumns?: string[];
    unmatchedStudentSamples?: string[];
  } | null>(null);

  const isGlobalViewer = hasRoleClient(user, 'admin', 'kurikulum');
  const isAsasActive = activePeriod?.type === 'ASAS';

  const loadClasses = useCallback(async () => {
    setLoadingInit(true);
    try {
      const data = await apiRequest<{
        classes: HomeroomClassOption[];
        activePeriod: ActivePeriodInfo | null;
      }>('/api/homeroom/leger/classes');
      setClasses(data.classes || []);
      setActivePeriod(data.activePeriod || null);
      setSelectedKelasId((prev) =>
        prev && (data.classes || []).some((c) => c._id === prev)
          ? prev
          : data.classes?.[0]?._id || ''
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar kelas perwalian.', true);
    } finally {
      setLoadingInit(false);
    }
  }, [onNotify]);

  const loadRecap = useCallback(
    async (kelasId: string) => {
      if (!kelasId) {
        setRecap(null);
        return;
      }
      setLoadingRecap(true);
      try {
        const data = await apiRequest<HomeroomRecapResponse>(
          `/api/homeroom/leger/recap?kelas_id=${encodeURIComponent(kelasId)}`
        );
        setRecap(data);
        if (data.activePeriod) setActivePeriod(data.activePeriod);
        setDetailStudentId((prev) =>
          prev && data.students.some((s) => s._id === prev) ? prev : data.students[0]?._id || ''
        );
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat rekap nilai semester kelas.', true);
      } finally {
        setLoadingRecap(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (selectedKelasId) {
      loadRecap(selectedKelasId);
    }
  }, [selectedKelasId, loadRecap]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedKelasId, searchTerm, viewMode]);

  const selectedKelas = useMemo(
    () => classes.find((c) => c._id === selectedKelasId) || null,
    [classes, selectedKelasId]
  );

  const filteredStudents = useMemo(() => {
    const list = recap?.students || [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (st) =>
        st.nama.toLowerCase().includes(q) ||
        st.nisn.toLowerCase().includes(q) ||
        st.nis.toLowerCase().includes(q)
    );
  }, [recap, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => filteredStudents.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredStudents, safePage, pageSize]
  );

  const detailStudent = useMemo(() => {
    const list = recap?.students || [];
    return list.find((s) => s._id === detailStudentId) || list[0] || null;
  }, [recap, detailStudentId]);

  const handleSelectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedKelasId) return;
    if (!isAsasActive) {
      onNotify('Upload leger hanya aktif ketika periode ASAS sedang aktif.', true);
      return;
    }

    showLoading('Menganalisis file leger eRapor...');
    try {
      const inspection = await uploadWithAuth<HomeroomInspectResponse>(
        '/api/homeroom/leger/inspect-active',
        file,
        {
          kelas_id: selectedKelasId,
          sheet_name: sheetNameInput.trim(),
        }
      );
      const draft: Record<string, string> = {};
      for (const col of inspection.columns) {
        if (col.matchedSubjectId) {
          draft[col.rawLabel] = col.matchedSubjectId;
        } else if (col.matchType === 'skipped') {
          draft[col.rawLabel] = '__SKIP__';
        } else {
          draft[col.rawLabel] = '';
        }
      }
      setPendingFile(file);
      setInspectResult(inspection);
      setColumnMapDraft(draft);
    } catch (err) {
      await reportError(
        'Gagal Membaca File Leger',
        err instanceof Error ? err.message : 'Pastikan format file Excel (.xlsx/.csv) sesuai leger eRapor.'
      );
    } finally {
      hideLoading();
    }
  };

  const handleConfirmUpload = async () => {
    if (!pendingFile || !inspectResult || !selectedKelasId) return;
    const unassigned = inspectResult.columns.filter((c) => !columnMapDraft[c.rawLabel]);
    if (unassigned.length > 0) {
      onNotify(
        `Masih ada ${unassigned.length} kolom mata pelajaran yang belum dipilih (mapping atau lewati).`,
        true
      );
      return;
    }

    setUploading(true);
    showLoading('Menyimpan nilai leger eRapor ke database...');
    try {
      const res = await uploadWithAuth<{
        message: string;
        unmatchedColumns?: string[];
        unmatchedStudentSamples?: string[];
      }>('/api/homeroom/leger/upload-active', pendingFile, {
        kelas_id: selectedKelasId,
        sheet_name: sheetNameInput.trim(),
        column_mappings: JSON.stringify(columnMapDraft),
      });
      setLastUploadInfo({
        message: res.message,
        unmatchedColumns: res.unmatchedColumns,
        unmatchedStudentSamples: res.unmatchedStudentSamples,
      });
      setPendingFile(null);
      setInspectResult(null);
      await reportSuccess('Berhasil Menyimpan Leger', res.message);
      await loadRecap(selectedKelasId);
    } catch (err) {
      await reportError(
        'Gagal Menyimpan Leger',
        err instanceof Error ? err.message : 'Gagal menyimpan leger eRapor kelas perwalian.'
      );
    } finally {
      hideLoading();
      setUploading(false);
    }
  };

  const handleExportExcel = async (mode: 'matrix' | 'detail', studentId?: string) => {
    if (!selectedKelasId) return;
    setExportingExcel(true);
    showLoading('Menyiapkan file Excel rekap semester...');
    try {
      const qs = new URLSearchParams({
        kelas_id: selectedKelasId,
        mode,
      });
      if (studentId) qs.set('student_id', studentId);
      const fallback =
        mode === 'matrix'
          ? `Rekap_Semester_Kelas_${selectedKelas?.nama_kelas || 'Kelas'}.xlsx`
          : studentId
          ? 'Rincian_Semester_Murid.xlsx'
          : `Rincian_Semester_Kelas_${selectedKelas?.nama_kelas || 'Kelas'}.xlsx`;
      await downloadWithAuth(`/api/homeroom/leger/export-excel?${qs.toString()}`, fallback);
      onNotify('File Excel rekap semester berhasil diunduh.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh Excel rekap semester.', true);
    } finally {
      hideLoading();
      setExportingExcel(false);
    }
  };

  const duplicateTargets = useMemo(() => {
    if (!inspectResult) return [] as Array<{ namaMapel: string; cols: string[] }>;
    const bucket = new Map<string, string[]>();
    for (const col of inspectResult.columns) {
      const tid = columnMapDraft[col.rawLabel];
      if (!tid || tid === '__SKIP__') continue;
      if (!bucket.has(tid)) bucket.set(tid, []);
      bucket.get(tid)!.push(col.rawLabel);
    }
    const result: Array<{ namaMapel: string; cols: string[] }> = [];
    for (const [tid, cols] of bucket.entries()) {
      if (cols.length >= 2) {
        const namaMapel =
          inspectResult.subjects.find((s) => s._id === tid)?.nama_mapel || 'Mapel Payung';
        result.push({ namaMapel, cols });
      }
    }
    return result;
  }, [inspectResult, columnMapDraft]);

  if (loadingInit) {
    return (
      <div className="bg-white border border-emerald-200 rounded-xl p-10 text-center text-sm text-slate-600">
        Memuat data kelas perwalian...
      </div>
    );
  }

  if (classes.length === 0) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center space-y-2">
        <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
        <h3 className="text-sm font-bold text-amber-900">Belum Ada Kelas Perwalian</h3>
        <p className="text-xs text-amber-800 max-w-md mx-auto">
          Akun Anda belum ditugaskan sebagai wali kelas pada kelas aktif mana pun. Fitur upload leger eRapor dan rekap semester ini hanya tersedia untuk kelas perwalian.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Class Selector */}
      <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#0c4a36]">Leger eRapor &amp; Rekap Nilai Semester</h2>
            <p className="text-xs text-slate-600 mt-1">
              {isAsasActive
                ? isGlobalViewer
                  ? 'Unggah file leger eRapor resmi untuk semester aktif dan pantau rekap nilai lintas semester per kelas.'
                  : 'Unggah leger eRapor resmi khusus kelas perwalian Anda untuk semester aktif. Seluruh nilai tersimpan otomatis dan dapat direkap lintas semester.'
                : 'Lihat dan unduh rekap nilai semester yang sudah tersimpan. Fitur unggah leger eRapor akan tampil otomatis saat periode ASAS/ASAT aktif.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="font-semibold text-slate-700 flex items-center gap-2">
              Kelas:
              <select
                value={selectedKelasId}
                onChange={(e) => setSelectedKelasId(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {classes.map((k) => (
                  <option key={k._id} value={k._id}>
                    {k.nama_kelas} (Tingkat {k.tingkat})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => loadRecap(selectedKelasId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRecap ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
            Semester Aktif:{' '}
            <strong className="font-mono-tabular">
              {activePeriod ? `${activePeriod.tahun_ajaran} · ${activePeriod.semester}` : 'Belum Diatur'}
            </strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
            Murid Aktif Kelas {selectedKelas?.nama_kelas}:{' '}
            <strong className="font-mono-tabular">{recap?.students.length ?? 0}</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900">
            Semester Tersimpan:{' '}
            <strong className="font-mono-tabular">{recap?.semesters.length ?? 0}</strong>
          </div>
        </div>
      </div>

      {/* Upload Card (hanya tampil saat periode ASAS aktif) */}
      {isAsasActive && (
        <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#0c4a36]" />
                Upload Leger eRapor Resmi — Semester Aktif
              </h3>
              <p className="text-xs text-slate-600">
                Nilai akan disimpan permanen untuk kelas <strong>{selectedKelas?.nama_kelas}</strong> pada{' '}
                <strong>
                  TA {activePeriod?.tahun_ajaran || '-'} {activePeriod?.semester || ''}
                </strong>
                . Baris murid dari kelas lain pada file Excel akan diabaikan secara otomatis.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={sheetNameInput}
                onChange={(e) => setSheetNameInput(e.target.value)}
                placeholder="Nama sheet (opsional)"
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-44"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv"
                onChange={handleSelectFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={!activePeriod || !selectedKelasId}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Pilih File Leger eRapor (.xlsx/.csv)
              </button>
            </div>
          </div>

          {lastUploadInfo && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {lastUploadInfo.message}
              </div>
              {lastUploadInfo.unmatchedStudentSamples && lastUploadInfo.unmatchedStudentSamples.length > 0 && (
                <div className="text-[11px] text-amber-800">
                  Baris tidak cocok dengan kelas {selectedKelas?.nama_kelas}:{' '}
                  {lastUploadInfo.unmatchedStudentSamples.slice(0, 5).join(', ')}
                  {lastUploadInfo.unmatchedStudentSamples.length > 5 ? '…' : ''}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Multi-Semester Recap Card */}
      <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-emerald-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Rekap Nilai Semua Semester — Kelas {selectedKelas?.nama_kelas}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Menampilkan seluruh semester yang sudah diunggah ({recap?.semesters.length || 0} semester) khusus murid aktif kelas perwalian.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama / NISN..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-44"
              />
            </div>

            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                viewMode === 'matrix'
                  ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Tabel Rata-rata
            </button>
            <button
              type="button"
              onClick={() => setViewMode('detail')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                viewMode === 'detail'
                  ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Rincian Per Semester
            </button>

            {viewMode === 'matrix' ? (
              <button
                type="button"
                disabled={exportingExcel || !recap || recap.students.length === 0}
                onClick={() => handleExportExcel('matrix')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Download Excel Rata-rata
              </button>
            ) : (
              <button
                type="button"
                disabled={exportingExcel || !recap || recap.students.length === 0}
                onClick={() => handleExportExcel('detail')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Download Excel Semua Murid
              </button>
            )}
          </div>
        </div>

        {viewMode === 'matrix' ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#0c4a36] text-white">
                  <tr>
                    <th className="px-2 py-2 border border-emerald-800 text-center w-10">No</th>
                    <th className="px-2.5 py-2 border border-emerald-800 text-left min-w-[200px]">Nama Murid</th>
                    <th className="px-2 py-2 border border-emerald-800 text-center">Sem</th>
                    {(recap?.subjects || []).map((subj) => (
                      <th
                        key={subj._id}
                        className={`px-1.5 py-2 border border-emerald-800 text-center align-bottom ${
                          subj.kategori === 'mulok' ? 'bg-emerald-700' : 'bg-blue-900'
                        }`}
                        title={subj.nama_mapel}
                      >
                        <div className="[writing-mode:vertical-rl] rotate-180 mx-auto max-h-36 text-[10px] leading-tight font-semibold whitespace-nowrap overflow-hidden text-ellipsis">
                          {subj.nama_mapel}
                        </div>
                      </th>
                    ))}
                    <th className="px-2.5 py-2 border border-emerald-800 bg-amber-700 text-center">Rata-rata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pagedStudents.map((st, idx) => {
                    const rowNumber = (safePage - 1) * pageSize + idx + 1;
                    return (
                      <tr key={st._id} className="hover:bg-emerald-50/40">
                        <td className="px-2 py-2 text-center font-mono-tabular border-r border-slate-200">
                          {rowNumber}
                        </td>
                        <td className="px-2.5 py-2 font-semibold text-slate-900 border-r border-slate-200">
                          <button
                            type="button"
                            className="text-left hover:text-[#0c4a36] hover:underline"
                            onClick={() => {
                              setDetailStudentId(st._id);
                              setViewMode('detail');
                            }}
                          >
                            {st.nama}
                          </button>
                          <div className="text-[10px] font-normal text-slate-500 font-mono-tabular">
                            {st.nisn || st.nis || '-'}
                          </div>
                        </td>
                        <td className="px-2 py-2 text-center font-mono-tabular border-r border-slate-200">
                          {st.filledSemesterCount}
                        </td>
                        {(recap?.subjects || []).map((subj) => (
                          <td
                            key={subj._id}
                            className="px-1.5 py-2 text-center font-mono-tabular border-r border-slate-100"
                          >
                            {fmtId(st.subjectAverages[subj._id])}
                          </td>
                        ))}
                        <td className="px-2.5 py-2 text-center font-bold font-mono-tabular bg-amber-50 text-amber-900">
                          {fmtId(st.overallAverage)}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredStudents.length === 0 && (
                    <tr>
                      <td
                        colSpan={4 + (recap?.subjects.length || 0)}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Belum ada data nilai tersimpan untuk kelas {selectedKelas?.nama_kelas}. Silakan upload leger eRapor di atas.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {filteredStudents.length > 0 && (
              <TablePagination
                currentPage={safePage}
                totalItems={filteredStudents.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={(sz) => {
                  setPageSize(sz);
                  setCurrentPage(1);
                }}
              />
            )}
          </>
        ) : (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="text-xs font-semibold text-slate-700">
                Pilih Murid:
                <select
                  value={detailStudent?._id || ''}
                  onChange={(e) => setDetailStudentId(e.target.value)}
                  className="ml-2 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {(recap?.students || []).map((st) => (
                    <option key={st._id} value={st._id}>
                      {st.nama} ({st.nisn || st.nis || '-'})
                    </option>
                  ))}
                </select>
              </label>

              {detailStudent && (
                <button
                  type="button"
                  disabled={exportingExcel}
                  onClick={() => handleExportExcel('detail', detailStudent._id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Excel Murid Ini
                </button>
              )}
            </div>

            {detailStudent ? (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-[#0c4a36] text-white">
                    <tr>
                      <th className="px-2.5 py-2 border border-emerald-800 text-center w-10">No</th>
                      <th className="px-3 py-2 border border-emerald-800 text-left min-w-[240px]">Mata Pelajaran</th>
                      {(recap?.semesters || []).map((sem) => (
                        <th key={sem.key} className="px-2.5 py-2 border border-emerald-800 text-center whitespace-nowrap">
                          <div>Kls {sem.tingkat} · {sem.semester}</div>
                          <div className="text-[10px] text-amber-200 font-normal">{sem.tahun_ajaran}</div>
                        </th>
                      ))}
                      <th className="px-3 py-2 border border-emerald-800 bg-amber-700 text-center whitespace-nowrap">
                        Rata-rata Akhir
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(recap?.subjects || []).map((subj, idx) => (
                      <tr key={subj._id} className="hover:bg-emerald-50/40">
                        <td className="px-2.5 py-2 text-center font-mono-tabular border-r border-slate-200">
                          {idx + 1}.
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200 font-medium text-slate-900">
                          {subj.nama_mapel}
                        </td>
                        {(recap?.semesters || []).map((sem) => (
                          <td
                            key={sem.key}
                            className="px-2.5 py-2 text-center font-mono-tabular border-r border-slate-100"
                          >
                            {fmtId(detailStudent.semesterValues[sem.key]?.[subj._id] ?? null)}
                          </td>
                        ))}
                        <td className="px-3 py-2 text-center font-bold font-mono-tabular bg-amber-50 text-amber-900">
                          {fmtId(detailStudent.subjectAverages[subj._id])}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-bold">
                      <td
                        colSpan={2 + (recap?.semesters.length || 0)}
                        className="px-3 py-2.5 text-right text-slate-900"
                      >
                        Rata-rata Keseluruhan
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono-tabular text-[#0c4a36] bg-amber-100">
                        {fmtId(detailStudent.overallAverage)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg">
                Belum ada murid aktif pada kelas ini.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Column Mapping Confirmation Modal */}
      {inspectResult && pendingFile && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-emerald-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#0c4a36] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Konfirmasi Mapping Kolom Leger eRapor</h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Kelas {inspectResult.kelas.nama_kelas} · TA {inspectResult.activePeriod.tahun_ajaran}{' '}
                  {inspectResult.activePeriod.semester}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingFile(null);
                  setInspectResult(null);
                }}
                className="p-1.5 rounded-lg hover:bg-emerald-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-emerald-900 space-y-1">
                <div>
                  Cocok: <strong>{inspectResult.matchedStudents}</strong> murid kelas{' '}
                  <strong>{inspectResult.kelas.nama_kelas}</strong> (dari {inspectResult.classStudentCount} murid aktif &amp;{' '}
                  {inspectResult.totalRows} baris Excel · Sheet: {inspectResult.sheetNamesProcessed.join(', ')})
                </div>
                {inspectResult.unmatchedStudentSamples.length > 0 && (
                  <div className="text-[11px] text-amber-800">
                    Baris luar kelas / tidak cocok: {inspectResult.unmatchedStudentSamples.slice(0, 4).join(', ')}
                    {inspectResult.unmatchedStudentSamples.length > 4 ? '…' : ''}
                  </div>
                )}
              </div>

              {duplicateTargets.length > 0 && (
                <div className="rounded-lg bg-sky-50 border border-sky-200 px-4 py-2.5 text-sky-900">
                  <strong>Catatan Payung Mapel:</strong>{' '}
                  {duplicateTargets.map((d) => `${d.cols.join(' + ')} → rata-rata ke ${d.namaMapel}`).join('; ')}
                </div>
              )}

              {inspectResult.columns.some((c) => !columnMapDraft[c.rawLabel]) && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2.5 text-amber-900">
                  Silakan tentukan tujuan mata pelajaran atau pilih <strong>Lewati Kolom Ini</strong> untuk kolom yang belum dikenali.
                </div>
              )}

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 text-left border-b border-slate-200">Kolom di File Excel</th>
                      <th className="px-3 py-2 text-left border-b border-slate-200 w-72">Simpan ke Mata Pelajaran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {inspectResult.columns.map((col) => {
                      const val = columnMapDraft[col.rawLabel] || '';
                      return (
                        <tr key={col.rawLabel} className={!val ? 'bg-amber-50/50' : ''}>
                          <td className="px-3 py-2 font-medium text-slate-900">{col.rawLabel}</td>
                          <td className="px-3 py-2">
                            <select
                              value={val}
                              onChange={(e) =>
                                setColumnMapDraft((prev) => ({ ...prev, [col.rawLabel]: e.target.value }))
                              }
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            >
                              <option value="">-- Pilih Mata Pelajaran --</option>
                              <option value="__SKIP__">⏭ Lewati Kolom Ini</option>
                              {inspectResult.subjects.map((subj) => (
                                <option key={subj._id} value={subj._id}>
                                  {subj.nama_mapel} ({subj.kategori === 'mulok' ? 'Mulok' : 'Nasional'})
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingFile(null);
                  setInspectResult(null);
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={uploading || inspectResult.columns.some((c) => !columnMapDraft[c.rawLabel])}
                onClick={handleConfirmUpload}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
              >
                {uploading ? 'Menyimpan...' : 'Simpan Nilai Semester Aktif'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
