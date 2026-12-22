import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  apiRequest,
  downloadAuthenticatedPdf,
  downloadWithAuth,
  uploadWithAuth,
} from '../api';
import {
  AuthUser,
  SemesterType,
  TranskripMetaResponse,
  TranskripRecapResponse,
  TranskripRecapStudent,
  TranskripSemesterBatch,
  TranskripSubjectRecord,
} from '../types';
import { askConfirm, hideLoading, reportError, reportSuccess, showLoading } from '../utils/notify';

export type TranskripTabId = 'cetak' | 'rekap' | 'upload' | 'ijazah' | 'mapping';

interface TranskripPageProps {
  user: AuthUser;
  activeTab: TranskripTabId;
  onNotify: (msg: string, isError?: boolean) => void;
}

function fmtId(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '-';
  return Number(val).toFixed(2).replace('.', ',');
}

function getSourceIdList(subj: TranskripSubjectRecord): string[] {
  return (subj.source_subject_ids || []).map((item) => (typeof item === 'string' ? item : item._id));
}

export const TranskripPage: React.FC<TranskripPageProps> = ({ user, activeTab, onNotify }) => {
  const isAdminOrKurikulum = user.role === 'admin' || user.role === 'kurikulum';
  const canEditData = isAdminOrKurikulum || user.role === 'wali_kelas';

  const [meta, setMeta] = useState<TranskripMetaResponse | null>(null);
  const [recap, setRecap] = useState<TranskripRecapResponse | null>(null);
  const [batches, setBatches] = useState<TranskripSemesterBatch[]>([]);
  const [subjects, setSubjects] = useState<TranskripSubjectRecord[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [loadingRecap, setLoadingRecap] = useState(false);

  // Recap detail student selection
  const [recapViewMode, setRecapViewMode] = useState<'matrix' | 'detail'>('matrix');
  const [detailStudentId, setDetailStudentId] = useState<string>('');

  // Preview state
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewStudentId, setPreviewStudentId] = useState<string>('');
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);

  // Upload Leger form
  const [uploadTa, setUploadTa] = useState('2025/2026');
  const [uploadSemester, setUploadSemester] = useState<SemesterType>('Ganjil');
  const [uploadTingkat, setUploadTingkat] = useState<number>(9);
  const [uploadKelasLabel, setUploadKelasLabel] = useState('');
  const [uploadSheetName, setUploadSheetName] = useState('');
  const [uploadResult, setUploadResult] = useState<{
    message: string;
    matchedSubjectLabels?: Array<{ column: string; namaMapel: string }>;
    unmatchedColumns?: string[];
    unmatchedStudentSamples?: string[];
  } | null>(null);
  const legerFileInputRef = useRef<HTMLInputElement | null>(null);

  // Pull Mulok form
  const [pullPeriodId, setPullPeriodId] = useState('');
  const [pullKelasId, setPullKelasId] = useState('ALL');
  const [pullTa, setPullTa] = useState('');
  const [pullSemester, setPullSemester] = useState<SemesterType>('Ganjil');
  const [pullTingkat, setPullTingkat] = useState<string>('');

  // Ijazah inline edit drafts
  const [ijazahDrafts, setIjazahDrafts] = useState<
    Record<string, { tempat_lahir: string; tanggal_lahir: string; nomor_ijazah: string }>
  >({});
  const ijazahFileInputRef = useRef<HTMLInputElement | null>(null);

  // Settings form
  const [settingsForm, setSettingsForm] = useState({
    transkrip_nomor_surat: '',
    transkrip_tanggal_kelulusan: '',
    transkrip_tempat_cetak: '',
    transkrip_tanggal_cetak: '',
  });

  // Mapping modal / form
  const [editingSubject, setEditingSubject] = useState<TranskripSubjectRecord | null>(null);
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [subjectForm, setSubjectForm] = useState({
    nama_mapel: '',
    kategori: 'nasional' as 'nasional' | 'mulok',
    urutan: 1,
    aliasesText: '',
    tingkat: [] as number[],
    source_subject_ids: [] as string[],
    is_active: true,
  });

  const loadMeta = useCallback(async () => {
    try {
      const m = await apiRequest<TranskripMetaResponse>('/api/transkrip/meta');
      setMeta(m);
      setSettingsForm({
        transkrip_nomor_surat: m.settings.transkrip_nomor_surat || '',
        transkrip_tanggal_kelulusan: m.settings.transkrip_tanggal_kelulusan || '',
        transkrip_tempat_cetak: m.settings.transkrip_tempat_cetak || '',
        transkrip_tanggal_cetak: m.settings.transkrip_tanggal_cetak || '',
      });
      if (m.activePeriod) {
        setUploadTa((prev) => prev || m.activePeriod!.tahun_ajaran);
        setPullPeriodId((prev) => prev || m.activePeriod!._id);
        setPullTa((prev) => prev || m.activePeriod!.tahun_ajaran);
        setPullSemester(m.activePeriod.semester);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat metadata transkrip.', true);
    }
  }, [onNotify]);

  const loadRecap = useCallback(
    async (kelasId: string) => {
      setLoadingRecap(true);
      try {
        const data = await apiRequest<TranskripRecapResponse>(
          `/api/transkrip/recap?kelas_id=${encodeURIComponent(kelasId)}`
        );
        setRecap(data);
        const drafts: Record<string, { tempat_lahir: string; tanggal_lahir: string; nomor_ijazah: string }> = {};
        for (const st of data.students) {
          drafts[st._id] = {
            tempat_lahir: st.tempat_lahir || '',
            tanggal_lahir: st.tanggal_lahir || '',
            nomor_ijazah: st.nomor_ijazah || '',
          };
        }
        setIjazahDrafts(drafts);
        setDetailStudentId((prev) =>
          prev && data.students.some((s) => s._id === prev) ? prev : data.students[0]?._id || ''
        );
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat rekap nilai transkrip.', true);
      } finally {
        setLoadingRecap(false);
      }
    },
    [onNotify]
  );

  const loadBatches = useCallback(async () => {
    try {
      const list = await apiRequest<TranskripSemesterBatch[]>('/api/transkrip/semesters');
      setBatches(list);
    } catch {
      setBatches([]);
    }
  }, []);

  const loadSubjects = useCallback(async () => {
    try {
      const list = await apiRequest<TranskripSubjectRecord[]>('/api/transkrip/subjects');
      setSubjects(list);
    } catch {
      setSubjects([]);
    }
  }, []);

  useEffect(() => {
    loadMeta();
    loadBatches();
    loadSubjects();
  }, [loadMeta, loadBatches, loadSubjects]);

  useEffect(() => {
    loadRecap(selectedKelasId);
  }, [selectedKelasId, loadRecap]);

  const filteredStudents = useMemo(() => {
    const list = recap?.students || [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (st) =>
        st.nama.toLowerCase().includes(q) ||
        st.nisn.toLowerCase().includes(q) ||
        st.nis.toLowerCase().includes(q) ||
        st.kelasNama.toLowerCase().includes(q) ||
        st.nomor_ijazah.toLowerCase().includes(q)
    );
  }, [recap, searchTerm]);

  const detailStudent: TranskripRecapStudent | null = useMemo(() => {
    const list = recap?.students || [];
    return list.find((s) => s._id === detailStudentId) || list[0] || null;
  }, [recap, detailStudentId]);

  const handlePreview = async (studentId?: string, label?: string) => {
    showLoading('Menyiapkan pratinjau transkrip...');
    try {
      const res = await apiRequest<{ html: string; filename: string; count: number }>('/api/transkrip/preview', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          student_id: studentId || '',
        }),
      });
      setPreviewHtml(res.html);
      setPreviewStudentId(studentId || '');
      setPreviewTitle(label || (studentId ? 'Pratinjau Transkrip' : `Pratinjau Massal (${res.count} murid)`));
    } catch (err) {
      reportError('Gagal Pratinjau', err instanceof Error ? err.message : 'Gagal membuat pratinjau transkrip.');
    } finally {
      hideLoading();
    }
  };

  const handleDownloadPdf = async (studentId?: string) => {
    showLoading(studentId ? 'Membuat PDF transkrip murid...' : 'Membuat PDF transkrip massal...');
    try {
      const res = await apiRequest<{ fileId: string; filename: string; count: number }>('/api/transkrip/generate', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          student_id: studentId || '',
        }),
      });
      await downloadAuthenticatedPdf(res.fileId, res.filename, false);
      reportSuccess('Berhasil', `File ${res.filename} berhasil diunduh (${res.count} murid).`);
    } catch (err) {
      reportError(
        'Gagal Membuat PDF',
        err instanceof Error
          ? err.message
          : 'Gagal membuat file PDF. Anda tetap dapat menggunakan tombol Pratinjau lalu Cetak via Browser.'
      );
    } finally {
      hideLoading();
    }
  };

  const handleBrowserPrint = () => {
    const win = previewFrameRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    }
  };

  const handleUploadLeger = async (file: File) => {
    if (!uploadTa.trim()) {
      onNotify('Tahun Ajaran wajib diisi (contoh: 2023/2024).', true);
      return;
    }
    showLoading('Membaca dan menyimpan nilai leger semester...');
    setUploadResult(null);
    try {
      const res = await uploadWithAuth<{
        message: string;
        savedCount: number;
        matchedStudents: number;
        matchedSubjectLabels?: Array<{ column: string; namaMapel: string }>;
        unmatchedColumns?: string[];
        unmatchedStudentSamples?: string[];
      }>('/api/transkrip/upload-leger', file, {
        tahun_ajaran: uploadTa.trim(),
        semester: uploadSemester,
        tingkat: String(uploadTingkat),
        kelas_label: uploadKelasLabel.trim(),
        sheet_name: uploadSheetName.trim(),
      });
      setUploadResult(res);
      reportSuccess('Upload Berhasil', res.message);
      await Promise.all([loadBatches(), loadRecap(selectedKelasId), loadMeta()]);
    } catch (err) {
      reportError('Gagal Upload Leger', err instanceof Error ? err.message : 'Gagal membaca file Excel leger.');
    } finally {
      hideLoading();
      if (legerFileInputRef.current) legerFileInputRef.current.value = '';
    }
  };

  const handlePullMulok = async () => {
    if (!pullPeriodId) {
      onNotify('Pilih periode sumber nilai Mulok terlebih dahulu.', true);
      return;
    }
    showLoading('Menarik nilai rata-rata sub-mapel Mulok...');
    try {
      const res = await apiRequest<{ message: string; savedCount: number; matchedStudents: number }>(
        '/api/transkrip/pull-mulok',
        {
          method: 'POST',
          body: JSON.stringify({
            period_id: pullPeriodId,
            kelas_id: pullKelasId,
            tahun_ajaran: pullTa.trim() || undefined,
            semester: pullSemester,
            tingkat: pullTingkat ? Number(pullTingkat) : undefined,
          }),
        }
      );
      reportSuccess('Penarikan Berhasil', res.message);
      await Promise.all([loadBatches(), loadRecap(selectedKelasId), loadMeta()]);
    } catch (err) {
      reportError('Gagal Menarik Mulok', err instanceof Error ? err.message : 'Gagal menarik nilai Mulok internal.');
    } finally {
      hideLoading();
    }
  };

  const handleDeleteBatch = async (batch: TranskripSemesterBatch) => {
    const ok = await askConfirm({
      title: 'Hapus Batch Nilai Semester?',
      message: `Semua ${batch.entryCount} nilai untuk TA ${batch.tahun_ajaran} ${batch.semester} (Kelas ${batch.tingkat}, sumber: ${batch.source}) akan dihapus.`,
      okLabel: 'Ya, Hapus',
      danger: true,
    });
    if (!ok) return;
    showLoading('Menghapus batch nilai...');
    try {
      const qs = new URLSearchParams({
        tahun_ajaran: batch.tahun_ajaran,
        semester: batch.semester,
        tingkat: String(batch.tingkat),
        source: batch.source,
      });
      await apiRequest(`/api/transkrip/semesters?${qs.toString()}`, { method: 'DELETE' });
      onNotify(`Batch TA ${batch.tahun_ajaran} ${batch.semester} (Kelas ${batch.tingkat}) berhasil dihapus.`);
      await Promise.all([loadBatches(), loadRecap(selectedKelasId), loadMeta()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus batch.', true);
    } finally {
      hideLoading();
    }
  };

  const handleImportIjazah = async (file: File) => {
    showLoading('Mengimpor Nomor Ijazah & TTL...');
    try {
      const res = await uploadWithAuth<{ message: string; updatedCount: number }>(
        '/api/transkrip/ijazah-import',
        file
      );
      reportSuccess('Import Berhasil', res.message);
      await loadRecap(selectedKelasId);
    } catch (err) {
      reportError('Gagal Import', err instanceof Error ? err.message : 'Gagal mengimpor file Nomor Ijazah.');
    } finally {
      hideLoading();
      if (ijazahFileInputRef.current) ijazahFileInputRef.current.value = '';
    }
  };

  const handleSaveStudentIjazah = async (studentId: string) => {
    const draft = ijazahDrafts[studentId];
    if (!draft) return;
    try {
      await apiRequest(`/api/transkrip/students/${studentId}`, {
        method: 'PUT',
        body: JSON.stringify(draft),
      });
      onNotify('Data Nomor Ijazah & TTL murid berhasil disimpan.');
      await loadRecap(selectedKelasId);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data murid.', true);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    showLoading('Menyimpan pengaturan transkrip...');
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settingsForm),
      });
      reportSuccess('Tersimpan', 'Pengaturan dokumen Transkrip Nilai berhasil disimpan.');
      await loadMeta();
    } catch (err) {
      reportError('Gagal Menyimpan', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan transkrip.');
    } finally {
      hideLoading();
    }
  };

  const openAddSubject = () => {
    setEditingSubject(null);
    setSubjectForm({
      nama_mapel: '',
      kategori: 'nasional',
      urutan: subjects.length + 1,
      aliasesText: '',
      tingkat: [],
      source_subject_ids: [],
      is_active: true,
    });
    setShowSubjectModal(true);
  };

  const openEditSubject = (subj: TranskripSubjectRecord) => {
    setEditingSubject(subj);
    setSubjectForm({
      nama_mapel: subj.nama_mapel,
      kategori: subj.kategori,
      urutan: subj.urutan,
      aliasesText: (subj.aliases || []).join(', '),
      tingkat: Array.isArray(subj.tingkat) ? subj.tingkat : [],
      source_subject_ids: getSourceIdList(subj),
      is_active: subj.is_active !== false,
    });
    setShowSubjectModal(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectForm.nama_mapel.trim()) {
      onNotify('Nama mata pelajaran wajib diisi.', true);
      return;
    }
    const payload = {
      nama_mapel: subjectForm.nama_mapel.trim(),
      kategori: subjectForm.kategori,
      urutan: Number(subjectForm.urutan) || 1,
      aliases: subjectForm.aliasesText
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      tingkat: subjectForm.tingkat,
      source_subject_ids: subjectForm.kategori === 'mulok' ? subjectForm.source_subject_ids : [],
      is_active: subjectForm.is_active,
    };
    try {
      if (editingSubject) {
        await apiRequest(`/api/transkrip/subjects/${editingSubject._id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('Mapping mapel transkrip diperbarui.');
      } else {
        await apiRequest('/api/transkrip/subjects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('Mapping mapel transkrip ditambahkan.');
      }
      setShowSubjectModal(false);
      await Promise.all([loadSubjects(), loadRecap(selectedKelasId), loadMeta()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan mapel transkrip.', true);
    }
  };

  const handleDeleteSubject = async (subj: TranskripSubjectRecord) => {
    const ok = await askConfirm({
      title: 'Hapus Mapel Transkrip?',
      message: `Mapel "${subj.nama_mapel}" beserta seluruh nilai semester yang terhubung dengannya akan dihapus dari transkrip.`,
      okLabel: 'Ya, Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/transkrip/subjects/${subj._id}`, { method: 'DELETE' });
      onNotify(`Mapel "${subj.nama_mapel}" dihapus dari mapping transkrip.`);
      await Promise.all([loadSubjects(), loadRecap(selectedKelasId), loadMeta()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus mapel transkrip.', true);
    }
  };

  const handleAddDefaultSubjects = async () => {
    try {
      const res = await apiRequest<{ message: string }>('/api/transkrip/subjects/reset-defaults', {
        method: 'POST',
      });
      onNotify(res.message);
      await Promise.all([loadSubjects(), loadRecap(selectedKelasId), loadMeta()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambahkan mapel default.', true);
    }
  };

  const toggleSourceMulok = (id: string) => {
    setSubjectForm((prev) => ({
      ...prev,
      source_subject_ids: prev.source_subject_ids.includes(id)
        ? prev.source_subject_ids.filter((x) => x !== id)
        : [...prev.source_subject_ids, id],
    }));
  };

  const kelas9List = meta?.kelas9List || [];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#0c4a36]">Transkrip Nilai Kelas 9</h2>
            <p className="text-xs text-slate-600 mt-1">
              Menu aktif setiap periode <strong>ASAS</strong> dan dapat diakses oleh seluruh peran. Nilai transkrip dihitung otomatis dari rata-rata seluruh semester yang telah diunggah.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
              Murid Kelas 9: <strong className="font-mono-tabular">{meta?.counts.totalKelas9Students ?? 0}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
              Mapel Transkrip: <strong className="font-mono-tabular">{meta?.counts.subjectCount ?? 0}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900">
              Semester Tersimpan: <strong className="font-mono-tabular">{recap?.semesters.length ?? 0}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Kelas 9 Bar (shared for Cetak, Rekap, Ijazah) */}
      {(activeTab === 'cetak' || activeTab === 'rekap' || activeTab === 'ijazah') && (
        <div className="bg-white border border-emerald-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Kelas 9:
              <select
                value={selectedKelasId}
                onChange={(e) => setSelectedKelasId(e.target.value)}
                className="ml-2 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="ALL">Semua Kelas 9</option>
                {kelas9List.map((k) => (
                  <option key={k._id} value={k._id}>
                    {k.nama_kelas}
                  </option>
                ))}
              </select>
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama, NISN, no. ijazah..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-56 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              loadMeta();
              loadRecap(selectedKelasId);
              loadBatches();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingRecap ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
        </div>
      )}

      {/* TAB 1: CETAK TRANSKRIP */}
      {activeTab === 'cetak' && (
        <div className="space-y-4">
          <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Daftar Murid Kelas 9</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Nomor Surat: <strong>{meta?.settings.transkrip_nomor_surat || '(belum diatur)'}</strong> · Tanggal Kelulusan:{' '}
                  <strong>{meta?.settings.transkrip_tanggal_kelulusan || '(belum diatur)'}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={filteredStudents.length === 0}
                  onClick={() => handlePreview(undefined, 'Pratinjau Transkrip Massal')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Pratinjau Massal
                </button>
                <button
                  type="button"
                  disabled={filteredStudents.length === 0}
                  onClick={() => handleDownloadPdf(undefined)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh PDF Massal
                </button>
              </div>
            </div>

            {kelas9List.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada kelas tingkat 9 yang aktif di data sekolah. Tambahkan kelas tingkat 9 terlebih dahulu pada menu Data Kelas.
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Tidak ada murid kelas 9 yang sesuai filter pencarian.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-[#0c4a36] text-white">
                    <tr>
                      <th className="px-3 py-2.5 text-center w-10">No</th>
                      <th className="px-3 py-2.5">Nama Murid</th>
                      <th className="px-3 py-2.5 text-center">Kelas</th>
                      <th className="px-3 py-2.5">NISN</th>
                      <th className="px-3 py-2.5">TTL</th>
                      <th className="px-3 py-2.5">Nomor Ijazah</th>
                      <th className="px-3 py-2.5 text-center">Semester</th>
                      <th className="px-3 py-2.5 text-center">Rata-rata</th>
                      <th className="px-3 py-2.5 text-center w-44">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredStudents.map((st, idx) => {
                      const ttl = [st.tempat_lahir, st.tanggal_lahir].filter(Boolean).join(', ');
                      return (
                        <tr key={st._id} className="hover:bg-emerald-50/40">
                          <td className="px-3 py-2 text-center font-mono-tabular">{idx + 1}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900">{st.nama}</td>
                          <td className="px-3 py-2 text-center">{st.kelasNama}</td>
                          <td className="px-3 py-2 font-mono-tabular">{st.nisn || '-'}</td>
                          <td className="px-3 py-2 text-slate-700">{ttl || <span className="text-amber-700">Kosong</span>}</td>
                          <td className="px-3 py-2 font-mono-tabular">
                            {st.nomor_ijazah || <span className="text-amber-700">Kosong</span>}
                          </td>
                          <td className="px-3 py-2 text-center font-mono-tabular">{st.filledSemesterCount}</td>
                          <td className="px-3 py-2 text-center font-bold font-mono-tabular text-[#0c4a36]">
                            {fmtId(st.overallAverage)}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handlePreview(st._id, `Transkrip — ${st.nama}`)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 font-semibold"
                              >
                                <Eye className="w-3 h-3" />
                                Lihat
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadPdf(st._id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0c4a36] text-white hover:bg-[#083828] font-semibold"
                              >
                                <Download className="w-3 h-3" />
                                PDF
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: REKAP NILAI SEMESTER */}
      {activeTab === 'rekap' && (
        <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Rekap Nilai Semester &amp; Rata-rata Transkrip</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Menampilkan rata-rata tiap mata pelajaran lintas seluruh semester yang sudah diunggah ({recap?.semesters.length || 0} semester).
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRecapViewMode('matrix')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  recapViewMode === 'matrix'
                    ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Tabel Rata-rata Semua Murid
              </button>
              <button
                type="button"
                onClick={() => setRecapViewMode('detail')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  recapViewMode === 'detail'
                    ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Rincian Per Semester Murid
              </button>
            </div>
          </div>

          {recapViewMode === 'matrix' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#0c4a36] text-white">
                  <tr>
                    <th className="px-2 py-2 border border-emerald-800 text-center w-10">No</th>
                    <th className="px-2.5 py-2 border border-emerald-800 text-left min-w-[200px]">Nama Murid</th>
                    <th className="px-2 py-2 border border-emerald-800 text-center">Kls</th>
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
                  {filteredStudents.map((st, idx) => (
                    <tr key={st._id} className="hover:bg-emerald-50/40">
                      <td className="px-2 py-2 text-center font-mono-tabular border-r border-slate-200">{idx + 1}</td>
                      <td className="px-2.5 py-2 font-semibold text-slate-900 border-r border-slate-200">
                        <button
                          type="button"
                          className="text-left hover:text-[#0c4a36] hover:underline"
                          onClick={() => {
                            setDetailStudentId(st._id);
                            setRecapViewMode('detail');
                          }}
                        >
                          {st.nama}
                        </button>
                      </td>
                      <td className="px-2 py-2 text-center border-r border-slate-200">{st.kelasNama}</td>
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
                  ))}
                  {filteredStudents.length === 0 && (
                    <tr>
                      <td
                        colSpan={5 + (recap?.subjects.length || 0)}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Belum ada data murid kelas 9 untuk ditampilkan.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-slate-700">
                  Pilih Murid:
                  <select
                    value={detailStudent?._id || ''}
                    onChange={(e) => setDetailStudentId(e.target.value)}
                    className="ml-2 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(recap?.students || []).map((st) => (
                      <option key={st._id} value={st._id}>
                        {st.nama} ({st.kelasNama} · {st.nisn || st.nis || '-'})
                      </option>
                    ))}
                  </select>
                </label>
                {detailStudent && (
                  <button
                    type="button"
                    onClick={() => handlePreview(detailStudent._id, `Transkrip — ${detailStudent.nama}`)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Pratinjau Transkrip Murid Ini
                  </button>
                )}
              </div>

              {detailStudent && (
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
                          <td className="px-3 py-2 border-r border-slate-200">
                            <span className="font-medium text-slate-900">{subj.nama_mapel}</span>
                          </td>
                          {(recap?.semesters || []).map((sem) => (
                            <td key={sem.key} className="px-2.5 py-2 text-center font-mono-tabular border-r border-slate-100">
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
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: UPLOAD LEGER SEMESTER */}
      {activeTab === 'upload' && (
        <div className="space-y-4">
          {!canEditData && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900">
              Anda masuk sebagai <strong>{user.role}</strong>. Upload leger dan penarikan nilai Mulok hanya dapat dilakukan oleh Admin, Kurikulum, atau Wali Kelas.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Card 1: Upload Excel Leger (termasuk TA sebelumnya) */}
            <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0c4a36]">1. Upload Leger Semester (Excel)</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Mendukung upload leger dari <strong>Tahun Ajaran sebelumnya</strong> (Kelas 7, 8, maupun 9) serta file multi-sheet per kelas. Nilai dicocokkan berdasarkan <strong>NISN / NIS / Nama Murid</strong> sehingga tidak terganggu pergantian kelas tiap naik kelas.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-700">Tahun Ajaran</span>
                  <input
                    type="text"
                    value={uploadTa}
                    onChange={(e) => setUploadTa(e.target.value)}
                    placeholder="Contoh: 2023/2024"
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Semester</span>
                  <select
                    value={uploadSemester}
                    onChange={(e) => setUploadSemester(e.target.value as SemesterType)}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Tingkat Saat Leger</span>
                  <select
                    value={uploadTingkat}
                    onChange={(e) => setUploadTingkat(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={7}>Kelas 7</option>
                    <option value={8}>Kelas 8</option>
                    <option value={9}>Kelas 9</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Label Kelas (opsional)</span>
                  <input
                    type="text"
                    value={uploadKelasLabel}
                    onChange={(e) => setUploadKelasLabel(e.target.value)}
                    placeholder="Otomatis dari file"
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </label>
              </div>

              <label className="block text-xs">
                <span className="font-semibold text-slate-700">Filter Nama Sheet (opsional, kosongkan untuk baca semua sheet kelas)</span>
                <input
                  type="text"
                  value={uploadSheetName}
                  onChange={(e) => setUploadSheetName(e.target.value)}
                  placeholder="Contoh: 7A (kosongkan bila semua sheet)"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </label>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const qs = new URLSearchParams({
                      tahun_ajaran: uploadTa.trim() || '2025/2026',
                      semester: uploadSemester,
                      tingkat: String(uploadTingkat),
                      kelas_label: uploadKelasLabel.trim(),
                      kelas_id: selectedKelasId,
                    });
                    downloadWithAuth(
                      `/api/transkrip/leger-template?${qs.toString()}`,
                      `Template_Leger_Transkrip_${uploadSemester}.xlsx`
                    ).catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template.', true));
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Template Excel
                </button>
                {canEditData && (
                  <>
                    <input
                      ref={legerFileInputRef}
                      type="file"
                      accept=".xlsx,.xls"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadLeger(file);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => legerFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Excel Leger
                    </button>
                  </>
                )}
              </div>

              {uploadResult && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs space-y-2">
                  <div className="font-semibold text-emerald-900">{uploadResult.message}</div>
                  {uploadResult.matchedSubjectLabels && uploadResult.matchedSubjectLabels.length > 0 && (
                    <div className="text-slate-700">
                      <strong>Kolom terpetakan:</strong>{' '}
                      {uploadResult.matchedSubjectLabels.map((m) => `${m.column} → ${m.namaMapel}`).join(', ')}
                    </div>
                  )}
                  {uploadResult.unmatchedColumns && uploadResult.unmatchedColumns.length > 0 && (
                    <div className="text-amber-800">
                      <strong>Kolom tidak cocok (tambahkan ke alias di tab Mapping):</strong>{' '}
                      {uploadResult.unmatchedColumns.join(', ')}
                    </div>
                  )}
                  {uploadResult.unmatchedStudentSamples && uploadResult.unmatchedStudentSamples.length > 0 && (
                    <div className="text-amber-800">
                      <strong>Contoh murid tidak ditemukan:</strong>{' '}
                      {uploadResult.unmatchedStudentSamples.join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Card 2: Tarik Nilai Mulok Internal */}
            <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0c4a36]">2. Tarik Nilai Mulok dari Aplikasi</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Otomatis mengambil nilai <strong>rata-rata sub-mapel angka</strong> untuk setiap mapel induk Muatan Lokal yang telah ditautkan pada tab <strong>Mapping &amp; Pengaturan</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="block sm:col-span-2">
                  <span className="font-semibold text-slate-700">Periode Rapor Internal Sumber</span>
                  <select
                    value={pullPeriodId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPullPeriodId(val);
                      const found = meta?.allPeriods.find((p) => p._id === val);
                      if (found) {
                        setPullTa(found.tahun_ajaran);
                        setPullSemester(found.semester);
                      }
                    }}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">— Pilih Periode —</option>
                    {(meta?.allPeriods || []).map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.tahun_ajaran} · {p.semester} ({p.type}){p.is_active ? ' — Aktif' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Kelas Sumber</span>
                  <select
                    value={pullKelasId}
                    onChange={(e) => setPullKelasId(e.target.value)}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ALL">Semua Kelas Aktif</option>
                    {(meta?.allClasses || []).map((k) => (
                      <option key={k._id} value={k._id}>
                        {k.nama_kelas} (Tingkat {k.tingkat})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Simpan sebagai Tingkat</span>
                  <select
                    value={pullTingkat}
                    onChange={(e) => setPullTingkat(e.target.value)}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Otomatis sesuai kelas</option>
                    <option value="7">Kelas 7</option>
                    <option value="8">Kelas 8</option>
                    <option value="9">Kelas 9</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Label Tahun Ajaran</span>
                  <input
                    type="text"
                    value={pullTa}
                    onChange={(e) => setPullTa(e.target.value)}
                    placeholder="Contoh: 2025/2026"
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Label Semester</span>
                  <select
                    value={pullSemester}
                    onChange={(e) => setPullSemester(e.target.value as SemesterType)}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </label>
              </div>

              {canEditData && (
                <button
                  type="button"
                  onClick={handlePullMulok}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Tarik Rata-rata Nilai Mulok Internal
                </button>
              )}
            </div>
          </div>

          {/* Riwayat Batch Semester Tersimpan */}
          <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-emerald-100">
              <h3 className="text-sm font-bold text-slate-900">Data Nilai Semester Tersimpan</h3>
            </div>
            {batches.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada leger semester yang diunggah atau ditarik.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-4 py-2.5">Tahun Ajaran</th>
                      <th className="px-4 py-2.5">Semester</th>
                      <th className="px-4 py-2.5 text-center">Tingkat</th>
                      <th className="px-4 py-2.5">Sumber</th>
                      <th className="px-4 py-2.5">Label Kelas Terdeteksi</th>
                      <th className="px-4 py-2.5 text-center">Murid</th>
                      <th className="px-4 py-2.5 text-center">Total Nilai</th>
                      {isAdminOrKurikulum && <th className="px-4 py-2.5 text-center w-24">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {batches.map((b, i) => (
                      <tr key={`${b.tahun_ajaran}-${b.semester}-${b.tingkat}-${b.source}-${i}`} className="hover:bg-slate-50">
                        <td className="px-4 py-2 font-mono-tabular font-semibold">{b.tahun_ajaran}</td>
                        <td className="px-4 py-2">{b.semester}</td>
                        <td className="px-4 py-2 text-center font-semibold">Kelas {b.tingkat}</td>
                        <td className="px-4 py-2">
                          {b.source === 'internal_mulok'
                            ? 'Mulok Internal'
                            : b.source === 'excel'
                            ? 'Upload Excel'
                            : 'Manual'}
                        </td>
                        <td className="px-4 py-2 text-slate-600">{(b.kelasLabels || []).filter(Boolean).join(', ') || '-'}</td>
                        <td className="px-4 py-2 text-center font-mono-tabular">{b.studentCount}</td>
                        <td className="px-4 py-2 text-center font-mono-tabular">{b.entryCount}</td>
                        {isAdminOrKurikulum && (
                          <td className="px-4 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteBatch(b)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-red-700 bg-red-50 hover:bg-red-100 rounded border border-red-200 font-semibold"
                            >
                              <Trash2 className="w-3 h-3" />
                              Hapus
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: NOMOR IJAZAH & TTL */}
      {activeTab === 'ijazah' && (
        <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Nomor Ijazah &amp; Tempat Tanggal Lahir</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                TTL diambil otomatis dari database dan tetap dapat diedit manual di tabel ini. Template Excel tetap menyertakan kolom TTL, namun saat import tidak akan menimpa TTL yang sudah ada di database.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadWithAuth(
                    `/api/transkrip/ijazah-template?kelas_id=${encodeURIComponent(selectedKelasId)}`,
                    'Template_Nomor_Ijazah_TTL_Kelas_9.xlsx'
                  ).catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template.', true))
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Template
              </button>
              {canEditData && (
                <>
                  <input
                    ref={ijazahFileInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImportIjazah(file);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => ijazahFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import Excel
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[#0c4a36] text-white">
                <tr>
                  <th className="px-3 py-2.5 text-center w-10">No</th>
                  <th className="px-3 py-2.5">Nama Murid</th>
                  <th className="px-3 py-2.5 text-center">Kelas</th>
                  <th className="px-3 py-2.5">NISN</th>
                  <th className="px-3 py-2.5">Tempat Lahir</th>
                  <th className="px-3 py-2.5">Tanggal Lahir</th>
                  <th className="px-3 py-2.5">Nomor Ijazah</th>
                  {canEditData && <th className="px-3 py-2.5 text-center w-24">Simpan</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredStudents.map((st, idx) => {
                  const d = ijazahDrafts[st._id] || {
                    tempat_lahir: st.tempat_lahir || '',
                    tanggal_lahir: st.tanggal_lahir || '',
                    nomor_ijazah: st.nomor_ijazah || '',
                  };
                  return (
                    <tr key={st._id} className="hover:bg-emerald-50/40">
                      <td className="px-3 py-2 text-center font-mono-tabular">{idx + 1}</td>
                      <td className="px-3 py-2 font-semibold text-slate-900">{st.nama}</td>
                      <td className="px-3 py-2 text-center">{st.kelasNama}</td>
                      <td className="px-3 py-2 font-mono-tabular">{st.nisn || '-'}</td>
                      <td className="px-3 py-1.5">
                        <input
                          type="text"
                          disabled={!canEditData}
                          value={d.tempat_lahir}
                          onChange={(e) =>
                            setIjazahDrafts((prev) => ({
                              ...prev,
                              [st._id]: { ...d, tempat_lahir: e.target.value },
                            }))
                          }
                          placeholder="Contoh: BOGOR"
                          className="w-32 px-2 py-1 border border-slate-300 rounded text-xs disabled:bg-slate-100"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="text"
                          disabled={!canEditData}
                          value={d.tanggal_lahir}
                          onChange={(e) =>
                            setIjazahDrafts((prev) => ({
                              ...prev,
                              [st._id]: { ...d, tanggal_lahir: e.target.value },
                            }))
                          }
                          placeholder="30 MARET 2011"
                          className="w-36 px-2 py-1 border border-slate-300 rounded text-xs disabled:bg-slate-100"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="text"
                          disabled={!canEditData}
                          value={d.nomor_ijazah}
                          onChange={(e) =>
                            setIjazahDrafts((prev) => ({
                              ...prev,
                              [st._id]: { ...d, nomor_ijazah: e.target.value },
                            }))
                          }
                          placeholder="121202658276560"
                          className="w-44 px-2 py-1 border border-slate-300 rounded text-xs font-mono-tabular disabled:bg-slate-100"
                        />
                      </td>
                      {canEditData && (
                        <td className="px-3 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleSaveStudentIjazah(st._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0c4a36] text-white hover:bg-[#083828] font-semibold"
                          >
                            <Save className="w-3 h-3" />
                            Simpan
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td colSpan={canEditData ? 8 : 7} className="px-4 py-8 text-center text-slate-500">
                      Belum ada murid kelas 9 aktif.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: MAPPING & PENGATURAN */}
      {activeTab === 'mapping' && (
        <div className="space-y-4">
          {/* Pengaturan Surat Transkrip */}
          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-[#0c4a36]">Pengaturan Lembar Transkrip Nilai</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Isian berikut berlaku sama untuk seluruh murid kelas 9 saat mencetak Transkrip Nilai.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Nomor Surat Transkrip</span>
                <input
                  type="text"
                  disabled={!isAdminOrKurikulum}
                  value={settingsForm.transkrip_nomor_surat}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, transkrip_nomor_surat: e.target.value }))
                  }
                  placeholder="400.3.11/20231052"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Tanggal Kelulusan</span>
                <input
                  type="text"
                  disabled={!isAdminOrKurikulum}
                  value={settingsForm.transkrip_tanggal_kelulusan}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, transkrip_tanggal_kelulusan: e.target.value }))
                  }
                  placeholder="02 Juni 2025"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Tempat Cetak</span>
                <input
                  type="text"
                  disabled={!isAdminOrKurikulum}
                  value={settingsForm.transkrip_tempat_cetak}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, transkrip_tempat_cetak: e.target.value }))
                  }
                  placeholder="Kabupaten Bogor"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Tanggal Cetak</span>
                <input
                  type="text"
                  disabled={!isAdminOrKurikulum}
                  value={settingsForm.transkrip_tanggal_cetak}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, transkrip_tanggal_cetak: e.target.value }))
                  }
                  placeholder="30 Juni 2026"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </label>
            </div>
            {isAdminOrKurikulum && (
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Pengaturan Transkrip
              </button>
            )}
          </form>

          {/* Mapping Mapel Transkrip (Terpisah dari STS & Mulok) */}
          <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Mapping Mata Pelajaran Transkrip</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mapping ini <strong>terpisah</strong> dari Rapor STS dan Rapor Mulok. Transkrip <strong>hanya menampilkan mapel yang berlaku untuk Kelas 9</strong> (kosongkan tingkat untuk berlaku semua tingkat termasuk Kelas 9).
                </p>
              </div>
              {isAdminOrKurikulum && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleAddDefaultSubjects}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Tambah Default Kurikulum
                  </button>
                  <button
                    type="button"
                    onClick={openAddSubject}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Mapel
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#0c4a36] text-white">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-14">Urutan</th>
                    <th className="px-3 py-2.5">Nama Mata Pelajaran di Transkrip</th>
                    <th className="px-3 py-2.5 text-center">Kategori</th>
                    <th className="px-3 py-2.5 text-center">Tingkat</th>
                    <th className="px-3 py-2.5">Alias Header Excel</th>
                    <th className="px-3 py-2.5">Tautan Mulok Internal</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                    {isAdminOrKurikulum && <th className="px-3 py-2.5 text-center w-32">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {subjects.map((subj) => {
                    const linkedNames = (subj.source_subject_ids || [])
                      .map((item) => (typeof item === 'string' ? '' : item.nama_mapel))
                      .filter(Boolean);
                    const tList = Array.isArray(subj.tingkat) ? subj.tingkat : [];
                    const appliesTo9 = tList.length === 0 || tList.includes(9);
                    return (
                      <tr key={subj._id} className="hover:bg-emerald-50/40">
                        <td className="px-3 py-2 text-center font-mono-tabular font-semibold">{subj.urutan}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">{subj.nama_mapel}</td>
                        <td className="px-3 py-2 text-center">
                          {subj.kategori === 'mulok' ? 'Muatan Lokal' : 'Nasional'}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className={appliesTo9 ? 'text-slate-700' : 'text-amber-700 font-semibold'}>
                            {tList.length === 0 ? 'Semua' : `Kelas ${tList.join(', ')}`}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{(subj.aliases || []).join(', ') || '-'}</td>
                        <td className="px-3 py-2 text-slate-600">
                          {subj.kategori === 'mulok' ? linkedNames.join(', ') || '(belum ditautkan)' : '-'}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {subj.is_active !== false ? (
                            <span className="text-emerald-700 font-semibold">Aktif</span>
                          ) : (
                            <span className="text-slate-400">Nonaktif</span>
                          )}
                        </td>
                        {isAdminOrKurikulum && (
                          <td className="px-3 py-2 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditSubject(subj)}
                                className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 font-semibold"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSubject(subj)}
                                className="px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 font-semibold"
                              >
                                Hapus
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TAMBAH / EDIT MAPPING MAPEL TRANSKRIP */}
      {showSubjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveSubject}
            className="bg-white rounded-xl border border-emerald-200 shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#0c4a36] text-white flex items-center justify-between">
              <h4 className="text-sm font-bold">
                {editingSubject ? 'Edit Mapel Transkrip' : 'Tambah Mapel Transkrip'}
              </h4>
              <button type="button" onClick={() => setShowSubjectModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Nama Mata Pelajaran (tampil di transkrip)</span>
                <input
                  type="text"
                  required
                  value={subjectForm.nama_mapel}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, nama_mapel: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Kategori</span>
                  <select
                    value={subjectForm.kategori}
                    onChange={(e) =>
                      setSubjectForm((p) => ({ ...p, kategori: e.target.value as 'nasional' | 'mulok' }))
                    }
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="nasional">Muatan Nasional</option>
                    <option value="mulok">Muatan Lokal</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Nomor Urut</span>
                  <input
                    type="number"
                    min={1}
                    value={subjectForm.urutan}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, urutan: Number(e.target.value) }))}
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
              </div>
              <label className="block">
                <span className="font-semibold text-slate-700">Alias Nama Kolom Excel (pisahkan dengan koma)</span>
                <input
                  type="text"
                  value={subjectForm.aliasesText}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, aliasesText: e.target.value }))}
                  placeholder="Contoh: B. Indonesia, BINDO, Bhs. Indonesia"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </label>

              <div>
                <div className="font-semibold text-slate-700 mb-1.5">
                  Berlaku untuk Tingkat (kosongkan = Semua Tingkat termasuk Kelas 9)
                </div>
                <div className="flex flex-wrap gap-2">
                  {[7, 8, 9].map((lvl) => {
                    const checked = subjectForm.tingkat.includes(lvl);
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() =>
                          setSubjectForm((p) => ({
                            ...p,
                            tingkat: p.tingkat.includes(lvl)
                              ? p.tingkat.filter((t) => t !== lvl)
                              : [...p.tingkat, lvl].sort((a, b) => a - b),
                          }))
                        }
                        className={`px-3 py-1 rounded-lg border font-semibold transition-colors ${
                          checked
                            ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                        }`}
                      >
                        Kelas {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              {subjectForm.kategori === 'mulok' && (
                <div>
                  <div className="font-semibold text-slate-700 mb-1.5">
                    Tautan Mapel Induk Mulok Internal (untuk tarik rata-rata sub-mapel)
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2.5">
                    {(meta?.mulokSubjects || []).length === 0 ? (
                      <div className="text-slate-500">Belum ada mapel Mulok aktif di aplikasi.</div>
                    ) : (
                      (meta?.mulokSubjects || []).map((m) => (
                        <label key={m._id} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={subjectForm.source_subject_ids.includes(m._id)}
                            onChange={() => toggleSourceMulok(m._id)}
                            className="rounded border-slate-300 text-[#0c4a36]"
                          />
                          <span>{m.nama_mapel}</span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              )}

              <label className="inline-flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={subjectForm.is_active}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, is_active: e.target.checked }))}
                  className="rounded border-slate-300 text-[#0c4a36]"
                />
                <span className="font-semibold text-slate-700">Aktif dan ditampilkan di lembar transkrip</span>
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSubjectModal(false)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: PRATINJAU TRANSKRIP HTML */}
      {previewHtml && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/75 p-3 sm:p-5">
          <div className="bg-white rounded-t-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200">
            <div className="text-sm font-bold text-[#0c4a36] truncate">{previewTitle}</div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleBrowserPrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak via Browser
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPdf(previewStudentId || undefined)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh PDF
              </button>
              <button
                type="button"
                onClick={() => setPreviewHtml('')}
                className="p-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
                aria-label="Tutup pratinjau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <iframe
            ref={previewFrameRef}
            title="Pratinjau Transkrip Nilai"
            srcDoc={previewHtml}
            className="flex-1 w-full bg-slate-200 rounded-b-xl border-0"
          />
        </div>
      )}
    </div>
  );
};
