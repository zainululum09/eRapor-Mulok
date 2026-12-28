import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  GitMerge,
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
  downloadAuthenticatedZip,
  downloadWithAuth,
  uploadWithAuth,
} from '../api';
import {
  AuthUser,
  SemesterType,
  TranskripInspectResponse,
  TranskripMetaResponse,
  TranskripRecapResponse,
  TranskripRecapStudent,
  TranskripSemesterBatch,
  TranskripSubjectRecord,
  TranskripUploadMode,
} from '../types';
import { askConfirm, hideLoading, reportError, reportSuccess, showLoading } from '../utils/notify';
import { TablePagination } from './TablePagination';

export type TranskripTabId = 'cetak' | 'cetak-detail' | 'rekap' | 'input' | 'upload' | 'ijazah' | 'mapping';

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
  const canEditData = isAdminOrKurikulum;
  const isCetakView = activeTab === 'cetak' || activeTab === 'cetak-detail';
  const printLayout: 'summary' | 'detail' = activeTab === 'cetak-detail' ? 'detail' : 'summary';

  const [meta, setMeta] = useState<TranskripMetaResponse | null>(null);
  const [recap, setRecap] = useState<TranskripRecapResponse | null>(null);
  const [batches, setBatches] = useState<TranskripSemesterBatch[]>([]);
  const [subjects, setSubjects] = useState<TranskripSubjectRecord[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [loadingRecap, setLoadingRecap] = useState(false);

  // Recap detail student selection
  const [recapViewMode, setRecapViewMode] = useState<'matrix' | 'detail'>('matrix');
  const [detailStudentId, setDetailStudentId] = useState<string>('');

  // Preview state & margins
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewStudentId, setPreviewStudentId] = useState<string>('');
  const [previewLayout, setPreviewLayout] = useState<'summary' | 'detail'>('summary');
  const [margins, setMargins] = useState({ top: 10, right: 16, bottom: 14, left: 16 });
  const [savingMargins, setSavingMargins] = useState(false);
  const [exportingBulk, setExportingBulk] = useState(false);
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);

  // Upload Leger form & confirmation modal
  const [uploadMode, setUploadMode] = useState<TranskripUploadMode>('per_semester');
  const [uploadTa, setUploadTa] = useState('');
  const [uploadSemester, setUploadSemester] = useState<SemesterType>('Ganjil');
  const [uploadTingkat, setUploadTingkat] = useState<number>(9);
  const [uploadKelasLabel, setUploadKelasLabel] = useState('');
  const [uploadBaseTaKelas9, setUploadBaseTaKelas9] = useState('2026/2027');
  const [uploadSheetName, setUploadSheetName] = useState('');
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [inspectResult, setInspectResult] = useState<TranskripInspectResponse | null>(null);
  const [confirmMode, setConfirmMode] = useState<TranskripUploadMode>('per_semester');
  const [confirmTa, setConfirmTa] = useState('');
  const [confirmSemester, setConfirmSemester] = useState<SemesterType>('Ganjil');
  const [confirmTingkat, setConfirmTingkat] = useState<number>(9);
  const [confirmKelasLabel, setConfirmKelasLabel] = useState('');
  const [confirmBaseTaKelas9, setConfirmBaseTaKelas9] = useState('2026/2027');
  const [columnMapDraft, setColumnMapDraft] = useState<Record<string, string>>({});
  const [saveAliases, setSaveAliases] = useState(true);
  const [uploadResult, setUploadResult] = useState<{
    message: string;
    semestersTouched?: string[];
    aliasesSavedCount?: number;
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

  // Manual Grade Input state
  const [inputKelasId, setInputKelasId] = useState<string>('ALL');
  const [inputTa, setInputTa] = useState<string>('');
  const [inputSemester, setInputSemester] = useState<SemesterType>('Ganjil');
  const [inputTingkat, setInputTingkat] = useState<number>(9);
  const [inputSearch, setInputSearch] = useState<string>('');
  const [inputPage, setInputPage] = useState<number>(1);
  const [inputPageSize, setInputPageSize] = useState<number>(25);
  const [inputGrid, setInputGrid] = useState<{
    tahun_ajaran: string;
    semester: SemesterType;
    tingkat: number;
    subjects: Array<{ _id: string; nama_mapel: string; kategori: string; urutan: number }>;
    students: Array<{ _id: string; nisn: string; nis: string; nama: string; kelas_id: string; kelasNama: string }>;
    values: Record<string, Record<string, { nilai: number; source: string; tingkat: number }>>;
  } | null>(null);
  const [inputDrafts, setInputDrafts] = useState<Record<string, string>>({});
  const [inputDirtyKeys, setInputDirtyKeys] = useState<Set<string>>(() => new Set());
  const [loadingInputGrid, setLoadingInputGrid] = useState(false);
  const [savingInputGrid, setSavingInputGrid] = useState(false);
  const [exportingRecapExcel, setExportingRecapExcel] = useState(false);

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

  // Gabungkan mapel (payung 6 semester, mis. BTA + QURPI -> BTA)
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeSourceIds, setMergeSourceIds] = useState<string[]>([]);
  const [mergeStrategy, setMergeStrategy] = useState<'average' | 'keep_target' | 'prefer_source'>('average');
  const [mergeAliases, setMergeAliases] = useState(true);
  const [mergeDeleteSources, setMergeDeleteSources] = useState(true);
  const [mergingSubjects, setMergingSubjects] = useState(false);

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
      setMargins({
        top: m.settings.transkrip_margin_top ?? 10,
        right: m.settings.transkrip_margin_right ?? 16,
        bottom: m.settings.transkrip_margin_bottom ?? 14,
        left: m.settings.transkrip_margin_left ?? 16,
      });
      if (m.activePeriod) {
        setUploadTa((prev) => prev || m.activePeriod!.tahun_ajaran);
        setUploadBaseTaKelas9((prev) => prev || m.activePeriod!.tahun_ajaran);
        setPullPeriodId((prev) => prev || m.activePeriod!._id);
        setPullTa((prev) => prev || m.activePeriod!.tahun_ajaran);
        setPullSemester(m.activePeriod.semester);
        setInputTa((prev) => prev || m.activePeriod!.tahun_ajaran);
        setInputSemester(m.activePeriod.semester);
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

  const loadInputGrid = useCallback(
    async (opts?: { kelasId?: string; ta?: string; sem?: SemesterType; tingkat?: number }) => {
      const targetTa = (opts?.ta ?? inputTa).trim();
      const targetSem = opts?.sem ?? inputSemester;
      const targetTingkat = opts?.tingkat ?? inputTingkat;
      const targetKelas = opts?.kelasId ?? inputKelasId;
      if (!targetTa) {
        onNotify('Tahun ajaran wajib diisi sebelum memuat form input nilai.', true);
        return;
      }
      setLoadingInputGrid(true);
      try {
        const qs = new URLSearchParams({
          kelas_id: targetKelas,
          tahun_ajaran: targetTa,
          semester: targetSem,
          tingkat: String(targetTingkat),
        });
        const data = await apiRequest<{
          tahun_ajaran: string;
          semester: SemesterType;
          tingkat: number;
          subjects: Array<{ _id: string; nama_mapel: string; kategori: string; urutan: number }>;
          students: Array<{ _id: string; nisn: string; nis: string; nama: string; kelas_id: string; kelasNama: string }>;
          values: Record<string, Record<string, { nilai: number; source: string; tingkat: number }>>;
        }>(`/api/transkrip/grades-grid?${qs.toString()}`);
        setInputGrid(data);
        const drafts: Record<string, string> = {};
        for (const st of data.students) {
          const rowMap = data.values[st._id] || {};
          for (const subj of data.subjects) {
            const cell = rowMap[subj._id];
            if (cell && typeof cell.nilai === 'number') {
              drafts[`${st._id}__${subj._id}`] = String(cell.nilai).replace('.', ',');
            }
          }
        }
        setInputDrafts(drafts);
        setInputDirtyKeys(new Set());
        setInputPage(1);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat form input nilai transkrip.', true);
      } finally {
        setLoadingInputGrid(false);
      }
    },
    [inputTa, inputSemester, inputTingkat, inputKelasId, onNotify]
  );

  useEffect(() => {
    if (activeTab === 'input' && inputTa && !inputGrid && !loadingInputGrid) {
      loadInputGrid();
    }
  }, [activeTab, inputTa, inputGrid, loadingInputGrid, loadInputGrid]);

  const inputFilteredStudents = useMemo(() => {
    const list = inputGrid?.students || [];
    const q = inputSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (st) =>
        st.nama.toLowerCase().includes(q) ||
        st.nisn.toLowerCase().includes(q) ||
        st.nis.toLowerCase().includes(q) ||
        st.kelasNama.toLowerCase().includes(q)
    );
  }, [inputGrid, inputSearch]);

  const inputTotalPages = Math.max(1, Math.ceil(inputFilteredStudents.length / inputPageSize));
  const inputSafePage = Math.min(inputPage, inputTotalPages);
  const inputPagedStudents = useMemo(
    () => inputFilteredStudents.slice((inputSafePage - 1) * inputPageSize, inputSafePage * inputPageSize),
    [inputFilteredStudents, inputSafePage, inputPageSize]
  );

  const handleInputCellChange = (studentId: string, subjectId: string, val: string) => {
    const key = `${studentId}__${subjectId}`;
    setInputDrafts((prev) => ({ ...prev, [key]: val }));
    setInputDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const handleSaveInputGrades = async () => {
    if (!inputGrid) return;
    if (inputDirtyKeys.size === 0) {
      onNotify('Belum ada perubahan nilai untuk disimpan.');
      return;
    }

    const entries: Array<{ student_id: string; transkrip_subject_id: string; nilai: number | null }> = [];
    for (const key of Array.from(inputDirtyKeys)) {
      const [student_id, transkrip_subject_id] = key.split('__');
      const raw = String(inputDrafts[key] ?? '').trim();
      if (!raw) {
        entries.push({ student_id, transkrip_subject_id, nilai: null });
        continue;
      }
      const num = Number(raw.replace(',', '.'));
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        const stName = inputGrid.students.find((s) => s._id === student_id)?.nama || 'Murid';
        const subName = inputGrid.subjects.find((s) => s._id === transkrip_subject_id)?.nama_mapel || 'Mapel';
        onNotify(`Nilai tidak valid pada ${stName} (${subName}): "${raw}". Gunakan angka 0–100.`, true);
        return;
      }
      entries.push({ student_id, transkrip_subject_id, nilai: Math.round(num * 100) / 100 });
    }

    setSavingInputGrid(true);
    showLoading('Menyimpan nilai transkrip...');
    try {
      const res = await apiRequest<{ message: string }>('/api/transkrip/grades-bulk', {
        method: 'POST',
        body: JSON.stringify({
          tahun_ajaran: inputGrid.tahun_ajaran,
          semester: inputGrid.semester,
          tingkat: inputGrid.tingkat,
          entries,
        }),
      });
      await reportSuccess('Berhasil', res.message);
      await loadInputGrid({
        kelasId: inputKelasId,
        ta: inputGrid.tahun_ajaran,
        sem: inputGrid.semester,
        tingkat: inputGrid.tingkat,
      });
      loadRecap(selectedKelasId);
      loadBatches();
    } catch (err) {
      await reportError('Gagal Menyimpan Nilai', err instanceof Error ? err.message : 'Gagal menyimpan nilai manual.');
    } finally {
      hideLoading();
      setSavingInputGrid(false);
    }
  };

  const handleExportRecapExcel = async (mode: 'matrix' | 'detail', studentId?: string) => {
    setExportingRecapExcel(true);
    showLoading('Menyiapkan file Excel rekap...');
    try {
      const qs = new URLSearchParams({
        kelas_id: selectedKelasId,
        mode,
      });
      if (studentId) qs.set('student_id', studentId);
      const fallback =
        mode === 'matrix'
          ? 'Rekap_RataRata_Transkrip.xlsx'
          : studentId
          ? 'Rincian_Transkrip_Murid.xlsx'
          : 'Rincian_Transkrip_Semua_Murid.xlsx';
      await downloadWithAuth(`/api/transkrip/recap-export?${qs.toString()}`, fallback);
      onNotify('File Excel berhasil diunduh.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh file Excel rekap.', true);
    } finally {
      hideLoading();
      setExportingRecapExcel(false);
    }
  };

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

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedKelasId, searchTerm, activeTab]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => filteredStudents.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredStudents, safePage, pageSize]
  );

  const detailStudent: TranskripRecapStudent | null = useMemo(() => {
    const list = recap?.students || [];
    return list.find((s) => s._id === detailStudentId) || list[0] || null;
  }, [recap, detailStudentId]);

  const handleSaveDefaultMargins = async () => {
    setSavingMargins(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          transkrip_margin_top: margins.top,
          transkrip_margin_right: margins.right,
          transkrip_margin_bottom: margins.bottom,
          transkrip_margin_left: margins.left,
        }),
      });
      onNotify(`Pengaturan default margin PDF transkrip (${margins.top}/${margins.right}/${margins.bottom}/${margins.left} mm) disimpan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan margin.', true);
    } finally {
      setSavingMargins(false);
    }
  };

  const handlePreview = async (
    studentId?: string,
    label?: string,
    overrideLayout?: 'summary' | 'detail'
  ) => {
    const chosenLayout = overrideLayout || printLayout;
    showLoading(
      chosenLayout === 'detail'
        ? 'Menyiapkan pratinjau transkrip detail per semester...'
        : 'Menyiapkan pratinjau transkrip...'
    );
    try {
      const res = await apiRequest<{ html: string; filename: string; count: number }>('/api/transkrip/preview', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          student_id: studentId || '',
          margins,
          layout: chosenLayout,
        }),
      });
      setPreviewHtml(res.html);
      setPreviewStudentId(studentId || '');
      setPreviewLayout(chosenLayout);
      setPreviewTitle(
        label ||
          (studentId
            ? chosenLayout === 'detail'
              ? 'Pratinjau Transkrip Detail'
              : 'Pratinjau Transkrip'
            : chosenLayout === 'detail'
            ? `Pratinjau Massal Detail (${res.count} murid)`
            : `Pratinjau Massal (${res.count} murid)`)
      );
    } catch (err) {
      reportError('Gagal Pratinjau', err instanceof Error ? err.message : 'Gagal membuat pratinjau transkrip.');
    } finally {
      hideLoading();
    }
  };

  const handleDownloadPdf = async (studentId?: string, overrideLayout?: 'summary' | 'detail') => {
    const chosenLayout = overrideLayout || printLayout;
    if (!studentId && exportingBulk) return;
    if (!studentId) setExportingBulk(true);
    showLoading(
      studentId
        ? chosenLayout === 'detail'
          ? 'Membuat PDF transkrip detail murid...'
          : 'Membuat PDF transkrip murid...'
        : chosenLayout === 'detail'
        ? 'Membuat PDF transkrip detail massal...'
        : 'Membuat PDF transkrip massal...'
    );
    try {
      const res = await apiRequest<{ fileId: string; filename: string; count: number }>('/api/transkrip/generate', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          student_id: studentId || '',
          margins,
          layout: chosenLayout,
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
      if (!studentId) setExportingBulk(false);
    }
  };

  const handleDownloadZip = async (overrideLayout?: 'summary' | 'detail') => {
    const chosenLayout = overrideLayout || printLayout;
    if (exportingBulk) return;
    setExportingBulk(true);
    showLoading(
      chosenLayout === 'detail'
        ? 'Membuat file ZIP berisi PDF transkrip detail per murid...'
        : 'Membuat file ZIP berisi PDF transkrip per murid...'
    );
    try {
      const res = await apiRequest<{ fileId: string; filename: string; count: number }>(
        '/api/transkrip/generate-zip',
        {
          method: 'POST',
          body: JSON.stringify({
            kelas_id: selectedKelasId,
            margins,
            layout: chosenLayout,
          }),
        }
      );
      await downloadAuthenticatedZip(res.fileId, res.filename);
      reportSuccess('ZIP Berhasil Diunduh', `File ${res.filename} berhasil diunduh (${res.count} file PDF murid).`);
    } catch (err) {
      reportError(
        'Gagal Membuat ZIP',
        err instanceof Error ? err.message : 'Gagal membuat file ZIP transkrip per murid.'
      );
    } finally {
      hideLoading();
      setExportingBulk(false);
    }
  };

  const handleBrowserPrint = () => {
    const win = previewFrameRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    }
  };

  const buildSemesterPreviewSlots = (baseTa: string) => {
    const m = baseTa.match(/\b(20\d{2})\b/);
    if (!m) return [];
    const y9 = Number(m[1]);
    return [
      { label: 'Smt 1–2', kelas: 'Kelas 7', ta: `${y9 - 2}/${y9 - 1}`, smtNums: [1, 2] },
      { label: 'Smt 3–4', kelas: 'Kelas 8', ta: `${y9 - 1}/${y9}`, smtNums: [3, 4] },
      { label: 'Smt 5–6', kelas: 'Kelas 9', ta: `${y9}/${y9 + 1}`, smtNums: [5, 6] },
    ];
  };

  const handleSelectLegerFile = async (file: File) => {
    showLoading('Menganalisis struktur file Excel leger...');
    setUploadResult(null);
    try {
      const inspected = await uploadWithAuth<TranskripInspectResponse>(
        '/api/transkrip/inspect-leger',
        file,
        {
          upload_mode: uploadMode,
          sheet_name: uploadSheetName.trim(),
        }
      );
      const draft: Record<string, string> = {};
      for (const col of inspected.columns) {
        draft[col.rawLabel] = col.matchedSubjectId || '';
      }
      setPendingUploadFile(file);
      setInspectResult(inspected);
      setConfirmMode(inspected.detectedMode);
      setConfirmTa(inspected.detectedTahunAjaran || uploadTa.trim() || meta?.activePeriod?.tahun_ajaran || '');
      setConfirmSemester(inspected.detectedSemester || uploadSemester);
      setConfirmTingkat(inspected.detectedTingkat || uploadTingkat);
      setConfirmKelasLabel(uploadKelasLabel.trim() || inspected.detectedKelasLabel || '');
      setConfirmBaseTaKelas9(
        uploadBaseTaKelas9.trim() || inspected.detectedTahunAjaran || meta?.activePeriod?.tahun_ajaran || '2026/2027'
      );
      setColumnMapDraft(draft);
      setSaveAliases(true);
    } catch (err) {
      reportError(
        'Gagal Membaca File Leger',
        err instanceof Error ? err.message : 'Gagal menganalisis file Excel leger.'
      );
    } finally {
      hideLoading();
      if (legerFileInputRef.current) legerFileInputRef.current.value = '';
    }
  };

  const handleConfirmUploadLeger = async () => {
    if (!pendingUploadFile || !inspectResult) return;

    const unassigned = inspectResult.columns.filter((c) => !columnMapDraft[c.rawLabel]);
    if (unassigned.length > 0) {
      onNotify(
        `Masih ada ${unassigned.length} kode mapel yang belum dikonfirmasi (${unassigned.map((u) => u.rawLabel).join(', ')}). Pilih mapel tujuan atau pilih Lewati.`,
        true
      );
      return;
    }

    if (confirmMode === 'per_semester') {
      if (!confirmTa.trim()) {
        onNotify('Tahun Ajaran wajib diisi (contoh: 2026/2027).', true);
        return;
      }
    } else if (!confirmBaseTaKelas9.trim() || !/\b20\d{2}\b/.test(confirmBaseTaKelas9)) {
      onNotify('Tahun Ajaran acuan Kelas 9 wajib valid (contoh: 2026/2027).', true);
      return;
    }

    showLoading('Menyimpan nilai leger ke database...');
    try {
      // Only send overrides for columns that aren't exact/alias untouched OR any skipped/manual mapping
      const mappingsToSend: Record<string, string> = {};
      for (const col of inspectResult.columns) {
        const chosen = columnMapDraft[col.rawLabel];
        if (!chosen) continue;
        if (chosen === '__SKIP__' || chosen !== (col.matchedSubjectId || '')) {
          mappingsToSend[col.rawLabel] = chosen;
        }
      }

      const res = await uploadWithAuth<{
        message: string;
        savedCount: number;
        matchedStudents: number;
        semestersTouched?: string[];
        aliasesSavedCount?: number;
        matchedSubjectLabels?: Array<{ column: string; namaMapel: string }>;
        unmatchedColumns?: string[];
        unmatchedStudentSamples?: string[];
      }>('/api/transkrip/upload-leger', pendingUploadFile, {
        upload_mode: confirmMode,
        tahun_ajaran: confirmMode === 'per_semester' ? confirmTa.trim() : '',
        semester: confirmMode === 'per_semester' ? confirmSemester : '',
        tingkat: confirmMode === 'per_semester' ? String(confirmTingkat) : '',
        kelas_label: confirmKelasLabel.trim(),
        base_ta_kelas_9: confirmMode === 'all_semesters' ? confirmBaseTaKelas9.trim() : '',
        sheet_name: uploadSheetName.trim(),
        column_mappings: JSON.stringify(mappingsToSend),
        save_aliases: saveAliases ? '1' : '0',
      });
      setUploadResult(res);
      setInspectResult(null);
      setPendingUploadFile(null);
      reportSuccess('Upload Berhasil', res.message);
      await Promise.all([loadBatches(), loadRecap(selectedKelasId), loadMeta(), loadSubjects()]);
    } catch (err) {
      reportError('Gagal Upload Leger', err instanceof Error ? err.message : 'Gagal menyimpan file Excel leger.');
    } finally {
      hideLoading();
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

  const openMergeModal = () => {
    const defaultTarget =
      subjects.find((s) => s.kategori === 'mulok')?._id || subjects[0]?._id || '';
    setMergeTargetId(defaultTarget);
    setMergeSourceIds([]);
    setMergeStrategy('average');
    setMergeAliases(true);
    setMergeDeleteSources(true);
    setShowMergeModal(true);
  };

  const handleConfirmMergeSubjects = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mergeTargetId) {
      onNotify('Pilih payung mapel tujuan terlebih dahulu.', true);
      return;
    }
    if (mergeSourceIds.length === 0) {
      onNotify('Pilih minimal 1 mapel sumber yang akan digabung.', true);
      return;
    }
    const targetName = subjects.find((s) => s._id === mergeTargetId)?.nama_mapel || 'payung tujuan';
    const ok = await askConfirm({
      title: 'Gabungkan Mapel ke Payung?',
      message: `${mergeSourceIds.length} mapel sumber akan digabung ke "${targetName}" agar menjadi 1 baris lurus lintas semester. Nilai yang sudah ada tetap aman.`,
      okLabel: 'Ya, Gabungkan',
    });
    if (!ok) return;

    setMergingSubjects(true);
    showLoading('Menggabungkan mapel & memindahkan nilai...');
    try {
      const res = await apiRequest<{ message: string }>('/api/transkrip/subjects/merge', {
        method: 'POST',
        body: JSON.stringify({
          target_id: mergeTargetId,
          source_ids: mergeSourceIds,
          strategy: mergeStrategy,
          merge_aliases: mergeAliases,
          delete_sources: mergeDeleteSources,
        }),
      });
      setShowMergeModal(false);
      reportSuccess('Penggabungan Berhasil', res.message);
      await Promise.all([loadSubjects(), loadRecap(selectedKelasId), loadMeta()]);
    } catch (err) {
      reportError('Gagal Menggabungkan', err instanceof Error ? err.message : 'Gagal menggabungkan mapel transkrip.');
    } finally {
      hideLoading();
      setMergingSubjects(false);
    }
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
              Menu aktif setiap periode <strong>ASAS</strong> dan khusus untuk peran <strong>Admin</strong> serta <strong>Kurikulum</strong>. Nilai transkrip dihitung otomatis dari rata-rata seluruh semester yang telah diunggah.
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

      {/* Filter Kelas 9 Bar (shared for Cetak, Cetak Detail, Rekap, Ijazah) */}
      {(isCetakView || activeTab === 'rekap' || activeTab === 'ijazah') && (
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

      {/* TAB 1: CETAK TRANSKRIP (RINGKAS / DETAIL PER SEMESTER) */}
      {isCetakView && (
        <div className="space-y-4">
          <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeTab === 'cetak-detail'
                    ? 'Daftar Murid Kelas 9 — Transkrip Detail (Semester I–VI)'
                    : 'Daftar Murid Kelas 9 — Transkrip Ringkas'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeTab === 'cetak-detail'
                    ? 'Menampilkan nilai setiap semester (I s.d. VI) beserta Nilai Rata-Rata per mata pelajaran. '
                    : ''}
                  Nomor Surat: <strong>{meta?.settings.transkrip_nomor_surat || '(belum diatur)'}</strong> · Tanggal Kelulusan:{' '}
                  <strong>{meta?.settings.transkrip_tanggal_kelulusan || '(belum diatur)'}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={filteredStudents.length === 0}
                  onClick={() =>
                    handlePreview(
                      undefined,
                      activeTab === 'cetak-detail'
                        ? 'Pratinjau Transkrip Detail Massal'
                        : 'Pratinjau Transkrip Massal'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Pratinjau Massal
                </button>
                <button
                  type="button"
                  disabled={filteredStudents.length === 0 || exportingBulk}
                  onClick={() => handleDownloadZip()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <FolderArchive className="w-3.5 h-3.5" />
                  {exportingBulk ? 'Memproses...' : 'Unduh ZIP (Per Murid)'}
                </button>
                <button
                  type="button"
                  disabled={filteredStudents.length === 0 || exportingBulk}
                  onClick={() => handleDownloadPdf(undefined)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingBulk ? 'Memproses...' : 'Unduh PDF Massal'}
                </button>
              </div>
            </div>

            {/* Pengaturan Margin PDF Transkrip (sama seperti Cetak Rapor) */}
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/60 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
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
                      className="w-full px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                ))}
              </div>
              {canEditData && (
                <button
                  type="button"
                  onClick={handleSaveDefaultMargins}
                  disabled={savingMargins}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingMargins ? 'Menyimpan...' : 'Simpan Default Margin'}
                </button>
              )}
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
              <>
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
                    {pagedStudents.map((st, idx) => {
                      const rowNum = (safePage - 1) * pageSize + idx + 1;
                      const ttl = [st.tempat_lahir, st.tanggal_lahir].filter(Boolean).join(', ');
                      return (
                        <tr key={st._id} className="hover:bg-emerald-50/40">
                          <td className="px-3 py-2 text-center font-mono-tabular">{rowNum}</td>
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
                                onClick={() =>
                                  handlePreview(
                                    st._id,
                                    activeTab === 'cetak-detail'
                                      ? `Transkrip Detail — ${st.nama}`
                                      : `Transkrip — ${st.nama}`
                                  )
                                }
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
                <TablePagination
                  totalItems={filteredStudents.length}
                  currentPage={safePage}
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={setPageSize}
                  itemLabel="murid"
                />
              </>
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
            <div className="flex flex-wrap gap-2">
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
              {recapViewMode === 'matrix' ? (
                <button
                  type="button"
                  disabled={exportingRecapExcel || !recap || recap.students.length === 0}
                  onClick={() => handleExportRecapExcel('matrix')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel Rata-rata
                </button>
              ) : (
                <button
                  type="button"
                  disabled={exportingRecapExcel || !recap || recap.students.length === 0}
                  onClick={() => handleExportRecapExcel('detail')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel Semua Murid
                </button>
              )}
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
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={exportingRecapExcel}
                      onClick={() => handleExportRecapExcel('detail', detailStudent._id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export Excel Murid Ini
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePreview(detailStudent._id, `Transkrip — ${detailStudent.nama}`, 'summary')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Pratinjau Ringkas
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePreview(detailStudent._id, `Transkrip Detail — ${detailStudent.nama}`, 'detail')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Pratinjau Detail Semester
                    </button>
                  </div>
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

      {/* TAB: INPUT NILAI MANUAL */}
      {activeTab === 'input' && (
        <div className="space-y-4">
          <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Form Input Nilai Transkrip Manual</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih tahun ajaran, semester, dan tingkat kelas lalu isi atau koreksi nilai langsung (skala 0–100). Kosongkan sel untuk menghapus nilai.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {inputDirtyKeys.size > 0 && (
                  <span className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-100 border border-amber-300 text-amber-900">
                    {inputDirtyKeys.size} perubahan belum disimpan
                  </span>
                )}
                <button
                  type="button"
                  disabled={savingInputGrid || inputDirtyKeys.size === 0 || !canEditData}
                  onClick={handleSaveInputGrades}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingInputGrid ? 'Menyimpan...' : 'Simpan Semua Nilai'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <label className="text-xs font-semibold text-slate-700">
                Kelas 9
                <select
                  value={inputKelasId}
                  onChange={(e) => setInputKelasId(e.target.value)}
                  className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Kelas 9</option>
                  {kelas9List.map((k) => (
                    <option key={k._id} value={k._id}>
                      {k.nama_kelas}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Tahun Ajaran
                <input
                  type="text"
                  value={inputTa}
                  onChange={(e) => setInputTa(e.target.value)}
                  placeholder="2025/2026"
                  className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Semester
                <select
                  value={inputSemester}
                  onChange={(e) => setInputSemester(e.target.value === 'Genap' ? 'Genap' : 'Ganjil')}
                  className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Tingkat Saat Nilai Diambil
                <select
                  value={inputTingkat}
                  onChange={(e) => setInputTingkat(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={7}>Kelas 7</option>
                  <option value={8}>Kelas 8</option>
                  <option value={9}>Kelas 9</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Cari Murid
                <div className="relative mt-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={inputSearch}
                    onChange={(e) => {
                      setInputSearch(e.target.value);
                      setInputPage(1);
                    }}
                    placeholder="Nama / NISN..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </label>

              <button
                type="button"
                disabled={loadingInputGrid}
                onClick={() => loadInputGrid()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingInputGrid ? 'animate-spin' : ''}`} />
                Muat Data
              </button>
            </div>
          </div>

          <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
            {inputGrid && (
              <div className="px-5 py-3 border-b border-emerald-100 bg-emerald-50/50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                <div>
                  Menampilkan form nilai untuk <strong>TA {inputGrid.tahun_ajaran} {inputGrid.semester}</strong> · Tingkat <strong>Kelas {inputGrid.tingkat}</strong> ({inputGrid.students.length} murid, {inputGrid.subjects.length} mapel)
                </div>
                <div className="text-[11px] text-slate-500">
                  Sel berwarna kuning menandakan perubahan yang belum disimpan.
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#0c4a36] text-white">
                  <tr>
                    <th className="px-2 py-2 border border-emerald-800 text-center w-10 sticky left-0 bg-[#0c4a36] z-10">No</th>
                    <th className="px-2.5 py-2 border border-emerald-800 text-left min-w-[190px] sticky left-10 bg-[#0c4a36] z-10">Nama Murid</th>
                    <th className="px-2 py-2 border border-emerald-800 text-center w-14">Kls</th>
                    {(inputGrid?.subjects || []).map((subj) => (
                      <th
                        key={subj._id}
                        className={`px-1.5 py-2 border border-emerald-800 text-center align-bottom min-w-[68px] ${
                          subj.kategori === 'mulok' ? 'bg-emerald-700' : 'bg-blue-900'
                        }`}
                        title={subj.nama_mapel}
                      >
                        <div className="[writing-mode:vertical-rl] rotate-180 mx-auto max-h-32 text-[10px] leading-tight font-semibold whitespace-nowrap overflow-hidden text-ellipsis">
                          {subj.nama_mapel}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loadingInputGrid && (
                    <tr>
                      <td
                        colSpan={3 + (inputGrid?.subjects.length || 1)}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        Memuat data nilai murid...
                      </td>
                    </tr>
                  )}
                  {!loadingInputGrid && inputPagedStudents.map((st, idx) => {
                    const rowNumber = (inputSafePage - 1) * inputPageSize + idx + 1;
                    return (
                      <tr key={st._id} className="hover:bg-emerald-50/30">
                        <td className="px-2 py-1.5 text-center font-mono-tabular border-r border-slate-200 bg-white sticky left-0 z-10">
                          {rowNumber}
                        </td>
                        <td className="px-2.5 py-1.5 border-r border-slate-200 bg-white sticky left-10 z-10">
                          <div className="font-semibold text-slate-900 leading-tight">{st.nama}</div>
                          <div className="text-[10px] text-slate-500 font-mono-tabular">{st.nisn || st.nis || '-'}</div>
                        </td>
                        <td className="px-2 py-1.5 text-center border-r border-slate-200 whitespace-nowrap">
                          {st.kelasNama}
                        </td>
                        {(inputGrid?.subjects || []).map((subj) => {
                          const key = `${st._id}__${subj._id}`;
                          const isDirty = inputDirtyKeys.has(key);
                          const savedMeta = inputGrid?.values[st._id]?.[subj._id];
                          const srcLabel =
                            savedMeta?.source === 'excel'
                              ? 'Sumber: Upload Excel'
                              : savedMeta?.source === 'internal_mulok'
                              ? 'Sumber: Mulok Internal'
                              : savedMeta?.source === 'manual'
                              ? 'Sumber: Input Manual'
                              : 'Belum diisi';
                          return (
                            <td
                              key={subj._id}
                              className={`p-1 border-r border-slate-100 text-center ${
                                isDirty ? 'bg-amber-50' : ''
                              }`}
                            >
                              <input
                                type="text"
                                inputMode="decimal"
                                value={inputDrafts[key] ?? ''}
                                onChange={(e) => handleInputCellChange(st._id, subj._id, e.target.value)}
                                title={srcLabel}
                                placeholder="-"
                                disabled={!canEditData}
                                className={`w-14 px-1.5 py-1 text-center text-xs font-mono-tabular rounded border focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                                  isDirty
                                    ? 'border-amber-400 bg-amber-50 font-semibold text-amber-950'
                                    : savedMeta
                                    ? 'border-emerald-200 bg-white text-slate-900'
                                    : 'border-slate-200 bg-slate-50/70 text-slate-700'
                                }`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                  {!loadingInputGrid && (!inputGrid || inputFilteredStudents.length === 0) && (
                    <tr>
                      <td
                        colSpan={3 + (inputGrid?.subjects.length || 1)}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        {inputGrid
                          ? 'Tidak ada murid kelas 9 yang cocok dengan filter.'
                          : 'Klik tombol "Muat Data" untuk membuka form input nilai.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {inputGrid && inputFilteredStudents.length > 0 && (
              <TablePagination
                currentPage={inputSafePage}
                totalItems={inputFilteredStudents.length}
                pageSize={inputPageSize}
                onPageChange={setInputPage}
                onPageSizeChange={(sz) => {
                  setInputPageSize(sz);
                  setInputPage(1);
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* TAB 3: UPLOAD LEGER SEMESTER */}
      {activeTab === 'upload' && (
        <div className="space-y-4">
          {!canEditData && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900">
              Anda masuk sebagai <strong>{user.role}</strong>. Upload leger dan penarikan nilai Mulok hanya dapat dilakukan oleh Admin atau Kurikulum.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Card 1: Upload Excel Leger (Per Semester / Semua Semester) */}
            <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0c4a36]">1. Upload Leger Nilai (Excel)</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Pilih jenis format file leger. Nilai dicocokkan berdasarkan <strong>NISN / NIS / Nama Murid</strong>. Sebelum nilai disimpan, sistem akan menampilkan konfirmasi mapping kode mapel bila ada perubahan kode.
                </p>
              </div>

              {/* Pilihan Jenis Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setUploadMode('per_semester')}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    uploadMode === 'per_semester'
                      ? 'border-[#0c4a36] bg-emerald-50 ring-1 ring-[#0c4a36]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold text-[#0c4a36]">Per Semester</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    TA, Semester, Tingkat &amp; Kelas dibaca otomatis dari judul file (contoh: 2026/2027 GANJIL).
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('all_semesters')}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    uploadMode === 'all_semesters'
                      ? 'border-[#0c4a36] bg-emerald-50 ring-1 ring-[#0c4a36]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold text-[#0c4a36]">Semua Semester (Smt 1–6)</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Format gabungan Smt1 s.d. Smt6 per mapel. Kolom rerata otomatis dilewati.
                  </div>
                </button>
              </div>

              {uploadMode === 'per_semester' ? (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                  <div className="font-semibold text-slate-800">Deteksi Otomatis Aktif</div>
                  <div>
                    Sistem otomatis membaca <strong>Tahun Ajaran</strong>, <strong>Semester (Ganjil/Genap)</strong>, <strong>Tingkat</strong>, dan <strong>Label Kelas</strong> dari file Excel saat diunggah. Anda tetap dapat mengeditnya di jendela konfirmasi sebelum disimpan.
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs space-y-2">
                  <label className="block">
                    <span className="font-semibold text-[#0c4a36]">Tahun Ajaran Kelas 9 (Acuan)</span>
                    <input
                      type="text"
                      value={uploadBaseTaKelas9}
                      onChange={(e) => setUploadBaseTaKelas9(e.target.value)}
                      placeholder="Contoh: 2026/2027"
                      className="mt-1 w-full sm:w-48 px-3 py-1.5 border border-emerald-300 rounded-lg bg-white font-mono-tabular"
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {buildSemesterPreviewSlots(uploadBaseTaKelas9).map((slot) => (
                      <span
                        key={slot.label}
                        className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px] text-slate-700"
                      >
                        <strong>{slot.label}</strong>: {slot.kelas} ({slot.ta})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <label className="block text-xs">
                <span className="font-semibold text-slate-700">Filter Nama Sheet (opsional, kosongkan untuk baca semua sheet kelas)</span>
                <input
                  type="text"
                  value={uploadSheetName}
                  onChange={(e) => setUploadSheetName(e.target.value)}
                  placeholder="Contoh: 9A (kosongkan bila semua sheet)"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </label>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const qs = new URLSearchParams({
                      tahun_ajaran: uploadTa.trim() || meta?.activePeriod?.tahun_ajaran || '2025/2026',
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
                  Template Per Semester
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const baseTa = uploadBaseTaKelas9.trim() || meta?.activePeriod?.tahun_ajaran || '2026/2027';
                    const qs = new URLSearchParams({
                      base_ta_kelas_9: baseTa,
                      kelas_id: selectedKelasId,
                      kelas_label: uploadKelasLabel.trim(),
                    });
                    downloadWithAuth(
                      `/api/transkrip/leger-all-template?${qs.toString()}`,
                      `Template_Leger_6_Semester_${baseTa.replace(/[^a-zA-Z0-9_-]/g, '-')}.xlsx`
                    ).catch((err) =>
                      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template 6 semester.', true)
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Template 6 Semester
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
                        if (file) handleSelectLegerFile(file);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => legerFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadMode === 'all_semesters'
                        ? 'Upload Leger Semua Semester'
                        : 'Upload Leger Per Semester'}
                    </button>
                  </>
                )}
              </div>

              {uploadResult && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs space-y-2">
                  <div className="font-semibold text-emerald-900">{uploadResult.message}</div>
                  {uploadResult.semestersTouched && uploadResult.semestersTouched.length > 0 && (
                    <div className="text-slate-700">
                      <strong>Semester tersimpan:</strong> {uploadResult.semestersTouched.join(' · ')}
                    </div>
                  )}
                  {uploadResult.matchedSubjectLabels && uploadResult.matchedSubjectLabels.length > 0 && (
                    <div className="text-slate-700">
                      <strong>Kolom terpetakan:</strong>{' '}
                      {uploadResult.matchedSubjectLabels.map((m) => `${m.column} → ${m.namaMapel}`).join(', ')}
                    </div>
                  )}
                  {uploadResult.unmatchedColumns && uploadResult.unmatchedColumns.length > 0 && (
                    <div className="text-amber-800">
                      <strong>Kolom dilewati / tidak cocok:</strong>{' '}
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
                    disabled={subjects.length < 2}
                    onClick={openMergeModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 disabled:opacity-50"
                  >
                    <GitMerge className="w-3.5 h-3.5" />
                    Gabungkan ke Payung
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
                  placeholder="Contoh: B. Indonesia, BINDO, BTA, QURPI"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <span className="block text-[11px] text-slate-500 mt-1">
                  Tambahkan kode/nama mapel yang berubah antar tingkat (misalnya <strong>QURPI</strong> pada payung <strong>BTA</strong>) agar tergabung lurus menjadi 1 baris 6 semester.
                </span>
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

      {/* MODAL: GABUNGKAN MAPEL KE PAYUNG (6 SEMESTER) */}
      {showMergeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <form
            onSubmit={handleConfirmMergeSubjects}
            className="bg-white rounded-xl border border-emerald-200 shadow-xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#0c4a36] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitMerge className="w-4 h-4 text-emerald-200" />
                <h4 className="text-sm font-bold">Gabungkan Mapel ke 1 Payung Utama</h4>
              </div>
              <button type="button" onClick={() => setShowMergeModal(false)} aria-label="Tutup">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-900">
                Gunakan fitur ini bila ada mapel Mulok yang berganti nama antar tingkat (contoh: <strong>BTA</strong> Kelas 7, <strong>QURPI</strong> Kelas 8, <strong>BTA</strong> Kelas 9) agar menjadi <strong>1 baris lurus 6 semester</strong> di transkrip.
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Payung Mapel Tujuan (yang dipertahankan)</span>
                <select
                  value={mergeTargetId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setMergeTargetId(nextId);
                    setMergeSourceIds((prev) => prev.filter((id) => id !== nextId));
                  }}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {subjects.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.nama_mapel} ({s.kategori === 'mulok' ? 'Mulok' : 'Nasional'})
                    </option>
                  ))}
                </select>
              </label>

              <div>
                <div className="font-semibold text-slate-700 mb-1.5">
                  Pilih Mapel Sumber yang Akan Digabung ke Payung Tujuan
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-2.5 bg-slate-50/50">
                  {subjects
                    .filter((s) => s._id !== mergeTargetId)
                    .map((s) => {
                      const checked = mergeSourceIds.includes(s._id);
                      return (
                        <label
                          key={s._id}
                          className={`flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                            checked
                              ? 'border-emerald-400 bg-emerald-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setMergeSourceIds((prev) =>
                                prev.includes(s._id)
                                  ? prev.filter((x) => x !== s._id)
                                  : [...prev, s._id]
                              )
                            }
                            className="mt-0.5 rounded border-slate-300 text-[#0c4a36]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-900">{s.nama_mapel}</div>
                            <div className="text-[11px] text-slate-500">
                              {s.kategori === 'mulok' ? 'Muatan Lokal' : 'Nasional'}
                              {s.aliases?.length ? ` · Alias: ${s.aliases.join(', ')}` : ''}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Jika Ada Nilai di Semester yang Sama</span>
                <select
                  value={mergeStrategy}
                  onChange={(e) =>
                    setMergeStrategy(e.target.value as 'average' | 'keep_target' | 'prefer_source')
                  }
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="average">Rata-ratakan kedua nilai (disarankan)</option>
                  <option value="keep_target">Pertahankan nilai Payung Tujuan</option>
                  <option value="prefer_source">Utamakan nilai Mapel Sumber</option>
                </select>
              </label>

              <div className="space-y-2 pt-1">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mergeAliases}
                    onChange={(e) => setMergeAliases(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0c4a36]"
                  />
                  <span className="text-slate-700">
                    Simpan nama &amp; alias mapel sumber ke payung tujuan (agar upload leger berikutnya otomatis masuk ke payung ini)
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mergeDeleteSources}
                    onChange={(e) => setMergeDeleteSources(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0c4a36]"
                  />
                  <span className="text-slate-700">
                    Hapus baris mapel sumber setelah seluruh nilai dipindahkan
                  </span>
                </label>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMergeModal(false)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={mergingSubjects || mergeSourceIds.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
              >
                <GitMerge className="w-3.5 h-3.5" />
                {mergingSubjects ? 'Menggabungkan...' : 'Gabungkan Sekarang'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: KONFIRMASI MAPPING KODE MAPEL & DATA UPLOAD LEGER */}
      {inspectResult && pendingUploadFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl border border-emerald-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0c4a36] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Konfirmasi Mapping &amp; Data Upload Leger</h3>
                <p className="text-[11px] text-emerald-100 mt-0.5 truncate max-w-lg">
                  File: {pendingUploadFile.name} · Mode:{' '}
                  {confirmMode === 'all_semesters' ? 'Semua Semester (Smt 1–6)' : 'Per Semester'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectResult(null);
                  setPendingUploadFile(null);
                }}
                className="p-1 rounded hover:bg-white/15"
                aria-label="Tutup konfirmasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Detected Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                {confirmMode === 'per_semester' ? (
                  <>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Tahun Ajaran</span>
                      <input
                        type="text"
                        value={confirmTa}
                        onChange={(e) => setConfirmTa(e.target.value)}
                        placeholder="2026/2027"
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                      />
                      {inspectResult.detectedTahunAjaran && (
                        <span className="text-[10px] text-emerald-700">Terbaca otomatis</span>
                      )}
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Semester</span>
                      <select
                        value={confirmSemester}
                        onChange={(e) => setConfirmSemester(e.target.value as SemesterType)}
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Ganjil">Ganjil</option>
                        <option value="Genap">Genap</option>
                      </select>
                      {inspectResult.detectedSemester && (
                        <span className="text-[10px] text-emerald-700">Terbaca otomatis</span>
                      )}
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Tingkat</span>
                      <select
                        value={confirmTingkat}
                        onChange={(e) => setConfirmTingkat(Number(e.target.value))}
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value={7}>Kelas 7</option>
                        <option value={8}>Kelas 8</option>
                        <option value={9}>Kelas 9</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Label Kelas</span>
                      <input
                        type="text"
                        value={confirmKelasLabel}
                        onChange={(e) => setConfirmKelasLabel(e.target.value)}
                        placeholder="9 B"
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    </label>
                  </>
                ) : (
                  <div className="sm:col-span-4 space-y-2">
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="block">
                        <span className="font-semibold text-slate-700">TA Kelas 9 (Acuan)</span>
                        <input
                          type="text"
                          value={confirmBaseTaKelas9}
                          onChange={(e) => setConfirmBaseTaKelas9(e.target.value)}
                          placeholder="2026/2027"
                          className="mt-1 w-40 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                        />
                      </label>
                      <label className="block">
                        <span className="font-semibold text-slate-700">Label Kelas</span>
                        <input
                          type="text"
                          value={confirmKelasLabel}
                          onChange={(e) => setConfirmKelasLabel(e.target.value)}
                          placeholder="9 A"
                          className="mt-1 w-32 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      </label>
                      <div className="text-[11px] text-slate-600 pb-1.5">
                        Semester berisi nilai:{' '}
                        <strong className="text-[#0c4a36]">
                          {inspectResult.detectedSemestersPresent.length > 0
                            ? inspectResult.detectedSemestersPresent.map((s) => `Smt${s}`).join(', ')
                            : 'Tidak terdeteksi'}
                        </strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {buildSemesterPreviewSlots(confirmBaseTaKelas9).map((slot) => (
                        <span
                          key={slot.label}
                          className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-700"
                        >
                          <strong>{slot.label}</strong>: {slot.kelas} ({slot.ta})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Ringkasan Murid */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200">
                <div className="text-emerald-900">
                  <strong>{inspectResult.matchedStudents}</strong> dari <strong>{inspectResult.totalRows}</strong> baris murid cocok dengan database · Sheet: {inspectResult.sheetNamesProcessed.join(', ')}
                </div>
                {inspectResult.unmatchedStudentSamples.length > 0 && (
                  <div className="text-[11px] text-amber-800">
                    Tidak cocok: {inspectResult.unmatchedStudentSamples.slice(0, 3).join(', ')}
                    {inspectResult.unmatchedStudentSamples.length > 3 ? '…' : ''}
                  </div>
                )}
              </div>

              {/* Peringatan kode belum cocok */}
              {inspectResult.columns.some((c) => !columnMapDraft[c.rawLabel]) && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <div>
                    <strong>Konfirmasi Mapping Diperlukan!</strong> Terdapat kode/nama mata pelajaran yang belum dikenali (ditandai kuning). Pilih mata pelajaran transkrip tujuan untuk setiap kode tersebut atau pilih <em>Lewati / Jangan Import</em> sebelum menyimpan.
                  </div>
                </div>
              )}

              {/* Info jika beberapa kolom Excel diarahkan ke 1 payung mapel yang sama */}
              {(() => {
                const grouped = new Map<string, string[]>();
                for (const col of inspectResult.columns) {
                  const target = columnMapDraft[col.rawLabel];
                  if (!target || target === '__SKIP__') continue;
                  if (!grouped.has(target)) grouped.set(target, []);
                  grouped.get(target)!.push(col.rawLabel);
                }
                const sharedGroups = Array.from(grouped.entries()).filter(([, cols]) => cols.length > 1);
                if (sharedGroups.length === 0) return null;
                return (
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-900">
                    <GitMerge className="w-4 h-4 shrink-0 mt-0.5 text-sky-700" />
                    <div>
                      <strong>Penggabungan ke Payung Aktif:</strong> Beberapa kolom Excel diarahkan ke mapel yang sama (jika terisi pada semester yang sama, nilainya otomatis <strong>dirata-ratakan</strong>):{' '}
                      {sharedGroups
                        .map(([targetId, cols]) => {
                          const targetName =
                            inspectResult.subjects.find((s) => s._id === targetId)?.nama_mapel || 'Payung';
                          return `${cols.join(' + ')} → ${targetName}`;
                        })
                        .join('; ')}
                      .
                    </div>
                  </div>
                );
              })()}

              {/* Tabel Mapping Kolom */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2">Kode / Nama Kolom di Excel</th>
                      <th className="px-3 py-2 w-32 text-center">Status Deteksi</th>
                      <th className="px-3 py-2">Masuk ke Mata Pelajaran Transkrip</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {inspectResult.columns.map((col) => {
                      const val = columnMapDraft[col.rawLabel] || '';
                      const isUnassigned = !val;
                      const isSkipped = val === '__SKIP__';
                      return (
                        <tr
                          key={col.rawLabel}
                          className={
                            isUnassigned
                              ? 'bg-amber-50/90'
                              : isSkipped
                              ? 'bg-slate-50 text-slate-500'
                              : 'bg-white'
                          }
                        >
                          <td className="px-3 py-2 font-mono-tabular font-semibold text-slate-900">
                            {col.rawLabel}
                            {col.semestersFound && col.semestersFound.length > 0 && (
                              <div className="text-[10px] font-sans font-normal text-slate-500">
                                Kolom: {col.semestersFound.map((s) => `Smt${s}`).join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {isUnassigned ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                Perlu Mapping
                              </span>
                            ) : isSkipped ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-semibold">
                                Dilewati
                              </span>
                            ) : col.matchType === 'exact' && val === col.matchedSubjectId ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                Cocok
                              </span>
                            ) : col.matchType === 'alias' && val === col.matchedSubjectId ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                Alias
                              </span>
                            ) : col.matchType === 'partial' && val === col.matchedSubjectId ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold">
                                Mirip
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                Dikonfirmasi
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={val}
                              onChange={(e) =>
                                setColumnMapDraft((prev) => ({
                                  ...prev,
                                  [col.rawLabel]: e.target.value,
                                }))
                              }
                              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white ${
                                isUnassigned
                                  ? 'border-amber-400 ring-1 ring-amber-300'
                                  : 'border-slate-300'
                              }`}
                            >
                              <option value="">— Pilih Mata Pelajaran Tujuan —</option>
                              {inspectResult.subjects.map((subj) => (
                                <option key={subj._id} value={subj._id}>
                                  {subj.nama_mapel} ({subj.kategori === 'mulok' ? 'Mulok' : 'Nasional'})
                                </option>
                              ))}
                              <option value="__SKIP__">— Lewati / Jangan Import —</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={saveAliases}
                  onChange={(e) => setSaveAliases(e.target.checked)}
                  className="rounded border-slate-300 text-[#0c4a36]"
                />
                <span className="text-slate-700 font-medium">
                  Simpan kode mapel yang dikonfirmasi sebagai alias otomatis untuk upload berikutnya
                </span>
              </label>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setInspectResult(null);
                  setPendingUploadFile(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={inspectResult.columns.some((c) => !columnMapDraft[c.rawLabel])}
                onClick={handleConfirmUploadLeger}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Konfirmasi &amp; Simpan Nilai
              </button>
            </div>
          </div>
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
                onClick={() => handleDownloadPdf(previewStudentId || undefined, previewLayout)}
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
