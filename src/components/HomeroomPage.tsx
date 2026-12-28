import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Save,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedPdf, downloadWithAuth, postDownloadWithAuth, uploadWithAuth } from '../api';
import {
  AttendanceRecord,
  AuthUser,
  ClassRecord,
  EkskulMaster,
  ExtracurricularRecord,
  GradeFormat,
  GradeRecord,
  HomeroomNoteRecord,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
  SubjectRecord,
} from '../types';
import { TablePagination } from './TablePagination';
import { filterActiveSubMapelForTingkatClient, roundUpScoreClient } from '../utils/terbilang';

interface HomeroomPageProps {
  mode: 'kehadiran' | 'ekskul' | 'catatan' | 'recap';
  user: AuthUser;
  onNotify: (msg: string, isError?: boolean) => void;
}

type EkskulSlot = { nama_ekskul: string; nilai: 'A' | 'B' | 'C' | 'D' };

interface ParsedEraporState {
  fileName: string;
  sheetName: string;
  detectedClass?: string;
  matchedCount: number;
  totalRows: number;
  nationalSubjects: string[];
  scoresByStudent: Record<string, Record<string, number | null>>;
}

interface LegerSubjectColumn {
  key: string;
  subjectId: string;
  subSubjectId?: string;
  label: string;
  shortTitle: string;
  parentLabel?: string;
  kkm: number;
  formatNilai: GradeFormat;
  isSubMapel: boolean;
}

interface ComputedLegerRow {
  no: number;
  studentId: string;
  nis: string;
  nisn: string;
  nama: string;
  mulokValues: Record<string, string | number>;
  nasionalValues: Record<string, string | number>;
  rataMulok: number | null;
  rataNasional: number | null;
  jumlah: number;
  rataRata: number | null;
  rank: number;
}

function makeEmptySlots(): EkskulSlot[] {
  return [
    { nama_ekskul: '', nilai: 'B' },
    { nama_ekskul: '', nilai: 'B' },
    { nama_ekskul: '', nilai: 'B' },
  ];
}

export const HomeroomPage: React.FC<HomeroomPageProps> = ({ mode, user, onNotify }) => {
  const [activePeriod, setActivePeriod] = useState<PeriodRecord | null>(null);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [ekskulMaster, setEkskulMaster] = useState<EkskulMaster[]>([]);
  const [ekskulInputBy, setEkskulInputBy] = useState<'walikelas' | 'pembina'>('walikelas');

  const [selectedClassId, setSelectedClassId] = useState('');

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [assignedSubjectIds, setAssignedSubjectIds] = useState<string[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [attForm, setAttForm] = useState<Record<string, { sakit: number; izin: number; tanpa_keterangan: number }>>({});
  const [noteForm, setNoteForm] = useState<Record<string, string>>({});
  const [ekskulSlots, setEkskulSlots] = useState<Record<string, EkskulSlot[]>>({});

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Leger Nilai controls
  const [legerMode, setLegerMode] = useState<'mulok' | 'gabungan'>('mulok');
  const [sortBy, setSortBy] = useState<'nama' | 'jumlah'>('nama');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [mulokWeightPct, setMulokWeightPct] = useState<number>(50);
  const [eraporData, setEraporData] = useState<ParsedEraporState | null>(null);
  const [parsingErapor, setParsingErapor] = useState(false);
  const [exportingLeger, setExportingLeger] = useState<'excel' | 'pdf' | null>(null);

  const [noteSuggestions, setNoteSuggestions] = useState<Record<string, string>>({});
  const [loadingBulkAi, setLoadingBulkAi] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const attExcelInputRef = useRef<HTMLInputElement | null>(null);
  const ekskulExcelInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPeriodId = activePeriod?._id || '';
  const isAsasActive = activePeriod?.type === 'ASAS';

  useEffect(() => {
    Promise.all([
      apiRequest<PeriodRecord[]>('/api/periods'),
      apiRequest<ClassRecord[]>('/api/classes'),
      apiRequest<EkskulMaster[]>('/api/ekskul-list'),
      apiRequest<SchoolSetting>('/api/settings'),
    ]).then(([pList, cList, exList, s]) => {
      const active = pList.find((p) => p.is_active) || pList[0] || null;
      setActivePeriod(active);
      setClasses(cList);
      setEkskulMaster(exList);
      setEkskulInputBy(s.ekskul_input_by || 'walikelas');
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

  const loadHomeroomData = () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setLoading(true);
    setNoteSuggestions({});
    setEraporData(null);
    setCurrentPage(1);
    apiRequest<{
      students: StudentRecord[];
      subjects: SubjectRecord[];
      grades: GradeRecord[];
      attendances: AttendanceRecord[];
      extracurriculars: ExtracurricularRecord[];
      notes: HomeroomNoteRecord[];
      assignedSubjectIds?: string[];
    }>(
      `/api/homeroom/data?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
        selectedClassId
      )}`
    )
      .then((res) => {
        setStudents(res.students);
        setSubjects(res.subjects);
        setGrades(res.grades);
        setAssignedSubjectIds(res.assignedSubjectIds || []);

        const nextAtt: Record<string, { sakit: number; izin: number; tanpa_keterangan: number }> = {};
        const nextNotes: Record<string, string> = {};
        const nextSlots: Record<string, EkskulSlot[]> = {};

        for (const st of res.students) {
          const att = res.attendances.find((a) => String(a.student_id) === String(st._id));
          nextAtt[st._id] = {
            sakit: att?.sakit ?? 0,
            izin: att?.izin ?? 0,
            tanpa_keterangan: att?.tanpa_keterangan ?? 0,
          };
          const note = res.notes.find((n) => String(n.student_id) === String(st._id));
          nextNotes[st._id] = note?.catatan ?? '';

          const stEkskuls = res.extracurriculars
            .filter((ex) => String(ex.student_id) === String(st._id))
            .slice(0, 3);
          const slots = makeEmptySlots();
          stEkskuls.forEach((ex, i) => {
            const normNilai = (['A', 'B', 'C', 'D'].includes(String(ex.nilai).toUpperCase())
              ? String(ex.nilai).toUpperCase()
              : 'B') as 'A' | 'B' | 'C' | 'D';
            slots[i] = {
              nama_ekskul: ex.nama_ekskul || '',
              nilai: normNilai,
            };
          });
          nextSlots[st._id] = slots;
        }
        setAttForm(nextAtt);
        setNoteForm(nextNotes);
        setEkskulSlots(nextSlots);
      })
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal memuat data perwalian.', true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadHomeroomData();
  }, [selectedPeriodId, selectedClassId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [mode]);

  const canEditEkskul =
    ekskulInputBy === 'walikelas' || user.role === 'admin' || user.role === 'kurikulum';

  // Filter mapel untuk Leger sesuai penugasan kelas + nilai yang terisi + jenis periode (ASAS -> Mulok saja)
  const legerSubjects = useMemo(() => {
    const assignedSet = new Set(assignedSubjectIds);
    const gradedSubjectIds = new Set(grades.map((g) => String(g.subject_id)));
    return subjects.filter((sub) => {
      if (isAsasActive && !(sub.is_mulok || sub.kelompok === 'Mulok')) {
        return false;
      }
      if (assignedSet.size > 0) {
        return assignedSet.has(String(sub._id)) || gradedSubjectIds.has(String(sub._id));
      }
      return true;
    });
  }, [subjects, assignedSubjectIds, grades, isAsasActive]);

  const selectedClassTingkat = useMemo(() => {
    const cls = classes.find((c) => String(c._id) === String(selectedClassId));
    return cls?.tingkat ?? null;
  }, [classes, selectedClassId]);

  // Ekspansi setiap sub-mapel menjadi kolom tersendiri agar Leger menghitung submapel langsung (bukan rata-rata submapel)
  const legerColumns: LegerSubjectColumn[] = useMemo(() => {
    const cols: LegerSubjectColumn[] = [];
    for (const sub of legerSubjects) {
      const parentShort = sub.kode_mapel || sub.nama_mapel;
      const activeSubMapel = filterActiveSubMapelForTingkatClient(sub.sub_mapel, selectedClassTingkat);
      if (activeSubMapel.length > 0) {
        for (const sm of activeSubMapel) {
          const smId = String(sm._id || '');
          cols.push({
            key: `${sub._id}::${smId || sm.nama_sub}`,
            subjectId: sub._id,
            subSubjectId: smId || undefined,
            label: `${parentShort} - ${sm.nama_sub}`,
            shortTitle: sm.nama_sub,
            parentLabel: parentShort,
            kkm: Number(sm.kkm ?? sub.kkm),
            formatNilai: sm.format_nilai || sub.format_nilai,
            isSubMapel: true,
          });
        }
      } else {
        cols.push({
          key: sub._id,
          subjectId: sub._id,
          label: parentShort,
          shortTitle: sub.kode_mapel || sub.nama_mapel.slice(0, 12),
          kkm: Number(sub.kkm),
          formatNilai: sub.format_nilai,
          isSubMapel: false,
        });
      }
    }
    return cols;
  }, [legerSubjects, selectedClassTingkat]);

  const effectiveLegerMode: 'mulok' | 'sts' | 'gabungan' = isAsasActive
    ? legerMode
    : 'sts';
  const nasionalWeightPct = Math.max(0, Math.min(100, 100 - mulokWeightPct));
  const isGabunganReady =
    effectiveLegerMode === 'gabungan' && Boolean(eraporData && eraporData.nationalSubjects.length > 0);

  // Hitung seluruh baris Leger (Jumlah, Rata-rata, Rank, dan Sort) langsung dari tiap mapel / submapel
  const computedLegerRows: ComputedLegerRow[] = useMemo(() => {
    const rawRows = students.map((st) => {
      const mulokValues: Record<string, string | number> = {};
      let mulokSum = 0;
      let mulokNumericCount = 0;

      for (const col of legerColumns) {
        let gradeRec: GradeRecord | undefined;
        if (col.isSubMapel) {
          gradeRec = grades.find(
            (g) =>
              String(g.student_id) === String(st._id) &&
              String(g.subject_id) === String(col.subjectId) &&
              String(g.sub_subject_id || '') === String(col.subSubjectId || '')
          );
        } else {
          gradeRec =
            grades.find(
              (g) =>
                String(g.student_id) === String(st._id) &&
                String(g.subject_id) === String(col.subjectId) &&
                !g.sub_subject_id
            ) ||
            grades.find(
              (g) =>
                String(g.student_id) === String(st._id) &&
                String(g.subject_id) === String(col.subjectId)
            );
        }

        let display: string | number = '-';
        if (gradeRec) {
          if (col.formatNilai === 'angka') {
            if (gradeRec.nilai_angka !== null && gradeRec.nilai_angka !== undefined) {
              const val = roundUpScoreClient(Number(gradeRec.nilai_angka));
              display = val;
              mulokSum += val;
              mulokNumericCount += 1;
            }
          } else {
            display = gradeRec.nilai_huruf || '-';
          }
        }
        mulokValues[col.key] = display;
      }

      const exactRataMulok = mulokNumericCount > 0 ? mulokSum / mulokNumericCount : null;
      const rataMulok = exactRataMulok !== null ? roundUpScoreClient(exactRataMulok) : null;

      const nasionalValues: Record<string, string | number> = {};
      let nasSum = 0;
      let nasNumericCount = 0;
      if (isGabunganReady && eraporData) {
        const studentNas = eraporData.scoresByStudent[st._id] || {};
        for (const subjLabel of eraporData.nationalSubjects) {
          const val = studentNas[subjLabel];
          if (val !== null && val !== undefined && !Number.isNaN(Number(val))) {
            const num = roundUpScoreClient(Number(val));
            nasionalValues[subjLabel] = num;
            nasSum += num;
            nasNumericCount += 1;
          } else {
            nasionalValues[subjLabel] = '-';
          }
        }
      }
      const exactRataNasional = nasNumericCount > 0 ? nasSum / nasNumericCount : null;
      const rataNasional = exactRataNasional !== null ? roundUpScoreClient(exactRataNasional) : null;

      let jumlah = roundUpScoreClient(mulokSum);
      let rataRata = rataMulok;

      if (isGabunganReady) {
        jumlah = roundUpScoreClient(mulokSum + nasSum);
        if (exactRataMulok !== null && exactRataNasional !== null) {
          rataRata = roundUpScoreClient(
            (exactRataMulok * mulokWeightPct) / 100 + (exactRataNasional * nasionalWeightPct) / 100
          );
        } else if (rataMulok !== null) {
          rataRata = rataMulok;
        } else if (rataNasional !== null) {
          rataRata = rataNasional;
        } else {
          rataRata = null;
        }
      }

      return {
        no: 0,
        studentId: st._id,
        nis: (st.nis || '').trim() || '-',
        nisn: (st.nisn || '').trim() || '-',
        nama: st.nama,
        mulokValues,
        nasionalValues,
        rataMulok,
        rataNasional,
        jumlah,
        rataRata,
        rank: 0,
      };
    });

    // Hitung Rank berdasarkan Jumlah nilai tertinggi untuk semua mode (STS, Mulok, maupun Gabungan)
    const rankSorted = [...rawRows].sort((a, b) => {
      if (b.jumlah !== a.jumlah) return b.jumlah - a.jumlah;
      return a.nama.localeCompare(b.nama, 'id');
    });

    let lastScore: number | null = null;
    let currentRank = 0;
    const rankMap = new Map<string, number>();
    rankSorted.forEach((item, idx) => {
      const score = item.jumlah;
      if (lastScore === null || score !== lastScore) {
        currentRank = idx + 1;
        lastScore = score;
      }
      rankMap.set(item.studentId, currentRank);
    });

    const withRank = rawRows.map((r) => ({ ...r, rank: rankMap.get(r.studentId) || 1 }));

    // Terapkan pengurutan pilihan pengguna
    withRank.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'nama') {
        cmp = a.nama.localeCompare(b.nama, 'id');
      } else {
        cmp = a.jumlah - b.jumlah;
        if (cmp === 0) cmp = a.nama.localeCompare(b.nama, 'id');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return withRank.map((r, idx) => ({ ...r, no: idx + 1 }));
  }, [
    students,
    legerColumns,
    grades,
    isGabunganReady,
    eraporData,
    mulokWeightPct,
    nasionalWeightPct,
    sortBy,
    sortDir,
  ]);

  const loadSavedEraporLeger = async (showToast = false) => {
    if (!selectedPeriodId || !selectedClassId) return;
    setParsingErapor(true);
    try {
      const res = await apiRequest<ParsedEraporState & { hasData: boolean }>(
        `/api/leger/saved-erapor?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
          selectedClassId
        )}`
      );
      if (res.hasData) {
        setEraporData(res);
        if (showToast) {
          onNotify(
            `Nilai eRapor resmi berhasil dimuat (${res.matchedCount}/${res.totalRows} murid, ${res.nationalSubjects.length} mapel).`
          );
        }
      } else {
        setEraporData(null);
        if (showToast) {
          onNotify(
            'Belum ada nilai eRapor resmi tersimpan untuk kelas dan semester aktif ini. Unggah dulu di menu Leger & Rekap Semester.',
            true
          );
        }
      }
    } catch (err) {
      setEraporData(null);
      if (showToast) {
        onNotify(err instanceof Error ? err.message : 'Gagal mengambil nilai eRapor resmi tersimpan.', true);
      }
    } finally {
      setParsingErapor(false);
    }
  };

  useEffect(() => {
    if (mode === 'recap' && isAsasActive && selectedPeriodId && selectedClassId) {
      loadSavedEraporLeger(false);
    }
  }, [mode, isAsasActive, selectedPeriodId, selectedClassId]);

  const buildLegerPayload = () => {
    const sortLabel = `${sortBy === 'nama' ? 'Abjad Nama' : 'Jumlah Nilai'} (${
      sortDir === 'asc' ? 'Ascending' : 'Descending'
    })`;
    return {
      period_id: selectedPeriodId,
      kelas_id: selectedClassId,
      mode: effectiveLegerMode,
      mulokWeightPct,
      nasionalWeightPct,
      mulokColumns: legerColumns.map((col) => ({
        key: col.key,
        label: col.label,
        ...(col.isSubMapel ? {} : { kkm: col.kkm }),
      })),
      nasionalColumns: isGabunganReady && eraporData
        ? eraporData.nationalSubjects.map((label) => ({ key: label, label }))
        : [],
      rows: computedLegerRows,
      sortLabel,
    };
  };

  const handleExportLegerExcel = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    if (effectiveLegerMode === 'gabungan' && !isGabunganReady) {
      onNotify('Belum ada nilai eRapor resmi tersimpan untuk kelas dan semester aktif ini. Silakan unggah terlebih dahulu di menu Leger & Rekap Semester.', true);
      return;
    }
    setExportingLeger('excel');
    try {
      const clsName = allowedClasses.find((c) => c._id === selectedClassId)?.nama_kelas || 'Kelas';
      await postDownloadWithAuth(
        '/api/leger/excel',
        buildLegerPayload(),
        `Leger_Nilai_${clsName.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`
      );
      onNotify('Leger Nilai Excel berhasil diunduh.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengekspor Leger Excel.', true);
    } finally {
      setExportingLeger(null);
    }
  };

  const handleExportLegerPdf = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    if (effectiveLegerMode === 'gabungan' && !isGabunganReady) {
      onNotify('Belum ada nilai eRapor resmi tersimpan untuk kelas dan semester aktif ini. Silakan unggah terlebih dahulu di menu Leger & Rekap Semester.', true);
      return;
    }
    setExportingLeger('pdf');
    try {
      const res = await apiRequest<{ fileId: string; filename: string }>('/api/leger/pdf', {
        method: 'POST',
        body: JSON.stringify(buildLegerPayload()),
      });
      await downloadAuthenticatedPdf(res.fileId, res.filename, false);
      onNotify(`Leger Nilai PDF (${res.filename}) berhasil diunduh.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat Leger PDF.', true);
    } finally {
      setExportingLeger(null);
    }
  };

  const saveAttendance = async () => {
    if (!selectedPeriodId) return;
    setSaving(true);
    try {
      const items = students.map((st) => ({
        student_id: st._id,
        ...(attForm[st._id] || { sakit: 0, izin: 0, tanpa_keterangan: 0 }),
      }));
      await apiRequest('/api/homeroom/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({ period_id: selectedPeriodId, kelas_id: selectedClassId, items }),
      });
      onNotify('Data kehadiran murid berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan kehadiran.', true);
    } finally {
      setSaving(false);
    }
  };

  const saveNotes = async () => {
    if (!selectedPeriodId) return;
    setSaving(true);
    try {
      const items = students.map((st) => ({
        student_id: st._id,
        catatan: (noteForm[st._id] || '').slice(0, 300),
      }));
      await apiRequest('/api/homeroom/notes/bulk', {
        method: 'POST',
        body: JSON.stringify({ period_id: selectedPeriodId, kelas_id: selectedClassId, items }),
      });
      onNotify('Catatan wali kelas berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan catatan.', true);
    } finally {
      setSaving(false);
    }
  };

  const saveEkskulsBulk = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setSaving(true);
    try {
      const items = students.map((st) => ({
        student_id: st._id,
        slots: (ekskulSlots[st._id] || makeEmptySlots()).map((s) => ({
          nama_ekskul: s.nama_ekskul,
          nilai: s.nilai,
        })),
      }));
      const res = await apiRequest<{ message: string }>('/api/homeroom/extracurricular/bulk', {
        method: 'POST',
        body: JSON.stringify({ period_id: selectedPeriodId, kelas_id: selectedClassId, items }),
      });
      onNotify(res.message);
      loadHomeroomData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan nilai ekstrakurikuler.', true);
    } finally {
      setSaving(false);
    }
  };

  const updateStudentEkskulSlot = (
    studentId: string,
    slotIndex: number,
    patch: Partial<EkskulSlot>
  ) => {
    setEkskulSlots((prev) => {
      const current = [...(prev[studentId] || makeEmptySlots())];
      while (current.length < 3) current.push({ nama_ekskul: '', nilai: 'B' });
      current[slotIndex] = { ...current[slotIndex], ...patch };
      return { ...prev, [studentId]: current };
    });
  };

  const handleBulkSuggestNoteAi = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setLoadingBulkAi(true);
    try {
      const res = await apiRequest<{ suggestions: Record<string, string> }>('/api/homeroom/ai-note-suggest-bulk', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
        }),
      });
      const count = Object.keys(res.suggestions || {}).length;
      setNoteSuggestions(res.suggestions || {});
      onNotify(`Saran Gemini 3.5 berhasil dibuat untuk ${count} murid. Silakan pilih Terima Saran atau Tolak di tiap baris.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyusun saran massal Gemini 3.5.', true);
    } finally {
      setLoadingBulkAi(false);
    }
  };

  const acceptNoteSuggestion = (studentId: string) => {
    const sug = noteSuggestions[studentId];
    if (!sug) return;
    setNoteForm((prev) => ({ ...prev, [studentId]: sug.slice(0, 300) }));
    setNoteSuggestions((prev) => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
    onNotify('Saran catatan wali diterapkan (maks. 300 karakter). Anda dapat mengeditnya sebelum disimpan.');
  };

  const rejectNoteSuggestion = (studentId: string) => {
    setNoteSuggestions((prev) => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
  };

  const totalItems = mode === 'recap' ? computedLegerRows.length : students.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => students.slice((safePage - 1) * pageSize, safePage * pageSize),
    [students, safePage, pageSize]
  );
  const pagedLegerRows = useMemo(
    () => computedLegerRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [computedLegerRows, safePage, pageSize]
  );

  const handleDownloadAttendanceTemplate = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    try {
      await downloadWithAuth(
        `/api/homeroom/attendance/excel-template?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
          selectedClassId
        )}`,
        'Template_Kehadiran.xlsx'
      );
      onNotify('Template Excel kehadiran berhasil diunduh.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template kehadiran.', true);
    }
  };

  const handleImportAttendanceExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPeriodId || !selectedClassId) return;
    setImportingExcel(true);
    try {
      const res = await uploadWithAuth<{ message: string }>('/api/homeroom/attendance/excel-import', file, {
        period_id: selectedPeriodId,
        kelas_id: selectedClassId,
      });
      onNotify(res.message);
      loadHomeroomData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengimpor Excel kehadiran.', true);
    } finally {
      setImportingExcel(false);
    }
  };

  const handleDownloadEkskulTemplate = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    try {
      const clsName = allowedClasses.find((c) => c._id === selectedClassId)?.nama_kelas || 'Kelas';
      await downloadWithAuth(
        `/api/ekskul/excel-template?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
          selectedClassId
        )}`,
        `Template_Ekskul_Wali_${clsName.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`
      );
      onNotify('Template Excel ekstrakurikuler (maks. 3 ekskul + dropdown nama ekskul & nilai) berhasil diunduh.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template ekskul.', true);
    }
  };

  const handleImportEkskulExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPeriodId || !selectedClassId) return;
    setImportingExcel(true);
    try {
      const res = await uploadWithAuth<{ message: string }>('/api/ekskul/excel-import', file, {
        period_id: selectedPeriodId,
        kelas_id: selectedClassId,
      });
      onNotify(res.message);
      loadHomeroomData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengimpor Excel ekskul.', true);
    } finally {
      setImportingExcel(false);
    }
  };

  if (allowedClasses.length === 0) {
    return (
      <div className="bg-white border border-emerald-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Akun Anda belum ditugaskan sebagai Wali Kelas pada rombel manapun. Hubungi Kurikulum untuk menetapkan Wali Kelas.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar: Periode Aktif (Read-only) + Kelas Perwalian */}
      <div className="bg-white border border-emerald-200/80 rounded-xl p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-2xl">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Periode Rapor (Aktif)</label>
            <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-800 font-medium">
              {activePeriod
                ? `${activePeriod.tahun_ajaran} · ${activePeriod.semester} (${activePeriod.type})`
                : 'Memuat periode aktif...'}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kelas Perwalian</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {allowedClasses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.nama_kelas}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-emerald-200/80 rounded-xl p-8 text-center text-sm text-slate-500">
          Memuat data kelas...
        </div>
      ) : mode === 'recap' ? (
        /* REKAP & GENERATOR LEGER NILAI KELAS */
        <div className="space-y-5">
          {/* Control Panel Leger Nilai */}
          <div className="bg-white border border-emerald-200/80 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Generator Leger Nilai &amp; Rekapitulasi Kelas</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur urutan peringkat, persentase gabungan (saat ASAS), lalu ekspor Leger Nilai berformat Tahoma ke Excel atau PDF.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportLegerExcel}
                  disabled={
                    exportingLeger !== null ||
                    students.length === 0 ||
                    (effectiveLegerMode === 'gabungan' && !isGabunganReady)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  {exportingLeger === 'excel' ? 'Membuat Excel...' : 'Download Leger Excel'}
                </button>
                <button
                  type="button"
                  onClick={handleExportLegerPdf}
                  disabled={
                    exportingLeger !== null ||
                    students.length === 0 ||
                    (effectiveLegerMode === 'gabungan' && !isGabunganReady)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  {exportingLeger === 'pdf' ? 'Membuat PDF...' : 'Download Leger PDF'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-slate-100 items-end">
              {isAsasActive && (
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Pilihan Jenis Leger (ASAS)</label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setLegerMode('mulok')}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        legerMode === 'mulok'
                          ? 'bg-[#0c4a36] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Leger Mulok Saja
                    </button>
                    <button
                      type="button"
                      onClick={() => setLegerMode('gabungan')}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        legerMode === 'gabungan'
                          ? 'bg-[#0c4a36] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Gabungan + eRapor
                    </button>
                  </div>
                </div>
              )}

              <div className={isAsasActive ? 'md:col-span-4' : 'md:col-span-6'}>
                <label className="block text-xs font-medium text-slate-600 mb-1">Urutkan Berdasarkan</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'nama' | 'jumlah')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="nama">Abjad Nama Murid</option>
                  <option value="jumlah">Jumlah Nilai / Skor Tertinggi</option>
                </select>
              </div>

              <div className={isAsasActive ? 'md:col-span-4' : 'md:col-span-6'}>
                <label className="block text-xs font-medium text-slate-600 mb-1">Arah Urutan</label>
                <button
                  type="button"
                  onClick={() => setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                  className="w-full inline-flex items-center justify-between px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white hover:bg-emerald-50/60 text-slate-800 font-medium"
                >
                  <span>{sortDir === 'asc' ? 'Ascending (Naik / A → Z)' : 'Descending (Turun / Besar → Kecil)'}</span>
                  <ArrowDownUp className="w-4 h-4 text-[#0c4a36]" />
                </button>
              </div>
            </div>

            {/* Pengambilan Otomatis Nilai eRapor Resmi Tersimpan & Pengaturan Persentase Gabungan saat ASAS */}
            {isAsasActive && legerMode === 'gabungan' && (
              <div className="mt-2 p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-[#0c4a36]">
                      Data Nilai eRapor Resmi (Otomatis dari Database)
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Nilai eRapor resmi diambil langsung dari data yang sudah tersimpan untuk kelas &amp; semester aktif — tidak perlu upload ulang Excel. Jika data belum ada atau diperbarui, unggah melalui menu <strong>Pengelolaan Kelas → Leger &amp; Rekap Semester</strong>.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => loadSavedEraporLeger(true)}
                      disabled={parsingErapor}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0c4a36] hover:bg-[#083828] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                    >
                      <RefreshCw className={`w-4 h-4 ${parsingErapor ? 'animate-spin' : ''}`} />
                      {parsingErapor ? 'Memuat Data...' : 'Muat Ulang Nilai eRapor'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end pt-2 border-t border-emerald-200/70">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Bobot Nilai Mulok (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={mulokWeightPct}
                      onChange={(e) => setMulokWeightPct(Math.max(0, Math.min(100, Number(e.target.value || 0))))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular font-semibold border border-emerald-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Bobot eRapor Resmi (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={nasionalWeightPct}
                      onChange={(e) =>
                        setMulokWeightPct(100 - Math.max(0, Math.min(100, Number(e.target.value || 0))))
                      }
                      className="w-full px-3 py-2 text-sm font-mono-tabular font-semibold border border-emerald-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div className="text-xs">
                    {eraporData ? (
                      <div className="p-2.5 rounded-lg bg-white border border-emerald-200 text-emerald-900">
                        <div className="font-semibold truncate">{eraporData.fileName}</div>
                        <div className="text-slate-600 mt-0.5">
                          Sumber: <strong>{eraporData.sheetName}</strong>
                          {eraporData.detectedClass ? (
                            <> · Kelas: <strong>{eraporData.detectedClass}</strong></>
                          ) : null}{' '}
                          · {eraporData.matchedCount}/{eraporData.totalRows} murid · {eraporData.nationalSubjects.length} mapel
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                        {parsingErapor
                          ? 'Mengambil nilai eRapor resmi tersimpan...'
                          : 'Belum ada nilai eRapor resmi tersimpan untuk kelas & semester aktif ini. Unggah dulu di menu Leger & Rekap Semester.'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Tabel Pratinjau Leger (Font Tahoma, Header Berwarna Bold Center) */}
          <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {effectiveLegerMode === 'gabungan'
                    ? `Pratinjau Leger Gabungan (${mulokWeightPct}% Mulok + ${nasionalWeightPct}% eRapor Resmi)`
                    : isAsasActive
                    ? 'Pratinjau Leger Nilai Muatan Lokal (Mulok)'
                    : 'Pratinjau Leger Nilai STS'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tabel menggunakan font Tahoma lengkap dengan kolom Jumlah, Rata-rata, dan Rank.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto" style={{ fontFamily: 'Tahoma, Geneva, Verdana, sans-serif' }}>
              <table className="w-full text-xs border-collapse">
                <thead>
                  {isGabunganReady && eraporData ? (
                    <>
                      <tr>
                        <th
                          rowSpan={2}
                          className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 w-10 sticky left-0 z-20"
                        >
                          No
                        </th>
                        <th
                          rowSpan={2}
                          className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[96px]"
                        >
                          NIS
                        </th>
                        <th
                          rowSpan={2}
                          className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[106px]"
                        >
                          NISN
                        </th>
                        <th
                          rowSpan={2}
                          className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[180px]"
                        >
                          Nama Murid
                        </th>
                        <th
                          colSpan={3}
                          className="px-3 py-2 text-center font-bold text-white bg-[#b45309] border border-amber-800"
                        >
                          Rekapitulasi Gabungan
                        </th>
                        <th
                          colSpan={eraporData.nationalSubjects.length + 1}
                          className="px-3 py-2 text-center font-bold text-white bg-[#1e3a8a] border border-blue-900"
                        >
                          Muatan Nasional eRapor Resmi (Bobot {nasionalWeightPct}%)
                        </th>
                        <th
                          colSpan={legerColumns.length + 1}
                          className="px-3 py-2 text-center font-bold text-white bg-[#065f46] border border-emerald-800"
                        >
                          Muatan Lokal (Bobot {mulokWeightPct}%)
                        </th>
                      </tr>
                      <tr>
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#d97706] border border-amber-700 min-w-[68px]">
                          Jumlah
                        </th>
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#d97706] border border-amber-700 min-w-[70px]">
                          Rata-rata
                        </th>
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#b45309] border border-amber-800 min-w-[54px]">
                          Rank
                        </th>
                        {eraporData.nationalSubjects.map((subjLabel) => (
                          <th
                            key={subjLabel}
                            className="px-1.5 py-2 text-center font-bold text-white bg-[#1d4ed8] border border-blue-800 w-[44px] min-w-[44px] align-bottom"
                            title={subjLabel}
                          >
                            <div className="mx-auto flex items-end justify-center h-32">
                              <span className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180 max-h-32 overflow-hidden text-ellipsis">
                                {subjLabel}
                              </span>
                            </div>
                          </th>
                        ))}
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#1e40af] border border-blue-900 min-w-[58px] align-bottom">
                          <div className="mx-auto flex items-end justify-center h-32">
                            <span className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180">
                              Rata Nas.
                            </span>
                          </div>
                        </th>
                        {legerColumns.map((col) => (
                          <th
                            key={col.key}
                            className="px-1.5 py-2 text-center font-bold text-white bg-[#047857] border border-emerald-800 w-[46px] min-w-[46px] align-bottom"
                            title={col.label}
                          >
                            <div className="mx-auto flex items-end justify-center h-32">
                              <div className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180 max-h-32 overflow-hidden text-ellipsis">
                                <span>{col.shortTitle}</span>
                                <span className="ml-1 text-[10px] font-normal text-amber-200">
                                  ({col.isSubMapel ? col.parentLabel : `KKM ${col.kkm}`})
                                </span>
                              </div>
                            </div>
                          </th>
                        ))}
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#064e3b] border border-emerald-900 min-w-[58px] align-bottom">
                          <div className="mx-auto flex items-end justify-center h-32">
                            <span className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180">
                              Rata Mulok
                            </span>
                          </div>
                        </th>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <th className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 w-10 sticky left-0 z-20">
                        No
                      </th>
                      <th className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[96px]">
                        NIS
                      </th>
                      <th className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[106px]">
                        NISN
                      </th>
                      <th className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[180px]">
                        Nama Murid
                      </th>
                      {legerColumns.map((col) => (
                        <th
                          key={col.key}
                          className="px-1.5 py-2.5 text-center font-bold text-white bg-[#065f46] border border-emerald-800 w-[46px] min-w-[46px] align-bottom"
                          title={col.label}
                        >
                          <div className="mx-auto flex items-end justify-center h-32">
                            <div className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180 max-h-32 overflow-hidden text-ellipsis">
                              <span>{col.shortTitle}</span>
                              <span className="ml-1 text-[10px] font-normal text-amber-200">
                                ({col.isSubMapel ? col.parentLabel : `KKM ${col.kkm}`})
                              </span>
                            </div>
                          </div>
                        </th>
                      ))}
                      <th className="px-2.5 py-2.5 text-center font-bold text-white bg-[#b45309] border border-amber-800 min-w-[76px]">
                        Jumlah
                      </th>
                      <th className="px-2.5 py-2.5 text-center font-bold text-white bg-[#b45309] border border-amber-800 min-w-[80px]">
                        Rata-rata
                      </th>
                      <th className="px-2.5 py-2.5 text-center font-bold text-white bg-[#d97706] border border-amber-800 min-w-[60px]">
                        Rank
                      </th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pagedLegerRows.map((row) => (
                    <tr key={row.studentId} className="group odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/80">
                      <td className="px-3 py-2 text-center font-mono-tabular text-slate-600 border border-slate-200 sticky left-0 group-odd:bg-white group-even:bg-emerald-50/95">
                        {row.no}
                      </td>
                      <td className="px-3 py-2 text-center font-mono-tabular text-slate-600 border border-slate-200 whitespace-nowrap">
                        {row.nis}
                      </td>
                      <td className="px-3 py-2 text-center font-mono-tabular text-slate-600 border border-slate-200 whitespace-nowrap">
                        {row.nisn}
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900 border border-slate-200 whitespace-nowrap">
                        {row.nama}
                      </td>
                      {isGabunganReady && eraporData ? (
                        <>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-slate-900 bg-amber-50/30 border border-slate-200">
                            {row.jumlah}
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-slate-900 bg-amber-50/30 border border-slate-200">
                            {row.rataRata !== null ? row.rataRata : '-'}
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-amber-900 bg-amber-50 border border-slate-200">
                            {row.rank}
                          </td>
                          {eraporData.nationalSubjects.map((subjLabel) => {
                            const val = row.nasionalValues[subjLabel] ?? '-';
                            return (
                              <td
                                key={subjLabel}
                                className="px-2 py-2 text-center font-mono-tabular text-slate-700 border border-slate-200"
                              >
                                {val}
                              </td>
                            );
                          })}
                          <td className="px-2 py-2 text-center font-mono-tabular font-bold text-blue-800 bg-blue-50/40 border border-slate-200">
                            {row.rataNasional !== null ? row.rataNasional : '-'}
                          </td>
                          {legerColumns.map((col) => {
                            const val = row.mulokValues[col.key] ?? '-';
                            const below = val !== '-' && !Number.isNaN(Number(val)) && Number(val) < col.kkm;
                            return (
                              <td
                                key={col.key}
                                className={`px-2 py-2 text-center font-mono-tabular border border-slate-200 ${
                                  below ? 'text-amber-700 font-bold bg-amber-50/60' : 'text-slate-700'
                                }`}
                              >
                                {val}
                              </td>
                            );
                          })}
                          <td className="px-2 py-2 text-center font-mono-tabular font-bold text-[#0c4a36] bg-emerald-50/50 border border-slate-200">
                            {row.rataMulok !== null ? row.rataMulok : '-'}
                          </td>
                        </>
                      ) : (
                        <>
                          {legerColumns.map((col) => {
                            const val = row.mulokValues[col.key] ?? '-';
                            const below = val !== '-' && !Number.isNaN(Number(val)) && Number(val) < col.kkm;
                            return (
                              <td
                                key={col.key}
                                className={`px-2 py-2 text-center font-mono-tabular border border-slate-200 ${
                                  below ? 'text-amber-700 font-bold bg-amber-50/60' : 'text-slate-700'
                                }`}
                              >
                                {val}
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-slate-900 border border-slate-200">
                            {row.jumlah}
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-slate-900 border border-slate-200">
                            {row.rataRata !== null ? row.rataRata : '-'}
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-amber-900 bg-amber-50 border border-slate-200">
                            {row.rank}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePagination
              totalItems={computedLegerRows.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="murid"
            />
          </div>
        </div>
      ) : mode === 'kehadiran' ? (
        <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Input Ketidakhadiran Murid</h3>
              <p className="text-xs text-slate-500 mt-0.5">Masukkan jumlah hari Sakit, Izin, dan Tanpa Keterangan secara langsung atau via Excel (1 sheet + Petunjuk Pengisian).</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadAttendanceTemplate}
                disabled={students.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Template Excel
              </button>
              <button
                type="button"
                onClick={() => attExcelInputRef.current?.click()}
                disabled={importingExcel || students.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#d97706] hover:bg-amber-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {importingExcel ? 'Mengimpor...' : 'Import Excel'}
              </button>
              <input
                ref={attExcelInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleImportAttendanceExcel}
              />
              <button
                type="button"
                onClick={saveAttendance}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Kehadiran'}
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                  <th className="px-4 py-3 w-12 text-center">No</th>
                  <th className="px-4 py-3">Nama Murid</th>
                  <th className="px-4 py-3 w-36 text-center">Sakit (hari)</th>
                  <th className="px-4 py-3 w-36 text-center">Izin (hari)</th>
                  <th className="px-4 py-3 w-44 text-center">Tanpa Keterangan (hari)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {pagedStudents.map((st, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  const row = attForm[st._id] || { sakit: 0, izin: 0, tanpa_keterangan: 0 };
                  return (
                    <tr key={st._id} className="odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/75 transition-colors">
                      <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{st.nama}</td>
                      {(['sakit', 'izin', 'tanpa_keterangan'] as const).map((field) => (
                        <td key={field} className="px-4 py-2 text-center">
                          <input
                            type="number"
                            min={0}
                            value={row[field]}
                            onChange={(e) =>
                              setAttForm((prev) => ({
                                ...prev,
                                [st._id]: { ...row, [field]: Math.max(0, Number(e.target.value || 0)) },
                              }))
                            }
                            className="w-24 px-2.5 py-1.5 text-center text-sm font-mono-tabular border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={students.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="murid"
          />
        </div>
      ) : mode === 'ekskul' ? (
        /* INPUT NILAI EKSKUL INLINE TABLE (MAKS. 3 EKSKUL PER MURID + TEMPLATE DROPDOWN EXCEL) */
        <div className="space-y-4">
          {!canEditEkskul && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
              <strong>Mode Penilai Pembina / Koordinator Ekskul Aktif:</strong> Penginputan nilai ekstrakurikuler saat ini diatur untuk Pembina / Koordinator Ekskul. Data pada tabel di bawah bersifat hanya-baca bagi Wali Kelas.
            </div>
          )}

          <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Input Nilai Ekstrakurikuler Murid (Maks. 3 Ekskul)</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih maksimal 3 kegiatan ekstrakurikuler dan nilai predikat (A–D) langsung pada tabel, atau unduh Template Excel yang memuat dropdown daftar ekskul &amp; nilai.
                </p>
              </div>
              {canEditEkskul && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadEkskulTemplate}
                    disabled={students.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Template Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => ekskulExcelInputRef.current?.click()}
                    disabled={importingExcel || students.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#d97706] hover:bg-amber-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {importingExcel ? 'Mengimpor...' : 'Import Excel'}
                  </button>
                  <input
                    ref={ekskulExcelInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={handleImportEkskulExcel}
                  />
                  <button
                    type="button"
                    onClick={saveEkskulsBulk}
                    disabled={saving || students.length === 0}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? 'Menyimpan...' : 'Simpan Nilai Ekskul'}
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                    <th className="px-3 py-3 w-12 text-center">No</th>
                    <th className="px-4 py-3 min-w-[180px]">Nama Murid</th>
                    <th className="px-2.5 py-3 min-w-[155px]">Ekskul 1</th>
                    <th className="px-2 py-3 w-20 text-center">Nilai</th>
                    <th className="px-2.5 py-3 min-w-[155px]">Ekskul 2</th>
                    <th className="px-2 py-3 w-20 text-center">Nilai</th>
                    <th className="px-2.5 py-3 min-w-[155px]">Ekskul 3</th>
                    <th className="px-2 py-3 w-20 text-center">Nilai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {pagedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                        Belum ada murid pada rombel ini.
                      </td>
                    </tr>
                  ) : (
                    pagedStudents.map((st, idx) => {
                      const rowNum = (safePage - 1) * pageSize + idx + 1;
                      const slots = ekskulSlots[st._id] || makeEmptySlots();

                      return (
                        <tr key={st._id} className="odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/75 transition-colors">
                          <td className="px-3 py-2.5 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900">{st.nama}</div>
                            <div className="text-[11px] text-slate-500 font-mono-tabular">NISN {st.nisn || '-'}</div>
                          </td>
                          {[0, 1, 2].map((slotIdx) => {
                            const slot = slots[slotIdx] || { nama_ekskul: '', nilai: 'B' as const };
                            const otherSelected = new Set(
                              slots
                                .filter((_, i) => i !== slotIdx)
                                .map((s) => s.nama_ekskul.trim().toLowerCase())
                                .filter(Boolean)
                            );

                            return (
                              <React.Fragment key={slotIdx}>
                                <td className="px-2 py-2">
                                  <select
                                    disabled={!canEditEkskul}
                                    value={slot.nama_ekskul}
                                    onChange={(e) =>
                                      updateStudentEkskulSlot(st._id, slotIdx, {
                                        nama_ekskul: e.target.value,
                                      })
                                    }
                                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                  >
                                    <option value="">-- Tidak Ada --</option>
                                    {ekskulMaster.map((ex) => {
                                      const dup = otherSelected.has(ex.nama_ekskul.trim().toLowerCase());
                                      return (
                                        <option key={ex._id} value={ex.nama_ekskul} disabled={dup}>
                                          {ex.nama_ekskul}
                                        </option>
                                      );
                                    })}
                                    {slot.nama_ekskul &&
                                      !ekskulMaster.some((ex) => ex.nama_ekskul === slot.nama_ekskul) && (
                                        <option value={slot.nama_ekskul}>{slot.nama_ekskul}</option>
                                      )}
                                  </select>
                                </td>
                                <td className="px-1.5 py-2 text-center">
                                  <select
                                    disabled={!canEditEkskul || !slot.nama_ekskul}
                                    value={slot.nilai}
                                    onChange={(e) =>
                                      updateStudentEkskulSlot(st._id, slotIdx, {
                                        nilai: e.target.value as 'A' | 'B' | 'C' | 'D',
                                      })
                                    }
                                    className="w-16 px-2 py-1.5 text-xs font-mono-tabular font-semibold border border-slate-300 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                  >
                                    <option value="A">A</option>
                                    <option value="B">B</option>
                                    <option value="C">C</option>
                                    <option value="D">D</option>
                                  </select>
                                </td>
                              </React.Fragment>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              totalItems={students.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="murid"
            />
          </div>
        </div>
      ) : (
        /* CATATAN WALI KELAS — 1 BUTTON GEMINI MASSAL + TERIMA/TOLAK DI TIAP MURID */
        <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Catatan Wali Kelas</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Catatan perkembangan akademik, ekskul, kehadiran, serta motivasi murid (maksimal 300 karakter). Gunakan tombol saran massal untuk menyusun draf bagi seluruh murid di kelas ini.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleBulkSuggestNoteAi}
                disabled={loadingBulkAi || students.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#d97706] hover:bg-amber-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {loadingBulkAi ? 'Menyusun Saran Semua Murid...' : 'Saran Gemini 3.5 (Semua Murid)'}
              </button>
              <button
                type="button"
                onClick={saveNotes}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {pagedStudents.map((st, idx) => {
              const rowNum = (safePage - 1) * pageSize + idx + 1;
              const noteText = noteForm[st._id] || '';
              const sug = noteSuggestions[st._id];
              return (
                <div key={st._id} className="p-4 flex flex-col lg:flex-row lg:items-start gap-3 odd:bg-white even:bg-emerald-50/30">
                  <div className="lg:w-60 shrink-0">
                    <div className="text-sm font-medium text-slate-900">
                      {rowNum}. {st.nama}
                    </div>
                    <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">NISN {st.nisn || '-'}</div>
                  </div>

                  <div className="flex-1 space-y-2">
                    {sug && (
                      <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-amber-900">
                          <span>Saran Gemini 3.5 (Berdasarkan Nilai, Ekskul &amp; Kehadiran)</span>
                          <span className="font-mono-tabular">{sug.length}/300</span>
                        </div>
                        <p className="text-xs text-slate-800 leading-relaxed">{sug}</p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => acceptNoteSuggestion(st._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-md"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Terima Saran
                          </button>
                          <button
                            type="button"
                            onClick={() => rejectNoteSuggestion(st._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md"
                          >
                            <X className="w-3.5 h-3.5" />
                            Tolak
                          </button>
                        </div>
                      </div>
                    )}
                    <div>
                      <textarea
                        rows={2}
                        maxLength={300}
                        value={noteText}
                        onChange={(e) =>
                          setNoteForm((prev) => ({ ...prev, [st._id]: e.target.value.slice(0, 300) }))
                        }
                        placeholder="Tuliskan catatan wali kelas & motivasi (maks. 300 karakter)..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <div className="flex justify-end mt-1">
                        <span
                          className={`text-[11px] font-mono-tabular ${
                            noteText.length >= 300 ? 'text-amber-700 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {noteText.length}/300 karakter
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <TablePagination
            totalItems={students.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="murid"
          />
        </div>
      )}
    </div>
  );
};
