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
} from '../../api';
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
} from '../../types';
import { askConfirm, hideLoading, reportError, reportSuccess, showLoading } from '../../utils/notify';
import { hasRoleClient } from '../../utils/terbilang';
import { TablePagination } from '../TablePagination';
import {
  TRANSKRIP_FOCUS_STUDENT_KEY,
  fmtId,
  getSourceIdList,
  type TranskripPageProps,
} from './helpers';

export interface TranskripInput6SemSlot {
  slot: number;
  index: number;
  tingkat: number;
  semester: SemesterType;
  label: string;
  fullLabel: string;
  defaultTa: string;
}

export interface TranskripInput6SemCell {
  nilai: number;
  source: string;
  tahun_ajaran: string;
  semester: SemesterType;
  tingkat: number;
}

export interface TranskripInput6SemGrid {
  base_ta_kelas_9: string;
  kelas_id: string;
  expectedSemesterCount: number;
  subjects: Array<{ _id: string; nama_mapel: string; kategori: string; urutan: number }>;
  slots: TranskripInput6SemSlot[];
  students: Array<{
    _id: string;
    nisn: string;
    nis: string;
    nama: string;
    kelas_id: string;
    kelasNama: string;
    filledSemesterCount: number;
    isSemMismatch: boolean;
  }>;
  values: Record<string, Record<string, Array<TranskripInput6SemCell | null>>>;
}

export function useTranskripController({ user, activeTab, onNotify, onNavigate }: TranskripPageProps) {
  const isAdminOrKurikulum = hasRoleClient(user, 'admin', 'kurikulum');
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

  // Manual Grade Input 6-semester Excel-like state
  const [inputKelasId, setInputKelasId] = useState<string>('ALL');
  const [inputBaseTa, setInputBaseTa] = useState<string>('');
  const [inputSearch, setInputSearch] = useState<string>('');
  const [inputOnlyMismatch, setInputOnlyMismatch] = useState<boolean>(false);
  const [inputFocusStudentId, setInputFocusStudentId] = useState<string>('');
  const [inputPage, setInputPage] = useState<number>(1);
  const [inputPageSize, setInputPageSize] = useState<number>(25);
  const [inputGrid, setInputGrid] = useState<TranskripInput6SemGrid | null>(null);
  const [inputDrafts, setInputDrafts] = useState<Record<string, string>>({});
  const [inputOriginalDrafts, setInputOriginalDrafts] = useState<Record<string, string>>({});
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
        setInputBaseTa((prev) => prev || m.activePeriod!.tahun_ajaran);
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
    async (opts?: { kelasId?: string; baseTa?: string }) => {
      const targetKelas = opts?.kelasId ?? inputKelasId;
      const targetBaseTa = (opts?.baseTa ?? inputBaseTa).trim();
      setLoadingInputGrid(true);
      try {
        const qs = new URLSearchParams({
          kelas_id: targetKelas || 'ALL',
        });
        if (targetBaseTa) qs.set('base_ta_kelas_9', targetBaseTa);
        const data = await apiRequest<TranskripInput6SemGrid>(
          `/api/transkrip/grades-grid-6sem?${qs.toString()}`
        );
        setInputGrid(data);
        if (!targetBaseTa && data.base_ta_kelas_9) {
          setInputBaseTa(data.base_ta_kelas_9);
        }
        const drafts: Record<string, string> = {};
        for (const st of data.students) {
          const rowMap = data.values[st._id] || {};
          for (const subj of data.subjects) {
            const slotArr = rowMap[subj._id];
            if (!Array.isArray(slotArr)) continue;
            for (let idx = 0; idx < 6; idx++) {
              const cell = slotArr[idx];
              if (cell && typeof cell.nilai === 'number') {
                const formatted = Number.isInteger(cell.nilai)
                  ? String(cell.nilai)
                  : String(cell.nilai).replace('.', ',');
                drafts[`${st._id}__${subj._id}__${idx + 1}`] = formatted;
              }
            }
          }
        }
        setInputDrafts(drafts);
        setInputOriginalDrafts(drafts);
        setInputDirtyKeys(new Set());
        setInputPage(1);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat form input nilai 6 semester.', true);
      } finally {
        setLoadingInputGrid(false);
      }
    },
    [inputKelasId, inputBaseTa, onNotify]
  );

  const openInputForStudent = useCallback(
    (studentId: string, nama: string, kelasId?: string) => {
      try {
        window.sessionStorage.setItem(
          TRANSKRIP_FOCUS_STUDENT_KEY,
          JSON.stringify({ id: studentId, nama, kelasId: kelasId || 'ALL' })
        );
      } catch {
        // ignore
      }
      if (onNavigate) {
        onNavigate('transkrip-input');
      }
    },
    [onNavigate]
  );

  const didConsumeFocusRef = useRef(false);
  useEffect(() => {
    if (activeTab !== 'input') {
      didConsumeFocusRef.current = false;
      return;
    }
    if (didConsumeFocusRef.current) return;
    didConsumeFocusRef.current = true;
    try {
      const raw = window.sessionStorage.getItem(TRANSKRIP_FOCUS_STUDENT_KEY);
      if (raw) {
        window.sessionStorage.removeItem(TRANSKRIP_FOCUS_STUDENT_KEY);
        const parsed = JSON.parse(raw) as { id?: string; nama?: string; kelasId?: string };
        const nextKelas = parsed.kelasId || 'ALL';
        setInputKelasId(nextKelas);
        setInputSearch(parsed.nama || '');
        setInputFocusStudentId(parsed.id || '');
        setInputOnlyMismatch(false);
        setInputPage(1);
        void loadInputGrid({ kelasId: nextKelas });
        return;
      }
    } catch {
      // ignore
    }
    if (!inputGrid && !loadingInputGrid) {
      void loadInputGrid();
    }
  }, [activeTab, inputGrid, loadingInputGrid, loadInputGrid]);

  const inputMismatchCount = useMemo(
    () => (inputGrid?.students || []).filter((st) => st.isSemMismatch).length,
    [inputGrid]
  );

  const inputFilteredStudents = useMemo(() => {
    let list = inputGrid?.students || [];
    if (inputOnlyMismatch) {
      list = list.filter((st) => st.isSemMismatch);
    }
    const q = inputSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (st) =>
        st.nama.toLowerCase().includes(q) ||
        st.nisn.toLowerCase().includes(q) ||
        st.nis.toLowerCase().includes(q) ||
        st.kelasNama.toLowerCase().includes(q)
    );
  }, [inputGrid, inputSearch, inputOnlyMismatch]);

  const inputTotalPages = Math.max(1, Math.ceil(inputFilteredStudents.length / inputPageSize));
  const inputSafePage = Math.min(inputPage, inputTotalPages);
  const inputPagedStudents = useMemo(
    () => inputFilteredStudents.slice((inputSafePage - 1) * inputPageSize, inputSafePage * inputPageSize),
    [inputFilteredStudents, inputSafePage, inputPageSize]
  );

  const handleInputCellChange = (studentId: string, subjectId: string, slot: number, val: string) => {
    const key = `${studentId}__${subjectId}__${slot}`;
    setInputDrafts((prev) => ({ ...prev, [key]: val }));
    const orig = inputOriginalDrafts[key] ?? '';
    const isChanged = val.trim().replace('.', ',') !== orig.trim().replace('.', ',');
    setInputDirtyKeys((prev) => {
      const next = new Set(prev);
      if (isChanged) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
  };

  const handleSaveInputGrades = async () => {
    if (!inputGrid) return;
    if (inputDirtyKeys.size === 0) {
      onNotify('Belum ada perubahan nilai untuk disimpan.');
      return;
    }

    const entries: Array<{
      student_id: string;
      transkrip_subject_id: string;
      slot: number;
      nilai: number | null;
    }> = [];
    const belowTenItems: string[] = [];
    for (const key of Array.from(inputDirtyKeys)) {
      const [student_id, transkrip_subject_id, slotStr] = key.split('__');
      const slot = Number(slotStr);
      const raw = String(inputDrafts[key] ?? '').trim();
      if (!raw) {
        entries.push({ student_id, transkrip_subject_id, slot, nilai: null });
        continue;
      }
      const num = Number(raw.replace(',', '.'));
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        const stName = inputGrid.students.find((s) => s._id === student_id)?.nama || 'Murid';
        const subName = inputGrid.subjects.find((s) => s._id === transkrip_subject_id)?.nama_mapel || 'Mapel';
        onNotify(`Nilai tidak valid pada ${stName} (${subName} S${slot}): "${raw}". Gunakan angka 10–100 (maks. 100).`, true);
        return;
      }
      if (num < 10) {
        const stName = inputGrid.students.find((s) => s._id === student_id)?.nama || 'Murid';
        const subName = inputGrid.subjects.find((s) => s._id === transkrip_subject_id)?.nama_mapel || 'Mapel';
        belowTenItems.push(`${stName} (${subName} S${slot}): ${num}`);
      }
      entries.push({ student_id, transkrip_subject_id, slot, nilai: Math.round(num * 100) / 100 });
    }

    if (belowTenItems.length > 0) {
      const sample = belowTenItems.slice(0, 5).join(', ');
      const extra = belowTenItems.length > 5 ? ` dan ${belowTenItems.length - 5} lainnya` : '';
      const confirmed = await askConfirm({
        title: 'Peringatan Nilai di Bawah 10',
        message: `Ditemukan ${belowTenItems.length} nilai di bawah 10 (${sample}${extra}). Pastikan bukan salah ketik. Tetap lanjutkan menyimpan?`,
        okLabel: 'Ya, Tetap Simpan',
      });
      if (!confirmed) return;
    }

    setSavingInputGrid(true);
    showLoading('Menyimpan nilai transkrip 6 semester...');
    try {
      const res = await apiRequest<{ message: string }>('/api/transkrip/grades-bulk-6sem', {
        method: 'POST',
        body: JSON.stringify({
          base_ta_kelas_9: inputBaseTa.trim() || inputGrid.base_ta_kelas_9,
          entries,
        }),
      });
      await reportSuccess('Berhasil', res.message);
      await loadInputGrid({
        kelasId: inputKelasId,
        baseTa: inputBaseTa.trim() || inputGrid.base_ta_kelas_9,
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

  return {
    activeTab,
    batches,
    buildSemesterPreviewSlots,
    canEditData,
    columnMapDraft,
    confirmBaseTaKelas9,
    confirmKelasLabel,
    confirmMode,
    confirmSemester,
    confirmTa,
    confirmTingkat,
    currentPage,
    detailStudent,
    detailStudentId,
    editingSubject,
    exportingBulk,
    exportingRecapExcel,
    filteredStudents,
    handleAddDefaultSubjects,
    handleBrowserPrint,
    handleConfirmMergeSubjects,
    handleConfirmUploadLeger,
    handleDeleteBatch,
    handleDeleteSubject,
    handleDownloadPdf,
    handleDownloadZip,
    handleExportRecapExcel,
    handleImportIjazah,
    handleInputCellChange,
    handlePreview,
    handlePullMulok,
    handleSaveDefaultMargins,
    handleSaveInputGrades,
    handleSaveSettings,
    handleSaveStudentIjazah,
    handleSaveSubject,
    handleSelectLegerFile,
    ijazahDrafts,
    ijazahFileInputRef,
    inputBaseTa,
    inputDirtyKeys,
    inputDrafts,
    inputFilteredStudents,
    inputFocusStudentId,
    inputGrid,
    inputKelasId,
    inputMismatchCount,
    inputOnlyMismatch,
    inputPage,
    inputPageSize,
    inputPagedStudents,
    inputSafePage,
    inputSearch,
    inputTotalPages,
    inspectResult,
    isAdminOrKurikulum,
    isCetakView,
    kelas9List,
    legerFileInputRef,
    loadBatches,
    loadInputGrid,
    loadMeta,
    loadRecap,
    loadSubjects,
    loadingInputGrid,
    loadingRecap,
    margins,
    mergeAliases,
    mergeDeleteSources,
    mergeSourceIds,
    mergeStrategy,
    mergeTargetId,
    mergingSubjects,
    meta,
    onNotify,
    openAddSubject,
    openEditSubject,
    openInputForStudent,
    openMergeModal,
    pageSize,
    pagedStudents,
    pendingUploadFile,
    previewFrameRef,
    previewHtml,
    previewLayout,
    previewStudentId,
    previewTitle,
    printLayout,
    pullKelasId,
    pullPeriodId,
    pullSemester,
    pullTa,
    pullTingkat,
    recap,
    recapViewMode,
    safePage,
    saveAliases,
    savingInputGrid,
    savingMargins,
    searchTerm,
    selectedKelasId,
    setBatches,
    setColumnMapDraft,
    setConfirmBaseTaKelas9,
    setConfirmKelasLabel,
    setConfirmMode,
    setConfirmSemester,
    setConfirmTa,
    setConfirmTingkat,
    setCurrentPage,
    setDetailStudentId,
    setEditingSubject,
    setExportingBulk,
    setExportingRecapExcel,
    setIjazahDrafts,
    setInputBaseTa,
    setInputDirtyKeys,
    setInputDrafts,
    setInputFocusStudentId,
    setInputGrid,
    setInputKelasId,
    setInputOnlyMismatch,
    setInputPage,
    setInputPageSize,
    setInputSearch,
    setInspectResult,
    setLoadingInputGrid,
    setLoadingRecap,
    setMargins,
    setMergeAliases,
    setMergeDeleteSources,
    setMergeSourceIds,
    setMergeStrategy,
    setMergeTargetId,
    setMergingSubjects,
    setMeta,
    setPageSize,
    setPendingUploadFile,
    setPreviewHtml,
    setPreviewLayout,
    setPreviewStudentId,
    setPreviewTitle,
    setPullKelasId,
    setPullPeriodId,
    setPullSemester,
    setPullTa,
    setPullTingkat,
    setRecap,
    setRecapViewMode,
    setSaveAliases,
    setSavingInputGrid,
    setSavingMargins,
    setSearchTerm,
    setSelectedKelasId,
    setSettingsForm,
    setShowMergeModal,
    setShowSubjectModal,
    setSubjectForm,
    setSubjects,
    setUploadBaseTaKelas9,
    setUploadKelasLabel,
    setUploadMode,
    setUploadResult,
    setUploadSemester,
    setUploadSheetName,
    setUploadTa,
    setUploadTingkat,
    settingsForm,
    showMergeModal,
    showSubjectModal,
    subjectForm,
    subjects,
    toggleSourceMulok,
    totalPages,
    uploadBaseTaKelas9,
    uploadKelasLabel,
    uploadMode,
    uploadResult,
    uploadSemester,
    uploadSheetName,
    uploadTa,
    uploadTingkat,
    user,
  };
}

export type TranskripController = ReturnType<typeof useTranskripController>;
